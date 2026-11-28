/// <reference lib="webworker" />
/**
 * The table server in a Web Worker, for the static build where no WebSocket server runs.
 * It speaks the same JSON protocol as server/ws-server.ts.
 *
 * Demo only. Here the cards are dealt on the player's own device, which no real-money game may
 * do: in production the client talks to a remote server and this file is not shipped.
 */
import { rulesFor } from './jurisdiction';
import { parseClientMessage } from './protocol';
import { TableServer } from './server';

declare const self: DedicatedWorkerGlobalScope;

const CONNECTION = 'local';
let server: TableServer | null = null;

self.onmessage = (e: MessageEvent<string>) => {
  const msg = parseClientMessage(e.data);
  if (!msg) return;
  if (msg.type === 'HELLO') {
    if (server) return;
    // This server only ever holds one demo wallet, so it may honour the page's ?rules flag.
    server = new TableServer({ rules: rulesFor(msg.rules), warmUp: 26 });
    server.connect(CONNECTION, (out) => self.postMessage(JSON.stringify(out)), msg);
    return;
  }
  server?.handle(CONNECTION, msg);
};
