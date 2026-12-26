import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentEvent, StageEvent } from '@magician/contracts';
import { DECK, cardCode, cardName } from '@magician/trick';
import { MAX_SHOW_MS, SILENCE_AFTER_ASKING_MS, SILENCE_MS, SPEECH_MAX_MS } from '../src/limits';
import { TrickSession } from '../src/session';
import { VisitorWords } from '../src/visitor-words';

const meta = { showId: 'show-1', seed: 1 };

class FakeStage {
  events: StageEvent[] = [];
  async publish(e: StageEvent) {
    this.events.push(e);
  }
}
class FakeReporter {
  events: AgentEvent[] = [];
  async report(e: AgentEvent) {
    this.events.push(e);
  }
}

interface Speech {
  promise: Promise<void>;
  end: () => void;
}
/** A speech the test ends by hand, like the magician finishing a line. */
function speech(): Speech {
  let end = () => {};
  const promise = new Promise<void>((resolve) => {
    end = resolve;
  });
  return { promise, end };
}

/** The magician's voice and job: records what it was asked to say and when it left. */
class FakeHost {
  said: string[] = [];
  left: string[] = [];
  speeches: Speech[] = [];
  speak(instructions: string) {
    this.said.push(instructions);
    const s = speech();
    this.speeches.push(s);
    return s.promise;
  }
  leave(reason: string) {
    this.left.push(reason);
  }
}

/** What a tool told the model, read back as data. */
const facts = (text: string): unknown => JSON.parse(text);
const OVER = { status: 'show_over' };

/** A reply that has already finished playing. */
const SPOKEN = Promise.resolve();

let stage: FakeStage;
let reporter: FakeReporter;
let host: FakeHost;
let logs: string[];
let s: TrickSession;
const log = (msg: string) => logs.push(msg);

/** Lets every pending promise run, including the ones the session starts in the background. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  stage = new FakeStage();
  reporter = new FakeReporter();
  host = new FakeHost();
  logs = [];
  s = new TrickSession(meta, stage, reporter, host, log);
});
afterEach(() => {
  vi.useRealTimers();
});

/** Answer honestly for a chosen card until the show stops asking. Every reply has played. */
async function playHonest(session: TrickSession, st: FakeStage, card: string): Promise<string> {
  let text = '';
  for (let i = 0; i < 20; i++) {
    const last = st.events.at(-1);
    if (last?.type !== 'spread') return text;
    text = await session.recordAnswer(last.cards.includes(card), SPOKEN);
    await settle();
  }
  return text;
}

/** Say yes to every spread, which the engine cannot reconcile. */
async function playIncoherent(session: TrickSession, st: FakeStage, reply: Promise<void> = SPOKEN): Promise<string> {
  let text = '';
  while (st.events.at(-1)?.type === 'spread') text = await session.recordAnswer(true, reply);
  return text;
}

/** Answer honestly up to the last spread, and return the answer that reveals the card. */
async function upToReveal(card: string): Promise<boolean> {
  await s.begin(SPOKEN);
  for (let i = 0; i < 6; i++) {
    const last = stage.events.at(-1);
    if (last?.type !== 'spread') throw new Error('expected a spread');
    await s.recordAnswer(last.cards.includes(card), SPOKEN);
  }
  const last = stage.events.at(-1);
  if (last?.type !== 'spread') throw new Error('expected a spread');
  return last.cards.includes(card);
}

describe('TrickSession', () => {
  it('begin publishes the first spread and reports nothing yet', async () => {
    const text = await s.begin(SPOKEN);
    expect(stage.events[0]).toMatchObject({ type: 'spread', step: 1, kind: 'main' });
    expect(facts(text)).toEqual({ status: 'cards_on_table', step: 1, looksLeft: 6, recovering: false, present: expect.any(String) });
    expect(reporter.events).toEqual([]);
  });

  it('a full honest show reveals the right card, publishes it and reports every answer', async () => {
    await s.begin(SPOKEN);
    const text = await playHonest(s, stage, cardCode(DECK[10]!));
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card: cardCode(DECK[10]!), corrected: false });
    expect(reporter.events.filter((e) => e.type === 'answer')).toHaveLength(7);
    expect(reporter.events.at(-1)).toEqual({ type: 'reveal', card: cardCode(DECK[10]!), corrected: false });
    expect(facts(text)).toEqual({ status: 'reveal', card: cardName(DECK[10]!) });
  });

  it('shows the visitor the answer it heard, on the spread it was about, before the next spread', async () => {
    await s.begin(SPOKEN);
    await s.recordAnswer(true, SPOKEN, 1);
    await s.recordAnswer(false, SPOKEN, 2);
    expect(stage.events.map((e) => e.type)).toEqual(['spread', 'heard', 'spread', 'heard', 'spread']);
    expect(stage.events[1]).toEqual({ type: 'heard', step: 1, inSpread: true });
    expect(stage.events[3]).toEqual({ type: 'heard', step: 2, inSpread: false });
  });

  it('the last answer is shown before the card flips, and the card still flips after its line', async () => {
    const card = cardCode(DECK[5]!);
    const naming = speech();
    await s.recordAnswer(await upToReveal(card), naming.promise);
    await settle();
    expect(stage.events.at(-1)).toMatchObject({ type: 'heard', step: 7 });
    naming.end();
    await settle();
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
  });

  it('an answer meant for a spread that is no longer on screen is not recorded', async () => {
    await s.begin(SPOKEN);
    expect(facts(await s.recordAnswer(true, SPOKEN, 1))).toMatchObject({ status: 'cards_on_table', step: 2 });
    const published = stage.events.length;
    // The model answers spread 1 a second time: it is not counted for spread 2.
    expect(facts(await s.recordAnswer(false, SPOKEN, 1))).toEqual({ status: 'answer_not_recorded', stepOnTable: 2 });
    await settle();
    expect(reporter.events.filter((e) => e.type === 'answer')).toHaveLength(1);
    expect(stage.events).toHaveLength(published);
    expect(facts(await s.recordAnswer(false, SPOKEN, 2))).toMatchObject({ status: 'cards_on_table', step: 3 });
  });

  it('repeatSpread republishes the same spread without moving the engine', async () => {
    await s.begin(SPOKEN);
    await s.recordAnswer(true, SPOKEN);
    const before = stage.events.at(-1);
    await s.repeatSpread();
    expect(stage.events.at(-1)).toEqual(before);
    expect(reporter.events).toHaveLength(1);
  });

  it('a reporter that rejects never breaks the show', async () => {
    const s2 = new TrickSession(meta, stage, { report: () => Promise.reject(new Error('down')) }, host, log);
    await s2.begin(SPOKEN);
    expect(facts(await s2.recordAnswer(true, SPOKEN))).toMatchObject({ status: 'cards_on_table', step: 2 });
    expect(logs.length).toBeGreaterThan(0);
  });

  it('a report that never answers holds back no tool: the magician speaks right away', async () => {
    const hung = { events: [] as AgentEvent[], report(e: AgentEvent) { this.events.push(e); return new Promise<void>(() => {}); } };
    const s2 = new TrickSession(meta, stage, hung, host, log);
    const done = (p: Promise<string>) => Promise.race([p.then(() => true), settle().then(() => false)]);
    expect(await done(s2.begin(SPOKEN))).toBe(true);
    expect(await done(s2.recordAnswer(true, SPOKEN))).toBe(true);
    expect(await done(s2.recordAnswer(false, SPOKEN))).toBe(true);
    expect(await done(s2.stop(SPOKEN))).toBe(true);
    // Reports still go out one at a time, in order: the second waits for the first.
    expect(hung.events).toEqual([{ type: 'answer', step: 1, kind: 'main', inSpread: true }]);
  });

  it('reports still reach the api in call order when each one is slow', async () => {
    const slow = { events: [] as AgentEvent[], async report(e: AgentEvent) { await new Promise((r) => setTimeout(r, 1000)); this.events.push(e); } };
    const s2 = new TrickSession(meta, stage, slow, host, log);
    await s2.begin(SPOKEN);
    await s2.recordAnswer(true, SPOKEN);
    await s2.recordAnswer(false, SPOKEN);
    const stopped = s2.stop(SPOKEN);
    await settle();
    await expect(Promise.race([stopped.then(() => 'returned'), settle().then(() => 'waiting')])).resolves.toBe('returned');
    expect(slow.events).toEqual([]);
    await vi.advanceTimersByTimeAsync(3000);
    expect(slow.events.map((e) => e.type)).toEqual(['answer', 'answer', 'abandon']);
  });

  it('abandon resolves only once the abandon report has gone out, so shutdown can wait for it', async () => {
    const slow = { events: [] as AgentEvent[], async report(e: AgentEvent) { await new Promise((r) => setTimeout(r, 1000)); this.events.push(e); } };
    const s2 = new TrickSession(meta, stage, slow, host, log);
    await s2.begin(SPOKEN);
    let abandoned = false;
    void s2.abandon().then(() => {
      abandoned = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(abandoned).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(abandoned).toBe(true);
    expect(slow.events).toEqual([{ type: 'abandon' }]);
  });

  it('a stage that rejects is logged and the instruction text is still returned', async () => {
    const s2 = new TrickSession(meta, { publish: () => Promise.reject(new Error('down')) }, reporter, host, log);
    expect(facts(await s2.begin(SPOKEN))).toMatchObject({ status: 'cards_on_table', step: 1 });
    expect(logs).toHaveLength(1);
  });

  it('abandon reports once and only while the show is running', async () => {
    await s.begin(SPOKEN);
    await s.abandon();
    await s.abandon();
    expect(reporter.events.filter((e) => e.type === 'abandon')).toHaveLength(1);
  });

  it('abandon reports nothing after a reveal', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.abandon();
    expect(reporter.events.some((e) => e.type === 'abandon')).toBe(false);
  });

  it('recordAnswer after the reveal does not throw and tells the model the show is over', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    const count = reporter.events.length;
    expect(facts(await s.recordAnswer(true, SPOKEN))).toEqual(OVER);
    expect(reporter.events).toHaveLength(count);
  });

  it('confirmReveal reports only after a reveal', async () => {
    await s.begin(SPOKEN);
    expect(facts(await s.confirmReveal(true, SPOKEN))).toEqual({ status: 'no_reveal_yet' });
    expect(reporter.events).toEqual([]);
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.confirmReveal(true, SPOKEN);
    expect(reporter.events.at(-1)).toEqual({ type: 'confirm', correct: true });
  });

  it('begin while a show is running does not restart it', async () => {
    await s.begin(SPOKEN);
    const text = await s.begin(SPOKEN);
    expect(facts(text)).toEqual({ status: 'already_running', step: 1 });
    expect(stage.events).toHaveLength(1);
  });

  it('a fresh attempt after a fail starts a new show and reveals the right card', async () => {
    await s.begin(SPOKEN);
    const text = await playIncoherent(s, stage);
    expect(facts(text)).toEqual({ status: 'cards_inconsistent', freshAttemptOffered: true, showOver: false });
    expect(stage.events.at(-1)).toEqual({ type: 'fail' });
    expect(reporter.events.at(-1)).toEqual({ type: 'fail' });
    expect(facts(await s.begin(SPOKEN))).toMatchObject({ status: 'cards_on_table', step: 1 });
    const card = cardCode(DECK[20]!);
    const reveal = await playHonest(s, stage, card);
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
    expect(facts(reveal)).toEqual({ status: 'reveal', card: cardName(DECK[20]!) });
  });

  it('a third begin is refused after a second fail', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    const published = stage.events.length;
    expect(facts(await s.begin(SPOKEN))).toEqual(OVER);
    expect(stage.events).toHaveLength(published);
  });

  it('begin after a reveal is refused', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    expect(facts(await s.begin(SPOKEN))).toEqual(OVER);
  });

  it('two recordAnswer calls fired together are two answers to steps 1 then 2', async () => {
    await s.begin(SPOKEN);
    const a = s.recordAnswer(true, SPOKEN);
    const b = s.recordAnswer(false, SPOKEN);
    await Promise.all([a, b]);
    const answers = reporter.events.filter((e) => e.type === 'answer');
    expect(answers.map((e) => e.step)).toEqual([1, 2]);
    expect(stage.events.at(-1)).toMatchObject({ type: 'spread', step: 3 });
  });

  it('confirmReveal fired right after the last answer reports confirm after the reveal', async () => {
    await s.begin(SPOKEN);
    const card = cardCode(DECK[3]!);
    for (let i = 0; i < 6; i++) {
      const last = stage.events.at(-1);
      if (last?.type !== 'spread') throw new Error('expected spread');
      await s.recordAnswer(last.cards.includes(card), SPOKEN);
    }
    const last = stage.events.at(-1);
    if (last?.type !== 'spread') throw new Error('expected spread');
    const a = s.recordAnswer(last.cards.includes(card), SPOKEN);
    const b = s.confirmReveal(true, SPOKEN);
    await Promise.all([a, b]);
    expect(reporter.events.slice(-2).map((e) => e.type)).toEqual(['reveal', 'confirm']);
  });

  it('confirmReveal reports at most once', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.confirmReveal(true, SPOKEN);
    expect(facts(await s.confirmReveal(true, SPOKEN))).toEqual({ status: 'already_confirmed' });
    expect(reporter.events.filter((e) => e.type === 'confirm')).toHaveLength(1);
  });

  it('the card goes on screen only once the magician has finished naming it', async () => {
    const card = cardCode(DECK[5]!);
    const naming = speech();
    const text = await s.recordAnswer(await upToReveal(card), naming.promise);
    expect(facts(text)).toEqual({ status: 'reveal', card: cardName(DECK[5]!) });
    expect(reporter.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
    await settle();
    expect(stage.events.at(-1)?.type).toBe('heard');
    naming.end();
    await settle();
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
  });

  it('a naming speech that never ends still lets the card flip after the longest wait', async () => {
    const card = cardCode(DECK[5]!);
    await s.recordAnswer(await upToReveal(card), new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(SPEECH_MAX_MS - 1);
    expect(stage.events.at(-1)?.type).toBe('heard');
    await vi.advanceTimersByTimeAsync(1);
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
  });

  it('a confirmed card ends the show: the card stays on screen and the magician leaves after the goodbye', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    const goodbye = speech();
    const text = await s.confirmReveal(true, goodbye.promise);
    expect(facts(text)).toEqual({ status: 'card_confirmed', showOver: true });
    await settle();
    expect(host.left).toEqual([]);
    goodbye.end();
    await settle();
    expect(host.left).toHaveLength(1);
    expect(stage.events.at(-1)?.type).toBe('reveal');
    expect(stage.events.some((e) => e.type === 'bow')).toBe(false);
  });

  it('a second fail bows out and leaves after the goodbye, with no abandon', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    await s.begin(SPOKEN);
    const goodbye = speech();
    const text = await playIncoherent(s, stage, goodbye.promise);
    expect(facts(text)).toEqual({ status: 'cards_inconsistent', freshAttemptOffered: false, showOver: true });
    expect(stage.events.at(-1)).toEqual({ type: 'fail' });
    await settle();
    expect(host.left).toEqual([]);
    goodbye.end();
    await settle();
    expect(host.left).toHaveLength(1);
    expect(reporter.events.some((e) => e.type === 'abandon')).toBe(false);
  });

  it('declining the fresh attempt bows out and leaves, and is not reported as abandoned', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    const goodbye = speech();
    const text = await s.stop(goodbye.promise);
    expect(facts(text)).toEqual({ status: 'stopped', showOver: true });
    await settle();
    expect(stage.events.at(-1)?.type === 'fail' || stage.events.at(-1)?.type === 'bow').toBe(true);
    goodbye.end();
    await settle();
    expect(host.left).toHaveLength(1);
    expect(reporter.events.some((e) => e.type === 'abandon')).toBe(false);
  });

  it('a visitor who wants to stop mid show gets a goodbye, a bow, and the show is abandoned', async () => {
    await s.begin(SPOKEN);
    await s.recordAnswer(true, SPOKEN);
    const goodbye = speech();
    const text = await s.stop(goodbye.promise);
    expect(facts(text)).toEqual({ status: 'stopped', showOver: true });
    await settle();
    expect(reporter.events.at(-1)).toEqual({ type: 'abandon' });
    expect(stage.events.at(-1)).toEqual({ type: 'bow' });
    expect(host.left).toEqual([]);
    goodbye.end();
    await settle();
    expect(host.left).toHaveLength(1);
  });

  it('a goodbye that never ends still lets the magician leave after the longest wait', async () => {
    await s.begin(SPOKEN);
    await s.stop(new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(SPEECH_MAX_MS - 1);
    expect(host.left).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(host.left).toHaveLength(1);
  });

  it('a wrong card fails that attempt, bows, and offers the one fresh attempt', async () => {
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    const text = await s.confirmReveal(false, SPOKEN);
    expect(facts(text)).toEqual({ status: 'wrong_card', freshAttemptOffered: true, showOver: false });
    expect(reporter.events.at(-1)).toEqual({ type: 'confirm', correct: false });
    expect(stage.events.at(-1)).toEqual({ type: 'fail' });
    await settle();
    expect(host.left).toEqual([]);
    expect(facts(await s.begin(SPOKEN))).toMatchObject({ status: 'cards_on_table', step: 1 });
    const card = cardCode(DECK[30]!);
    expect(facts(await playHonest(s, stage, card))).toEqual({ status: 'reveal', card: cardName(DECK[30]!) });
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
  });

  it('a wrong card on the fresh attempt bows out and leaves, and a third attempt is refused', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    await s.begin(SPOKEN);
    await playHonest(s, stage, cardCode(DECK[3]!));
    const text = await s.confirmReveal(false, SPOKEN);
    expect(facts(text)).toEqual({ status: 'wrong_card', freshAttemptOffered: false, showOver: true });
    expect(stage.events.at(-1)).toEqual({ type: 'fail' });
    await settle();
    expect(host.left).toHaveLength(1);
    expect(facts(await s.begin(SPOKEN))).toEqual(OVER);
  });

  it('every tool says the show is over once it has ended', async () => {
    await s.begin(SPOKEN);
    await s.stop(SPOKEN);
    await settle();
    const published = stage.events.length;
    for (const text of [await s.begin(SPOKEN), await s.recordAnswer(true, SPOKEN), await s.repeatSpread(), await s.stop(SPOKEN)]) {
      expect(facts(text)).toEqual(OVER);
    }
    expect(stage.events).toHaveLength(published);
    expect(host.left).toHaveLength(1);
  });

  it('a visitor who leaves during the greeting is reported as abandoned', async () => {
    await s.abandon();
    expect(reporter.events).toEqual([{ type: 'abandon' }]);
  });

  it('a visitor who leaves after a fail is not reported as abandoned: the show already failed', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    await s.abandon();
    expect(reporter.events.some((e) => e.type === 'abandon')).toBe(false);
  });

  it('a visitor who leaves during the fresh attempt is reported as abandoned', async () => {
    await s.begin(SPOKEN);
    await playIncoherent(s, stage);
    await s.begin(SPOKEN);
    await s.abandon();
    expect(reporter.events.at(-1)).toEqual({ type: 'abandon' });
  });

  describe('what the tools tell the model', () => {
    const NAMES = new Set(DECK.map(cardName));
    /** True for a status word or a card name: data, never a line the model could read out. */
    const isFact = (value: unknown): boolean =>
      typeof value !== 'string' || /^[a-z_]+$/.test(value) || NAMES.has(value);
    /** Fresh lines to riff on, kept apart from the facts. */
    const IDEAS = new Set(['react', 'present', 'visitorSaid']);

    it('every tool result is plain facts, never a ready to read sentence', async () => {
      const results: string[] = [];
      const keep = async (p: Promise<string>) => {
        results.push(await p);
      };
      // Every answer a tool can give: spreads, refusals, a fail, a fresh attempt, a wrong card,
      // a reveal, a confirm, a stop and a show that is over.
      await keep(s.confirmReveal(true, SPOKEN));
      await keep(s.recordAnswer(true, SPOKEN));
      await keep(s.begin(SPOKEN));
      await keep(s.begin(SPOKEN));
      await keep(s.repeatSpread());
      while (stage.events.at(-1)?.type === 'spread') await keep(s.recordAnswer(true, SPOKEN));
      await keep(s.begin(SPOKEN));
      const card = cardCode(DECK[7]!);
      while (stage.events.at(-1)?.type === 'spread') {
        const last = stage.events.at(-1);
        await keep(s.recordAnswer(last?.type === 'spread' && last.cards.includes(card), SPOKEN));
      }
      await keep(s.confirmReveal(false, SPOKEN));
      await keep(s.confirmReveal(true, SPOKEN));
      await keep(s.begin(SPOKEN));
      await keep(s.stop(SPOKEN));
      expect(results.length).toBeGreaterThan(15);
      for (const text of results) {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        expect(typeof parsed.status).toBe('string');
        for (const [key, value] of Object.entries(parsed)) {
          if (!IDEAS.has(key)) expect(isFact(value), `${text} reads like a line`).toBe(true);
        }
        expect(text).not.toMatch(/\b(Ask|Say|Thank|Reveal|Bow|Take|Carry)\b/);
      }
    });

    it('a spread result says which spread is up and how many follow, in the main run and in recovery', async () => {
      await s.begin(SPOKEN);
      const seen: unknown[] = [];
      for (let i = 0; i < 6; i++) seen.push(facts(await s.recordAnswer(true, SPOKEN)));
      expect(seen.at(-1)).toMatchObject({ status: 'cards_on_table', step: 7, looksLeft: 0, recovering: false, heard: 'yes' });
      // Yes to all seven spreads breaks the parity, so recovery spreads follow.
      expect(facts(await s.recordAnswer(true, SPOKEN))).toMatchObject({
        status: 'cards_on_table',
        step: 8,
        looksLeft: 3,
        recovering: true,
      });
    });

    it('repeating the spread says the same spread is up again', async () => {
      await s.begin(SPOKEN);
      expect(facts(await s.repeatSpread())).toEqual({
        status: 'cards_on_table',
        step: 1,
        looksLeft: 6,
        recovering: false,
        repeated: true,
      });
    });
  });

  describe('time limits', () => {
    it('a show that runs too long ends with a goodbye, a bow and an abandon', async () => {
      s.open();
      await s.begin(SPOKEN);
      for (let t = 0; t < MAX_SHOW_MS; t += SILENCE_MS - 1000) {
        s.heard();
        await vi.advanceTimersByTimeAsync(Math.min(SILENCE_MS - 1000, MAX_SHOW_MS - 1 - t));
      }
      expect(host.left).toEqual([]);
      const before = host.said.length;
      await vi.advanceTimersByTimeAsync(1);
      expect(host.said.length).toBe(before + 1);
      expect(host.said.at(-1)).toContain('goodbye');
      expect(reporter.events.at(-1)).toEqual({ type: 'abandon' });
      expect(stage.events.at(-1)).toEqual({ type: 'bow' });
      expect(host.left).toEqual([]);
      host.speeches.at(-1)!.end();
      await settle();
      expect(host.left).toHaveLength(1);
    });

    it('silence makes the magician ask once, and more silence ends the show as abandoned', async () => {
      s.open();
      await vi.advanceTimersByTimeAsync(SILENCE_MS - 1);
      expect(host.said).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(host.said).toHaveLength(1);
      expect(host.said[0]).toContain('still there');
      host.speeches[0]!.end();
      await vi.advanceTimersByTimeAsync(SILENCE_AFTER_ASKING_MS - 1);
      expect(host.said).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(host.said).toHaveLength(2);
      expect(host.said[1]).toContain('goodbye');
      expect(reporter.events).toEqual([{ type: 'abandon' }]);
      expect(stage.events.at(-1)).toEqual({ type: 'bow' });
      host.speeches[1]!.end();
      await settle();
      expect(host.left).toHaveLength(1);
    });

    it('the visitor speaking resets the silence, also after the magician asked', async () => {
      s.open();
      await vi.advanceTimersByTimeAsync(SILENCE_MS - 1000);
      s.heard();
      await vi.advanceTimersByTimeAsync(SILENCE_MS - 1000);
      expect(host.said).toEqual([]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(host.said).toHaveLength(1);
      s.heard();
      await vi.advanceTimersByTimeAsync(SILENCE_AFTER_ASKING_MS);
      expect(host.said).toHaveLength(1);
      expect(host.left).toEqual([]);
    });

    it('no timer outlives the show', async () => {
      s.open();
      await s.begin(SPOKEN);
      await s.stop(SPOKEN);
      await settle();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(MAX_SHOW_MS);
      expect(host.said).toEqual([]);
      expect(host.left).toHaveLength(1);
    });

    it('a visitor who leaves stops every timer', async () => {
      s.open();
      await s.abandon();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('answers come from what the visitor said', () => {
  let words: VisitorWords;
  let heard: TrickSession;
  beforeEach(async () => {
    words = new VisitorWords();
    heard = new TrickSession(meta, stage, reporter, host, log, words);
    await heard.begin(SPOKEN);
  });

  it('records a clear yes or no the visitor said about the cards on the table', async () => {
    words.started();
    words.said('Yes.');
    expect(facts(await heard.recordAnswer(true, SPOKEN, 1))).toMatchObject({ status: 'cards_on_table', step: 2 });
    words.started();
    words.said('Nope.');
    expect(facts(await heard.recordAnswer(false, SPOKEN, 2))).toMatchObject({ status: 'cards_on_table', step: 3 });
  });

  it.each(['好', 'Ja saicīt.', 'jas.', 'Não.', 'Chak', 'I am from Spain.'])('records nothing on %j', async (text) => {
    words.started();
    words.said(text);
    expect(facts(await heard.recordAnswer(false, SPOKEN, 1))).toEqual({
      status: 'answer_not_recorded',
      reason: 'no_clear_yes_or_no',
      stepOnTable: 1,
      visitorSaid: text,
    });
    expect(reporter.events.filter((e) => e.type === 'answer')).toEqual([]);
    expect(stage.events.filter((e) => e.type === 'heard')).toEqual([]);
  });

  it('records nothing when the answer is not what the visitor said', async () => {
    words.started();
    words.said('No.');
    expect(facts(await heard.recordAnswer(true, SPOKEN, 1))).toMatchObject({
      status: 'answer_not_recorded',
      reason: 'not_what_they_said',
    });
  });

  it('records nothing when the visitor has said nothing since these cards went on the table', async () => {
    words.started();
    words.said('Yes.');
    await heard.recordAnswer(true, SPOKEN, 1);
    expect(facts(await heard.recordAnswer(true, SPOKEN, 2))).toEqual({
      status: 'answer_not_recorded',
      reason: 'no_clear_yes_or_no',
      stepOnTable: 2,
    });
  });

  it('waits for the transcript of an answer that lands just after the tool call', async () => {
    words.started();
    const result = heard.recordAnswer(true, SPOKEN, 1);
    await vi.advanceTimersByTimeAsync(181);
    words.said('Yes?');
    expect(facts(await result)).toMatchObject({ status: 'cards_on_table', step: 2 });
  });

  it('judges a garbled answer by the latest words, even after an earlier clear one', async () => {
    words.started();
    words.said('Yes.');
    words.started();
    words.said('Ja saicīt.');
    expect(facts(await heard.recordAnswer(true, SPOKEN, 1))).toMatchObject({ status: 'answer_not_recorded' });
  });
});

describe('fresh lines to riff on', () => {
  it('reacts to every answer and presents every new lot of cards, never the same line twice in a row', async () => {
    const results = [facts(await s.begin(SPOKEN)) as Record<string, string>];
    for (let i = 0; i < 6; i++) results.push(facts(await s.recordAnswer(i % 2 === 0, SPOKEN)) as Record<string, string>);
    expect(results[0]?.react).toBeUndefined();
    for (let i = 1; i < results.length; i++) {
      const [before, now] = [results[i - 1], results[i]];
      expect(now?.heard).toBe((i - 1) % 2 === 0 ? 'yes' : 'no');
      expect(now?.react).toBeTruthy();
      expect(now?.present).not.toBe(before?.present);
      if (i > 1) expect(now?.react).not.toBe(before?.react);
    }
    const presents = results.map((r) => r.present);
    expect(new Set(presents).size).toBe(presents.length);
  });

  it('the same answer over and over still gets a new reaction every time', async () => {
    await s.begin(SPOKEN);
    const reacts: string[] = [];
    for (let i = 0; i < 6; i++) reacts.push((facts(await s.recordAnswer(true, SPOKEN)) as Record<string, string>).react ?? '');
    expect(new Set(reacts).size).toBe(reacts.length);
  });

  it('a repeat of the same cards carries no new lines', async () => {
    await s.begin(SPOKEN);
    const repeat = facts(await s.repeatSpread()) as Record<string, unknown>;
    expect(repeat.react).toBeUndefined();
    expect(repeat.present).toBeUndefined();
  });
});

