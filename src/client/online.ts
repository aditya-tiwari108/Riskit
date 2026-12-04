import { createClient, type Session } from '@supabase/supabase-js';
import type { getRoom } from '../server/rooms';
import { encodeInvitation, parseInvitation } from './invitation-code';
import { normalizeRoomCode } from '../game/room-code';
import { randomId } from './random-id';

export type RoomView = Awaited<ReturnType<typeof getRoom>>;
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

function sendRoomRequest(body: Record<string, unknown>, token: string, keepalive = false) {
  return fetch('/api/room', {
    method: 'POST', keepalive, signal: keepalive ? undefined : AbortSignal.timeout(body.type === 'get' ? 5000 : 10_000),
    headers: { 'Content-Type': 'application/json', ...(localDemo ? { 'X-Riskit-Demo-User': token } : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
}

export async function roomRequest<T>(body: Record<string, unknown>): Promise<T> {
  const session = await ensureSession();
  const response = await sendRoomRequest(body, session.access_token).catch(() => { throw new RoomConnectionError(); });
  if (response.status === 408 || response.status >= 500) throw new RoomConnectionError();
  const data = await response.json().catch(() => {
    if (response.ok) throw new RoomConnectionError();
    return {};
  });
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : roomConnectionMessage);
  return data as T;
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
