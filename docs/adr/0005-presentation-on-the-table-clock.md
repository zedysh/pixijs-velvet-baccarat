# 5. A hand is presented on the table's clock, not the player's

- Status: accepted
- Date: 2026-11-29

## Context

The squeeze hands a card to the player and lets them open it as slowly as they like. But the table is shared: everyone connected is watching the same hand, and the server pays everyone at the same moment.

## Decision

Every step of a hand has a fixed offset from the moment the first card left the shoe (`engine/rules.ts` `TIMING`): four cards half a second apart, the dealer's reveal, a six-second window for the first squeeze, 4.2 seconds per third card, the result. The server waits exactly the sum (`presentMs`) before it settles. The client's controller waits for each offset on the wall clock, not for the previous animation. A squeeze that is not finished when its window ends is finished by the dealer.

A step whose time has already passed is applied at once without animation.

## Considered

- **Sequential awaits** (deal, then wait for the squeeze, then deal the next). Simple, and wrong for a shared table: clients drift, and a result can appear on one screen seconds after the wallet changed.
- **The server waits for the squeezing player.** One player could hold the table up, and the server would be trusting a client for pacing.

## Consequences

- Every client shows the result at the same moment, and it is never later than the payout.
- The timings are part of the game's rules and are imported by both sides from one file.
- A natural (the hand is decided in four cards) still gets its six-second squeeze. The window never shortens because of cards the player has not seen yet, so its length gives nothing away.
- `controller.test.ts` asserts each step's time on a fake clock.
