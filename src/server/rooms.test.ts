import { expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { defaultSettings } from '../game/types';
import { actInRoom, createRoom, getRoom, joinRoom, startRoom, type RoomStore, type StoredRoom } from './rooms';

class MemoryStore implements RoomStore {
  room: StoredRoom | null = null;
  requests = new Set<string>();
  async create(room: StoredRoom) { this.room = structuredClone(room); }
  async load(id: string) { return this.room?.id === id ? structuredClone(this.room) : null; }
  async listPublic() { return []; }
  async leaveLobby() { throw new Error('Not used in this test'); }
  async join(id: string, userId: string, name: string, inviteHash: string | null) {
    const room = this.room;
    if (!room || room.id !== id || (room.settings.privateRoom && room.inviteHash !== inviteHash)) throw new Error('Access denied');
    if (!room.seats.some((seat) => seat.userId === userId)) {
      if (room.status !== 'lobby' || room.seats.length >= room.settings.maxPlayers) throw new Error('Room unavailable');
      room.seats.push({ id: crypto.randomUUID(), userId, name, isBot: false }); room.version++;
    }
    return structuredClone(room);
  }
  async compareAndSwap(id: string, expectedVersion: number, next: StoredRoom, requestId: string) {
    if (this.requests.has(requestId)) return 'duplicate' as const;
    if (!this.room || this.room.id !== id || this.room.version !== expectedVersion) return 'conflict' as const;
    this.requests.add(requestId); this.room = structuredClone(next); return 'saved' as const;
  }
}

it('keeps private rooms and hidden card order away from outsiders, and rejects stale commands', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, randomizeOrder: false } });
  const id = created.room.id;
  await expect(getRoom(store, 'stranger', id)).rejects.toThrow();
  await expect(joinRoom(store, 'guest', id, 'Guest', null)).rejects.toThrow();
  await joinRoom(store, 'guest', id, 'Guest', created.inviteSecret);
  const started = await startRoom(store, 'host', id, crypto.randomUUID());
  expect(started.state).not.toHaveProperty('deckOrder');
  expect(started).not.toHaveProperty('inviteHash');
  const result = await actInRoom(store, 'host', id, started.version, crypto.randomUUID(), { type: 'roll' });
  expect(result.version).toBe(started.version + 1);
  await expect(actInRoom(store, 'host', id, started.version, crypto.randomUUID(), { type: 'roll' })).rejects.toThrow('refresh');
});
