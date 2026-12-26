import { tts } from '@livekit/agents';
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as openai from '@livekit/agents-plugin-openai';

/**
 * Brian, an ElevenLabs premade (Default) voice: a deep, warm, resonant American man.
 * ElevenLabs retires its Default voices on 31 December 2026 and only offers them to accounts
 * made before March 2026. Its successor is Sawyer (8dEUmyPMdDdK91vboYih), a Voice Library voice
 * that needs a paid plan for API use. Set ELEVEN_VOICE_ID to any voice your account can use.
 */
export const DEFAULT_VOICE_ID = 'nPczCjzI2devNBz1zQrb';

/**
 * ElevenLabs v3 conversational: the expressive model, built for live conversation. It laughs,
 * whispers and changes tone, performs audio tags such as [laughs], and streams over the
 * text-to-dialogue websocket the LiveKit plugin uses for v3 (about 165 ms to first audio).
 */
export const VOICE_MODEL = 'eleven_v3_conversational';

/** ElevenLabs' lowest latency model (about 75 ms), the same voice behind v3 if v3 refuses. */
export const FAST_MODEL = 'eleven_flash_v2_5';

/** Whether a voice model performs audio tags such as [laughs], rather than reading them out. */
export function performsTags(model: string): boolean {
  return model.startsWith('eleven_v3') || model.startsWith('eleven_v4');
}

export interface VoiceEnv {
  ELEVEN_API_KEY: string;
  ELEVEN_VOICE_ID?: string;
  /** Optional: another ElevenLabs model to try, such as eleven_flash_v2_5. */
  ELEVEN_MODEL?: string;
}

type MagicianVoiceEnv = VoiceEnv & { OPENAI_API_KEY: string };

/**
 * The variables the voice reads, optional ones included. The required ones are checked at
 * startup; ELEVEN_VOICE_ID and ELEVEN_MODEL are optional, so they are picked up here.
 */
export function voiceEnv(source: Record<string, string | undefined>): MagicianVoiceEnv {
  const env: MagicianVoiceEnv = { ELEVEN_API_KEY: source.ELEVEN_API_KEY ?? '', OPENAI_API_KEY: source.OPENAI_API_KEY ?? '' };
  if (source.ELEVEN_VOICE_ID !== undefined) env.ELEVEN_VOICE_ID = source.ELEVEN_VOICE_ID;
  if (source.ELEVEN_MODEL !== undefined) env.ELEVEN_MODEL = source.ELEVEN_MODEL;
  return env;
}

/** The ElevenLabs settings for the magician's voice, on the configured model or on `model`. */
export function voiceOptions(env: VoiceEnv, model = env.ELEVEN_MODEL?.trim() || VOICE_MODEL): elevenlabs.TTSOptions {
  return {
    apiKey: env.ELEVEN_API_KEY,
    voiceId: env.ELEVEN_VOICE_ID?.trim() || DEFAULT_VOICE_ID,
    model,
    voiceSettings: performsTags(model)
      ? // v3 reads only stability and likeness. 0.5 is its Natural setting: expressive and
        // responsive to tags, without the drift of Creative (0).
        { stability: 0.5, similarity_boost: 0.8 }
      : // Tuned for a lively showman rather than a reader: low stability lets the delivery rise
        // and fall, plenty of style adds the voice's own character, speaker boost keeps it close.
        { stability: 0.3, similarity_boost: 0.8, style: 0.55, use_speaker_boost: true, speed: 1.05 },
  };
}

/**
 * The magician's voice: ElevenLabs on the expressive model, the same voice on the fast model if
 * that refuses, and an OpenAI voice last, only if ElevenLabs refuses altogether (a key without
 * access to the voice, or an outage), so the show is never silent. warm() opens the ElevenLabs
 * connection ahead of the first line. performsTags() says whether the voice that speaks next
 * performs audio tags, so they are stripped for any other.
 */
export function magicianVoice(env: MagicianVoiceEnv): { voice: tts.TTS; warm(): Promise<void>; performsTags(): boolean } {
  const primary = voiceOptions(env);
  const eleven = new elevenlabs.TTS(primary);
  const fast = primary.model === FAST_MODEL ? [] : [new elevenlabs.TTS(voiceOptions(env, FAST_MODEL))];
  const backup = new openai.TTS({
    apiKey: env.OPENAI_API_KEY,
    model: 'gpt-4o-mini-tts',
    voice: 'ash',
    instructions: 'A warm, playful stage magician talking to one person. Unhurried, with a smile in the voice.',
  });
  // The adapter logs "TTS failed, switching to next instance" when the backup takes over.
  const voice = new tts.FallbackAdapter({ ttsInstances: [eleven, ...fast, backup], maxRetryPerTTS: 1 });
  return {
    voice,
    warm: async () => {
      await eleven.currentConnection();
    },
    performsTags: () => performsTags(voice.model),
  };
}
