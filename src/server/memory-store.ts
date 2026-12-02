import type { RoomStore, StoredRoom } from './rooms';
import { RoomIdConflict } from './rooms.ts';

/** Local development and tests only; data is lost when the dev server stops. */
export class MemoryRoomStore implements RoomStore {
  private rooms = new Map<string, StoredRoom>();
  private requests = new Set<string>();
  async create(room: StoredRoom) {
    if (this.rooms.has(room.id)) throw new RoomIdConflict();
    this.rooms.set(room.id, structuredClone(room));
  }
  async load(id: string) { const room = this.rooms.get(id); return room ? structuredClone(room) : null; }
  async listPublic() {
    return [...this.rooms.values()].filter((room) => !room.settings.privateRoom && room.status === 'lobby' && room.seats.length < room.settings.maxPlayers).slice(0, 50).map((room) => ({ id: room.id, hostName: room.seats.find((seat) => seat.userId === room.hostId)?.name ?? 'Host', mapName: room.map.name, players: room.seats.length, maxPlayers: room.settings.maxPlayers }));
  }
  async join(id: string, userId: string, name: string, inviteHash: string | null) {
    const room = this.rooms.get(id);
    if (!room || (room.settings.privateRoom && room.inviteHash !== inviteHash)) throw new Error('Room unavailable or invitation invalid.');
    if (!room.seats.some((seat) => seat.userId === userId)) {
      if (room.status !== 'lobby' || room.seats.length >= room.settings.maxPlayers) throw new Error('Room unavailable or invitation invalid.');
      room.seats.push({ id: crypto.randomUUID(), userId, name, isBot: false }); room.version++;
    }
    return structuredClone(room);
  }
  async leaveLobby(id: string, userId: string) {
    const room = this.rooms.get(id);
    if (!room || room.status !== 'lobby' || !room.seats.some((seat) => seat.userId === userId)) throw new Error('Room unavailable.');
    room.seats = room.seats.filter((seat) => seat.userId !== userId);
    const nextHost = room.seats.find((seat) => !seat.isBot && seat.userId);
    if (!nextHost) { this.rooms.delete(id); return; }
    if (room.hostId === userId) room.hostId = nextHost.userId!;
    room.version++;
  }
  async compareAndSwap(id: string, version: number, next: StoredRoom, requestId: string) {
    const key = `${id}:${requestId}`;
    if (this.requests.has(key)) return 'duplicate' as const;
    const room = this.rooms.get(id);
    if (!room || room.version !== version) return 'conflict' as const;
    this.requests.add(key); this.rooms.set(id, structuredClone(next)); return 'saved' as const;
  }
}
