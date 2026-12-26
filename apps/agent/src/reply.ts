import type { voice } from '@livekit/agents';

/**
 * Resolves once the magician has finished speaking the reply to a tool call. With the OpenAI
 * realtime model the reply plays on the same speech handle as the call that asked for it
 * (the model does not generate tool replies on its own), so that handle is done only after
 * the reply has played out, or was cut short by the visitor. A done callback, not
 * waitForPlayout(), because waiting on its own handle from inside the tool is refused as a
 * circular wait.
 */
export function replyPlayed(speech: Pick<voice.SpeechHandle, 'addDoneCallback'>): Promise<void> {
  return new Promise((resolve) => speech.addDoneCallback(() => resolve()));
}
