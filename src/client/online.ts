import { createClient } from '@supabase/supabase-js';
import type { getRoom } from '../server/rooms';
import { encodeInvitation, parseInvitation } from './invitation-code';
import { normalizeRoomCode } from '../game/room-code';

export type RoomView = Awaited<ReturnType<typeof getRoom>>;
const url = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const localDemo = import.meta.env.DEV && import.meta.env.VITE_RISKIT_LOCAL_DEMO === '1';
export const onlineConfigured = Boolean(url && key) || localDemo;
export const supabase = url && key ? createClient(url, key) : null;

export async function ensureSession() {
  if (localDemo) {
    let id = localStorage.getItem('riskit-demo-user');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('riskit-demo-user', id); }
    return { access_token: id };
  }
  if (!supabase) throw new Error('Online rooms are not configured yet.');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error('Could not restore your session.');
  if (data.session) return data.session;
  const anonymous = await supabase.auth.signInAnonymously();
  if (anonymous.error || !anonymous.data.session) throw new Error('Could not start a guest session. Try again.');
  return anonymous.data.session;
}

export async function roomRequest<T>(body: Record<string, unknown>): Promise<T> {
  const session = await ensureSession();
  const response = await fetch('/api/room', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(localDemo ? { 'X-Riskit-Demo-User': session.access_token } : { Authorization: `Bearer ${session.access_token}` }) }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not reach the room. Try again.');
  return data as T;
}

export function invitation(roomId: string, secret: string) {
  const code = normalizeRoomCode(secret);
  if (code) return `${location.origin}/join/${code}`;
  return `${location.origin}/#r=${encodeInvitation(roomId, secret)}`;
}

export function readInvitation() { return parseInvitation(location.href, location.origin); }
