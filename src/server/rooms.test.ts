import { expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { defaultSettings } from '../game/types';
import { actInRoom, addBot, continueBots, createRoom, getRoom, joinRoom, joinRoomByCode, rematchRoom, selectToken, sendChat, startRoom, updateLobby, type RoomStore, type StoredRoom } from './rooms';
import { landmarkStakes } from '../game/preset-boards';

class MemoryStore implements RoomStore {
  room: StoredRoom | null = null;
  requests = new Set<string>();
  async create(room: StoredRoom) { this.room = structuredClone(room); }
  async load(id: string) { return this.room?.id === id ? structuredClone(this.room) : null; }
  async listPublic() { return []; }
  async leaveRoom() { throw new Error('Not used in this test'); }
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

it('moves Manchester and $300 together when a bot accepts an offer', async () => {
  const store = new MemoryStore();
  const { room } = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, allowBots: true, randomizeOrder: false } });
  await addBot(store, 'host', room.id, 'Bot', crypto.randomUUID());
  const started = await startRoom(store, 'host', room.id, crypto.randomUUID());
  const bot = started.seats.find((seat) => seat.isBot)!;
  const host = started.yourSeatId!;
  store.room!.state!.holdings.cedar.owner = bot.id;
  const offered = await actInRoom(store, 'host', room.id, started.version, crypto.randomUUID(), {
    type: 'propose-trade', offer: { to: bot.id, giveCash: 300, receiveCash: 0, giveProperties: [], receiveProperties: ['cedar'], giveCards: [], receiveCards: [] },
  });
  expect(offered.state?.trade?.receiveProperties).toEqual(['cedar']);
  const accepted = await continueBots(store, 'host', room.id, offered.version, crypto.randomUUID());
  expect(accepted.state?.lastTrade).toEqual({ from: host, to: bot.id, status: 'accepted' });
  expect(accepted.state?.holdings.cedar.owner).toBe(host);
  expect(accepted.state?.players.map((player) => player.cash)).toEqual([1200, 1800]);
  await expect(continueBots(store, 'host', room.id, offered.version, crypto.randomUUID())).rejects.toThrow('room changed');
  expect((await getRoom(store, 'host', room.id)).state).toMatchObject({ holdings: { cedar: { owner: host } }, players: [{ cash: 1200 }, { cash: 1800 }] });
});

it('joins a private room by its short code and rejects incorrect codes', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  const code = created.inviteSecret;
  expect(code).toHaveLength(8);
  const wrongCode = (code[0] === 'a' ? 'b' : 'a') + code.slice(1);
  await expect(joinRoomByCode(store, 'guest', wrongCode, 'Guest')).rejects.toThrow();
  const guest = await joinRoomByCode(store, 'guest', code.toUpperCase(), 'Guest');
  expect(guest.id).toBe(created.room.id);
  expect(guest.seats).toHaveLength(2);
  expect(guest).not.toHaveProperty('inviteSecret');
});

it('keeps lobby token choices in sync and rejects a color claimed by another seat', async () => {
  const store = new MemoryStore();
  const { room, inviteSecret } = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  await joinRoomByCode(store, 'guest', inviteSecret, 'Guest');
  const claims = await Promise.allSettled([
    selectToken(store, 'host', room.id, crypto.randomUUID(), 'orchid'),
    selectToken(store, 'guest', room.id, crypto.randomUUID(), 'orchid'),
  ]);
  expect(claims.map((claim) => claim.status).sort()).toEqual(['fulfilled', 'rejected']);
  const host = await getRoom(store, 'host', room.id);
  const guest = await getRoom(store, 'guest', room.id);
  expect(host.seats).toEqual(guest.seats);
  expect(host.seats.filter((seat) => seat.token === 'orchid')).toHaveLength(1);
  await startRoom(store, 'host', room.id, crypto.randomUUID());
  await expect(selectToken(store, 'host', room.id, crypto.randomUUID(), 'lagoon')).rejects.toThrow('already started');
});

it('publishes the drawn card to other players without revealing the deck order', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, randomizeOrder: false } });
  const id = created.room.id;
  await joinRoomByCode(store, 'guest', created.inviteSecret, 'Guest');
  const started = await startRoom(store, 'host', id, crypto.randomUUID());
  const state = store.room!.state!;
  state.players[0].position = 7;
  state.phase = 'card';
  state.pendingDeck = 'chance';
  state.deckOrder.chance = ['back'];
  await actInRoom(store, 'host', id, started.version, crypto.randomUUID(), { type: 'draw' });
  const guest = await getRoom(store, 'guest', id);
  expect(guest.state?.cardDraws).toEqual([{ id: expect.any(String), playerId: started.yourSeatId, deckId: 'chance', cardId: 'back' }]);
  expect(guest.state?.players[0].position).toBe(4);
  expect(guest.state).not.toHaveProperty('deckOrder');
});

it('syncs chat for room members and rejects outsiders, empty messages and duplicates', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  await joinRoom(store, 'guest', created.room.id, 'Guest', created.inviteSecret);
  const id = crypto.randomUUID();
  const sent = await sendChat(store, 'host', created.room.id, id, '  Hello!  ');
  expect(sent.chat[0]).toMatchObject({ id, name: 'Host', text: 'Hello!' });
  expect((await getRoom(store, 'guest', created.room.id)).chat).toEqual(sent.chat);
  expect((await sendChat(store, 'host', created.room.id, id, 'Hello!')).chat).toHaveLength(1);
  await expect(sendChat(store, 'stranger', created.room.id, crypto.randomUUID(), 'Hello')).rejects.toThrow();
  await expect(sendChat(store, 'host', created.room.id, crypto.randomUUID(), '   ')).rejects.toThrow();
});

it('retries a chat message if another room update wins the race', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  const save = store.compareAndSwap.bind(store);
  let raced = false;
  store.compareAndSwap = async (id, version, next, requestId) => {
    if (!raced && store.room) { raced = true; store.room.version++; }
    return save(id, version, next, requestId);
  };
  const result = await sendChat(store, 'host', created.room.id, crypto.randomUUID(), 'Ready?');
  expect(result.version).toBe(2);
  expect(result.chat[0].text).toBe('Ready?');
});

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

it('syncs host lobby settings while rejecting stale, non-host and invalid changes', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  const joined = await joinRoom(store, 'guest', created.room.id, 'Guest', created.inviteSecret);
  const updatedSettings = { ...joined.settings, startingCash: 2000, passStartCash: 300, maxPlayers: 3 };
  await expect(updateLobby(store, 'guest', joined.id, joined.version, crypto.randomUUID(), { settings: updatedSettings, map: classicMap })).rejects.toThrow('Only the host');
  await expect(updateLobby(store, 'host', joined.id, created.room.version, crypto.randomUUID(), { settings: updatedSettings, map: classicMap })).rejects.toThrow('refresh');
  await expect(updateLobby(store, 'host', joined.id, joined.version, crypto.randomUUID(), { settings: { ...updatedSettings, maxPlayers: 1 }, map: classicMap })).rejects.toThrow();
  const changed = await updateLobby(store, 'host', joined.id, joined.version, crypto.randomUUID(), { settings: updatedSettings, map: classicMap });
  expect((await getRoom(store, 'guest', joined.id)).settings).toMatchObject({ startingCash: 2000, passStartCash: 300 });
  const third = await joinRoom(store, 'third', joined.id, 'Third', created.inviteSecret);
  await expect(updateLobby(store, 'host', joined.id, third.version, crypto.randomUUID(), { settings: { ...updatedSettings, maxPlayers: 2 }, map: classicMap })).rejects.toThrow('Remove players');
  await startRoom(store, 'host', joined.id, crypto.randomUUID());
  await expect(updateLobby(store, 'host', joined.id, changed.version + 2, crypto.randomUUID(), { settings: updatedSettings, map: classicMap })).rejects.toThrow('waiting room');
});

it('publishes bot actions separately until a human can take their turn', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, allowBots: true, auction: false, randomizeOrder: false } });
  await addBot(store, 'host', created.room.id, 'Bot', crypto.randomUUID());
  await startRoom(store, 'host', created.room.id, crypto.randomUUID());
  if (!store.room?.state) throw new Error('Game did not start');
  store.room.state.phase = 'end';
  const handedOff = await actInRoom(store, 'host', created.room.id, store.room.version, crypto.randomUUID(), { type: 'end' });
  expect(handedOff.state?.current).toBe(1);
  expect(handedOff.state?.phase).toBe('roll');
  expect(handedOff.state?.dice).toBeNull();
  let version = handedOff.version;
  const first = await continueBots(store, 'host', created.room.id, version, crypto.randomUUID());
  expect(first.state?.log.some((entry) => entry.startsWith('Bot rolled '))).toBe(true);
  expect(first.state?.players[1].position).not.toBe(0);
  expect(first.version).toBe(version + 1);
  version = first.version;
  for (let step = 0; step < 30; step++) {
    const current = await getRoom(store, 'host', created.room.id);
    if (!current.state) throw new Error('Game disappeared');
    if (!current.state.players[current.state.current].isBot && current.state.phase === 'roll') break;
    const next = await continueBots(store, 'host', created.room.id, version, crypto.randomUUID());
    expect(next.version).toBe(version + 1);
    version = next.version;
  }
  const result = await getRoom(store, 'host', created.room.id);
  expect(result.state?.players[result.state.current].name).toBe('Host');
});

it('lets a player concede and the host open a new match with new settings under the same code', async () => {
  const store = new MemoryStore();
  const { room, inviteSecret } = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: defaultSettings });
  const guest = await joinRoomByCode(store, 'guest', inviteSecret, 'Guest');
  const started = await startRoom(store, 'host', room.id, crypto.randomUUID());
  await expect(rematchRoom(store, 'host', room.id, crypto.randomUUID())).rejects.toThrow('Finish this match');
  const finished = await actInRoom(store, 'guest', room.id, started.version, crypto.randomUUID(), { type: 'concede' });
  expect(finished.state).toMatchObject({ phase: 'finished', winner: started.yourSeatId });
  await expect(rematchRoom(store, 'guest', room.id, crypto.randomUUID())).rejects.toThrow('Only the host');
  const lobby = await rematchRoom(store, 'host', room.id, crypto.randomUUID());
  expect(lobby).toMatchObject({ id: room.id, status: 'lobby', state: null, seats: started.seats });
  const changed = await updateLobby(store, 'host', room.id, lobby.version, crypto.randomUUID(), {
    settings: { ...lobby.settings, startingCash: 3000 }, map: landmarkStakes,
  });
  expect(changed.map.name).toBe('Landmark Stakes');
  const rematch = await startRoom(store, 'host', room.id, crypto.randomUUID());
  const returned = await joinRoomByCode(store, 'guest', inviteSecret, 'Guest');
  expect(returned.yourSeatId).toBe(guest.yourSeatId);
  expect(returned.map).toEqual(rematch.map);
  expect(rematch.map.spaces).toEqual(rematch.state?.map.spaces);
  expect(rematch.state?.players.every((player) => !player.bankrupt && player.cash === 3000 && player.position === 0)).toBe(true);
});

it('synchronizes simultaneous bids and charges only the winner when the auction closes', async () => {
  const store = new MemoryStore();
  const { room, inviteSecret } = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, randomizeOrder: false } });
  const guest = await joinRoomByCode(store, 'guest', inviteSecret, 'Guest');
  const started = await startRoom(store, 'host', room.id, crypto.randomUUID());
  store.room!.state!.phase = 'buy';
  store.room!.state!.pendingSpace = 'cobbler';
  const opened = await actInRoom(store, 'host', room.id, started.version, crypto.randomUUID(), { type: 'decline' });
  const auctionId = opened.state!.auction!.id;
  const ready = (user: string) => actInRoom(store, user, room.id, opened.version, crypto.randomUUID(), { type: 'auction-ready', auctionId });
  await Promise.all([ready('host'), ready('guest')]);
  const startedAuction = store.room!.state!.auction!;
  if (!startedAuction.id) throw new Error('Timed auction did not start');
  expect(startedAuction.waiting).toBeUndefined();
  startedAuction.startsAt = Date.now() - 1;
  const bid = (user: string, amount: number) => actInRoom(store, user, room.id, opened.version, crypto.randomUUID(), { type: 'auction', auctionId, bid: amount });
  await Promise.allSettled([bid('host', 20), bid('guest', 30)]);
  expect(store.room!.state!.auction).toMatchObject({ highestBidder: guest.yourSeatId, bid: 30 });
  expect(store.room!.state!.players.every((player) => player.cash === 1500)).toBe(true);
  const auction = store.room!.state!.auction!;
  if (!auction.id) throw new Error('Timed auction did not open');
  auction.closesAt = Date.now() - 1;
  const [hostView, guestView] = await Promise.all([getRoom(store, 'host', room.id), getRoom(store, 'guest', room.id)]);
  expect(hostView.state).toEqual(guestView.state);
  expect(hostView.state!.holdings.cobbler.owner).toBe(guest.yourSeatId);
  expect(hostView.state!.players.map((player) => player.cash)).toEqual([1500, 1470]);
  expect(hostView.state!.phase).toBe('end');
  await expect(bid('host', 40)).rejects.toThrow('auction has ended');
});

it('keeps a room progressing while a recipient reviews and accepts an offer', async () => {
  const store = new MemoryStore();
  const created = await createRoom(store, 'host', { name: 'Host', map: classicMap, settings: { ...defaultSettings, randomizeOrder: false } });
  const guest = await joinRoom(store, 'guest', created.room.id, 'Guest', created.inviteSecret);
  await startRoom(store, 'host', created.room.id, crypto.randomUUID());
  if (!store.room?.state) throw new Error('Game did not start');
  store.room.state.phase = 'end';
  const offered = await actInRoom(store, 'host', created.room.id, store.room.version, crypto.randomUUID(), { type: 'propose-trade', offer: { to: guest.yourSeatId, giveCash: 40, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] } });
  const nextTurn = await actInRoom(store, 'host', created.room.id, offered.version, crypto.randomUUID(), { type: 'end' });
  expect(nextTurn.state?.players[nextTurn.state.current].name).toBe('Guest');
  expect(nextTurn.state?.trade?.to).toBe(guest.yourSeatId);
  const reviewed = await actInRoom(store, 'guest', created.room.id, nextTurn.version, crypto.randomUUID(), { type: 'review-trade', tradeId: nextTurn.state!.trade!.id, active: true });
  expect(reviewed.state?.trade?.reviewingUntil).toBeGreaterThan(Date.now());
  const accepted = await actInRoom(store, 'guest', created.room.id, reviewed.version, crypto.randomUUID(), { type: 'respond-trade', accept: true });
  expect(accepted.state?.trade).toBeNull();
  expect(accepted.state?.phase).toBe('roll');
  expect(accepted.state?.players.map((player) => player.cash)).toEqual([1460, 1540]);
  expect((await getRoom(store, 'host', created.room.id)).state?.players.map((player) => player.cash)).toEqual([1460, 1540]);
});
