import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE_ID, VOICE_MODEL, voiceOptions } from '../src/voice';

const env = { ELEVEN_API_KEY: 'eleven-key' };

describe('voiceOptions', () => {
  it('speaks through the low latency flash model with the key it was given', () => {
    const opts = voiceOptions(env);
    expect(VOICE_MODEL).toBe('eleven_flash_v2_5');
    expect(opts.model).toBe(VOICE_MODEL);
    expect(opts.apiKey).toBe('eleven-key');
  });

  it('uses the default magician voice when no voice id is set', () => {
    expect(voiceOptions(env).voiceId).toBe(DEFAULT_VOICE_ID);
    expect(voiceOptions({ ...env, ELEVEN_VOICE_ID: '   ' }).voiceId).toBe(DEFAULT_VOICE_ID);
  });

  it('uses the voice id from the environment when one is set', () => {
    expect(voiceOptions({ ...env, ELEVEN_VOICE_ID: ' abc123 ' }).voiceId).toBe('abc123');
  });
});
