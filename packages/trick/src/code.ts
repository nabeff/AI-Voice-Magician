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
