import { tts } from '@livekit/agents';
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as openai from '@livekit/agents-plugin-openai';

/**
 * Sawyer, an ElevenLabs Infinity voice: a deep, warm male storyteller with a late night stage
 * manner. It is ElevenLabs' own replacement for Brian, one of the Default voices retired at
 * the end of 2026. Set ELEVEN_VOICE_ID to use any other voice your ElevenLabs account can use.
 */
export const DEFAULT_VOICE_ID = '8dEUmyPMdDdK91vboYih';

/** ElevenLabs' lowest latency streaming model. */
export const VOICE_MODEL = 'eleven_flash_v2_5';

export interface VoiceEnv {
  ELEVEN_API_KEY: string;
  ELEVEN_VOICE_ID?: string;
}

/** The ElevenLabs settings for the magician's voice. */
export function voiceOptions(env: VoiceEnv): elevenlabs.TTSOptions {
  return {
    apiKey: env.ELEVEN_API_KEY,
    voiceId: env.ELEVEN_VOICE_ID?.trim() || DEFAULT_VOICE_ID,
    model: VOICE_MODEL,
  };
}

/**
 * The magician's voice: ElevenLabs, with an OpenAI voice behind it only if ElevenLabs refuses
 * (a key without access to the voice, or an outage), so the show is never silent.
 * warm() opens the ElevenLabs connection ahead of the first line.
 */
export function magicianVoice(env: VoiceEnv & { OPENAI_API_KEY: string }): { voice: tts.TTS; warm(): Promise<void> } {
  const eleven = new elevenlabs.TTS(voiceOptions(env));
  const backup = new openai.TTS({
    apiKey: env.OPENAI_API_KEY,
    model: 'gpt-4o-mini-tts',
    voice: 'ash',
    instructions: 'A warm, playful stage magician talking to one person. Unhurried, with a smile in the voice.',
  });
  // The adapter logs "TTS failed, switching to next instance" when the backup takes over.
  const voice = new tts.FallbackAdapter({ ttsInstances: [eleven, backup], maxRetryPerTTS: 1 });
  return {
    voice,
    warm: async () => {
      await eleven.currentConnection();
    },
  };
}
