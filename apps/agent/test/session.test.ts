import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentEvent, StageEvent } from '@magician/contracts';
import { DECK, cardCode, cardName } from '@magician/trick';
import { TrickSession } from '../src/session';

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

let stage: FakeStage;
let reporter: FakeReporter;
let logs: string[];
let s: TrickSession;
const log = (msg: string) => logs.push(msg);

beforeEach(() => {
  stage = new FakeStage();
  reporter = new FakeReporter();
  logs = [];
  s = new TrickSession(meta, stage, reporter, log);
});

/** Answer honestly for a chosen card until the show stops asking. */
async function playHonest(session: TrickSession, st: FakeStage, card: string): Promise<string> {
  let text = '';
  for (let i = 0; i < 20; i++) {
    const last = st.events.at(-1);
    if (last?.type !== 'spread') return text;
    text = await session.recordAnswer(last.cards.includes(card));
  }
  return text;
}

/** Say yes to every spread, which the engine cannot reconcile. */
async function playIncoherent(session: TrickSession, st: FakeStage): Promise<string> {
  let text = '';
  while (st.events.at(-1)?.type === 'spread') text = await session.recordAnswer(true);
  return text;
}

describe('TrickSession', () => {
  it('begin publishes the first spread and reports nothing yet', async () => {
    const text = await s.begin();
    expect(stage.events[0]).toMatchObject({ type: 'spread', step: 1, kind: 'main' });
    expect(text).toContain('Spread 1 is on screen');
    expect(reporter.events).toEqual([]);
  });

  it('a full honest show reveals the right card, publishes it and reports every answer', async () => {
    await s.begin();
    const text = await playHonest(s, stage, cardCode(DECK[10]!));
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card: cardCode(DECK[10]!), corrected: false });
    expect(reporter.events.filter((e) => e.type === 'answer')).toHaveLength(7);
    expect(reporter.events.at(-1)).toEqual({ type: 'reveal', card: cardCode(DECK[10]!), corrected: false });
    expect(text).toContain(cardName(DECK[10]!));
  });

  it('repeatSpread republishes the same spread without moving the engine', async () => {
    await s.begin();
    await s.recordAnswer(true);
    const before = stage.events.at(-1);
    await s.repeatSpread();
    expect(stage.events.at(-1)).toEqual(before);
    expect(reporter.events).toHaveLength(1);
  });

  it('a reporter that rejects never breaks the show', async () => {
    const s2 = new TrickSession(meta, stage, { report: () => Promise.reject(new Error('down')) }, log);
    await s2.begin();
    await expect(s2.recordAnswer(true)).resolves.toContain('Spread 2');
    expect(logs.length).toBeGreaterThan(0);
  });

  it('a stage that rejects is logged and the instruction text is still returned', async () => {
    const s2 = new TrickSession(meta, { publish: () => Promise.reject(new Error('down')) }, reporter, log);
    await expect(s2.begin()).resolves.toContain('Spread 1');
    expect(logs).toHaveLength(1);
  });

  it('abandon reports once and only while the show is running', async () => {
    await s.begin();
    await s.abandon();
    await s.abandon();
    expect(reporter.events.filter((e) => e.type === 'abandon')).toHaveLength(1);
  });

  it('abandon reports nothing after a reveal', async () => {
    await s.begin();
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.abandon();
    expect(reporter.events.some((e) => e.type === 'abandon')).toBe(false);
  });

  it('recordAnswer after the reveal does not throw and tells the model the show is over', async () => {
    await s.begin();
    await playHonest(s, stage, cardCode(DECK[3]!));
    const count = reporter.events.length;
    await expect(s.recordAnswer(true)).resolves.toContain('over');
    expect(reporter.events).toHaveLength(count);
  });

  it('confirmReveal reports only after a reveal', async () => {
    await s.begin();
    await expect(s.confirmReveal(true)).resolves.toContain('no reveal');
    expect(reporter.events).toEqual([]);
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.confirmReveal(true);
    expect(reporter.events.at(-1)).toEqual({ type: 'confirm', correct: true });
  });

  it('begin while a show is running does not restart it', async () => {
    await s.begin();
    const text = await s.begin();
    expect(text).toContain('already running');
    expect(stage.events).toHaveLength(1);
  });

  it('a fresh attempt after a fail starts a new show and reveals the right card', async () => {
    await s.begin();
    const text = await playIncoherent(s, stage);
    expect(text).toContain('fresh attempt');
    expect(stage.events.at(-1)).toEqual({ type: 'fail' });
    expect(reporter.events.at(-1)).toEqual({ type: 'fail' });
    await expect(s.begin()).resolves.toContain('Spread 1 is on screen');
    const card = cardCode(DECK[20]!);
    const reveal = await playHonest(s, stage, card);
    expect(stage.events.at(-1)).toEqual({ type: 'reveal', card, corrected: false });
    expect(reveal).toContain(cardName(DECK[20]!));
  });

  it('a third begin is refused after a second fail', async () => {
    await s.begin();
    await playIncoherent(s, stage);
    await s.begin();
    await playIncoherent(s, stage);
    const published = stage.events.length;
    await expect(s.begin()).resolves.toContain('over');
    expect(stage.events).toHaveLength(published);
  });

  it('begin after a reveal is refused', async () => {
    await s.begin();
    await playHonest(s, stage, cardCode(DECK[3]!));
    await expect(s.begin()).resolves.toContain('over');
  });

  it('two recordAnswer calls fired together are two answers to steps 1 then 2', async () => {
    await s.begin();
    const a = s.recordAnswer(true);
    const b = s.recordAnswer(false);
    await Promise.all([a, b]);
    const answers = reporter.events.filter((e) => e.type === 'answer');
    expect(answers.map((e) => e.step)).toEqual([1, 2]);
    expect(stage.events.at(-1)).toMatchObject({ type: 'spread', step: 3 });
  });

  it('confirmReveal fired right after the last answer reports confirm after the reveal', async () => {
    await s.begin();
    const card = cardCode(DECK[3]!);
    for (let i = 0; i < 6; i++) {
      const last = stage.events.at(-1);
      if (last?.type !== 'spread') throw new Error('expected spread');
      await s.recordAnswer(last.cards.includes(card));
    }
    const last = stage.events.at(-1);
    if (last?.type !== 'spread') throw new Error('expected spread');
    const a = s.recordAnswer(last.cards.includes(card));
    const b = s.confirmReveal(true);
    await Promise.all([a, b]);
    expect(reporter.events.slice(-2).map((e) => e.type)).toEqual(['reveal', 'confirm']);
  });

  it('confirmReveal reports at most once', async () => {
    await s.begin();
    await playHonest(s, stage, cardCode(DECK[3]!));
    await s.confirmReveal(true);
    await expect(s.confirmReveal(true)).resolves.toContain('already');
    expect(reporter.events.filter((e) => e.type === 'confirm')).toHaveLength(1);
  });
});
