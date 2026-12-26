import { describe, expect, it } from 'vitest';
import { REALTIME_OPTIONS } from '../src/realtime';

describe('the realtime model options', () => {
  it('transcribes the visitor in English only', () => {
    expect(REALTIME_OPTIONS.inputAudioTranscription.language).toBe('en');
    expect(REALTIME_OPTIONS.inputAudioTranscription.model).toMatch(/transcribe/);
  });

  it('answers in text, takes turns eagerly and lets the visitor cut in', () => {
    expect(REALTIME_OPTIONS.modalities).toEqual(['text']);
    expect(REALTIME_OPTIONS.turnDetection).toMatchObject({ type: 'semantic_vad', eagerness: 'high', interrupt_response: true });
  });
});
