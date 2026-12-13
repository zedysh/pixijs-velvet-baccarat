# Velvet Baccarat

A live-style baccarat table with a card squeeze and the five roadmaps, built on a live-casino frontend stack: **React + TypeScript, PixiJS v8, Spine, Redux Toolkit, Storybook, WebSockets and Vite**. One table, one shoe and one clock for everyone connected to it; the browser shows what the table server deals.

![A Banker win on the table, with the scoreboard beside it](docs/table.webp)

> Portfolio demo. Credits only, no real-money play. Not certified.

## How it plays

- **Bet** on Player, Banker or Tie, and on either hand opening with a pair. Betting is open for 15 seconds.
- **The squeeze.** Bet on Player or Banker and that hand is yours to open: drag an edge or a corner of the card and it peels back like paper. The close-up cards have no corner numbers, so you read them from the pips. With nothing on either hand, you watch the dealer squeeze.
- **One clock.** Every step has a fixed window on the table's clock. Whatever is still shut when a window ends, the dealer opens, so one slow player never holds the table up.
- **The scoreboard.** Bead plate, big road, big eye boy, small road, cockroach road, and what each would add if Banker or Player wins next.
- **Payouts.** Player 1:1, Banker 0.95:1, Tie 8:1 (Player and Banker bets returned), pairs 11:1.

![Peeling a card from its corner](docs/squeeze.webp)

## What is real and what is simulated

A live table has a studio, a dealer on camera and a video stream. This demo has none of those, and it says so:

- **The picture is a rendered still**, not video. The table was modelled and rendered once in Blender; PixiJS draws the cards, lights and effects on top of it.
- **The dealer is the server.** Cards come from an eight-deck shoe shuffled with a cryptographic RNG. The same server class runs behind a WebSocket (`npm run server`) and, for the static demo, in a Web Worker in the browser.
- **The stream delay is a setting.** Real video arrives later than data, and a client must not show a result before the dealer turns the card. That synchronisation is implemented ([net/streamClock.ts](src/net/streamClock.ts)) and can be tried with `?latency=2500`.

## Run it

Node 22.

```bash
npm install
npm run dev          # game at http://localhost:5173, table server running in a Web Worker
npm run server       # optional: a real WebSocket table on :8789
#   then open http://localhost:5173/?server=ws://localhost:8789 in two windows: same cards, separate wallets
npm run storybook    # chrome components, roadmaps from fixed shoes, the squeeze card, a scripted table
```

| Script | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint (typescript-eslint strict, type-aware) and a Prettier check |
| `npm run format` | Prettier, write |
| `npm test` | Vitest: 234 tests, including exact odds by enumeration and a 400,000-coup simulation |
| `npm run build` | Type-check and production build (a static site) |
| `npm run build-storybook` | Static Storybook |

URL options:

- `?server=ws://…` connects to a WebSocket table.
- `?latency=2500` puts the picture 2.5 seconds behind the table (0 to 4000). Cards, results and payouts are shown late by that much; the betting countdown is not.
- `?rules=ukgc` plays under the Great Britain rule set: time played and net position stay on screen, and the server refuses to run a table faster than five seconds a round.
- `?bet=8` sets the betting window in seconds (5 to 30) for the in-browser table.
- `?debug` opens the debug panel (see [Debug tools](#debug-tools)), shows the frame rate and exposes `window.__velvet` (scene, store, controller). `?spector` adds Spector.js.
- `?noauto` turns the quality governor off.

Server environment: `PORT` (8789), `BET_MS` (15000), `RULES=ukgc`.

To see a session resume: run the WebSocket server, place a bet, switch the network off in DevTools while the cards are out, and switch it on again. You come back to the same hand, the same bet and the same wallet.

## Debug tools

Add `?debug` to any URL, local or live (https://www.deme.codes/games/casino/velvet-baccarat/play?debug). A panel opens on the right:

| | |
| --- | --- |
| **Stats** | Frame rate (and the worst frame), frame time with a graph, CPU time inside `renderer.render`, and per frame: draw calls, triangles, shader and texture binds, render-target switches, texture and buffer uploads. Then GPU textures and their estimated memory, scene size (objects, how many are drawn, by kind), interactive objects, renderer, resolution, GPU and JS heap. |
| **Time** | Pause, step one frame, slow motion. Moves the Pixi ticker, the shared ticker and GSAP together. |
| **Draw** | Boxes over everything that draws, coloured by kind (sprite, text, graphics, mesh, particles, Spine), and every hit area in red, perspective included. Renderer resolution, to see what fill rate costs. |
| **Inspect** | The scene graph and the texture list (biggest first) in the console; the frame saved as a PNG; the game's own state. |
| **Spector.js** | `?spector` starts [Spector.js](https://spector.babylonjs.com) before PixiJS creates its WebGL context; "Capture one frame" lists every GL call with its state, shader source, textures and the framebuffer after each draw. |
| **PixiJS DevTools** | The page registers with the [PixiJS DevTools](https://chromewebstore.google.com/detail/pixijs-devtools/aamddddknhcagpehecnhphigffljadon) extension: scene tree, live properties, textures and render instructions in a Chrome DevTools tab. |
| **Game** | Quality (HD/Lite) and a log of the game state. |

Draw calls are counted by wrapping the WebGL context's draw methods (PixiJS v8 has no counter), so they include everything: the batcher, filters, masks, render textures and Spine. None of it is in the bundle a player downloads: `src/debug` loads with a dynamic import only when the URL asks for it.

## Documentation

| | |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, who owns which state, one round step by step, the scene |
| [docs/protocol.md](docs/protocol.md) | Every message between client and server, with examples |
| [docs/math.md](docs/math.md) | Drawing rules, exact odds, return to player and how both are checked |
| [docs/roads.md](docs/roads.md) | How the five roadmaps are derived, with the edge cases |
| [docs/compliance.md](docs/compliance.md) | Which rule is enforced where, accessibility, what is missing |
| [docs/performance.md](docs/performance.md) | Budgets, measurements, how to measure |
| [docs/adr](docs/adr) | Thirteen short decision records: what was chosen, what else was considered |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Conventions and how to add a bet, a message or a component |
| [CHANGELOG.md](CHANGELOG.md) | What changed, by version |

## Architecture

```
src/engine/     the game, as pure TypeScript: no DOM, no Pixi
  cards.ts        cards as numbers, points, the eight-deck shoe
  coup.ts         one hand: the drawing rules, the outcome, bet validation, settlement
  rules.ts        bet spots, payouts, limits, the round clock
  math.ts         exact odds by enumeration, return to player per bet
  server.ts       the table: round loop, sessions, wallets, shoe, results
  jurisdiction.ts rule sets per market
  protocol.ts     the JSON messages and their parsers
  rng.ts          one interface, two generators: crypto for play, seeded for tests
  worker.ts       the server class in a Web Worker, for the static build
server/         the same server class behind a WebSocket (Node, `ws`)
src/net/        transport (WebSocket with reconnect, or the worker) and the stream clock
src/roads/      the five roadmaps as pure functions of the results
src/state/      Redux Toolkit slice: what the React chrome shows, nothing per-frame
src/game/       controller (presents each server message on the table clock), squeeze and win rules, audio
src/scene/      PixiJS: table, cards, squeeze, particles, win banner, layout
src/ui/         React chrome and SVG roadmaps, presentational only, so every piece renders in Storybook
blender/        the table model and render script
scripts/        packs the render and its layout into game assets
```

The rule that shapes everything: **the server decides, the client shows.** The server shuffles, deals by the drawing rules, takes stakes when betting closes and pays when the hand is over. `DEAL` carries the whole coup and a timestamp; every client lays the same steps on the same clock.

## What to look at

| Area | Where | Notes |
| --- | --- | --- |
| Rules | `src/engine/coup.ts` | The third-card table as a pure function. A coup is a pure function of the cards drawn. `isValidCoup` rejects any hand the rules could not have produced, and the client uses it on every `DEAL`. |
| Odds | `src/engine/math.ts` | Outcome probabilities by enumerating every sequence of point values from the shoe, not by simulation. The rules dialog prints the return per bet from this, so it cannot disagree with the game. |
| Table server | `src/engine/server.ts` | One round loop for everyone, a wallet and bets per session. A session survives a dropped connection: the server finishes the hand, pays it, and hands the state back on reconnect. |
| Stream clock | `src/net/streamClock.ts`, `src/game/controller.ts` | Table events carry the time they happened. The client shows each one when its picture reaches that moment, and keeps the betting countdown on the server clock. A round that opens while the last result is still on screen waits its turn. |
| The squeeze | `src/scene/fold.ts`, `SqueezeCard.ts` | The fold line is the perpendicular bisector of the drag; the folded paper is the face under a rotation (two mirrors). A card can only be taken by an edge or a corner and only dragged into itself, which is what makes every peel start from nothing. All of it is plain geometry with tests, including a property test over 400 touches. |
| Cards on the table | `blender/studio.py`, `src/scene/feedLayout.ts`, `TableScene.ts` | The render script exports the screen position of each card place. Cards are `PerspectiveMesh` quads on those places, sharing one atlas with their shadows: the table is one batch. |
| Card art | `src/scene/cardArt.ts` | All 52 faces, the back and the close-up squeeze faces are drawn in code on a 2D canvas. Suits are paths, so they never turn into emoji. |
| Roadmaps | `src/roads/roads.ts`, `src/ui/roads.tsx` | Pure functions: dragon tails, ties before the first win, the three derived roads from one rule, predictions that are tested against what the roads then do. Drawn as SVG with a text alternative. |
| Bet spots | `src/ui/components.tsx` | Real buttons, not canvas shapes: keyboard, screen reader, thumb-sized. P, B and T place a chip. |
| Controller | `src/game/controller.ts` | One `async` function reads top to bottom as the hand. Steps whose time has passed (a background tab, a late join) are applied without animation, so the picture catches up instead of running behind. |
| Stories | `src/stories/` | Every chrome component from props, roadmaps from fixed shoes (dragon tail, chop, ties first), the squeeze card, and a scripted table. |

![The phone layout: betting, squeezing, a win](docs/phone.webp)

## Maths

Exact, for the first hand of an eight-deck shoe (`src/engine/math.ts`, checked in `rtp.test.ts`):

| Bet | Pays | Chance | Return | House edge |
| --- | --- | --- | --- | --- |
| Banker | 0.95:1 | 45.860% | **98.942%** | 1.058% |
| Player | 1:1 | 44.625% | **98.765%** | 1.235% |
| Tie | 8:1 | 9.516% | **85.640%** | 14.360% |
| Either pair | 11:1 | 7.470% | **89.639%** | 10.361% |

A seeded simulation of 400,000 coups dealt shoe by shoe through the real dealing code has to land within three standard errors of these, in the test suite. More in [docs/math.md](docs/math.md).

## Tests and checks

`npm test` runs 234 tests in a few seconds, all in Node:

- **Rules and maths:** the third-card table case by case, 20,000 random coups checked for validity, settlement at every stake the table accepts (always whole cents), exact odds against the published figures, the simulation band.
- **Table server:** the round in order on a fake clock, stakes taken only at close, limits, shared cards and separate wallets, the cut card, sessions (resume while betting, resume while dealing, a round settled with nobody connected), rule sets.
- **Protocol:** malformed and unknown messages are dropped at both ends; a `DEAL` the rules could not have produced is refused by the client.
- **Controller:** on a fake clock with a stand-in scene: every step at its fixed time, the player's squeeze, no celebration at or below the stake, the delayed picture, a late join, and three rounds against the real server class.
- **Roadmaps:** 30 cases, including predictions checked against the next real mark.
- **Fold geometry, feed layout on eleven panel sizes, stream clock, store reducers, frame-rate governor.**

`npm run lint` is ESLint with typescript-eslint's strict, type-aware preset, plus Prettier. GitHub Actions runs types, lint, tests and the production build on every push.

## Performance

Production build, headless Chrome at 1440 × 900: **289 KB** of JS and CSS (gzip) and **98 KB** of images and fonts before the first frame; no audio files and no card images; Spine loads after it. Draw calls per frame: 2 for the empty table, 4 with a result on it, 11 during a squeeze. Frame rate on real phones has not been measured yet. Budgets, method and the list of what keeps it fast are in [docs/performance.md](docs/performance.md).

## Player safety and access

- A return at or below the stake is never presented as a win. A tie that hands the main bets back says "Your bets are returned" and plays no fanfare.
- No autoplay, no speed-up, no skipping. The table's clock is the server's.
- Balance, bet and last return are always on screen; under the UKGC rule set, so are time played and net position.
- The rules dialog prints the chance and return of every bet, worked out by the engine.
- Every control is a real button with visible focus. A live region speaks the phase, the result and both hands. The roadmaps have text alternatives and never rely on colour alone on the bead plate. `prefers-reduced-motion` switches the chrome's transitions off.

More, including what is missing, in [docs/compliance.md](docs/compliance.md).

## Assets and licences

See [ASSET_LICENSES.md](ASSET_LICENSES.md). Short version: the table is original (modelled and rendered for this project), the cards are drawn in code, sound is synthesised in code, fonts are OFL, and the Spine coin is Esoteric Software's sample.

## The series

This is the third game in a series built on one stack and one layout: [Crystal Rush](https://github.com/zedysh/pixijs-crystal-rush) (roulette with multipliers), Go!Boost Reels (a cascading slot), and this table. The repositories keep a declared list of identical files; why they are separate for now is in [ADR 7](docs/adr/0007-three-repos-shared-modules.md).

## Next steps

- Real video: a WebRTC or low-latency HLS player behind the canvas, with the delay measured from the stream instead of set in the address.
- More than one seat: who squeezes when several players are on a hand, and other players' chips on the table.
- Frame rate and memory measured on real phones, recorded in `docs/performance.md`.
- Playwright visual tests per game state, with the seeded server as the fixture.
- Round history inside the game, and reality-check prompts.
- One workspace with the other two games and the shared modules as packages.
