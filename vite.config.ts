import { defineConfig } from 'vite';
import { MemoryRoomStore } from './src/server/memory-store';
import { memoryMaps } from './src/server/memory-maps.ts';
import { handleMapRequest, mapRequestSchema } from './src/server/map-library.ts';
import { actInRoom, addBot, continueBots, createRoom, getRoom, joinRoom, joinRoomByCode, leaveRoom, listPublicRooms, rematchRoom, removeBot, roomPayload, selectToken, sendChat, startRoom, updateLobby } from './src/server/rooms';

// This opt-in development middleware is never part of the production application.
export default defineConfig({
  // The official Supabase/Vercel integration uses this public prefix. Server
  // credentials use different names and must never be exposed to the browser.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_SUPABASE_'],
  plugins: [{
    name: 'riskit-local-demo',
    configureServer(server) {
      if (process.env.RISKIT_LOCAL_DEMO !== '1') return;
      const store = new MemoryRoomStore();
      const maps = memoryMaps();
      server.middlewares.use('/api/room', async (request, response) => {
        if (request.method !== 'POST') { response.statusCode = 405; response.end(); return; }
        const user = request.headers['x-riskit-demo-user'];
        if (typeof user !== 'string' || !/^[a-f0-9-]{36}$/.test(user)) { response.statusCode = 401; response.end(); return; }
        let raw = '';
        for await (const chunk of request) { raw += chunk; if (raw.length > 256000) { response.statusCode = 413; response.end(); return; } }
        try {
          const body = JSON.parse(raw); let result: unknown;
          if (request.headers['x-riskit-retry'] && body.requestId && await store.hasRequest(body.roomId, body.requestId)) {
            result = await getRoom(store, user, body.roomId);
          } else switch (body.type) {
            case 'list-maps': case 'get-map': case 'publish-map': case 'unpublish-map':
              result = await handleMapRequest(maps, user, mapRequestSchema.parse(body)); break;
            case 'create': result = await createRoom(store, user, body); break;
            case 'join': result = await joinRoom(store, user, body.roomId, body.name, body.secret); break;
            case 'join-code': result = await joinRoomByCode(store, user, body.code, body.name); break;
            case 'get': result = await getRoom(store, user, body.roomId); break;
            case 'chat': result = await sendChat(store, user, body.roomId, body.requestId, body.text); break;
            case 'list': result = await listPublicRooms(store); break;
            case 'leave-lobby': case 'leave-room': result = await leaveRoom(store, user, body.roomId); break;
            case 'add-bot': result = await addBot(store, user, body.roomId, body.name, body.requestId); break;
            case 'remove-bot': result = await removeBot(store, user, body.roomId, body.seatId, body.requestId); break;
            case 'update-lobby': result = await updateLobby(store, user, body.roomId, body.version, body.requestId, body); break;
            case 'select-token': result = await selectToken(store, user, body.roomId, body.requestId, body.token); break;
            case 'start': result = await startRoom(store, user, body.roomId, body.requestId); break;
            case 'rematch': result = await rematchRoom(store, user, body.roomId, body.requestId); break;
            case 'act': result = await actInRoom(store, user, body.roomId, body.version, body.requestId, body.command); break;
            case 'continue-bots': result = await continueBots(store, user, body.roomId, body.version, body.requestId); break;
            default: throw new Error('Invalid request.');
          }
          if (result && typeof result === 'object' && 'seats' in result) {
            result = await roomPayload(result as Awaited<ReturnType<typeof getRoom>>, request.headers['x-riskit-map']?.toString(), request.headers['x-riskit-chat']?.toString());
          }
          response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify(result));
        } catch (cause) {
          response.statusCode = 400; response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: cause instanceof Error ? cause.message : 'Request failed.' }));
        }
      });
    },
  }],
});
