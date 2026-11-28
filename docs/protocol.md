# Protocol

The messages between the game client and the table server. Types and parsers are in [`src/engine/protocol.ts`](../src/engine/protocol.ts); this page is the readable version.

- **Carrier:** JSON text frames over a WebSocket. In the static demo the same server runs in a Web Worker and the same JSON goes through `postMessage`.
- **Version:** `PROTOCOL_VERSION = 1`, sent in `WELCOME`.
- **Money:** whole cents, always. `500` is 5.00.
- **Cards:** a number from 0 to 51: suit × 13 + rank, suits in the order spades, hearts, diamonds, clubs, ranks from ace (0) to king (12). `14` is the two of hearts.
- **Time:** epoch milliseconds on the server's clock. `serverTime` is "now" when the message was sent; `at` is when something happened at the table.
- **Authority:** the server's `balance` is the balance. The client never computes one.

## A round

```
client                                  server
  | -- HELLO (session?) ---------------->|
  |<----------------------- WELCOME -----|   session, wallet, results of the shoe, round in progress
  |<-------------------- ROUND_OPEN -----|   betting open until closesAt
  | -- PLACE_BETS (whole table) -------->|
  |<----------------- BETS_ACCEPTED -----|   or BETS_REJECTED
  | -- PLACE_BETS (replaces the last) -->|
  |<----------------- BETS_ACCEPTED -----|
  |<------------------- BETS_CLOSED -----|   stake taken from the wallet
  |<-------------------------- DEAL -----|   the whole coup, and when it started
  |<------------------------ SETTLE -----|   payout in the wallet
  |<-------------------- ROUND_OPEN -----|   next round
```

The round runs on the server's clock for everyone at the table. A client that says nothing still sees every round.

## Client → server

### `HELLO`
```json
{ "type": "HELLO", "session": "b0c3…", "betMs": 8000, "rules": "ukgc" }
```
Join the table. Every field is optional.

- `session` resumes an earlier session: same wallet, same bets in the current round. Ids are 16 to 64 characters of letters, digits, `-` and `_`; anything else is ignored and a new session starts. An id the server does not know (or has forgotten after ten minutes away) also starts a new one.
- `betMs` asks for a betting window between 5,000 and 30,000 ms. The server only honours it while the table is empty. `rules` asks for a rule set by name. Both exist for the in-browser demo server; the WebSocket server ignores them and takes its settings from its own environment.

### `PLACE_BETS`
```json
{ "type": "PLACE_BETS", "roundId": 4812, "bets": { "banker": 2500, "tie": 500, "playerPair": 100 } }
```
The player's **whole table** for this round, not a single chip. Each one replaces the last, so sending the same snapshot twice is harmless, and an undo is just a smaller snapshot. Nothing is debited until betting closes.

Bet keys: `player`, `banker`, `tie`, `playerPair`, `bankerPair`.

The server refuses a snapshot when: the round id is not the open round or betting has closed; a key is not a bet spot; an amount is not a whole positive multiple of 100; a spot is over its limit (500.00 on Player or Banker, 100.00 on Tie, 50.00 on a pair); the table is over 1,000.00; or the wallet cannot cover it. A refused snapshot changes nothing: the last accepted one still stands.

## Server → client

### `WELCOME`
```json
{
  "type": "WELCOME", "version": 1, "session": "b0c3…",
  "balance": 100000, "sessionStartedAt": 1795880000000, "sessionStartBalance": 100000,
  "rules": { "id": "default", "minRoundMs": 0, "showSessionInfo": false },
  "shoe": 3, "results": [{ "roundId": 4810, "winner": "banker", "playerPair": false, "bankerPair": false, "natural": true }],
  "serverTime": 1795880000000,
  "round": { "roundId": 4812, "phase": "dealing", "closesAt": 1795879990000, "bets": { "banker": 2500 }, "stake": 2500,
             "deal": { "coup": { "player": [1, 2, 9], "banker": [2, 3] }, "at": 1795879990900, "presentMs": 14500 } }
}
```
- `results` is every result of the current shoe, oldest first: what the roadmaps are built from.
- `sessionStartedAt` and `sessionStartBalance` are what time played and net position are measured from. They survive a reconnect.
- `round` is the round in progress, or `null` between rounds. `phase` is `betting`, `closed` or `dealing`. `bets` is this player's last accepted snapshot while betting, and the locked bets after. `stake` is what was taken at close. `deal` is present once the cards are out.

### `ROUND_OPEN`
```json
{ "type": "ROUND_OPEN", "roundId": 4813, "shoe": 3, "closesAt": 1795880030000, "serverTime": 1795880015000 }
```
A `shoe` number different from the last one means the cards were shuffled: the results, and the roadmaps, start again.

### `BETS_ACCEPTED` / `BETS_REJECTED`
```json
{ "type": "BETS_ACCEPTED", "roundId": 4813, "total": 3100, "balance": 100000 }
{ "type": "BETS_REJECTED", "roundId": 4813, "reason": "Maximum on that spot is 50", "balance": 100000 }
```
Answered in the order the snapshots were sent. `reason` is safe to show to the player.

### `BETS_CLOSED`
```json
{ "type": "BETS_CLOSED", "roundId": 4813, "stake": 3100, "balance": 96900 }
```
The last accepted snapshot is locked and `stake` has left the wallet. A client whose own table adds up to something else should show the last accepted one.

### `DEAL`
```json
{ "type": "DEAL", "roundId": 4813, "coup": { "player": [1, 2, 9], "banker": [2, 3] }, "at": 1795880030900, "presentMs": 14500 }
```
The whole hand at once. `player` and `banker` are two or three cards each, in the order dealt. Dealing starts at `at`; the server settles `presentMs` later: 10,300 ms for four cards, 14,500 for five, 18,700 for six. The client parser drops a `DEAL` whose cards the drawing rules could not have produced.

The outcome is not sent with it. The client works out totals, winner and pairs from the cards with the same pure function the server uses (`outcomeOf`); `SETTLE` then carries the server's own result and the money.

### `SETTLE`
```json
{ "type": "SETTLE", "roundId": 4813, "at": 1795880045400,
  "result": { "roundId": 4813, "winner": "banker", "playerPair": false, "bankerPair": false, "natural": false },
  "payout": 4875, "stake": 3100, "balance": 101775,
  "wins": [{ "key": "banker", "stake": 2500, "payout": 4875 }] }
```
`payout` is everything that came back, stakes included. `wins` lists each bet that returned something; on a tie, Player and Banker bets appear with `"push": true` and a payout equal to their stake. A player with no bet gets `stake: 0, payout: 0`.

## Rules for implementers

- Ignore messages you do not know. Both parsers return `null` for them and the caller drops them.
- Never trust a field that carries money or cards from the client. The server validates every snapshot.
- Show table events by `at`, not by when the message arrived (see [ADR 10](adr/0010-stream-clock-between-data-and-picture.md)).
- A message that changes shape in a way an older client cannot read bumps `PROTOCOL_VERSION`.

## Not in the protocol yet

- Authentication. The session id is a bearer token made by the server; a real deployment would get the player's identity from the operator's platform.
- Other players: seats, their bets, who holds the squeeze.
- Round history requests.
- Heartbeats. The WebSocket carrier reconnects on close; it does not yet detect a silent connection.
