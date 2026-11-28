# 7. Three repositories with a declared list of shared modules, for now

- Status: accepted, to be revisited
- Date: 2026-11-29

## Context

Crystal Rush (roulette), Go!Boost Reels (slot) and Velvet Baccarat share a folder layout and real code. The right home for that code is a set of packages in one workspace, which is how a studio structures a portfolio of games. Each game is also meant to be read on its own, from its own repository link.

## Decision

Keep three repositories for now. The shared files are kept **byte-identical** and free of game-specific imports:

| File | Identical in |
| --- | --- |
| `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `.github/workflows/ci.yml` | all three |
| `src/engine/rng.ts` (+ test) | all three |
| `src/scene/QualityGovernor.ts` (+ test), `src/scene/spineCoin.ts` | all three |
| `src/engine/money.ts` (+ test) | this game and Crystal Rush |
| `src/scene/Particles.ts`, `src/scene/timing.ts`, `tsconfig.json`, `vite.config.ts` | this game and Go!Boost Reels |

The transport, the win banner and the audio engine have the same design in each game and have drifted in detail. The slot and this game each have a jurisdiction module, with different fields. This game's transport is the most complete (it re-sends `HELLO` with a session on every reconnect) and is the one to unify on.

## Consequences

- Duplication is explicit and listed, not silent. The list above was produced by comparing the files.
- A fix to a shared file has to be made up to three times. That cost is the reason this decision is temporary.
- Next step: one workspace with `apps/*` and `packages/*` (`game-core`: RNG, money, protocol helpers, transport, stream clock; `pixi-kit`: particles, governor, banner, Spine loader; a config package).
