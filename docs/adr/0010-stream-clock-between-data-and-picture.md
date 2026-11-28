# 10. A stream clock between the data and the picture; a rendered still stands in for video

- Status: accepted
- Date: 2026-11-29

## Context

A live table sends two things: data (bets open, cards, result) and video of the dealer. Data arrives in milliseconds. Video is always later, by a fraction of a second over WebRTC and by seconds over HLS. A client that acted on each message as it arrived would announce the winner before the dealer turned the card.

This project has no studio and no stream.

## Decision

Build the synchronisation for real and be plain about what it is synchronising.

- Every table event carries `at`, the server time it happened. `StreamClock` learns the offset between the local and server clocks from `serverTime` on incoming messages (keeping the sample with the least network delay) and answers: when should an event stamped `at` be shown? `at` on the local clock, plus the picture's delay.
- Cards, results and payouts use that. The betting countdown does not: bets close on the server's clock, whatever the picture is doing.
- Presentation messages are handled one after another. A round that opens while the delayed picture is still showing the last result waits until the result has been up for 1.2 seconds.
- The "video" is a still rendered in Blender, with the game drawing the cards on it. The delay is therefore a setting, `?latency=`, capped at four seconds, which is less than the shortest betting window.

## Considered

- **A looping dealer video.** It would look more like a live table and mean nothing: the loop would not be dealing the cards the server dealt. A still does not pretend.
- **Ignoring latency because there is no stream.** Then the hardest part of a live client would be missing from a live-casino demo.

## Consequences

- With a real stream, `delayMs` would come from the player (buffer length, or timestamps in the video) instead of the address bar; nothing else changes.
- With a long delay the player sees the previous result for part of the next betting window. A client could shorten the visible countdown by the delay so that it ends when the picture's does. This one keeps the countdown honest to the server instead, and says so here.
- Tested on a fake clock: cards late by the delay, the countdown not, the queued round, and the cap.
