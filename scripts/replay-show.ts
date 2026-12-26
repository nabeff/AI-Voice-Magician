// Replays a show from its seed, to check what was recorded against what the visitor should have said.
//
//   pnpm replay-show <seed> [card] [--answers yynyynn]
//
// With a card (a code such as 7H or QS): prints the honest answer for every spread.
// With --answers (the recorded answers in order, y or n): marks where they differ from the card's,
// or, without a card, lists the cards that explain the recorded answers best.
import { cardName, closestCards, honestAnswers, parseCard } from '../packages/trick/src/index';

const args = process.argv.slice(2);
const flag = args.indexOf('--answers');
const recordedRaw = flag >= 0 ? args[flag + 1] : undefined;
const positional = args.filter((_, i) => flag < 0 || (i !== flag && i !== flag + 1));
const seed = Number(positional[0]);
const card = positional[1]?.toUpperCase();

if (!Number.isFinite(seed) || (recordedRaw !== undefined && !/^[yn]+$/i.test(recordedRaw))) {
  console.error('Usage: pnpm replay-show <seed> [card] [--answers yynyynn]');
  process.exit(1);
}
const recorded = recordedRaw ? [...recordedRaw.toLowerCase()].map((c) => c === 'y') : undefined;
const yn = (b: boolean) => (b ? 'yes' : 'no ');

if (card) {
  console.log(`Seed ${seed}, card ${card} (${cardName(parseCard(card))})`);
  for (const a of honestAnswers(seed, card)) {
    const got = recorded?.[a.step - 1];
    const mark = got === undefined ? '' : got === a.inSpread ? `  recorded ${yn(got)}` : `  recorded ${yn(got)}  <- differs`;
    console.log(`  spread ${String(a.step).padStart(2)} (${a.kind.padEnd(6)})  honest ${yn(a.inSpread)}${mark}`);
  }
} else if (recorded) {
  console.log(`Seed ${seed}, recorded ${recorded.map((b) => (b ? 'y' : 'n')).join('')}. Cards that explain it best:`);
  for (const c of closestCards(seed, recorded).slice(0, 12)) {
    const where = c.wrongSteps.length ? `wrong at spread ${c.wrongSteps.join(', ')}` : 'matches every answer';
    console.log(`  ${c.card.padEnd(3)} ${cardName(parseCard(c.card)).padEnd(18)} ${c.distance} off, ${where}`);
  }
} else {
  console.error('Give a card, recorded answers, or both.');
  process.exit(1);
}
