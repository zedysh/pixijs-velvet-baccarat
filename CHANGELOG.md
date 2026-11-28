# Changelog

Notable changes, newest first. Versions follow [Semantic Versioning](https://semver.org); the format follows [Keep a Changelog](https://keepachangelog.com).

## [0.1.0] - 2026-11-29

First version.

### Added

- **Engine.** Eight-deck shoe, the drawing rules, settlement (Banker 0.95:1, Player 1:1, Tie 8:1 with main bets returned, pairs 11:1), limits per spot and per round, a cut card.
- **Exact odds** by enumeration and return to player per bet, shown in the rules dialog and guarded by tests.
- **Table server.** One round loop for everyone connected, sessions with a wallet and bets each, resume after a dropped connection, rule sets per market. Runs behind a WebSocket and in a Web Worker.
- **Protocol** version 1 with parsers at both ends; the client refuses a deal the rules could not have produced.
- **Stream clock.** Table events are shown when the (simulated) picture reaches them; betting stays on the server clock. `?latency=` sets the delay.
- **Table scene.** A Blender-rendered table with card places exported from the camera; cards as perspective quads in one batch; deal, flip, result and win presentation; HD and Lite with an automatic switch.
- **The squeeze.** Cards that peel from an edge or a corner under the finger, with a fixed window and a dealer who finishes what the player has not.
- **Scoreboard.** Bead plate, big road, big eye boy, small road, cockroach road, predictions and shoe totals, as SVG with text alternatives.
- **Chrome.** Bet spots as buttons with keyboard shortcuts, chip tray, undo, clear, double, repeat, wallet, status line with countdown, live region for screen readers, rules dialog, session info under the UKGC rule set.
- **Storybook.** Chrome, roadmaps from fixed shoes, the squeeze card and a scripted table.
- **Docs.** Architecture, protocol, maths, roadmaps, compliance, performance, thirteen decision records.

### Known gaps

- The picture is a rendered still, not video.
- One seat: other players' bets are not shown, and the squeeze is never shared.
- Frame rate has not been measured on real devices, and the sound has not been checked by ear on phone speakers.
- No round history inside the game, no reality checks.
