/**
 * WebSocket table server for local development: `npm run server`, then open the game with
 * `?server=ws://localhost:8789`. One shared round loop for everyone at the table, one demo
 * wallet per session, same JSON protocol as the in-browser worker.
 *
 * A client that reconnects with its session id gets its wallet, its bets and the round in
 * progress back: stop the game's network in DevTools mid-round and turn it on again to see it.
 *
 * Environment: PORT (default 8789), BET_MS (betting window, default 15000), RULES=ukgc.
 */
import { randomUUID } from 'node:crypto';
import { type RawData, WebSocketServer, type WebSocket } from 'ws';
import { rulesFor } from '../src/engine/jurisdiction';
import { parseClientMessage, type ServerMessage } from '../src/engine/protocol';
import { TableServer } from '../src/engine/server';

const PORT = Number(process.env.PORT ?? 8789);
const server = new TableServer({ betMs: Number(process.env.BET_MS ?? 15_000), rules: rulesFor(process.env.RULES), warmUp: 26 });
const wss = new WebSocketServer({ port: PORT });

/** A frame as text, whichever of ws's buffer shapes it arrived in. */
const textOf = (raw: RawData): string => (Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer)).toString('utf8');

wss.on('connection', (socket: WebSocket) => {
  const id = randomUUID();
  let joined = false;
  const send = (msg: ServerMessage) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
  };

  socket.on('message', (raw) => {
    const msg = parseClientMessage(textOf(raw));
    if (!msg) return; // malformed input is dropped, never trusted
    if (msg.type === 'HELLO') {
      // The session id is the client's to send; the betting window and the rule set are not.
      if (!joined) server.connect(id, send, msg.session === undefined ? {} : { session: msg.session });
      joined = true;
      return;
    }
    if (joined) server.handle(id, msg);
  });
  socket.on('close', () => server.disconnect(id));
});

console.log(`Velvet Baccarat table server on ws://localhost:${PORT}`);
