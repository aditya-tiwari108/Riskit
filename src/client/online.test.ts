import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function demoClient() {
  vi.stubEnv('VITE_RISKIT_LOCAL_DEMO', '1');
  vi.stubGlobal('localStorage', { getItem: () => 'demo-user' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { onLine: true });
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  return { fetch, ...await import('./online') };
}

it('retries a lost action with its original ID and restores omitted data from the sending snapshot', async () => {
  const { fetch, roomRequest } = await demoClient();
  const body = { type: 'act', requestId: crypto.randomUUID(), roomId: 'room', version: 4, command: { type: 'roll' } };
  const previous = { id: 'room', mapKey: 'cached', map: { name: 'Board' }, chat: [{ id: 'tail' }] };
  fetch.mockResolvedValueOnce(Response.json(previous))
    .mockRejectedValueOnce(new TypeError('connection reset'))
    .mockResolvedValueOnce(Response.json({ id: 'room', mapKey: 'cached', state: { phase: 'buy' }, version: 5 }));
  const snapshot = await roomRequest<import('./online').RoomView>({ type: 'get', roomId: 'room' });
  vi.useFakeTimers();
  const action = roomRequest(body, snapshot);
  await vi.advanceTimersByTimeAsync(700);
  expect(await action).toMatchObject({ ...previous, state: { map: previous.map, phase: 'buy' }, version: 5 });
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2][1].body).toBe(fetch.mock.calls[1][1].body);
  expect(fetch.mock.calls[2][1].headers).toMatchObject({ 'x-riskit-retry': '1', 'x-riskit-map': 'cached', 'x-riskit-chat': 'tail' });
});

it('does not repeat room creation or retry a rejected move', async () => {
  const { fetch, roomRequest, RoomConnectionError } = await demoClient();
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ error: 'Invalid move' }, { status: 400 }));
  await expect(roomRequest({ type: 'create' })).rejects.toBeInstanceOf(RoomConnectionError);
  await expect(roomRequest({ type: 'act', requestId: crypto.randomUUID() })).rejects.toThrow('Invalid move');
  expect(fetch).toHaveBeenCalledTimes(2);
});
