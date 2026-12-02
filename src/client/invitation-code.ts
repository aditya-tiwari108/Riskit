/** Compact the room UUID and secret without revealing them to the web server in a URL. */
export function encodeInvitation(roomId: string, secret: string): string {
  const id = roomId.replaceAll('-', '').toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(id) || !/^(?:[a-f0-9]{24}|[a-f0-9]{48})$/.test(secret)) throw new Error('Invalid invitation.');
  const bytes = (id + secret).match(/../g)!.map((pair) => String.fromCharCode(parseInt(pair, 16))).join('');
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeInvitation(code: string): { roomId: string; secret: string } | null {
  if (!/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const binary = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
    if (binary.length !== 28 && binary.length !== 40) return null;
    const hex = Array.from(binary, (byte) => byte.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    const id = hex.slice(0, 32);
    const roomId = `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
    return { roomId, secret: hex.slice(32) };
  } catch { return null; }
}

export function parseInvitationHash(hash: string): { roomId: string; secret: string } | null {
  const values = new URLSearchParams(hash.replace(/^#/, ''));
  const compact = values.get('r');
  if (compact) return decodeInvitation(compact);
  const roomId = values.get('room'); const secret = values.get('invite');
  return roomId && secret && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(roomId) && /^(?:[a-f0-9]{24}|[a-f0-9]{48})$/i.test(secret) ? { roomId: roomId.toLowerCase(), secret: secret.toLowerCase() } : null;
}
import { normalizeRoomCode, roomCodeFromPath } from '../game/room-code';

export type Invitation = { roomId: string; secret: string } | { code: string };


export function parseInvitation(value: string, origin: string): Invitation | null {
  const code = normalizeRoomCode(value);
  if (code) return { code };
  try {
    const url = new URL(value, origin);
    const pathCode = roomCodeFromPath(url.pathname);
    return pathCode ? { code: pathCode } : parseInvitationHash(url.hash);
  } catch { return null; }
}
