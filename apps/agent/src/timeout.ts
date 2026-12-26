export type Timed<T> = { ok: true; value: T } | { ok: false };

/** Races a promise against a timer. A rejection passes through. The timer never outlives the race. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<Timed<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<Timed<T>>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false }), ms);
  });
  const settled = promise.then((value): Timed<T> => ({ ok: true, value }));
  return Promise.race([settled, expired]).finally(() => clearTimeout(timer));
}
