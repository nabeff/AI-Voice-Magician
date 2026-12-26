/**
 * Audio tags such as [laughs] or [whispers] are performed by the ElevenLabs v3 voice, but any
 * other voice would read them out. This filter sits between the model's words and the voice: it
 * lets tags through while the voice performs them and strips them otherwise.
 */

import { type ReadableStream, TransformStream } from 'node:stream/web';

/** Longer than this, an open bracket is just a bracket, not a tag. */
const MAX_TAG = 32;

/** Removes [tags] from streamed text, holding back only what might still be the start of one. */
export class TagStripper {
  private held = '';
  /** A tag was dropped after a space: the space after it goes too, so no double space is left. */
  private dropSpace = false;
  /** Whether the text given out so far ends at a word break. */
  private atBreak = true;

  push(chunk: string): string {
    const out = this.strip(chunk);
    if (out) this.atBreak = /\s$/.test(out);
    return out;
  }

  private strip(chunk: string): string {
    let text = this.held + chunk;
    this.held = '';
    if (this.dropSpace && text) {
      text = text.replace(/^ /, '');
      this.dropSpace = false;
    }
    let out = '';
    for (;;) {
      const open = text.indexOf('[');
      if (open === -1) return out + text;
      out += text.slice(0, open);
      const close = text.indexOf(']', open);
      if (close === -1) {
        const rest = text.slice(open);
        if (rest.length > MAX_TAG) return out + rest;
        this.held = rest;
        return out;
      }
      if (close - open > MAX_TAG) {
        out += text.slice(open, close + 1);
        text = text.slice(close + 1);
        continue;
      }
      const atBreak = out === '' ? this.atBreak : /\s$/.test(out);
      text = text.slice(close + 1);
      if (atBreak) {
        if (text) text = text.replace(/^ /, '');
        else this.dropSpace = true;
      }
    }
  }

  flush(): string {
    const rest = this.held;
    this.held = '';
    return rest;
  }
}

/** A text transform for the voice: tags pass while `performs()` is true, and are stripped otherwise. */
export function audioTagFilter(performs: () => boolean) {
  return (text: ReadableStream<string>): ReadableStream<string> => {
    if (performs()) return text;
    const stripper = new TagStripper();
    return text.pipeThrough(
      new TransformStream<string, string>({
        transform(chunk, controller) {
          const out = stripper.push(chunk);
          if (out) controller.enqueue(out);
        },
        flush(controller) {
          const out = stripper.flush();
          if (out) controller.enqueue(out);
        },
      }),
    );
  };
}
