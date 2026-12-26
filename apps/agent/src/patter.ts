/**
 * Fresh lines for the magician to riff on: a reaction to each answer and a way to present each
 * new lot of cards. The tool results carry one, so the model always has a new idea at hand and
 * never falls back on the same sentence. No line comes back before all the others of its kind
 * have been used, and never twice in a row.
 */
export const PATTER = {
  yes: [
    'Yes! Interesting...',
    "Ooh, a yes. Now we're getting somewhere.",
    'Yes? Ha, I had a feeling.',
    'A yes! Mm, that tells me a lot.',
    "Yes... I knew you'd say that.",
    'Ha! Yes. Wonderful.',
    "Oh, it's there? Delicious.",
    'Yes! Your mind is an open book.',
    'Mm, yes. Noted, my friend.',
    "There it is! I'm warming up now.",
  ],
  no: [
    'Oh, no this time? Not there. Okay, I see...',
    'No? Ha, hiding from me. Fine.',
    'Not there. Mm, that tells me plenty.',
    'A no! Interesting... very interesting.',
    'No? Good. That rules out a lot.',
    'Ha, not there. I suspected as much.',
    "No... okay, okay. I'm closing in.",
    'Not among those? Even better.',
    'No! Wonderful, keep them coming.',
    'Not there, huh? Sneaky card.',
  ],
  present: [
    'Now look closely at these.',
    'Here come some fresh ones. Is it here?',
    'Eyes on the table. Any sign of it?',
    'Look carefully... see it anywhere?',
    'And these? Check every single one.',
    'Right, these ones. Is your card hiding here?',
    'Have a good look at this lot.',
    'New faces on the table. Spot it?',
  ],
} as const;

export type PatterKind = keyof typeof PATTER;

/** A small seeded random source, so a show's lines can be replayed from its seed. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Patter {
  private readonly rand: () => number;
  private readonly decks = new Map<PatterKind, string[]>();
  private readonly last = new Map<PatterKind, string>();

  constructor(seed: number) {
    this.rand = random(seed);
  }

  next(kind: PatterKind): string {
    let deck = this.decks.get(kind);
    if (!deck || deck.length === 0) {
      deck = this.shuffle([...PATTER[kind]]);
      // A fresh round never opens with the line that closed the last one.
      if (deck.at(-1) === this.last.get(kind)) deck.unshift(deck.pop() as string);
      this.decks.set(kind, deck);
    }
    const line = deck.pop() as string;
    this.last.set(kind, line);
    return line;
  }

  private shuffle(lines: string[]): string[] {
    for (let i = lines.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [lines[i], lines[j]] = [lines[j] as string, lines[i] as string];
    }
    return lines;
  }
}
