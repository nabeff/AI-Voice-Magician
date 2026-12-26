import { ReadableStream } from 'node:stream/web';
import { describe, expect, it } from 'vitest';
import { TagStripper, audioTagFilter } from '../src/audio-tags';

const strip = (chunks: string[]) => {
  const s = new TagStripper();
  return chunks.map((c) => s.push(c)).join('') + s.flush();
};

async function run(transform: (t: ReadableStream<string>) => ReadableStream<string>, chunks: string[]) {
  const input = new ReadableStream<string>({
    start(c) {
      for (const chunk of chunks) c.enqueue(chunk);
      c.close();
    },
  });
  let out = '';
  const reader = transform(input).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out;
    out += value;
  }
}

describe('TagStripper', () => {
  it('removes audio tags, even split across chunks', () => {
    expect(strip(['[laughs] Oh, you are good.'])).toBe('Oh, you are good.');
    expect(strip(['Now ', '[whis', 'pers] look', ' closely.'])).toBe('Now look closely.');
    expect(strip(['Ha! [excited]', ' Yes!'])).toBe('Ha! Yes!');
  });

  it('keeps text that only looks like the start of a tag', () => {
    expect(strip(['A [ lone bracket that never closes and runs on far too long to be a tag at all'])).toBe(
      'A [ lone bracket that never closes and runs on far too long to be a tag at all',
    );
    expect(strip(['Plain words.'])).toBe('Plain words.');
  });
});

describe('audioTagFilter', () => {
  it('passes tags through while the voice performs them, and strips them otherwise', async () => {
    let performs = true;
    const filter = audioTagFilter(() => performs);
    expect(await run(filter, ['[laughs] Ha!'])).toBe('[laughs] Ha!');
    performs = false;
    expect(await run(filter, ['[laughs] Ha!'])).toBe('Ha!');
  });
});
