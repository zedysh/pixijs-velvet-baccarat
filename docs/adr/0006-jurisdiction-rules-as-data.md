# 6. Jurisdiction rules are data, and a table that breaks them does not start

- Status: accepted
- Date: 2026-11-29

## Context

Markets differ in what a game must do: how fast it may run, what the player must be shown. Scattering `if (uk)` through the code makes those rules impossible to audit.

## Decision

A rule set is a plain object (`engine/jurisdiction.ts`): its id, the shortest round it allows, and whether session information must be shown. The server is constructed with one, announces it in `WELCOME`, and **throws at construction** if its own timing could produce a round shorter than the rule set's minimum. The client reads the rule set from `WELCOME` and shows time played and net position when it says so.

## Considered

- **Client-side switches only.** A rule the server does not enforce is a suggestion.
- **Checking pace per round at runtime.** In a table game the round clock is fixed by configuration, so the right time to refuse is start-up.

## Consequences

- Adding a market is a data entry, plus code only where a new kind of rule appears.
- No rule set can make this table too fast (its shortest round is 20 seconds), so the start-up check is a guard against a future timing change, and a test makes it fire with an invented, stricter rule set.
