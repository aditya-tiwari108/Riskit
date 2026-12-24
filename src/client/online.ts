import { createClient, type Session } from '@supabase/supabase-js';
import type { getRoom } from '../server/rooms';
import { encodeInvitation, parseInvitation } from './invitation-code';
import { normalizeRoomCode } from '../game/room-code';
import { randomId } from './random-id';

export type RoomView = Awaited<ReturnType<typeof getRoom>> & { mapKey?: string };
const url = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const localDemo = import.meta.env.DEV && import.meta.env.VITE_RISKIT_LOCAL_DEMO === '1';
export const onlineConfigured = Boolean(url && key) || localDemo;
export const supabase = !localDemo && url && key ? createClient(url, key, {
  realtime: { heartbeatIntervalMs: 15_000, worker: typeof Worker !== 'undefined' },
}) : null;
export const roomConnectionMessage = 'Could not reach the room. Try again.';
export class RoomConnectionError extends Error {
  constructor() { super(roomConnectionMessage); this.name = 'RoomConnectionError'; }
}
let liveSession: Session | null = null;
let startingSession: Promise<Session> | undefined;
supabase?.auth.onAuthStateChange((_event, session) => { liveSession = session; });

export async function ensureSession() {
  if (localDemo) {
    let id = localStorage.getItem('riskit-demo-user');
    if (!id) { id = randomId(); localStorage.setItem('riskit-demo-user', id); }
    return { access_token: id };
  }
  const client = supabase;
  if (!client) throw new Error('Online rooms are not configured yet.');
  if (liveSession && (liveSession.expires_at ?? 0) > Date.now() / 1000 + 60) return liveSession;
  startingSession ??= (async () => {
    const { data, error } = await client.auth.getSession();
    if (error) throw new Error('Could not restore your session.');
    if (data.session) return liveSession = data.session;
    const anonymous = await client.auth.signInAnonymously();
    if (anonymous.error || !anonymous.data.session) throw new Error('Could not start a guest session. Try again.');
    return liveSession = anonymous.data.session;
  })().finally(() => { startingSession = undefined; });
  return startingSession;
}

function sendRoomRequest(body: Record<string, unknown>, token: string, keepalive = false, headers: Record<string, string> = {}, timeout = 20_000) {
  return fetch('/api/room', {
    method: 'POST', keepalive, signal: keepalive ? undefined : AbortSignal.timeout(timeout),
    headers: { ...headers, 'Content-Type': 'application/json', ...(localDemo ? { 'X-Riskit-Demo-User': token } : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
}

async function requestOnce(body: Record<string, unknown>, token: string, headers: Record<string, string>, timeout: number) {
  const response = await sendRoomRequest(body, token, false, headers, timeout).catch(() => { throw new RoomConnectionError(); });
  if (response.status === 408 || response.status >= 500) throw new RoomConnectionError();
  const data = await response.json().catch(() => {
    if (response.ok) throw new RoomConnectionError();
    return {};
  });
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : roomConnectionMessage);
  return data;
}

function waitToRetry(delay: number) {
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener('online', finish);
      resolve();
    };
    const timer = setTimeout(finish, navigator.onLine ? delay : 15_000);
    window.addEventListener('online', finish);
  });
}

export async function roomRequest<T>(body: Record<string, unknown>, previous?: RoomView): Promise<T> {
  const session = await ensureSession();
  const headers: Record<string, string> = {};
  if (previous && previous.id === body.roomId) {
    headers['x-riskit-map'] = previous.mapKey ?? 'none';
    const tail = previous.chat.at(-1);
    if (tail) headers['x-riskit-chat'] = tail.id;
  }
  // Background refresh has its own backoff. Never retry creation or other unkeyed writes.
  const retryable = Boolean(body.requestId) || ['list', 'join', 'join-code', 'get', 'list-maps', 'get-map'].includes(String(body.type));
  const attempts = retryable && !(previous && body.type === 'get') && body.type !== 'continue-bots' ? 3 : 1;
  const deadline = performance.now() + 40_000;
  for (let attempt = 0; ; attempt++) {
    const remaining = Math.floor(deadline - performance.now());
    if (remaining < 1000) throw new RoomConnectionError();
    try {
      const data = await requestOnce(body, session.access_token, headers, Math.min(remaining, 20_000));
      if (previous && data?.mapKey) {
        // Resolve omissions against this request's snapshot, even if another response arrived first.
        if (data.id !== previous.id || (!data.map && data.mapKey !== previous.mapKey)) throw new RoomConnectionError();
        data.map ??= previous.map;
        data.chat ??= previous.chat;
        if (data.state) data.state.map = data.map;
      }
      return data as T;
    } catch (cause) {
      if (!(cause instanceof RoomConnectionError) || attempt + 1 >= attempts) throw cause;
      if (body.requestId) headers['x-riskit-retry'] = '1';
      await waitToRetry(600 * 2 ** attempt);
    }
  }
}

/** Announce a document's lifetime once, even when the player has another tab in this room. */
export function trackRoomTab(roomId: string) {
  if (localDemo) return;
  let connection: string | undefined;
  let openToken: string | undefined;
  const open = () => {
    connection ??= randomId();
    const connectionId = connection;
    void ensureSession().then(({ access_token }) => {
      if (connection !== connectionId) return;
      openToken = access_token;
      return sendRoomRequest({ type: 'room-connection', roomId, connectionId, closed: false }, access_token);
    }).catch(() => {});
  };
  const close = () => {
    const connectionId = connection;
    connection = undefined;
    const token = liveSession?.access_token ?? openToken;
    if (connectionId && token) void sendRoomRequest({ type: 'room-connection', roomId, connectionId, closed: true }, token, true).catch(() => {});
  };
  const show = (event: PageTransitionEvent) => { if (event.persisted) open(); };
  window.addEventListener('pagehide', close);
  window.addEventListener('pageshow', show);
  window.addEventListener('online', open);
  open();
  return () => {
    window.removeEventListener('pagehide', close);
    window.removeEventListener('pageshow', show);
    window.removeEventListener('online', open);
    close();
  };
}

export function invitation(roomId: string, secret: string) {
  const code = normalizeRoomCode(secret);
  if (code) return `${location.origin}/join/${code}`;
  return `${location.origin}/#r=${encodeInvitation(roomId, secret)}`;
}

export function readInvitation() { return parseInvitation(location.href, location.origin); }
