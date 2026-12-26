import { describe, expect, it } from 'vitest';
import {
  AGENT_NAME,
  AgentEvent,
  CreateShowResponse,
  DispatchMetadata,
  STAGE_TOPIC,
  StageEvent,
  Stats,
} from '../src/index';

describe('constants', () => {
  it('exposes topic and agent name', () => {
    expect(STAGE_TOPIC).toBe('stage');
    expect(AGENT_NAME).toBe('magician');
  });
});

describe('StageEvent', () => {
  it('parses every variant', () => {
    const ok = [
      { type: 'spread', step: 1, kind: 'main', cards: ['AS', '2H'] },
      { type: 'reveal', card: 'AS', corrected: false },
      { type: 'fail' },
      { type: 'bow' },
      { type: 'heard', step: 3, inSpread: true },
    ];
    for (const e of ok) expect(StageEvent.parse(e)).toEqual(e);
  });
  it('rejects unknown type, string step, missing card, bad kind, zero step, empty card', () => {
    expect(StageEvent.safeParse({ type: 'nope' }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'listening' }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'spread', step: '1', kind: 'main', cards: [] }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'reveal', corrected: false }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'spread', step: 1, kind: 'x', cards: [] }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'spread', step: 0, kind: 'main', cards: [] }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'reveal', card: '', corrected: false }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'heard', step: 3 }).success).toBe(false);
    expect(StageEvent.safeParse({ type: 'heard', step: 0, inSpread: false }).success).toBe(false);
  });
});

describe('AgentEvent', () => {
  it('parses every variant', () => {
    const ok = [
      { type: 'answer', step: 2, kind: 'parity', inSpread: true },
      { type: 'reveal', card: 'KD', corrected: true },
      { type: 'fail' },
      { type: 'confirm', correct: true },
      { type: 'abandon' },
    ];
    for (const e of ok) expect(AgentEvent.parse(e)).toEqual(e);
  });
  it('rejects bad input', () => {
    expect(AgentEvent.safeParse({ type: 'bow' }).success).toBe(false);
    expect(AgentEvent.safeParse({ type: 'answer', step: '2', kind: 'main', inSpread: true }).success).toBe(false);
    expect(AgentEvent.safeParse({ type: 'reveal', corrected: true }).success).toBe(false);
    expect(AgentEvent.safeParse({ type: 'confirm' }).success).toBe(false);
  });
});

describe('CreateShowResponse', () => {
  it('parses and rejects', () => {
    const v = { showId: 's', roomName: 'r', token: 't', livekitUrl: 'ws://x' };
    expect(CreateShowResponse.parse(v)).toEqual(v);
    expect(CreateShowResponse.safeParse({ showId: 's' }).success).toBe(false);
  });
});

describe('DispatchMetadata', () => {
  it('parses and rejects', () => {
    expect(DispatchMetadata.parse({ showId: 's', seed: 42 })).toEqual({ showId: 's', seed: 42 });
    expect(DispatchMetadata.safeParse({ showId: 's', seed: '42' }).success).toBe(false);
  });
});

describe('Stats', () => {
  it('parses and rejects', () => {
    const v = { performed: 3, revealed: 2, confirmed: 1, successRate: 0.5 };
    expect(Stats.parse(v)).toEqual(v);
    expect(Stats.safeParse({ ...v, successRate: 1.5 }).success).toBe(false);
    expect(Stats.safeParse({ ...v, performed: '3' }).success).toBe(false);
  });
});
