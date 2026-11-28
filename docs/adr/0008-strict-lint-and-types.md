# 8. Strict, type-aware lint; one TypeScript flag deferred

- Status: accepted
- Date: 2026-11-29

## Context

A round is a chain of promises with money at the end of it. The mistakes that matter (a promise nobody awaited, an `any` from the network, a `switch` that misses a message) are ones a type-aware linter catches and a reviewer misses.

## Decision

- TypeScript `strict`, plus `noImplicitOverride`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `noFallthroughCasesInSwitch`.
- ESLint with `typescript-eslint`'s `strictTypeChecked` preset. Three rules are relaxed: arrow shorthand may return void, numbers may be used in template strings, and `console.warn` / `console.error` are allowed.
- Prettier decides formatting. CI fails on any of them.

`noUncheckedIndexedAccess` is **off**. The code indexes fixed-size tables constantly (a hand's first two cards, a quad's four corners, a card's texture), and the flag would add hundreds of non-null assertions that hide the few places where an index can really be out of range. Those places use `.at()` and handle `undefined`.

## Consequences

- Floating promises are a lint error. In a sequence that is timed to the millisecond, an un-awaited step is a race.
- Messages from the network are `unknown` until a parser has looked at them.
- The same configuration is used in all three games.
