import { z } from 'zod';
import { parseMap } from '../game/map-schema.ts';
import { validateMap } from '../game/validate-map.ts';
import type { BoardMap, GameSettings } from '../game/types';
import { auctionReady, autoPayDebt, newGame, resolveAuction, secureRandomInt, type GameState } from '../game/turns.ts';
import { randomizePreset } from '../game/randomized-presets.ts';
import { newRoomCode, normalizeRoomCode } from '../game/room-code.ts';
import { advanceBots, applyCommand, parseGameCommand, publicGameState } from './commands.ts';
import { tokens, type TokenId } from '../game/tokens.ts';

export type Seat = { id: string; userId: string | null; name: string; isBot: boolean; token?: TokenId; away?: boolean };
export type ChatMessage = { id: string; seatId: string; name: string; text: string; createdAt: string };
export type StoredRoom = { id: string; hostId: string; inviteHash: string; settings: GameSettings; map: BoardMap; status: 'lobby' | 'playing'; seats: Seat[]; state: GameState | null; version: number; chat?: ChatMessage[] };
export type PublicRoom = { id: string; hostName: string; mapName: string; players: number; maxPlayers: number };

/** Each mutation must be transactional. compareAndSwap must atomically record requestId. */
export interface RoomStore {
  create(room: StoredRoom): Promise<void>;
  load(id: string): Promise<StoredRoom | null>;
  join(id: string, userId: string, name: string, inviteHash: string | null): Promise<StoredRoom>;
  leaveRoom(id: string, userId: string): Promise<void>;
  listPublic(): Promise<PublicRoom[]>;
  compareAndSwap(id: string, expectedVersion: number, next: StoredRoom, requestId: string): Promise<'saved' | 'conflict' | 'duplicate'>;
}

const settingsSchema = z.strictObject({
  maxPlayers: z.number().int().min(2).max(8), privateRoom: z.boolean(), allowBots: z.boolean(),
  doubleSetRent: z.boolean(), vacationCash: z.boolean(), vacationSkipTurn: z.boolean().optional(), auction: z.boolean(), noRentInJail: z.boolean(),
  mortgage: z.boolean(), evenBuild: z.boolean(), startingCash: z.number().int().min(0).max(1000000), passStartCash: z.number().int().min(0).max(1000000).optional(), randomizeOrder: z.boolean(),
});
const nicknameSchema = z.string().trim().min(1).max(30);
const requestIdSchema = z.string().uuid();
async function hash(value: string) { const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)); return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''); }

// Derive a UUIDv8 so code lookup uses the existing room primary key.
async function idFromCode(code: string): Promise<string> {
  const digest = await hash(`riskit:room:${code}`);
  const variant = (8 | (parseInt(digest[16], 16) & 3)).toString(16);
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-${variant}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

export class RoomIdConflict extends Error {}
export class RoomCreationLimit extends Error {
  constructor(reason: 'active' | 'daily' = 'active') {
    super(reason === 'active' ? 'Your rooms are all in use. Leave one before starting another.'
      : 'You’ve reached the limit of 10 rooms in 24 hours. You can still join an existing room.');
  }
}
function requireMember(room: StoredRoom | null, userId: string): { room: StoredRoom; seat: Seat } {
  const seat = room?.seats.find((item) => item.userId === userId && !item.isBot && !item.away);
  if (!room || !seat) throw new Error('Room not found or access denied.');
  return { room, seat };
}
function safeRoom(room: StoredRoom, userId: string) {
  return { id: room.id, yourSeatId: room.seats.find((seat) => seat.userId === userId)?.id, hostSeatId: room.seats.find((seat) => seat.userId === room.hostId)?.id, settings: room.settings, map: room.state?.map ?? room.map, status: room.status, seats: room.seats.map(({ id, name, isBot, token, away }) => ({ id, name, isBot, token, away })), state: room.state ? publicGameState(room.state) : null, version: room.version, serverTime: Date.now(), chat: room.chat ?? [] };
}

// Only compact already-filtered public views. Older clients keep receiving full snapshots.
export async function roomPayload(view: ReturnType<typeof safeRoom>, mapKey?: string | null, chatId?: string | null) {
  if (!mapKey) return view;
  const key = await hash(JSON.stringify(view.map));
  return {
    ...view, mapKey: key,
    map: key === mapKey ? undefined : view.map,
    state: view.state ? { ...view.state, map: undefined } : null,
    // Chat is append-only with a rolling history. A missed message changes the tail.
    chat: chatId && chatId === view.chat.at(-1)?.id ? undefined : view.chat,
  };
}

function excludeDepartedBidders(state: GameState, seats: Seat[], now: number): GameState {
  const auction = state.auction;
  if (!auction?.id || !auction.waiting || now >= auction.waiting.expiresAt) return state;
  const departed = seats.filter((seat) => seat.away && auction.bidders.includes(seat.id)).map((seat) => seat.id);
  if (!departed.length) return state;
  const next = { ...state, auction: { ...auction, bidders: auction.bidders.filter((id) => !departed.includes(id)) } };
  return auctionReady(next, auction.id, departed, now);
}

export async function createRoom(store: RoomStore, userId: string, input: { name: unknown; map: unknown; settings: unknown }) {
  const name = nicknameSchema.parse(input.name); const settings = settingsSchema.parse(input.settings);
  const map = parseMap(input.map);
  if (!map || validateMap(map).length) throw new Error('The selected map is not valid.');
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newRoomCode(secureRandomInt);
    const [id, inviteHash] = await Promise.all([idFromCode(code), hash(`riskit:invite:${code}`)]);
    const room: StoredRoom = { id, hostId: userId, inviteHash, settings, map, status: 'lobby', seats: [{ id: crypto.randomUUID(), userId, name, isBot: false }], state: null, version: 0 };
    try {
      await store.create(room);
      return { room: safeRoom(room, userId), inviteSecret: code };
    } catch (error) {
      if (!(error instanceof RoomIdConflict)) throw error;
    }
  }
  throw new Error('Could not reserve a room code. Try again.');
}

export async function joinRoomByCode(store: RoomStore, userId: string, input: string, name: unknown) {
  const code = normalizeRoomCode(input);
  if (!code) throw new Error('Invalid room code.');
  const [id, inviteHash] = await Promise.all([idFromCode(code), hash(`riskit:invite:${code}`)]);
  const room = await store.join(id, userId, nicknameSchema.parse(name), inviteHash);
  requireMember(room, userId);
  return safeRoom(room, userId);
}

export async function joinRoom(store: RoomStore, userId: string, id: string, name: unknown, secret: string | null) {
  const cleaned = nicknameSchema.parse(name);
  const code = secret && normalizeRoomCode(secret);
  if (secret !== null && !code && !/^(?:[a-f0-9]{24}|[a-f0-9]{48})$/.test(secret)) throw new Error('Invalid invitation.');
  const room = await store.join(id, userId, cleaned, secret ? await hash(code ? `riskit:invite:${code}` : secret) : null);
  requireMember(room, userId);
  return safeRoom(room, userId);
}

export async function getRoom(store: RoomStore, userId: string, id: string) {
  const { room } = requireMember(await store.load(id), userId);
  if (!room.state) return safeRoom(room, userId);
  const now = Date.now();
  const state = autoPayDebt(excludeDepartedBidders(resolveAuction(room.state, now), room.seats, now));
  if (state === room.state) return safeRoom(room, userId);
  const next = { ...room, state, version: room.version + 1 };
  const saved = await store.compareAndSwap(id, room.version, next, crypto.randomUUID());
  return safeRoom(saved === 'saved' ? next : requireMember(await store.load(id), userId).room, userId);
}
export async function listPublicRooms(store: RoomStore) { return store.listPublic(); }

export async function sendChat(store: RoomStore, userId: string, id: string, requestId: string, text: unknown) {
  requestIdSchema.parse(requestId);
  const messageText = z.string().trim().min(1).max(300).parse(text);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { room, seat } = requireMember(await store.load(id), userId);
    if (room.chat?.some((message) => message.id === requestId)) return safeRoom(room, userId);
    const message: ChatMessage = { id: requestId, seatId: seat.id, name: seat.name, text: messageText, createdAt: new Date().toISOString() };
    const next = { ...room, chat: [...(room.chat ?? []), message].slice(-100), version: room.version + 1 };
    const result = await store.compareAndSwap(id, room.version, next, requestId);
    if (result === 'saved') return safeRoom(next, userId);
    if (result === 'duplicate') return safeRoom(requireMember(await store.load(id), userId).room, userId);
  }
  throw new Error('The room changed. Please try sending again.');
}

export async function leaveRoom(store: RoomStore, userId: string, id: string) {
  await store.leaveRoom(id, userId);
  return { left: true };
}

export async function selectToken(store: RoomStore, userId: string, id: string, requestId: string, input: unknown) {
  requestIdSchema.parse(requestId);
  const token = tokens.find((item) => item.id === input);
  if (!token) throw new Error('Choose an available token.');
  for (let attempt = 0; attempt < 4; attempt++) {
    const { room, seat } = requireMember(await store.load(id), userId);
    if (room.status !== 'lobby') throw new Error('The game has already started.');
    if (seat.token === token.id) return safeRoom(room, userId);
    if (room.seats.some((player) => player.token === token.id)) throw new Error('That token is taken. Choose another.');
    const seats = room.seats.map((player) => player.id === seat.id ? { ...player, token: token.id } : player);
    const next = { ...room, seats, version: room.version + 1 };
    const result = await store.compareAndSwap(id, room.version, next, requestId);
    if (result === 'saved') return safeRoom(next, userId);
    if (result === 'duplicate') return safeRoom(requireMember(await store.load(id), userId).room, userId);
  }
  throw new Error('The room changed; try choosing again.');
}

export async function updateLobby(store: RoomStore, userId: string, id: string, expectedVersion: number, requestId: string, input: { settings: unknown; map: unknown }) {
  requestIdSchema.parse(requestId);
  const { room } = requireMember(await store.load(id), userId);
  if (room.hostId !== userId || room.status !== 'lobby') throw new Error('Only the host can change a waiting room.');
  if (room.version !== expectedVersion) throw new Error('The room changed; refresh and try again.');
  const settings = settingsSchema.parse(input.settings);
  if (settings.maxPlayers < room.seats.length) throw new Error('Remove players before reducing the room size.');
  if (!settings.allowBots && room.seats.some((seat) => seat.isBot)) throw new Error('Remove bots before turning off bots.');
  const map = parseMap(input.map);
  if (!map || validateMap(map).length) throw new Error('The selected map is not valid.');
  const next = { ...room, settings, map, version: room.version + 1 };
  const result = await store.compareAndSwap(id, room.version, next, requestId);
  if (result !== 'saved') throw new Error('The room changed; refresh and try again.');
  return safeRoom(next, userId);
}

export async function addBot(store: RoomStore, userId: string, id: string, name: unknown, requestId: string) {
  requestIdSchema.parse(requestId);
  const { room } = requireMember(await store.load(id), userId);
  if (room.hostId !== userId || room.status !== 'lobby' || !room.settings.allowBots || room.seats.length >= room.settings.maxPlayers) throw new Error('A bot cannot join this room.');
  const next = { ...room, seats: [...room.seats, { id: crypto.randomUUID(), userId: null, name: nicknameSchema.parse(name), isBot: true }], version: room.version + 1 };
  const result = await store.compareAndSwap(id, room.version, next, requestId);
  if (result !== 'saved') throw new Error('The room changed; refresh and try again.');
  return safeRoom(next, userId);
}

export async function removeBot(store: RoomStore, userId: string, id: string, seatId: string, requestId: string) {
  requestIdSchema.parse(requestId);
  const { room } = requireMember(await store.load(id), userId);
  if (room.hostId !== userId || room.status !== 'lobby' || !room.seats.some((seat) => seat.id === seatId && seat.isBot)) throw new Error('This bot cannot be removed.');
  const next = { ...room, seats: room.seats.filter((seat) => seat.id !== seatId), version: room.version + 1 };
  const result = await store.compareAndSwap(id, room.version, next, requestId);
  if (result !== 'saved') throw new Error('The room changed; refresh and try again.');
  return safeRoom(next, userId);
}

export async function startRoom(store: RoomStore, userId: string, id: string, requestId: string) {
  requestIdSchema.parse(requestId);
  const { room } = requireMember(await store.load(id), userId);
  if (room.hostId !== userId || room.status !== 'lobby') throw new Error('Only the host can start a waiting room.');
  const players = room.seats.map(({ id, name, isBot }) => ({ id, name, isBot }));
  const state = newGame(randomizePreset(room.map), room.settings, players);
  const next = { ...room, status: 'playing' as const, state, version: room.version + 1 };
  const result = await store.compareAndSwap(id, room.version, next, requestId);
  if (result !== 'saved') throw new Error(result === 'duplicate' ? 'This request was already applied; refresh the room.' : 'The room changed; refresh and try again.');
  return safeRoom(next, userId);
}

export async function rematchRoom(store: RoomStore, userId: string, id: string, requestId: string) {
  requestIdSchema.parse(requestId);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { room } = requireMember(await store.load(id), userId);
    if (room.hostId !== userId) throw new Error('Only the host can set up the next match.');
    if (room.status === 'lobby') return safeRoom(room, userId);
    if (room.state?.phase !== 'finished') throw new Error('Finish this match before starting another.');
    const next = { ...room, status: 'lobby' as const, state: null, seats: room.seats.filter((seat) => !seat.away), version: room.version + 1 };
    const result = await store.compareAndSwap(id, room.version, next, requestId);
    if (result === 'saved') return safeRoom(next, userId);
  }
  throw new Error('The room changed; refresh and try again.');
}

export async function actInRoom(store: RoomStore, userId: string, id: string, expectedVersion: number, requestId: string, command: unknown) {
  requestIdSchema.parse(requestId);
  const action = parseGameCommand(command);
  const auctionId = action.type === 'auction' || action.type === 'auction-ready' ? action.auctionId : undefined;
  for (let attempt = 0; attempt < 4; attempt++) {
    const { room, seat } = requireMember(await store.load(id), userId);
    if (room.status !== 'playing' || !room.state) throw new Error('The game has not started.');
    if (auctionId && room.state.auction?.id !== auctionId) {
      if (action.type === 'auction-ready') return safeRoom(room, userId);
      throw new Error('This auction has ended.');
    }
    if (room.version !== expectedVersion && !auctionId) break;
    const now = Date.now();
    const state = excludeDepartedBidders(applyCommand(room.state, seat.id, action, secureRandomInt, now), room.seats, now);
    if (state === room.state) return safeRoom(room, userId);
    const next = { ...room, state, version: room.version + 1 };
    const result = await store.compareAndSwap(id, room.version, next, requestId);
    if (result === 'saved') return safeRoom(next, userId);
    if (result === 'duplicate') throw new Error('This request was already applied; refresh the room.');
    if (!auctionId) break;
  }
  throw new Error('The room changed; refresh and try again.');
}

export async function continueBots(store: RoomStore, userId: string, id: string, expectedVersion: number, requestId: string) {
  requestIdSchema.parse(requestId);
  const { room } = requireMember(await store.load(id), userId);
  if (room.status !== 'playing' || !room.state || room.version !== expectedVersion) throw new Error('The room changed; refresh and try again.');
  const now = Date.now();
  const state = excludeDepartedBidders(advanceBots(room.state, secureRandomInt, 1, now), room.seats, now);
  if (state === room.state) return safeRoom(room, userId);
  const next = { ...room, state, version: room.version + 1 };
  const result = await store.compareAndSwap(id, room.version, next, requestId);
  if (result !== 'saved') throw new Error('The room changed; refresh and try again.');
  return safeRoom(next, userId);
}
