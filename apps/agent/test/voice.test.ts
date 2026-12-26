import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE_ID, FAST_MODEL, VOICE_MODEL, performsTags, voiceEnv, voiceOptions } from '../src/voice';

const env = { ELEVEN_API_KEY: 'eleven-key' };

describe('voiceOptions', () => {
  it('speaks through the expressive streaming v3 conversational model with the key it was given', () => {
    const opts = voiceOptions(env);
    expect(VOICE_MODEL).toBe('eleven_v3_conversational');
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

  it('gives v3 the settings it reads: natural stability and the voice likeness', () => {
    expect(voiceOptions(env).voiceSettings).toEqual({ stability: 0.5, similarity_boost: 0.8 });
  });

  it('keeps the lively flash settings for the fast model behind it', () => {
    const settings = voiceOptions(env, FAST_MODEL).voiceSettings;
    expect(FAST_MODEL).toBe('eleven_flash_v2_5');
    expect(settings?.stability).toBe(0.3);
    expect(settings?.style).toBe(0.55);
    expect(settings?.use_speaker_boost).toBe(true);
  });

  it('can try another ElevenLabs model from the environment', () => {
    expect(voiceOptions({ ...env, ELEVEN_MODEL: ' eleven_flash_v2_5 ' }).model).toBe('eleven_flash_v2_5');
    expect(voiceOptions({ ...env, ELEVEN_MODEL: '' }).model).toBe(VOICE_MODEL);
    expect(voiceEnv({ ELEVEN_API_KEY: 'k', OPENAI_API_KEY: 'o', ELEVEN_MODEL: 'eleven_v4_turbo' }).ELEVEN_MODEL).toBe('eleven_v4_turbo');
  });
});

describe('performsTags', () => {
  it('is true only for the ElevenLabs models that perform audio tags', () => {
    expect(performsTags('eleven_v3_conversational')).toBe(true);
    expect(performsTags('eleven_v3')).toBe(true);
    expect(performsTags('eleven_v4_turbo')).toBe(true);
    expect(performsTags('eleven_flash_v2_5')).toBe(false);
    expect(performsTags('gpt-4o-mini-tts')).toBe(false);
  });
});

describe('voiceEnv', () => {
  it('carries the optional voice id from the environment, not only the required keys', () => {
    const picked = voiceEnv({ ELEVEN_API_KEY: 'k', OPENAI_API_KEY: 'o', ELEVEN_VOICE_ID: 'roman', OTHER: 'x' });
    expect(picked).toEqual({ ELEVEN_API_KEY: 'k', OPENAI_API_KEY: 'o', ELEVEN_VOICE_ID: 'roman' });
    expect(voiceOptions(picked).voiceId).toBe('roman');
  });
});
