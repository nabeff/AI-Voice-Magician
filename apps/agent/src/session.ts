import type { AgentEvent, DispatchMetadata, StageEvent } from '@magician/contracts';
import {
  ALL_SPREADS,
  MAIN_SPREADS,
  type Next,
  type ShowState,
  type Spread,
  answer,
  cardCode,
  cardName,
  currentSpread,
  startShow,
} from '@magician/trick';
import { MAX_SHOW_MS, SILENCE_AFTER_ASKING_MS, SILENCE_MS, SPEECH_MAX_MS, TRANSCRIPT_WAIT_MS } from './limits.js';
import { withTimeout } from './timeout.js';
import type { VisitorWords } from './visitor-words.js';
import { Patter } from './patter.js';

export interface StagePort {
  publish(event: StageEvent): Promise<void>;
}
export interface ReportPort {
  report(event: AgentEvent): Promise<void>;
}
/** The magician's voice and the job it runs in. */
export interface HostPort {
  /** Has the magician speak now, following these instructions. Resolves once the speech has played. */
  speak(instructions: string): Promise<void>;
  /** Ends the job: the magician leaves the room. */
  leave(reason: string): void;
}

/**
 * Every tool call carries `reply`: it resolves once the magician has finished speaking the
 * reply to that call. The card flips and the magician leaves only after the words that go with it.
 */
type Reply = Promise<void>;

/**
 * What a tool tells the model: plain facts as JSON, never a line to read out. The persona says
 * what each status means and how to answer it in the magician's own words, fresh every time.
 */
const fact = (facts: { status: string } & Record<string, string | number | boolean>): string => JSON.stringify(facts);

/** Fresh lines a result may carry for the model to riff on: an idea, never a line it must read. */
type Suggestions = { react?: string; present?: string; heard?: 'yes' | 'no' };

const OVER = fact({ status: 'show_over' });
const NOT_BEGUN = fact({ status: 'not_begun' });
const NOT_REVEALED = fact({ status: 'no_reveal_yet' });
const CONFIRMED_ALREADY = fact({ status: 'already_confirmed' });

/**
 * The cards now on the table: which look this is, how many follow it, and whether the cards
 * are being double checked. The words avoid the trick's own terms, so the model never echoes them.
 */
function tableFacts(spread: Spread, more: Suggestions & { repeated?: boolean } = {}): string {
  const recovering = spread.kind === 'locate' || spread.kind === 'check';
  const last = recovering ? ALL_SPREADS : MAIN_SPREADS;
  return fact({
    status: 'cards_on_table',
    step: spread.step,
    looksLeft: last - spread.step,
    recovering,
    ...more,
  });
}

/** Instructions for the speeches the show itself asks for, outside any tool call. */
const GOODBYE = 'Say a short, warm goodbye in your own words.';

/** What the visitor sees on the table, as far as the end of the show cares. */
type Table = 'empty' | 'spread' | 'reveal' | 'bow';

/** Bridges the model's tools to the trick engine and runs the show from greeting to goodbye. No LiveKit in here. */
export class TrickSession {
  private state: ShowState | undefined;
  private attempt = 0; // 0 before begin, then 1, then 2 for the fresh attempt
  private revealed = false;
  private confirmed = false;
  private failed = false; // the engine gave up, or the visitor said the card was wrong
  private outcomeReported = false; // reveal, fail or abandon sent for the current attempt
  private table: Table = 'empty';
  private stageChanges = 0;
  private ending = false;
  private queue: Promise<unknown> = Promise.resolve();
  private reports: Promise<void> = Promise.resolve();
  private showTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly patter: Patter;

  constructor(
    private readonly meta: DispatchMetadata,
    private readonly stage: StagePort,
    private readonly reporter: ReportPort,
    private readonly host: HostPort,
    private readonly log: (msg: string, err?: unknown) => void,
    /** What the visitor said, as transcribed. When given, an answer must match the visitor's own words. */
    private readonly words?: VisitorWords,
  ) {
    this.patter = new Patter(meta.seed);
  }

  /* The clock */

  /** The greeting starts: the show's time limit and the silence watch start with it. */
  open(): void {
    if (this.ending || this.showTimer) return;
    this.showTimer = setTimeout(() => this.timeUp(), MAX_SHOW_MS);
    this.watchSilence();
  }

  /** The visitor said something. */
  heard(): void {
    if (this.ending || !this.showTimer) return;
    this.watchSilence();
  }

  private watchSilence(): void {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => {
      void this.host
        .speak('The visitor has been quiet for a while. Check once, lightly and in your own words, whether they are still there.')
        .catch((err: unknown) => this.log('asking after a silent visitor failed', err));
      this.silenceTimer = setTimeout(
        () => this.endAbandoned('the visitor went silent', `The visitor has gone quiet for good. ${GOODBYE}`),
        SILENCE_AFTER_ASKING_MS,
      );
    }, SILENCE_MS);
  }

  private timeUp(): void {
    this.endAbandoned('the show ran out of time', `The show has run out of time. ${GOODBYE}`);
  }

  private stopClock(): void {
    clearTimeout(this.showTimer);
    clearTimeout(this.silenceTimer);
    this.silenceTimer = undefined;
  }

  /* The tools */

  begin(reply: Reply): Promise<string> {
    return this.run(() => this.doBegin(reply));
  }

  private async doBegin(reply: Reply): Promise<string> {
    if (this.ending) return OVER;
    if (this.state?.status === 'asking') return fact({ status: 'already_running', step: currentSpread(this.state).step });
    // One fresh attempt is allowed, and only after the first one failed.
    if (this.attempt >= 2 || (this.attempt === 1 && !this.failed)) return OVER;
    this.attempt += 1;
    this.revealed = false;
    this.confirmed = false;
    this.failed = false;
    this.outcomeReported = false;
    const started = startShow(this.meta.seed + this.attempt - 1);
    this.state = started.state;
    return this.handle(started.next, reply);
  }

  /**
   * Records the visitor's answer about the spread on screen. `spread` names the spread the
   * answer is about: an answer for any other spread, such as a second call for one the show has
   * already moved past, is not recorded.
   */
  recordAnswer(inSpread: boolean, reply: Reply, spread?: number): Promise<string> {
    return this.run(() => this.doRecordAnswer(inSpread, reply, spread));
  }

  private async doRecordAnswer(inSpread: boolean, reply: Reply, about?: number): Promise<string> {
    if (this.ending) return OVER;
    if (this.state?.status !== 'asking') return this.state ? OVER : NOT_BEGUN;
    const spread = currentSpread(this.state);
    if (about !== undefined && about !== spread.step) {
      return fact({ status: 'answer_not_recorded', stepOnTable: spread.step });
    }
    if (this.words) {
      // Only the visitor's own latest words count, and they must hold a clear English yes or no.
      const heard = await this.words.latest(TRANSCRIPT_WAIT_MS);
      if (this.ending || this.state.status !== 'asking') return OVER;
      if (heard.answer !== inSpread) {
        return fact({
          status: 'answer_not_recorded',
          reason: heard.answer === null ? 'no_clear_yes_or_no' : 'not_what_they_said',
          stepOnTable: spread.step,
          ...(heard.text === undefined ? {} : { visitorSaid: heard.text.slice(0, 80) }),
        });
      }
    }
    const result = answer(this.state, inSpread);
    this.state = result.state;
    // The visitor sees what was heard, on the spread it was about, before anything else moves.
    // It changes nothing on the table, so it never counts as a table change.
    await this.sendStage({ type: 'heard', step: spread.step, inSpread });
    this.report({ type: 'answer', step: spread.step, kind: spread.kind, inSpread });
    return this.handle(result.next, reply, inSpread);
  }

  /** Shows the same spread again. Nothing waits on the reply: no card flips and nobody leaves. */
  repeatSpread(): Promise<string> {
    return this.run(() => this.doRepeatSpread());
  }

  private async doRepeatSpread(): Promise<string> {
    if (this.ending) return OVER;
    if (this.state?.status !== 'asking') return this.state ? OVER : NOT_BEGUN;
    const spread = currentSpread(this.state);
    const { step, kind, cards } = spread;
    await this.publish({ type: 'spread', step, kind, cards: cards.map(cardCode) });
    return tableFacts(spread, { repeated: true });
  }

  confirmReveal(correct: boolean, reply: Reply): Promise<string> {
    return this.run(() => this.doConfirmReveal(correct, reply));
  }

  private async doConfirmReveal(correct: boolean, reply: Reply): Promise<string> {
    if (!this.revealed) return this.ending ? OVER : NOT_REVEALED;
    if (this.confirmed) return CONFIRMED_ALREADY;
    this.confirmed = true;
    this.report({ type: 'confirm', correct });
    if (correct) {
      this.end('the card was confirmed', reply);
      return fact({ status: 'card_confirmed', showOver: true });
    }
    // A wrong card fails the attempt, exactly like the engine giving up.
    this.failed = true;
    await this.publish({ type: 'fail' });
    if (this.attempt >= 2) {
      this.end('the fresh attempt named the wrong card', reply);
      return fact({ status: 'wrong_card', freshAttemptOffered: false, showOver: true });
    }
    return fact({ status: 'wrong_card', freshAttemptOffered: true, showOver: false });
  }

  /** The visitor wants to stop, or declined the fresh attempt. */
  stop(reply: Reply): Promise<string> {
    return this.run(() => this.doStop(reply));
  }

  private async doStop(reply: Reply): Promise<string> {
    if (this.ending) return OVER;
    void this.reportAbandon();
    this.end('the visitor stopped the show', reply);
    return fact({ status: 'stopped', showOver: true });
  }

  /* Leaving */

  /** The visitor left, or the job is ending: a show with no outcome yet is abandoned. Never speaks. */
  abandon(): Promise<void> {
    this.ending = true;
    this.stopClock();
    return this.run(() => this.reportAbandon());
  }

  /**
   * Reports abandon once, and only while the current attempt, or the greeting, has no outcome yet.
   * Resolves once every report so far, this one included, has gone out.
   */
  private reportAbandon(): Promise<void> {
    if (!this.outcomeReported) {
      this.outcomeReported = true;
      if (this.state?.status === 'asking') this.state = { ...this.state, status: 'failed' };
      this.report({ type: 'abandon' });
    }
    return this.reports;
  }

  /** Ends a show nobody finished: reports it abandoned, then says goodbye and leaves. */
  private endAbandoned(reason: string, goodbye: string): void {
    if (this.ending) return;
    // Queued behind the call in flight, but never waiting on the api.
    void this.run(async () => {
      void this.reportAbandon();
    });
    this.end(reason, () =>
      this.host.speak(goodbye).catch((err: unknown) => this.log('goodbye failed', err)),
    );
  }

  /**
   * The one way a show ends: the table takes a bow unless the card is on it, the goodbye plays
   * out, then the magician leaves. Runs once. It never blocks the queue, because the goodbye
   * can only play once the tool call that started it has returned.
   */
  private end(reason: string, goodbye: Reply | (() => Promise<void>)): void {
    if (this.ending) return;
    this.ending = true;
    this.stopClock();
    void (async () => {
      // After the call in flight, so the table it leaves behind is the one that counts.
      await this.run(async () => {
        if (this.table !== 'reveal' && this.table !== 'bow') await this.publish({ type: 'bow' });
      });
      const spoken = typeof goodbye === 'function' ? goodbye() : goodbye;
      await withTimeout(spoken.catch(() => undefined), SPEECH_MAX_MS);
      this.host.leave(reason);
    })();
  }

  /** Run one public call at a time, in call order, so state and reports never interleave. */
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.queue.then(fn);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** `answered` is the answer that led here, if one did: the result then carries a reaction to it. */
  private async handle(next: Next, reply: Reply, answered?: boolean): Promise<string> {
    if (next.type === 'spread') {
      const { step, kind, cards } = next.spread;
      this.words?.newCards();
      await this.publish({ type: 'spread', step, kind, cards: cards.map(cardCode) });
      const reaction: Suggestions =
        answered === undefined ? {} : { heard: answered ? 'yes' : 'no', react: this.patter.next(answered ? 'yes' : 'no') };
      return tableFacts(next.spread, { ...reaction, present: this.patter.next('present') });
    }
    if (next.type === 'reveal') {
      this.revealed = true;
      this.outcomeReported = true;
      const card = cardCode(next.card);
      this.report({ type: 'reveal', card, corrected: next.corrected });
      this.revealAfter(reply, { type: 'reveal', card, corrected: next.corrected });
      return fact({ status: 'reveal', card: cardName(next.card) });
    }
    this.failed = true;
    this.outcomeReported = true;
    await this.publish({ type: 'fail' });
    this.report({ type: 'fail' });
    if (this.attempt >= 2) {
      this.end('the cards were inconsistent twice', reply);
      return fact({ status: 'cards_inconsistent', freshAttemptOffered: false, showOver: true });
    }
    return fact({ status: 'cards_inconsistent', freshAttemptOffered: true, showOver: false });
  }

  /**
   * The magician names the card, then it flips: the reveal goes on screen once the naming
   * speech has played, or after the longest wait. Anything put on the table in between wins.
   */
  private revealAfter(reply: Reply, event: StageEvent): void {
    this.table = 'reveal';
    const change = ++this.stageChanges;
    void withTimeout(reply.catch(() => undefined), SPEECH_MAX_MS).then(async () => {
      if (this.stageChanges === change) await this.sendStage(event);
    });
  }

  private async publish(event: StageEvent): Promise<void> {
    this.stageChanges++;
    this.table = event.type === 'spread' ? 'spread' : event.type === 'reveal' ? 'reveal' : 'bow';
    await this.sendStage(event);
  }

  private async sendStage(event: StageEvent): Promise<void> {
    try {
      await this.stage.publish(event);
    } catch (err) {
      this.log(`stage publish ${event.type} failed`, err);
    }
  }

  /**
   * Sends a report to the api in the background, after every earlier one. A tool never waits
   * for the api: a slow or unreachable api must not keep the magician quiet.
   */
  private report(event: AgentEvent): void {
    this.reports = this.reports.then(() => this.send(event));
  }

  private async send(event: AgentEvent): Promise<void> {
    try {
      await this.reporter.report(event);
    } catch (err) {
      this.log(`report ${event.type} failed`, err);
    }
  }
}
