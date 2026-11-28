/**
 * One interface, two carriers: a real WebSocket to the table server, or the same server class in
 * a Web Worker for the static demo. The game code never knows which one it is talking to.
 *
 * The WebSocket carrier reconnects by itself. Each time it does, it asks the game for a fresh
 * HELLO, so the game can put its session id in and pick up where it left off.
 */
import { type ClientMessage, type ServerMessage, parseServerMessage } from '../engine/protocol';

/** A connection to the table server. The game sends and receives typed messages and never sees the carrier. */
export interface Transport {
  readonly kind: 'websocket' | 'worker';
  send(msg: ClientMessage): void;
  close(): void;
}

type Handlers = {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: 'connecting' | 'online' | 'offline') => void;
};

/** Hand a raw frame to the game, or drop it if it is not a message this build understands. */
function deliver(raw: string, h: Handlers): void {
  const msg = parseServerMessage(raw);
  if (msg) h.onMessage(msg);
  else console.warn('Dropped a message the client does not understand');
}

class WorkerTransport implements Transport {
  readonly kind = 'worker' as const;
  private worker: Worker;
  constructor(h: Handlers) {
    this.worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<string>) => deliver(e.data, h);
    h.onStatus('online');
  }
  /** Post a message to the worker. It is always "connected", so nothing is ever queued. */
  send(msg: ClientMessage) {
    this.worker.postMessage(JSON.stringify(msg));
  }
  /** Stop the worker. */
  close() {
    this.worker.terminate();
  }
}

class SocketTransport implements Transport {
  readonly kind = 'websocket' as const;
  private socket!: WebSocket;
  private queue: string[] = [];
  private closed = false;
  private retry = 0;
  constructor(
    private url: string,
    private h: Handlers,
    private hello: () => ClientMessage,
  ) {
    this.open();
  }
  private open() {
    this.h.onStatus('connecting');
    this.socket = new WebSocket(this.url);
    this.socket.onopen = () => {
      this.retry = 0;
      this.h.onStatus('online');
      this.socket.send(JSON.stringify(this.hello()));
      this.queue.splice(0).forEach((m) => this.socket.send(m));
    };
    this.socket.onmessage = (e) => deliver(String(e.data), this.h);
    this.socket.onclose = () => {
      if (this.closed) return;
      this.h.onStatus('offline');
      // Back off and reconnect; HELLO carries the session id, so the server answers with the wallet
      // and the round in progress.
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.open(), wait);
    };
  }
  /** Send now, or queue until the socket is open again. */
  send(msg: ClientMessage) {
    const raw = JSON.stringify(msg);
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(raw);
    else this.queue.push(raw);
  }
  /** Close for good: no reconnect is attempted after this. */
  close() {
    this.closed = true;
    this.socket.close();
  }
}

/**
 * `?server=ws://host:port` (or VITE_GAME_SERVER) uses a WebSocket; otherwise the in-browser engine.
 * `hello` is called every time a connection opens.
 */
export function createTransport(h: Handlers, hello: () => ClientMessage): Transport {
  const params = new URLSearchParams(location.search);
  const url = params.get('server') ?? (import.meta.env.VITE_GAME_SERVER as string | undefined);
  if (url) return new SocketTransport(url, h, hello);
  const t = new WorkerTransport(h);
  t.send(hello());
  return t;
}
