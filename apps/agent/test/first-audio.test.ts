import { EventEmitter } from 'node:events';
import type { voice } from '@livekit/agents';
import { describe, expect, it } from 'vitest';
import { measureFirstAudio } from '../src/first-audio';

const STATE = 'agent_state_changed';

describe('measureFirstAudio', () => {
  it('reports the time from the job start to the first time the magician speaks, once', () => {
    const session = new EventEmitter();
    let now = 1000;
    const seen: number[] = [];
    measureFirstAudio(session as unknown as voice.AgentSession, 400, (ms) => seen.push(ms), () => now);
    session.emit(STATE, { newState: 'listening' });
    expect(seen).toEqual([]);
    now = 1600;
    session.emit(STATE, { newState: 'speaking' });
    now = 9000;
    session.emit(STATE, { newState: 'speaking' });
    expect(seen).toEqual([1200]);
    expect(session.listenerCount(STATE)).toBe(0);
  });
});
