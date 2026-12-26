import type { AgentEvent, DispatchMetadata, StageEvent } from '@magician/contracts';
import {
  type Next,
  type ShowState,
  answer,
  cardCode,
  cardName,
  currentSpread,
  startShow,
} from '@magician/trick';

export interface StagePort {
  publish(event: StageEvent): Promise<void>;
}
export interface ReportPort {
  report(event: AgentEvent): Promise<void>;
}

const OVER = 'The show is over. Thank the visitor and say goodbye.';
const RUNNING = 'The show is already running. Carry on with the current spread.';
const NOT_REVEALED = 'There is no reveal to confirm yet.';

/** Bridges the model's tools to the trick engine. No LiveKit in here. */
export class TrickSession {
  private state: ShowState | undefined;
  private attempt = 0; // 0 before begin, then 1, then 2 for the fresh attempt
  private revealed = false;
  private confirmed = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly meta: DispatchMetadata,
    private readonly stage: StagePort,
    private readonly reporter: ReportPort,
    private readonly log: (msg: string, err?: unknown) => void,
  ) {}

  begin(): Promise<string> {
    return this.run(() => this.doBegin());
  }

  private async doBegin(): Promise<string> {
    if (this.state?.status === 'asking') return RUNNING;
    // One fresh attempt is allowed, and only after a fail.
    if (this.attempt >= 2 || (this.attempt === 1 && this.state?.status !== 'failed')) return OVER;
    this.attempt += 1;
    const started = startShow(this.meta.seed + this.attempt - 1);
    this.state = started.state;
    return this.handle(started.next);
  }

  recordAnswer(inSpread: boolean): Promise<string> {
    return this.run(() => this.doRecordAnswer(inSpread));
  }

  private async doRecordAnswer(inSpread: boolean): Promise<string> {
    if (this.state?.status !== 'asking') return this.state ? OVER : 'The show has not begun yet.';
    const spread = currentSpread(this.state);
    const result = answer(this.state, inSpread);
    this.state = result.state;
    await this.send({ type: 'answer', step: spread.step, kind: spread.kind, inSpread });
    return this.handle(result.next);
  }

  repeatSpread(): Promise<string> {
    return this.run(() => this.doRepeatSpread());
  }

  private async doRepeatSpread(): Promise<string> {
    if (this.state?.status !== 'asking') return this.state ? OVER : 'The show has not begun yet.';
    return this.handle({ type: 'spread', spread: currentSpread(this.state) });
  }

  confirmReveal(correct: boolean): Promise<string> {
    return this.run(() => this.doConfirmReveal(correct));
  }

  private async doConfirmReveal(correct: boolean): Promise<string> {
    if (!this.revealed) return NOT_REVEALED;
    if (this.confirmed) return 'The reveal was already confirmed.';
    this.confirmed = true;
    await this.send({ type: 'confirm', correct });
    return correct ? 'Take a bow and thank the visitor.' : 'Take it with good humour and thank the visitor.';
  }

  abandon(): Promise<void> {
    return this.run(() => this.doAbandon());
  }

  private async doAbandon(): Promise<void> {
    if (this.state?.status !== 'asking') return;
    this.state = { ...this.state, status: 'failed' };
    this.attempt = 2; // an abandoned show is not offered again
    await this.send({ type: 'abandon' });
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

  private async handle(next: Next): Promise<string> {
    if (next.type === 'spread') {
      const { step, kind, cards } = next.spread;
      await this.publish({ type: 'spread', step, kind, cards: cards.map(cardCode) });
      return `Spread ${step} is on screen. Ask whether their card is among these cards.`;
    }
    if (next.type === 'reveal') {
      this.revealed = true;
      const card = cardCode(next.card);
      await this.publish({ type: 'reveal', card, corrected: next.corrected });
      await this.send({ type: 'reveal', card, corrected: next.corrected });
      return `Reveal now, with drama: the card is the ${cardName(next.card)}.`;
    }
    await this.publish({ type: 'fail' });
    await this.send({ type: 'fail' });
    if (this.attempt >= 2) return 'The cards are inconsistent again. Bow out gracefully, there is no further attempt.';
    return 'The cards are inconsistent. Bow out gracefully and offer one fresh attempt.';
  }

  private async publish(event: StageEvent): Promise<void> {
    try {
      await this.stage.publish(event);
    } catch (err) {
      this.log(`stage publish ${event.type} failed`, err);
    }
  }

  private async send(event: AgentEvent): Promise<void> {
    try {
      await this.reporter.report(event);
    } catch (err) {
      this.log(`report ${event.type} failed`, err);
    }
  }
}
