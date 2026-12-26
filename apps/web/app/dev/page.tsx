import { Bench, type View } from './bench';

// Bench for the stage visuals with sample data. Removed once the live session is wired.
// Query: view=spread|reveal|deck, freeze=<ms> to pause the motion, count=<cards>, controls=0.

export default async function DevPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const view: View = one('view') === 'reveal' ? 'reveal' : one('view') === 'deck' ? 'deck' : 'spread';
  const freezeRaw = one('freeze');
  const freeze = freezeRaw === undefined ? null : Number(freezeRaw);
  const count = Math.min(52, Math.max(1, Number(one('count') ?? 26) || 26));
  return (
    <Bench
      view={view}
      freeze={freeze !== null && Number.isFinite(freeze) ? freeze : null}
      count={count}
      controls={one('controls') !== '0'}
    />
  );
}
