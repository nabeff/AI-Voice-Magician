import { initializeLogger, voice } from '@livekit/agents';
import { beforeAll, describe, expect, it } from 'vitest';
import { replyPlayed } from '../src/reply';

// A real SpeechHandle from the agents package, which logs through its own logger.
beforeAll(() => initializeLogger({ pretty: false, level: 'silent' }));

const settled = async (p: Promise<void>) => {
  let done = false;
  void p.then(() => {
    done = true;
  });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return done;
};

describe('replyPlayed', () => {
  it('waits for the speech handle to finish, not for the tool call', async () => {
    const speech = voice.SpeechHandle.create();
    const played = replyPlayed(speech);
    expect(await settled(played)).toBe(false);
    speech._markDone();
    expect(await settled(played)).toBe(true);
  });

  it('resolves for a speech that has already finished', async () => {
    const speech = voice.SpeechHandle.create();
    speech._markDone();
    expect(await settled(replyPlayed(speech))).toBe(true);
  });
});
