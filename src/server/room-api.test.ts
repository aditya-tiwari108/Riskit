import { afterEach, expect, it, vi } from 'vitest';
import roomApi from '../../api/room';
import { fourFrontiers } from '../game/preset-boards';
import { defaultSettings } from '../game/types';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: '10000000-0000-4000-8000-000000000001' } } }) },
    rpc,
  }),
}));

afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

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
