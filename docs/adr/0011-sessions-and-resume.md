# 11. Sessions on the server, resumed by id

- Status: accepted
- Date: 2026-11-29

## Context

Phones lose their connection. A player who drops with money on a hand must not lose the bet, the result or the payout, and must come back to the same wallet. The earlier games in this series list this as a gap.

## Decision

- The server gives every new player a session id in `WELCOME`. A session holds the wallet, the bets of the current round, and when it started.
- The client keeps the id in `sessionStorage` and sends it in `HELLO`. The transport asks the controller for a fresh `HELLO` every time a connection opens, so a reconnect resumes by itself.
- A session outlives its connection by ten minutes. A round with a disconnected player's money on it is dealt and settled as usual.
- `WELCOME` includes a snapshot of the round in progress: phase, this player's bets, the stake taken, and the cards with their `at`. The client rebuilds from that, skipping whatever has already happened.
- The round loop stops opening rounds when nobody is connected.

## Considered

- **Client-side recovery** (remember the bets locally and re-send them). The server is the only thing that knows what was accepted before the bell.
- **`localStorage` for the id.** It would survive closing the tab, which for a demo wallet with no login is more persistence than is wanted.

## Consequences

- Joining mid-hand and reconnecting mid-hand are one code path.
- The id is a bearer token with no authentication behind it. In production the identity comes from the operator's platform and the token is theirs.
- In the in-browser demo the server is a worker owned by the page, so a reload is a new table. Session resume is only observable with the WebSocket server.
- Six server tests cover it; the controller has tests for both kinds of late join.
