/**
 * What the visitor actually said, as transcribed. An answer is recorded only when the visitor's
 * own latest words, said while these cards are on the table, hold a clear English yes or no, so
 * the model can never record an answer on noise, on another language or on its own guess.
 */

const UNSURE = /\b(not sure|don'?t know|do not know|no idea|maybe|not certain|can'?t tell|perhaps|wait)\b/;
const YES_WORD = /\b(yes|yeah|yep|yup|yea|correct)\b/;
const YES_PHRASE = /\b(it is|it's there|it's here|i see it|i can see it|that's right|there it is)\b/;
const NO_WORD = /\b(no|nope|nah|negative|not)\b|n't\b/;

/** true for a clear yes, false for a clear no, null for anything else. */
export function answerWord(transcript: string): boolean | null {
  const text = transcript
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Words in another script, or with letters outside plain English, leave nothing behind here.
  if (!text || /[^\x00-\x7f]/.test(transcript.replace(/[‘’“”]/g, ''))) return null;
  if (UNSURE.test(text)) return null;
  const yes = YES_WORD.test(text) || YES_PHRASE.test(text);
  const no = NO_WORD.test(text);
  if (YES_WORD.test(text) && no) return null;
  if (no) return false;
  return yes ? true : null;
}

export interface Heard {
  /** The visitor's latest words while these cards are on the table, if any. */
  text: string | undefined;
  answer: boolean | null;
}

export class VisitorWords {
  /** Utterances that started and have no transcript yet. */
  private pending = 0;
  private last: string | undefined;
  private waiters: (() => void)[] = [];

  /** The visitor started speaking: a transcript is on its way. */
  started(): void {
    this.pending += 1;
  }

  /** A final transcript of the visitor's words. */
  said(text: string): void {
    this.pending = Math.max(0, this.pending - 1);
    this.last = text;
    if (this.pending === 0) this.wake();
  }

  /** New cards went on the table: what was said about the old ones no longer counts. */
  newCards(): void {
    this.last = undefined;
  }

  /**
   * The latest words, once any utterance still being transcribed has arrived, or after `waitMs`.
   * A model often calls its tool a moment before the transcript of the same words lands.
   */
  async latest(waitMs: number): Promise<Heard> {
    if (this.pending > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        timer = setTimeout(() => {
          // Words that never got a transcript are not waited for again.
          this.pending = 0;
          this.wake();
        }, waitMs);
      });
      clearTimeout(timer);
    }
    const text = this.last;
    return { text, answer: text === undefined ? null : answerWord(text) };
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const resolve of waiters) resolve();
  }
}
