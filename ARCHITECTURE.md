# Architecture

How Velvet Baccarat is put together and why. For individual decisions, with the alternatives that were rejected, see [docs/adr](docs/adr).

## The one rule

**The server decides, the client shows.** The table server owns the clock, the shoe, the wallets and the payouts. The browser sends bets and presents what it is told. Nothing in `src/scene`, `src/game` or `src/ui` can change an outcome or a balance; they can only change how it looks.

## Layers

```
            ┌────────────────────────────── browser ───────────────────────────────┐
            │                                                                      │
 server ◄───┤ net/transport ──► game/controller ──► scene/TableScene   (PixiJS)    │
 (Node or   │       ▲                │   ▲                                         │
  Worker)   │       │                ▼   │ player's presses                        │
            │  net/streamClock   state/store ──► ui/components, ui/roads  (React)  │
            │                                          ▲                           │
            │                                    roads/roads (pure)                │
            └──────────────────────────────────────────────────────────────────────┘
```

| Layer | Folder | Knows about | Never touches |
| --- | --- | --- | --- |
| Engine | `src/engine` | Cards, rules, money, the round loop | DOM, PixiJS, React |
| Transport | `src/net` | Carrying JSON; clocks | What the messages mean |
| Roadmaps | `src/roads` | A list of results | Everything else |
| Store | `src/state` | What the chrome shows | Anything per frame |
| Controller | `src/game` | The order things happen in | Deciding outcomes |
| Scene | `src/scene` | Drawing | The store, the network, sound |
| Chrome | `src/ui` | Props | The store, the controller |

Imports only go one way: engine ← everything; scene and chrome never import each other; only `App.tsx` and the controller join them up.

## Who owns which state

| State | Owner | Why |
| --- | --- | --- |
| Shoe, coup, wallets, locked bets, round clock | Server | It is the truth. |
| The session id | Server issues it; the controller keeps it in `sessionStorage` | So a reconnect is the same player. |
| Phase, balance, bets being built, cards that are face up, results of the shoe | Redux store | React renders from it a few times a round. |
| Cards in flight, a peel in progress, particles, the count-up | Scene | They change every frame; putting them in Redux would re-render React at 60 Hz. |
| The betting countdown | The `Status` component, from `closesAt` | Ten updates a second for one small component. |
| Last accepted bet snapshot | Controller | To roll the table back when the server refuses a later one. |

## One round, step by step

Times are the defaults from `engine/rules.ts` `TIMING`.

1. **`ROUND_OPEN`**. The controller converts `closesAt` to the local clock, resets the table in the store, tells the scene to sweep the cards away. The player places chips; each change sends the **whole table** as `PLACE_BETS`. The server answers `BETS_ACCEPTED` or `BETS_REJECTED`; on a rejection the controller puts the last accepted table back.
2. **`BETS_CLOSED`** (15 s). The server has locked the last accepted snapshot and taken the stake. The controller shows what was locked, even if a later chip was still on its way.
3. **`DEAL`** (0.9 s later). The whole coup, the time `at` the first card left the shoe, and `presentMs`, how long the server will wait before settling. The controller lays the hand out from `at`:

   | From `at` | Step |
   | --- | --- |
   | 0, 0.5, 1.0, 1.5 s | Four cards face down: Player, Banker, Player, Banker |
   | 2.0 s | The dealer turns the hand that is not being squeezed |
   | 2.9 s | The squeeze: two cards, a 6-second window |
   | 8.9 s | Player's third card, if any: dealt, then squeezed or turned, 4.2 s |
   | then | Banker's third card, if any: the same, 4.2 s |
   | `presentMs` − 1.4 s | The result goes up |

4. **`SETTLE`** (`presentMs` after `at`). The payout is in the wallet. The controller shows it when its picture reaches that moment: the banner if the return beats the stake, a plain line otherwise.
5. **`ROUND_OPEN`** again, 3.8 s later.

A hand lasts 30 to 38.4 seconds with the default betting window, depending on whether it is four, five or six cards.

### Why the steps are on fixed offsets

A live table is shared. If the presentation ran at each client's own pace (finish the squeeze, then deal the next card) players would drift apart and a slow one would see the result seconds after the others. So nothing waits for the player: the squeeze has a window, and when it ends the dealer opens what is left (`TableScene.squeeze`). The server's `presentMs` and the client's offsets come from the same constants, and `controller.test.ts` checks each step against them on a fake clock.

### Two clocks

`net/streamClock.ts` answers one question: at what local time should something stamped `at` be shown? Answer: `at`, moved onto the local clock (offset learned from `serverTime` in incoming messages, keeping the sample with the least network delay), plus the picture's delay. Cards, results and payouts use that. The betting countdown does not add the delay: bets close when the server says.

With a delay, the next `ROUND_OPEN` can arrive while the last result is still being shown. Presentation messages go through a serial queue in the controller, so the new round waits until the result has been up for at least 1.2 s; the countdown still ends on the server's clock.

### Catching up

Each step checks whether its time has already gone: the tab was in the background, or the player joined in the middle of a hand (`WELCOME` carries the round in progress). A step that is late is applied at once with no animation. A hand whose result is already up is put on the table as it stands.

## Sessions

`WELCOME` carries a session id. The controller keeps it for the life of the tab and sends it in every `HELLO`, which the transport asks for each time it (re)connects. On the server a session holds the wallet, the bets of the current round and the time the session started. When a connection drops:

- the session stays for ten minutes;
- a round with its money on it is still dealt and settled;
- the round loop stops opening new rounds once nobody is connected and nothing is at stake.

On return, `WELCOME` has the wallet, the results of the shoe and a snapshot of the round: its phase, the player's bets, the cards and their `at`. The same code path serves a brand-new player who sits down mid-hand.

## The scene

`TableScene` owns the PixiJS `Application`. Back to front: studio picture, bokeh shimmer (HD), winner glow, card shadows, cards, totals and the result ribbon, particles, squeeze overlay, win banner.

- **The table is a render.** `blender/studio.py` builds the felt, rail, shoe and lights, renders one frame, and writes `layout.json`: the four screen corners of each card place, the shoe and the discard tray, as fractions of the picture. `feedLayout.ts` turns those into canvas pixels for any panel size (a pure function, tested on eleven sizes).
- **Cards are perspective quads.** A card on the table is a `PerspectiveMesh` whose corners are the corners of its place, so it lies on the felt at the camera's angle. Dealing interpolates the quad from the shoe; turning squeezes it towards its centre line and swaps the texture at the thin point.
- **One texture.** All 52 faces, the back and the shadow are frames of one canvas-drawn atlas. Meshes are 6 × 6 vertices, under PixiJS's batching limit, so the whole table draws in one call.
- **The squeeze** is a separate, close-up card: the back, the folded-over face and a crease shadow under one stencil mask. Its geometry is in `fold.ts` and has no PixiJS in it.
- **Lifecycle.** `init()` is idempotent and `destroy()` waits for it, so React StrictMode's mount, unmount, mount in development does not tear PixiJS down half-built. Textures the scene creates (atlas, glow, squeeze faces) are destroyed by the scene.
- **Quality.** HD caps the device pixel ratio at 2 with MSAA; Lite uses 1, no shimmer and fewer particles. `QualityGovernor` measures the frame rate and asks for Lite after three seconds under 42 fps.

## The chrome

React renders everything that is text or a control: top bar, status line, bet spots, chip tray, wallet, scoreboard, rules dialog. Components in `src/ui` take props and call back; `App.tsx` is the only component that reads the store.

The bet spots are DOM buttons, not hit areas in the canvas ([ADR 9](docs/adr/0009-bet-spots-are-dom-buttons.md)). The scoreboard is SVG drawn from `roads/roads.ts` ([ADR 12](docs/adr/0012-roadmaps-as-pure-functions-in-svg.md)).

## Testing strategy

| What | How |
| --- | --- |
| Rules, settlement, odds | Unit tests on pure functions; exact enumeration; a seeded simulation with a tolerance band |
| Server | The real class on Vitest fake timers with a seeded RNG |
| Controller | Fake timers, a mocked transport, a recording stand-in for the scene; one test wires it to the real server |
| Roadmaps, fold geometry, layout, stream clock | Unit tests on pure functions, including property-style checks |
| Chrome, squeeze card, table | Storybook stories, by eye |
| Whole game | Played in headless Chrome at desktop and phone sizes while developing; not yet automated |

Everything with a rule in it is a pure function or a class with its clock and RNG injected, which is what lets the tests run in Node in seconds.

## Shared with the other two games

The folder layout, tooling, RNG, money helpers, frame-rate governor, Spine loader and particle system are the same as in Crystal Rush and Go!Boost Reels. See [ADR 7](docs/adr/0007-three-repos-shared-modules.md) for exactly which files are identical.
