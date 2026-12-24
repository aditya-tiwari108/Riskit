import type { RoomStore, StoredRoom } from './rooms';
import { RoomCreationLimit, RoomIdConflict } from './rooms.ts';

const minute = 60_000;

/** Local development and tests only; data is lost when the dev server stops. */
export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, StoredRoom>();
  private updatedAt = new Map<string, number>();
  private requests = new Map<string, Set<string>>();
  async create(room: StoredRoom) {
    if (this.rooms.has(room.id)) throw new RoomIdConflict();
    const now = Date.now();
    const owned = [...this.rooms.values()].filter((candidate) => candidate.hostId === room.hostId);
    if (owned.length >= 10) {
      const reusable = owned.find((candidate) => {
        const idle = now - this.updatedAt.get(candidate.id)!;
        const otherHumans = candidate.seats.some((seat) => seat.userId && seat.userId !== room.hostId && !seat.away);
        return candidate.state?.phase === 'finished' || idle >= 24 * 60 * minute ||
          (!otherHumans && (candidate.status === 'lobby' || idle >= 30 * minute));
      });
      if (!reusable) throw new RoomCreationLimit();
      this.delete(reusable.id);
    }
    this.rooms.set(room.id, structuredClone(room));
    this.updatedAt.set(room.id, now);
  }
  async load(id: string) { const room = this.rooms.get(id); return room ? structuredClone(room) : null; }
  async listPublic() {
    return [...this.rooms.values()].filter((room) => !room.settings.privateRoom && room.status === 'lobby' && room.seats.length < room.settings.maxPlayers).slice(0, 50).map((room) => ({ id: room.id, hostName: room.seats.find((seat) => seat.userId === room.hostId)?.name ?? 'Host', mapName: room.map.name, players: room.seats.length, maxPlayers: room.settings.maxPlayers }));
  }
  async join(id: string, userId: string, name: string, inviteHash: string | null) {
    const room = this.rooms.get(id);
    if (!room || (room.settings.privateRoom && room.inviteHash !== inviteHash)) throw new Error('Room unavailable or invitation invalid.');
    const seat = room.seats.find((item) => item.userId === userId);
    if (!seat) {
      if (room.status !== 'lobby' || room.seats.length >= room.settings.maxPlayers) throw new Error('Room unavailable or invitation invalid.');
      room.seats.push({ id: crypto.randomUUID(), userId, name, isBot: false });
      this.touch(room);
    } else if (seat.away) {
      delete seat.away;
      this.touch(room);
    }
    return structuredClone(room);
  }
  async leaveRoom(id: string, userId: string) {
    const room = this.rooms.get(id);
    if (!room) return;
    const seat = room.seats.find((item) => item.userId === userId);
    if (!seat) throw new Error('Room unavailable.');
    if (seat.away) return;
    if (room.status === 'lobby') room.seats = room.seats.filter((item) => item !== seat);
    else seat.away = true;
    const nextHost = room.seats.find((item) => item.userId && !item.away);
    if (!nextHost?.userId) { this.delete(id); return; }
    if (room.status === 'lobby' && room.hostId === userId) room.hostId = nextHost.userId;
    this.touch(room);
  }
  async hasRequest(id: string, requestId: string) {
    return this.requests.get(id)?.has(requestId) ?? false;
  }
  async compareAndSwap(id: string, version: number, next: StoredRoom, requestId: string) {
    const requests = this.requests.get(id) ?? new Set<string>();
    if (requests.has(requestId)) return 'duplicate' as const;
    const room = this.rooms.get(id);
    if (!room || room.version !== version) return 'conflict' as const;
    requests.add(requestId);
    this.requests.set(id, requests);
    this.rooms.set(id, structuredClone(next));
    this.updatedAt.set(id, Date.now());
    return 'saved' as const;
  }

  private touch(room: StoredRoom) {
    room.version++;
    this.updatedAt.set(room.id, Date.now());
  }

  private delete(id: string) {
    this.rooms.delete(id);
    this.updatedAt.delete(id);
    this.requests.delete(id);
  }
}
