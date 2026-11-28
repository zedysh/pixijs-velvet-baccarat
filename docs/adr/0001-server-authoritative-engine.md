# 1. A server-authoritative engine, shared by a Node server and a Web Worker

- Status: accepted
- Date: 2026-11-29

## Context

In a real-money game the outcome must be decided where the player cannot reach it. A portfolio demo also has to run as a static site with no backend.

## Decision

The whole game (shoe, drawing rules, wallets, round loop) is one class, `TableServer`, in pure TypeScript with its RNG and clock injected. It runs in two places without a line changed: behind a WebSocket in Node (`server/ws-server.ts`) and in a Web Worker in the browser (`engine/worker.ts`). The client talks JSON to a `Transport` and cannot tell which one it has.

## Considered

- **Game logic in the client, "server" faked with timeouts.** Less code, but it teaches the wrong architecture and cannot be moved to a backend without a rewrite.
- **A backend only.** Correct, but the demo would need hosting and would be down when it is.

## Consequences

- The worker is a stand-in and is called one in the docs. In worker mode a reload is a new table.
- Messages are serialised even inside the browser, so nothing can lean on shared object references. A test that skipped serialisation found exactly that kind of leak.
- The server class is tested directly on fake timers, with no network.
