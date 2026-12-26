import { voice } from '@livekit/agents';

const STATE = voice.AgentSessionEventTypes.AgentStateChanged;

/**
 * Reports, once, how long the visitor waited for the magician's first word: the time from the
 * job start to the first time the agent state turns to speaking, which happens on the first
 * audio frame played.
 */
export function measureFirstAudio(
  session: Pick<voice.AgentSession, 'on' | 'off'>,
  startedAt: number,
  report: (ms: number) => void,
  now: () => number = Date.now,
): void {
  const listener = (ev: voice.AgentStateChangedEvent) => {
    if (ev.newState !== 'speaking') return;
    session.off(STATE, listener);
    report(now() - startedAt);
  };
  session.on(STATE, listener);
}
