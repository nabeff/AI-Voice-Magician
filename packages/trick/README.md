# @magician/trick

The trick engine. It is the only place that builds the card spreads and names the final card. The voice model never decides the card.

## How it works

Every card gets a secret position v from 0 to 51, different in each show. The visitor only says "yes, my card is in this spread" or "no".

- Spreads 1 to 6 (data): each one asks about one bit of v written in binary. Six answers spell v.
- Spread 7 (parity): holds the cards where the six data bits add up to an odd count. If one answer was wrong, this spread disagrees with the first six.
- Spreads 8 to 10 (locate): only used when the parity spread disagrees. Each one combines a group of the seven earlier answers.
- Spread 11 (check): confirms the three locate answers agree with each other.

If all seven first answers agree, the card is shown after 7 spreads. If they disagree, the engine runs spreads 8 to 11, finds the one wrong answer, fixes it and shows the card marked as corrected.

One wrong answer among the first seven is always found and fixed. A wrong answer during spreads 8 to 11 is always caught, and the engine gives up instead of guessing. Two wrong answers among the first seven can go unnoticed, which is the limit of any single-error code.

## Seven positions, three bit codes

Each of the seven first answers has a code from 1 to 7. Locate spread 1 covers codes with the lowest bit (the rightmost digit) set, spread 2 the middle bit, spread 3 the highest bit (the leftmost digit).

| Position | Answer | Code | Locate spreads that include it |
| -------- | ------ | ---- | ------------------------------ |
| 0 | data bit 0 | 001 | 1 |
| 1 | data bit 1 | 010 | 2 |
| 2 | data bit 2 | 011 | 1, 2 |
| 3 | data bit 3 | 100 | 3 |
| 4 | data bit 4 | 101 | 1, 3 |
| 5 | data bit 5 | 110 | 2, 3 |
| 6 | parity | 111 | 1, 2, 3 |

The three locate answers, compared with what the first seven say, spell the code of the wrong answer.
