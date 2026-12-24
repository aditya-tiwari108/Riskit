import { afterEach, expect, it, vi } from 'vitest';
import roomApi from '../../api/room';
import { fourFrontiers } from '../game/preset-boards';
import { defaultSettings } from '../game/types';
import { newGame } from '../game/turns';

const rpc = vi.hoisted(() => vi.fn());
const read = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: '10000000-0000-4000-8000-000000000001' } } }) },
    from: (table: string) => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: () => read(table),
    }),
    rpc,
  }),
}));

afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); read.mockReset(); });

it('recovers an acknowledged roll without replaying it and only omits cached room data', async () => {
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'public-test-key');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'server-test-key');
  const roomId = crypto.randomUUID();
  const userId = '10000000-0000-4000-8000-000000000001';
  const seats = [{ id: 'a', name: 'Ada', userId }, { id: 'b', name: 'Lin', userId: 'guest' }];
  const state = newGame(fourFrontiers, defaultSettings, seats.map(({ id, name }) => ({ id, name })));
  const chat = [{ id: crypto.randomUUID(), text: 'Hello' }];
  const room = { id: roomId, hostId: userId, status: 'playing', seats, state, settings: defaultSettings, version: 9, chat };
  const requestId = crypto.randomUUID();
  read.mockImplementation((table: string) => ({ data: table === 'riskit_requests' ? { request_id: requestId } : { room } }));
  const send = (headers: Record<string, string>, retry = false) => roomApi.fetch(new Request('https://example.test/api/room', {
    method: 'POST', headers: { authorization: 'Bearer test-session', ...headers },
    body: JSON.stringify(retry ? { type: 'act', roomId, version: 8, requestId, command: { type: 'roll' } } : { type: 'get', roomId }),
  }));
  const legacy = await (await send({})).json();
  expect(legacy.state.map).toEqual(legacy.map);
  const first = await (await send({ 'x-riskit-map': 'none' })).json();
  expect(first.map).toEqual(legacy.map);
  expect(first.state).not.toHaveProperty('map');
  const headers = { 'x-riskit-map': first.mapKey, 'x-riskit-chat': chat[0].id, 'x-riskit-retry': '1' };
  const recovered = await (await send(headers, true)).json();
  expect(recovered.version).toBe(9);
  expect(recovered).not.toHaveProperty('map');
  expect(recovered).not.toHaveProperty('chat');
  expect(recovered.state).not.toHaveProperty('deckOrder');
  expect(rpc).not.toHaveBeenCalled();
  state.map.name = 'Changed board';
  chat.push({ id: crypto.randomUUID(), text: 'New message' });
  const changed = await (await send(headers)).json();
  expect(changed.map.name).toBe('Changed board');
  expect(changed.chat).toEqual(chat);
  room.seats = seats.slice(1);
  expect((await send(headers, true)).status).toBe(403);
});

it('explains the room limit without exposing other database errors', async () => {
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'public-test-key');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'server-test-key');
  const create = () => roomApi.fetch(new Request('https://example.test/api/room', {
    method: 'POST',
    headers: { authorization: 'Bearer test-session' },
    body: JSON.stringify({ type: 'create', name: 'Guest', map: fourFrontiers, settings: defaultSettings }),
  }));
  rpc.mockResolvedValueOnce({ error: { code: 'P0001', message: 'Room creation limit reached' } });
  const limited = await create();
  expect(limited.status).toBe(429);
  expect(await limited.json()).toEqual({ error: 'You’ve reached the limit of 10 rooms in 24 hours. You can still join an existing room.' });
  expect(rpc).toHaveBeenCalledTimes(1);

  rpc.mockResolvedValueOnce({ error: { code: 'P0001', message: 'No inactive room to recycle' } });
  const allActive = await create();
  expect(allActive.status).toBe(429);
  expect(await allActive.json()).toEqual({ error: 'Your rooms are all in use. Leave one before starting another.' });

  rpc.mockResolvedValueOnce({ error: { code: 'P0001', message: 'Unexpected database detail' } });
  const unexpected = await create();
  expect(await unexpected.json()).toEqual({ error: 'Could not create the room.' });
});
