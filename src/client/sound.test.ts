import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

it('starts the preloaded purchase cue at the beginning of its buffer', async () => {
  const buffer = { duration: 2.4 };
  const source = { buffer: null, connect: vi.fn(), start: vi.fn() };
  const load = vi.fn(async () => new Response(new ArrayBuffer(1)));
  vi.stubGlobal('fetch', load);
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 3;
    createGain() { return { gain: { value: 0 }, connect() {} }; }
    createBufferSource() { return source; }
    async decodeAudioData() { return buffer; }
  });
  const { unlockSound, playSound } = await import('./sound');
  unlockSound();
  expect(load).toHaveBeenCalledWith('/sounds/purchase.mp3');
  expect(playSound('purchase')).toBe(true);
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledExactlyOnceWith(3, 0));
  expect(source.buffer).toBe(buffer);
});
