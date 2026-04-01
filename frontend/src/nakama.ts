import { Client, Session, Socket } from '@heroiclabs/nakama-js';

// Read from environment variables (set in .env or deployment)
const NAKAMA_HOST = import.meta.env.VITE_NAKAMA_HOST ?? '127.0.0.1';
const NAKAMA_PORT = import.meta.env.VITE_NAKAMA_PORT ?? '7350';
const SERVER_KEY  = import.meta.env.VITE_NAKAMA_KEY   ?? 'defaultkey';
const USE_SSL     = import.meta.env.VITE_NAKAMA_SSL === 'true';

// Stable device ID persisted in localStorage
function getDeviceId(): string {
  const key = 'ttt_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}

let _client: Client | null = null;
let _session: Session | null = null;
let _socket: Socket | null = null;

export function getClient(): Client {
  if (!_client) {
    _client = new Client(SERVER_KEY, NAKAMA_HOST, NAKAMA_PORT, USE_SSL);
  }
  return _client;
}

export function getSession(): Session | null {
  return _session;
}

export function getSocket(): Socket | null {
  return _socket;
}

export async function connect(username: string): Promise<{ session: Session; socket: Socket; userId: string }> {
  const client = getClient();
  const deviceId = getDeviceId();

  // Authenticate (creates account on first run, re-uses on subsequent)
  _session = await client.authenticateDevice(deviceId, true, username);
  const session = _session;

  // Create WebSocket
  _socket = client.createSocket(USE_SSL, false);
  const socket = _socket;

  await socket.connect(session, true);

  return { session, socket, userId: session.user_id! };
}

export async function disconnect(): Promise<void> {
  if (_socket) {
    _socket.disconnect(true);
    _socket = null;
  }
  _session = null;
}

export async function callRpc<T = unknown>(rpcId: string, payload: unknown = {}): Promise<T> {
  const client = getClient();
  const session = _session;
  if (!session) throw new Error('Not authenticated');
  const body = typeof payload === 'object' && payload !== null
    ? payload as Record<string, unknown>
    : { value: payload };
  const result = await client.rpc(session, rpcId, body);
  return (result.payload ?? {}) as T;
}
