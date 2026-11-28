# 2. An imperative PixiJS scene, with React for the HTML chrome only

- Status: accepted
- Date: 2026-11-29

## Context

The stack is React and PixiJS. They can be combined two ways: React owns the scene graph through a reconciler (`@pixi/react`), or PixiJS is driven directly and React draws only the HTML around it.

## Decision

`TableScene` is a plain class that owns the `Application` and exposes moves (`dealCard`, `flipCard`, `squeeze`, `showResult`, `celebrate`). React mounts it once in an effect and never renders into it. React components draw the chrome: status, bet spots, chips, wallet, scoreboard, dialog.

## Considered

- **`@pixi/react`.** Declarative, and good for scenes that are a function of state. A dealt hand is a sequence in time: tweens, promises, a drag that redraws a mask every pointer event. Expressing that as props means either re-rendering React per frame or escaping to refs for everything that matters.

## Consequences

- The scene has a promise-based API that the controller awaits; it reads top to bottom.
- Lifecycle is manual: `init()` is idempotent and `destroy()` waits for it, which is what makes React StrictMode's double mount safe.
- Scene pieces are shown in Storybook by mounting a small `Application` in the story.
