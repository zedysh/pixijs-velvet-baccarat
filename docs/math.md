# Maths

The rules of the hand, what each bet returns, and how both are checked. Everything here is computed by `src/engine`; nothing on this page is typed in from a book and trusted.

## The hand

Cards are worth their face value; aces are 1; tens, jacks, queens and kings are 0. A hand's total is the last digit of the sum, so 7 + 8 is 5.

Player and Banker get two cards each, dealt Player, Banker, Player, Banker. Then (`engine/coup.ts`):

1. **Natural.** If either hand has 8 or 9, both stand and the hand is over.
2. **Player** draws on 0 to 5 and stands on 6 or 7.
3. **Banker**, if Player stood, plays the same rule: draws on 0 to 5, stands on 6 or 7.
4. **Banker**, if Player drew, goes by its own total and the value of Player's third card:

| Banker has | Draws when Player's third card is |
| --- | --- |
| 0, 1, 2 | anything |
| 3 | anything except 8 |
| 4 | 2 to 7 |
| 5 | 4 to 7 |
| 6 | 6 or 7 |
| 7 | never |

The higher total wins. Equal totals are a tie. A hand uses four, five or six cards.

`dealCoup` is a pure function of the cards it is handed. `isValidCoup` replays a finished hand against these rules and says whether it could have happened; the client runs it on every `DEAL` it receives.

## The shoe

Eight decks, 416 cards, shuffled with Fisher–Yates on the server's RNG (`engine/cards.ts`). A new shoe is shuffled when fewer than 16 cards are left; a hand needs at most six. There is no burn card and no cut by a player: both are table ritual with no effect on the odds of a shuffled shoe.

The RNG is the platform's cryptographic generator with rejection sampling, so there is no modulo bias (`engine/rng.ts`). Tests use a seeded generator behind the same interface.

## Payouts and limits

| Bet | Pays | Limit | Notes |
| --- | --- | --- | --- |
| Player | 1:1 | 500.00 | Returned on a tie |
| Banker | 0.95:1 | 500.00 | The 5% commission. Returned on a tie |
| Tie | 8:1 | 100.00 | |
| Player pair | 11:1 | 50.00 | Player's first two cards share a rank |
| Banker pair | 11:1 | 50.00 | Banker's first two cards share a rank |

Smallest bet 1.00, in steps of 1.00, up to 1,000.00 a round. Because every stake is a whole number of units, 95% of it is a whole number of cents: no payout is ever rounded (`coup.test.ts` "always pays whole cents, at every stake the table accepts").

A pair is two cards of the same rank, not the same points: a king and a queen are both worth 0 and are not a pair.

## Exact odds

`engine/math.ts` `exactOdds()` walks every sequence of point values that can come out of the shoe (first card, second card, and so on up to six), applying the drawing rules above, and adds up the probability of each ending. Cards are drawn without replacement, so the chance of each value depends on what has already gone. There are ten point values, so the tree has at most a million leaves and runs in a few milliseconds; the result is cached.

For the first hand of an eight-deck shoe:

| Outcome | Chance |
| --- | --- |
| Banker wins | 45.8597% |
| Player wins | 44.6247% |
| Tie | 9.5156% |
| A given hand opens with a pair | 7.4699% (31 in 415) |

The pair figure needs no enumeration: whatever the first card is, 31 of the remaining 415 cards share its rank.

## Return to player

Return is the long-run share of stakes paid back. For Player and Banker the stake comes back on a tie, so the tie chance is added in.

| Bet | Sum | Return | House edge |
| --- | --- | --- | --- |
| Banker | 0.458597 × 1.95 + 0.095156 | **98.942%** | 1.058% |
| Player | 0.446247 × 2 + 0.095156 | **98.765%** | 1.235% |
| Tie | 0.095156 × 9 | **85.640%** | 14.360% |
| Either pair | 0.074699 × 12 | **89.639%** | 10.361% |

`theoreticalRtp(key)` computes these, and the rules dialog in the game prints them from the same function.

These are first-hand figures. As a shoe is dealt down, the mix of cards left shifts and so do the odds, slightly, hand by hand. Averaged over whole shoes the return is the same.

## How it is checked

| Check | Where |
| --- | --- |
| The drawing table, case by case | `coup.test.ts` "banker follows the third-card table when the player drew" |
| 20,000 random hands are all valid, use four to six cards, and never draw after a natural | `coup.test.ts` |
| Exact odds sum to one and match the published figures to six decimal places | `rtp.test.ts` |
| Return per bet, and that no bet returns more than it takes | `rtp.test.ts` |
| 400,000 hands dealt shoe by shoe through the real dealing and settlement code land within three standard errors of the exact return on every bet | `rtp.test.ts` |
| A shuffled shoe holds eight of every card, and every card lands in every position about equally often | `cards.test.ts` |
| The server pays exactly what `settle()` says | `server.test.ts` |

The simulation is seeded, so it gives the same number on every run and cannot fail at random. It is there to catch a dealing or settlement bug that the enumeration, which shares the rule functions but not the dealing loop, would not see.

## Not modelled

- Card counting effects and shoe-depth odds. The table deals to a cut card; the dialog quotes first-hand figures and says so.
- Commission-free variants (Banker paying 1:1 with a reduced payout on a winning 6), other side bets, and tables with a different number of decks. `exactOdds(decks)` takes the deck count, so six-deck figures are one call away.
- Certification. A test lab would verify the RNG and these figures independently.
