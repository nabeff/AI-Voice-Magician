/**
 * How the realtime model hears the visitor and takes turns. It answers in text, which the
 * magician's voice speaks.
 */
export const REALTIME_OPTIONS = {
  modalities: ['text'] as ('text' | 'audio')[],
  // The visitor is transcribed in English only. Without a language the transcriber guessed one
  // per utterance, and "yes" came back as Latvian, Chinese or Portuguese.
  inputAudioTranscription: {
    model: 'gpt-4o-transcribe',
    language: 'en',
    prompt: 'A magician performs a card trick. The visitor mostly answers yes or no.',
  },
  // The visitor's turn ends as soon as they sound done, and speaking over the magician stops him.
  turnDetection: {
    type: 'semantic_vad' as const,
    eagerness: 'high' as const,
    create_response: true,
    interrupt_response: true,
  },
};
