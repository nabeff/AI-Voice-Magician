import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE_ID, VOICE_MODEL, voiceEnv, voiceOptions } from '../src/voice';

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

  it('is tuned to perform: loose stability, some style, speaker boost on', () => {
    const settings = voiceOptions(env).voiceSettings;
    expect(settings?.stability).toBeGreaterThanOrEqual(0.35);
    expect(settings?.stability).toBeLessThanOrEqual(0.45);
    expect(settings?.style).toBeGreaterThan(0);
    expect(settings?.use_speaker_boost).toBe(true);
  });
});

describe('voiceEnv', () => {
  it('carries the optional voice id from the environment, not only the required keys', () => {
    const picked = voiceEnv({ ELEVEN_API_KEY: 'k', OPENAI_API_KEY: 'o', ELEVEN_VOICE_ID: 'roman', OTHER: 'x' });
    expect(picked).toEqual({ ELEVEN_API_KEY: 'k', OPENAI_API_KEY: 'o', ELEVEN_VOICE_ID: 'roman' });
    expect(voiceOptions(picked).voiceId).toBe('roman');
  });
});
