# Contributing

## Set up

Node 22 and npm.

```bash
npm install
npm run dev          # http://localhost:5173, table server in a Web Worker
```

## Before you push

```bash
npm run typecheck    # TypeScript, strict
npm run lint         # ESLint (typescript-eslint strict, type-aware) + Prettier check
npm test             # Vitest, including exact odds and a 400,000-coup simulation
npm run build        # production build
```

CI runs the same four on every push and pull request. `npm run format` fixes formatting.

## How the code is laid out

Read [ARCHITECTURE.md](ARCHITECTURE.md) first. The short version:

- `src/engine` is the game. Pure TypeScript, no DOM, no PixiJS. If it decides an outcome or touches money, it goes here and it gets a test.
- `src/roads` turns results into roadmaps. Pure functions.
- `src/scene` draws. It is handed every card and number it shows, and it makes no sound.
- `src/game/controller.ts` is the only place that knows the order things happen in. It presents what the server sent; it never computes an outcome.
- `src/ui` components take props and call callbacks. They do not read the store, so each one renders in Storybook.

## Conventions

- **Money is whole cents.** Type it `Cents`. Format it with `formatCents` at the edge. No floats, no `toFixed` on an amount.
- **Stakes are whole units** (multiples of 100 cents). That is what keeps the Banker commission a whole number of cents; do not loosen it without reading [ADR 4](docs/adr/0004-money-as-whole-cents.md).
- **Cards are numbers 0 to 51.** Use `rankOf`, `suitOf`, `pointsOf`; never do the arithmetic inline.
- **Times are milliseconds** in the engine, the protocol and the controller, **seconds** in GSAP and Web Audio calls. Name a variable `…Ms` when it could be mistaken.
- **Table timings live in `engine/rules.ts` `TIMING`** and nowhere else. The server and the client both import them; a number typed into the controller would let the two drift apart.
- **Randomness** comes from an `Rng` passed in. Never `Math.random()` in `src/engine`. In the scene `Math.random()` is fine for looks (a particle's spin), never for anything the player is paid on.
- **Wait for the clock, not for the animation.** In `controller.present`, a step starts at its offset from `at`. Do not add an `await` that makes a later step depend on how long an earlier animation took.
- **Comments say why**, and give units and invariants. A comment that repeats the line below it gets deleted. Exported functions and types get a `/** … */` block.
- **No per-frame work in React or Redux.** Anything that changes every frame belongs to the scene.
- **Every scene part cleans up after itself**: kill its tweens, remove its listeners, destroy its children. Textures cut from the shared card atlas are not destroyed with the mesh; textures a part creates for itself are.
- **Promises are awaited or explicitly `void`ed.** The linter enforces it.
- **Words on screen**: plain, sentence case, and never "win" for a return at or below the stake. Nothing that reads as a prediction near the roadmaps.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`).

## Adding things

| To add | Touch | Then |
| --- | --- | --- |
| A side bet | `engine/rules.ts` (key, payout, limit, label), `engine/coup.ts` (`wins`), `engine/math.ts` (its return) | A settlement test, its return in `rtp.test.ts` and `docs/math.md`, a spot in `BetSpots` and its story. |
| A server message | `engine/protocol.ts` (type, parser), `engine/server.ts`, `game/controller.ts` | Document it in `docs/protocol.md`; the `switch` in the controller will not compile until it is handled. |
| A change to the round clock | `engine/rules.ts` `TIMING` only | `server.test.ts` and `controller.test.ts` assert the times; update the table in `ARCHITECTURE.md`. |
| A jurisdiction rule | `engine/jurisdiction.ts`, then wherever it is enforced | A server test, and a row in `docs/compliance.md`. |
| A chrome component | `src/ui/components.tsx`, a story in `src/stories` | Props only. Keyboard focus must be visible. If it tells the player something, the live region should too. |
| A visual effect | `src/scene` | Pool anything created more than once a second; check Lite mode and `prefers-reduced-motion`; count draw calls (`docs/performance.md`). |
| A change to the table model | `blender/studio.py`, then `python3 scripts/pack-art.py` | `feedLayout.test.ts` checks every card place is still on screen at eleven sizes. |

## Re-rendering the table

```bash
pip install bpy pillow
python3 blender/studio.py art 96 100     # output folder, samples, resolution %
python3 scripts/pack-art.py              # writes src/assets/studio.webp, studio-sm.webp, layout.json
```

The `art/` folder is not committed; `src/assets` is.

## Pull request checklist

- [ ] Types, lint, tests and build pass locally
- [ ] New rules or money code has tests
- [ ] New chrome has a story
- [ ] Docs updated if the protocol, the maths, the clock or a rule changed
- [ ] Checked on a phone-sized viewport, with the keyboard, and with `prefers-reduced-motion`
