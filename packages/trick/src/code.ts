// Binary coding of the secret. The visitor's card gets a position v in 0..51.
// Six yes/no answers spell v in binary; a seventh answer is a parity check.

/** The 6 data bits of v, little endian (index k is bit k). */
export function dataBits(v: number): boolean[] {
  return Array.from({ length: 6 }, (_, k) => ((v >> k) & 1) === 1);
}

/** XOR of the 6 data bits. Any single wrong answer flips it, so it exposes one lie. */
export function parityBit(v: number): boolean {
  return dataBits(v).reduce((acc, b) => acc !== b, false);
}

// Recovery code. Positions 0..6 are the seven first answers (six data bits, then parity).
// Position j gets the 3 bit code j + 1. Locate spread r holds the XOR of the positions whose code has bit r set.

/** The truth for position j (0..5 data bit, 6 parity) of value v. */
export function truthOf(v: number, position: number): boolean {
  return position < 6 ? dataBits(v)[position] === true : parityBit(v);
}

/** LOCATE_SETS[r] lists the positions whose 3 bit code has bit r set. */
export const LOCATE_SETS: readonly (readonly number[])[] = [0, 1, 2].map((r) =>
  [0, 1, 2, 3, 4, 5, 6].filter((j) => (((j + 1) >> r) & 1) === 1),
);

/** XOR of the truths over a set of positions. */
export function xorTruth(v: number, positions: readonly number[]): boolean {
  return positions.reduce((acc, j) => acc !== truthOf(v, j), false);
}
