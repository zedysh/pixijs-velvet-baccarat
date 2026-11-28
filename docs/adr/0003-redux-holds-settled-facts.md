# 3. Redux holds settled facts; the scene holds animation

- Status: accepted
- Date: 2026-11-29

## Context

Redux Toolkit is part of the stack. A game has two kinds of state: facts that change a few times a round (phase, balance, bets, cards that are face up) and values that change every frame (a card in flight, how far a card is peeled, a count-up).

## Decision

Only the first kind goes in the store. The store is written by the controller as it presents each server message, and by the player's own bet edits. Per-frame values live in the scene objects that draw them.

## Considered

- **Everything in Redux.** One source of truth, but a 60 Hz action stream, React re-rendering at frame rate, and DevTools drowned in noise.
- **No Redux, React state only.** Fine at this size, but the controller lives outside React and needs to read and write state without a component.

## Consequences

- The reducers are pure and are tested without React or PixiJS, including the bet-building rules (limits, undo, double, repeat).
- "What is on screen" is split between two places. The rule for which is which is written at the top of `state/store.ts`.
- The balance in the store is always the last one the server sent. The chrome shows "balance less chips on the table" while betting, as a view.
