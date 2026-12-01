import { expect, it } from 'vitest';
import { rankedRooms } from './matchmaking';

it('prefers the fullest waiting room and ignores full rooms', () => {
  const rooms = [
    { id: 'two', players: 2, maxPlayers: 4, hostName: 'a', mapName: 'map' },
    { id: 'three', players: 3, maxPlayers: 4, hostName: 'b', mapName: 'map' },
    { id: 'full', players: 4, maxPlayers: 4, hostName: 'c', mapName: 'map' },
  ];
  expect(rankedRooms(rooms).map((room) => room.id)).toEqual(['three', 'two']);
});
