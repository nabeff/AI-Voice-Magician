// Deterministic per card noise, so a card keeps the same little tilt on every render.

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A stable value in [-1, 1] for a card code and a channel name. */
export function jitter(code: string, channel: string): number {
  return (hash(`${code}:${channel}`) / 0xffffffff) * 2 - 1;
}
