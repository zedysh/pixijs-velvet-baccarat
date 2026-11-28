# Performance

Budgets, what was measured, how, and what has not been measured yet.

## Budgets

| | Budget | Why |
| --- | --- | --- |
| JS + CSS before the first frame (gzip) | 300 KB | PixiJS, React, Redux and GSAP are the floor; the game's own code is the rest. |
| Images and fonts before the first frame | 150 KB | One rendered picture and four font files. Cards are drawn in code. |
| Loaded after the first frame | no limit, but never blocking | Spine and its coin. |
| Draw calls per frame | under 20 in every state | A phone GPU is bound by fill rate and state changes, not triangles, in a game like this. |
| Frame rate | 60 fps on a mid-range phone in HD, never under 42 fps for 3 s without switching to Lite | The governor enforces the second half. |
| Device pixel ratio | capped at 2 (HD), 1 (Lite) | A 3× phone would more than double fill rate for no visible gain. |

## Measured

Production build (`npm run build`), served by `vite preview`, loaded in headless Chrome. Sizes are of the files requested before the HTML splash is removed, at 1440 × 900, device pixel ratio 1. Draw calls were counted by wrapping the WebGL draw functions and averaging over 20 frames at 1280 × 760. Measured 29 November 2026.

| | Measured | Budget |
| --- | --- | --- |
| JS + CSS before the first frame (gzip) | **289 KB** | 300 KB |
| Images and fonts before the first frame | **98 KB** | 150 KB |
| Requests before the first frame | 28 | — |
| Loaded later | Spine runtime (57 KB gzip), coin skeleton, atlas and texture | — |

| State | Draw calls per frame, HD | Lite |
| --- | --- | --- |
| Empty table, betting open | 2 | 2 |
| Result on the table (five cards, totals, glow, ribbon) | 4 | 3 |
| Squeeze overlay, two cards | 11 | 11 |
| Payout (banner, Spine coin, particles) | 8 | 8 |

Draw-call counts do not depend on the GPU, so the headless numbers stand. The squeeze costs the most because each card is a stencil mask around three layers.

### Not measured yet

- **Frame rate and memory on real devices.** Headless Chrome renders in software, which says nothing useful about a phone's GPU. The numbers that matter (fps while dealing, squeezing and paying; GPU memory) need a real iPhone and a mid-range Android. How to take them is below; this table is waiting for them.
- **The first squeeze of a session** draws two 420 px card faces on a canvas and uploads them. That is a few milliseconds on a desktop and unmeasured on a phone.

| Device | Idle fps | Squeeze fps | Payout fps | Notes |
| --- | --- | --- | --- | --- |
| _to do_ | | | | |

## How to measure

- **Frame rate:** open the game with `?debug`; the badge is the governor's half-second average, also at `window.__velvet.scene.fps`. Or use the Performance panel in Chrome DevTools with the phone attached over USB.
- **Draw calls and textures:** the [PixiJS DevTools](https://pixijs.io/devtools/) extension, or Spector.js for a single frame.
- **Load:** DevTools Network panel with cache disabled and "Fast 4G" throttling; note what arrives before the splash goes.
- **Governor:** `?noauto` turns it off so a slow device stays in HD while you profile.

## What keeps it fast

**Load**
- The HTML paints a splash before any script runs.
- PixiJS runs with `skipExtensionImports`: only the events extension is added. The WebGPU and Canvas back ends stay in chunks that are never fetched.
- There are no card images. All 52 faces, the back and the squeeze faces are drawn on a 2D canvas at start-up (`scene/cardArt.ts`), at a size picked from how big a card is on this screen.
- The table picture ships at two sizes (29 KB and 13 KB); a phone gets the small one.
- Spine (runtime and coin) is fetched two seconds after the table is up, when the browser is idle. The first win is at least a round away, and the banner works without the coin.
- There are no audio files: every sound is synthesised.
- Fonts are four Latin-subset files. Assets are content-hashed and cached forever.

**Frames**
- Every card on the table, every card shadow and the card back are frames of one texture, and each card mesh is 36 vertices, under PixiJS's batching limit: the whole table is one draw call.
- The table itself is one sprite. Nothing in it is redrawn.
- Numbers that change (totals, the win count-up) are `BitmapText` from one glyph atlas. `Text` is used for the result ribbon and the squeeze hint, which change once a round.
- Particles: one `ParticleContainer`, pooled, capped by a budget (360 in HD, 110 in Lite), one texture source.
- The squeeze redraws one mask polygon and three short strokes while a finger moves, and nothing when it is still. Its geometry is a handful of multiplications per pointer event.
- Squeeze face textures are created for a squeeze and destroyed after it; the back is made once.
- Nothing is allocated in the ticker callback.
- Layers that take no input set `eventMode = 'none'`.
- Every step of a hand is placed by wall-clock time, so a dropped frame never changes when the result appears.
- React renders a few times a round. The countdown re-renders one small component ten times a second; the session clock and the frame-rate badge write to the DOM directly.
- The scoreboard is memoised on the list of results, which changes once a round.

**Lite mode** (toggle, automatic on slow devices, default on devices with four cores or fewer): resolution 1, no MSAA, no shimmer on the lights, about a third of the particles, smaller squeeze textures.
