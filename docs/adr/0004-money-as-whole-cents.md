# 4. Money as whole cents, stakes in whole units

- Status: accepted
- Date: 2026-11-29

## Context

Floating-point numbers cannot hold most decimal amounts exactly. Baccarat adds a specific trap: the Banker bet pays 0.95 to 1, and 95% of an arbitrary amount is not a whole cent.

## Decision

Every amount is an integer number of cents (`Cents`), in the engine, on the wire and in the store. Amounts are formatted only at the edge (`formatCents`). Stakes are whole multiples of 1.00, so the commission (5% of a multiple of 100 cents) is always a whole number of cents. Payouts are stored as profit per 100 staked (`PROFIT_PER_100`), so settlement is integer multiplication and one exact division.

## Considered

- **Rounding the commission.** Then the rounding rule (up, down, banker's) is a rule of the game that has to be disclosed and tested. Restricting the stake makes the question disappear.
- **A decimal library.** Unnecessary once amounts are integers.

## Consequences

- No payout is ever rounded; a test checks every stake the table accepts on every bet.
- The smallest chip is 1.00. A table that wanted 0.50 bets would need the commission rule decided first.
