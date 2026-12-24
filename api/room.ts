import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { actInRoom, addBot, continueBots, createRoom, getRoom, joinRoom, joinRoomByCode, leaveRoom, listPublicRooms, rematchRoom, removeBot, roomPayload, RoomCreationLimit, selectToken, sendChat, startRoom, updateLobby } from '../src/server/rooms.ts';
import { SupabaseRoomStore } from '../src/server/supabase-store.ts';
import { handleMapRequest, mapRequests } from '../src/server/map-library.ts';
import { supabaseMaps } from '../src/server/supabase-maps.ts';

const uuid = z.string().uuid();
const bodySchema = z.discriminatedUnion('type', [
  ...mapRequests,
  z.strictObject({ type: z.literal('create'), name: z.string(), map: z.unknown(), settings: z.unknown() }),
  z.strictObject({ type: z.literal('join'), roomId: uuid, name: z.string(), secret: z.string().nullable() }),
  z.strictObject({ type: z.literal('join-code'), code: z.string().max(16), name: z.string() }),
  z.strictObject({ type: z.literal('get'), roomId: uuid }),
  z.strictObject({ type: z.literal('chat'), roomId: uuid, requestId: uuid, text: z.string().min(1).max(300) }),
  z.strictObject({ type: z.literal('list') }),
  z.strictObject({ type: z.literal(['leave-lobby', 'leave-room']), roomId: uuid }),
  z.strictObject({ type: z.literal('room-connection'), roomId: uuid, connectionId: uuid, closed: z.boolean() }),
  z.strictObject({ type: z.literal('add-bot'), roomId: uuid, name: z.string(), requestId: uuid }),
  z.strictObject({ type: z.literal('remove-bot'), roomId: uuid, seatId: uuid, requestId: uuid }),
  z.strictObject({ type: z.literal('update-lobby'), roomId: uuid, version: z.number().int().min(0), requestId: uuid, settings: z.unknown(), map: z.unknown() }),
  z.strictObject({ type: z.literal('select-token'), roomId: uuid, requestId: uuid, token: z.string() }),
  z.strictObject({ type: z.literal(['start', 'rematch']), roomId: uuid, requestId: uuid }),
  z.strictObject({ type: z.literal('act'), roomId: uuid, version: z.number().int().min(0), requestId: uuid, command: z.unknown() }),
  z.strictObject({ type: z.literal('continue-bots'), roomId: uuid, version: z.number().int().min(0), requestId: uuid }),
]);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    const url = process.env.SUPABASE_URL; const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY; const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!url || !publicKey || !secretKey) return json({ error: 'Online rooms are not configured.' }, 503);
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return json({ error: 'Sign in to continue.' }, 401);
    const auth = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return json({ error: 'Your session expired. Sign in again.' }, 401);
    let payload: z.infer<typeof bodySchema>;
    try {
      const raw = await request.text();
      if (raw.length > 256000) return json({ error: 'Request is too large.' }, 413);
      payload = bodySchema.parse(JSON.parse(raw));
    } catch { return json({ error: 'Invalid request.' }, 400); }
    const db = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const store = new SupabaseRoomStore(db); const user = data.user.id;
    try {
      const snapshot = async (view: Awaited<ReturnType<typeof getRoom>>) =>
        json(await roomPayload(view, request.headers.get('x-riskit-map'), request.headers.get('x-riskit-chat')));
      // The first request may have committed even though its response was lost.
      if (request.headers.has('x-riskit-retry') && 'requestId' in payload && 'roomId' in payload &&
          await store.hasRequest(payload.roomId, payload.requestId)) {
        return await snapshot(await getRoom(store, user, payload.roomId));
      }
      switch (payload.type) {
        case 'list-maps': case 'get-map': case 'publish-map': case 'unpublish-map':
          return json(await handleMapRequest(supabaseMaps(db), user, payload));
        case 'create': return json(await createRoom(store, user, payload));
        case 'join': return json(await joinRoom(store, user, payload.roomId, payload.name, payload.secret));
        case 'join-code': return json(await joinRoomByCode(store, user, payload.code, payload.name));
        case 'get': return await snapshot(await getRoom(store, user, payload.roomId));
        case 'chat': return await snapshot(await sendChat(store, user, payload.roomId, payload.requestId, payload.text));
        case 'list': return json(await listPublicRooms(store));
        case 'leave-lobby': case 'leave-room': return json(await leaveRoom(store, user, payload.roomId));
        case 'room-connection':
          await store.trackConnection(payload.roomId, user, payload.connectionId, payload.closed);
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
        case 'add-bot': return await snapshot(await addBot(store, user, payload.roomId, payload.name, payload.requestId));
        case 'remove-bot': return await snapshot(await removeBot(store, user, payload.roomId, payload.seatId, payload.requestId));
        case 'update-lobby': return await snapshot(await updateLobby(store, user, payload.roomId, payload.version, payload.requestId, payload));
        case 'select-token': return await snapshot(await selectToken(store, user, payload.roomId, payload.requestId, payload.token));
        case 'start': return await snapshot(await startRoom(store, user, payload.roomId, payload.requestId));
        case 'rematch': return await snapshot(await rematchRoom(store, user, payload.roomId, payload.requestId));
        case 'act': return await snapshot(await actInRoom(store, user, payload.roomId, payload.version, payload.requestId, payload.command));
        case 'continue-bots': return await snapshot(await continueBots(store, user, payload.roomId, payload.version, payload.requestId));
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The request could not be completed.';
      if (cause instanceof RoomCreationLimit) return json({ error: message }, 429);
      if (message.includes('refresh')) return json({ error: message }, 409);
      if (message.includes('access denied') || message.includes('invitation invalid')) return json({ error: 'Room unavailable or access denied.' }, 403);
      if (cause instanceof z.ZodError) return json({ error: 'Invalid request.' }, 400);
      return json({ error: message }, 400);
    }
  },
};
