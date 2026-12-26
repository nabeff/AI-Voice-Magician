/** Every time limit of a show, in one place. All values are in milliseconds. */

/** How long the magician waits for the visitor to join before leaving. */
export const VISITOR_WAIT_MS = 90_000;

/** Hard cap on one show, counted from the greeting. A clean show takes about 90 seconds. */
export const MAX_SHOW_MS = 6 * 60_000;

/** With no word from the visitor for this long, the magician asks once whether they are still there. */
export const SILENCE_MS = 45_000;

/** After that question, this much more silence ends the show as abandoned. */
export const SILENCE_AFTER_ASKING_MS = 30_000;

/**
 * The longest the show waits for one speech to finish playing: the line that names the card
 * before it flips, or the goodbye before the magician leaves. Past it the show moves on anyway,
 * so a speech that never ends cannot hold the card back or keep the room open.
 */
export const SPEECH_MAX_MS = 20_000;

/**
 * How long an answer waits for the transcript of words the visitor is still saying. The model
 * often calls its tool a moment before the transcript of the same words arrives.
 */
export const TRANSCRIPT_WAIT_MS = 1_500;
