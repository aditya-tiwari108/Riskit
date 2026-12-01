import type { PublicRoom } from '../server/rooms';

// Fill the busiest waiting room first. The server makes the final admission decision.
export function rankedRooms(rooms: PublicRoom[]): PublicRoom[] {
  return rooms.filter((room) => room.players < room.maxPlayers)
    .sort((a, b) => b.players - a.players || (a.maxPlayers - a.players) - (b.maxPlayers - b.players));
}
