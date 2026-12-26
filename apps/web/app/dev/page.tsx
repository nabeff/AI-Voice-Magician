import { notFound } from 'next/navigation';
import { Bench, type View } from './bench';

// Bench for the stage visuals with sample data, for local work and README stills. Not served in production.
// Query: talk=0 silences the voices. view=spread|heard (answer=yes|no)|reveal|deck|idle|connecting|mic|error|ended|greeting, freeze=<ms> to pause the motion,
// count=<cards>, controls=0. view=show walks a whole show: from=<phase index>, auto=<ms per phase>.

const VIEWS: readonly View[] = ['spread', 'heard', 'reveal', 'deck', 'idle', 'connecting', 'mic', 'error', 'ended', 'greeting', 'show'];

export default async function DevPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.NODE_ENV === 'production') notFound();
  const params = await searchParams;
  const one = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };
  const asked = one('view');
  const view: View = VIEWS.find((v) => v === asked) ?? 'spread';
  const freezeRaw = one('freeze');
  const freeze = freezeRaw === undefined ? null : Number(freezeRaw);
  const count = Math.min(52, Math.max(1, Number(one('count') ?? 26) || 26));
  return (
    <Bench
      view={view}
      answer={one('answer') !== 'no'}
      talk={one('talk') !== '0'}
      freeze={freeze !== null && Number.isFinite(freeze) ? freeze : null}
      count={count}
      controls={one('controls') !== '0'}
      from={Number(one('from') ?? 0) || 0}
      auto={Number(one('auto') ?? 0) || 0}
    />
  );
}
