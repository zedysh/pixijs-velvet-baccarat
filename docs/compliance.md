# Compliance and safer play

What this demo does about the rules real-money games must follow, where the code is, and what is missing. It is a portfolio project: **it is not certified and cannot be used for real-money play.** This page shows the rules were designed for, not that they have been audited.

## Who decides the outcome

| Requirement | Here | Code | Test |
| --- | --- | --- | --- |
| Outcomes come from the server's RNG, never from the client | The table server shuffles the shoe and deals by the drawing rules. The client receives the cards as a message. | `engine/server.ts`, `engine/coup.ts` | `server.test.ts` "is reproducible from a seed" |
| Unbiased random numbers | Platform CSPRNG with rejection sampling (no modulo bias); Fisher–Yates shuffle | `engine/rng.ts`, `engine/cards.ts` | `rng.test.ts`; `cards.test.ts` "puts every card in every position about equally often" |
| The result is fixed before it is shown and cannot be changed by what is shown | The whole coup is drawn when betting closes. Squeezing is presentation: however a card is peeled, or not peeled, it is the same card. | `TableServer.closeBets`, `scene/SqueezeCard.ts` | `server.test.ts` "takes the stake only when betting closes, and pays exactly what settle() says" |
| The client cannot change its balance | The wallet lives on the server; every message carries the balance to display | `engine/server.ts` | `server.test.ts` "never lets a balance go below zero"; `store.test.ts` "takes the balance from the server…" |
| Input from the client is not trusted | Messages are parsed and bets validated before use | `engine/protocol.ts`, `engine/coup.ts` `validateBets` | `protocol.test.ts`, `coup.test.ts` |
| The client does not show a hand the game could not produce | The client parser refuses a `DEAL` that breaks the drawing rules | `engine/coup.ts` `isValidCoup` | `protocol.test.ts` "only accepts a deal the rules of the game could have produced" |
| An interrupted game is completed | A session survives a dropped connection. The server deals and settles the round regardless, and returns the round's state on reconnect. | `engine/server.ts` (sessions) | `server.test.ts` "sessions" (six cases) |

**The Web Worker.** In the static demo the table server runs in a Web Worker in the player's own browser. That is a stand-in so the demo needs no backend; it would not be acceptable in production, where the outcome must be decided on a remote server. The game code cannot tell the two apart (`net/transport.ts`), so moving to a real server is a URL, and the worker file is then not shipped. In worker mode a page reload starts a new table and a new wallet, because the "server" was the page.

## Game design rules

The [UK Gambling Commission's RTS 14](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/rts-14-responsible-product-design) is used as the reference because it is public and strict. Rule sets are data (`engine/jurisdiction.ts`): the server announces the one in force in `WELCOME`, and `?rules=ukgc` asks the demo server for the Great Britain set.

| Rule | Here | Code | Test |
| --- | --- | --- | --- |
| **Speed of play.** A casino game other than a slot must take at least 5 seconds per game cycle. | A round is clocked by the server. The shortest possible round (5 s of betting, a four-card hand) is 20 s; the default is 30 to 38.4 s. The server will not start a table whose shortest round is under its rule set's minimum. | `engine/rules.ts` `minRoundMs`, `TableServer` constructor | `server.test.ts` "refuses to start a table that could run faster than its market allows" |
| **No celebrating a return at or below the stake.** | No banner, coins or fanfare unless the return beats the round's whole stake. A tie that hands main bets back reads "Your bets are returned". A win on one spot smaller than the losses on the others reads "9.75 returned on 15.00 staked". | `game/winTier.ts`, `game/controller.ts` `settle`, `ui/sentences.ts` | `winTier.test.ts`, `controller.test.ts` "the money" (four cases), `sentences.test.ts` |
| **No autoplay, no features that speed play up.** | None exist. "Repeat" re-places the last table but needs a press each round. Nothing a player does shortens a round: the squeeze has a fixed window. | `engine/rules.ts` `TIMING`, `scene/TableScene.ts` `squeeze` | `controller.test.ts` "shows each step at its fixed place on the table clock" |
| **Net position and time played are shown** (rule set `ukgc`). | A line under the desk with the session clock and the amount up or down since the session began. Both come from the server and survive a reconnect. | `ui/components.tsx` `SessionInfo`, `WELCOME.sessionStartedAt` | `server.test.ts` "keeps the session clock running across a reconnect" |
| **Limits are enforced by the server.** | Spot and round limits are checked on the server; the client's own trimming is a convenience. | `engine/coup.ts` `validateBets` | `coup.test.ts` "accepts each spot at its limit and refuses one step over" |
| **Rules and return are available to the player.** | The rules dialog states payouts, limits, the chance and the return of every bet. The figures are computed from the engine, so the dialog cannot disagree with the game. | `ui/components.tsx` `InfoDialog`, `engine/math.ts` | `rtp.test.ts` |

### The roadmaps and fairness of presentation

Roadmaps and "next" marks can be read as predictions. They are a record of past hands and every hand is independent of them. The rules dialog says so in plain words next to the explanation of the roads, and the game never uses words like "hot", "due" or "trend".

## Accessibility

| | |
| --- | --- |
| Bet spots, chips and actions | Real `<button>`s with visible focus. Each bet spot's label carries its name, odds, the player's stake and whether it won. Chips are a radio group. |
| Keyboard | Tab reaches everything. P, B and T place the selected chip on Player, Banker and Tie; U undoes; R repeats. |
| Screen readers | One polite live region announces "Bets are open", "No more bets", the result with both hands card by card, and what was paid. `Chrome / What a screen reader hears` in Storybook shows the wording. |
| Roadmaps | Each is an image with a text alternative; the bead plate carries letters as well as colour. |
| Touch | Spots are at least 64 px tall on a phone; the squeeze takes hold from just outside a card's edge. |
| Motion | With `prefers-reduced-motion`, the chrome has no transitions and the scene has no shimmer, pulsing glow or particles. Cards still move: dealing and turning are the game. |
| The squeeze without a pointer | It cannot be done with a keyboard. It does not need to be: the dealer opens every card when its window ends, and the result is announced in words. |

Not done: an audit with real assistive technology, contrast measured against WCAG on the felt, and a way to switch the squeeze off for players who would rather just see the cards.

## Not implemented

A real-money release would also need these. Most are provided by the operator's platform around the game, but the game has to support them:

- **Reality checks**: prompts at intervals with time played and net position.
- **Game history** for past rounds from inside the game.
- **Authentication** and wallet integration with the operator. The session id here is a demo bearer token.
- **Certification** of the RNG and the game by an accredited test lab.
- **Remote outcome**: the static demo's worker would be replaced by the server, as above.
- **Other markets' rule sets.** Two exist. Adding one is a data entry plus whatever it needs enforcing.
