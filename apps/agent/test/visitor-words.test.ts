import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerWord, VisitorWords } from '../src/visitor-words';

describe('answerWord', () => {
  it.each(['Yes.', 'Yes?', 'yes', 'Yeah!', 'Yep', 'Yup.', 'It is.', 'I see it', "Yes, it's there.", 'Yeah, I can see it.'])(
    'hears a clear yes in %j',
    (text) => expect(answerWord(text)).toBe(true),
  );

  it.each(['No.', 'No', 'Nope.', 'Nah', "It's not there.", 'Not there.', "I don't.", "No, I don't see it.", 'It is not there.'])(
    'hears a clear no in %j',
    (text) => expect(answerWord(text)).toBe(false),
  );

  it.each([
    '好',
    'Ja saicīt.',
    'Ja saicīt',
    'jas.',
    'Não.',
    'Chak',
    'I am from Spain.',
    'I research thinking in Phoenix.',
    "I don't know.",
    "I'm not sure.",
    'Maybe.',
    'No idea.',
    'Yes, no, wait.',
    '',
    '   ',
  ])('hears no clear answer in %j', (text) => expect(answerWord(text)).toBeNull());
});

describe('VisitorWords', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('answers from the latest words said while these cards are on the table', async () => {
    const words = new VisitorWords();
    words.started();
    words.said('Yes.');
    expect(await words.latest(1000)).toEqual({ text: 'Yes.', answer: true });
    words.started();
    words.said('好');
    expect(await words.latest(1000)).toEqual({ text: '好', answer: null });
  });

  it('forgets what was said once new cards go on the table', async () => {
    const words = new VisitorWords();
    words.said('Yes.');
    words.newCards();
    expect(await words.latest(1000)).toEqual({ text: undefined, answer: null });
  });

  it('waits for the words of an answer still being transcribed', async () => {
    const words = new VisitorWords();
    words.started();
    const latest = words.latest(1000);
    await vi.advanceTimersByTimeAsync(180);
    words.said('Yes?');
    expect(await latest).toEqual({ text: 'Yes?', answer: true });
  });

  it('stops waiting after the limit, and does not wait again for words that never came', async () => {
    const words = new VisitorWords();
    words.said('No.');
    words.started();
    const latest = words.latest(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await latest).toEqual({ text: 'No.', answer: false });
    let done = false;
    void words.latest(1000).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});
