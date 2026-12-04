import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.resetModules(); });

const buffer = { duration: 2.4 };

function mockAudio(decode: () => Promise<typeof buffer>) {
  const source = { buffer: null, connect: vi.fn(), start: vi.fn() };
  const load = vi.fn(async () => new Response(new ArrayBuffer(1)));
  const decodeAudio = vi.fn(decode);
  vi.stubGlobal('fetch', load);
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 3;
    createGain() { return { gain: { value: 0 }, connect() {} }; }
    createBufferSource() { return source; }
    decodeAudioData() { return decodeAudio(); }
  });
  return { source, load, decodeAudio };
}

it('starts the preloaded purchase cue just before its first note', async () => {
  const { source, load, decodeAudio } = mockAudio(async () => buffer);
  const { unlockSound, playSound } = await import('./sound');
  unlockSound();
  expect(load).toHaveBeenCalledWith('/sounds/purchase.mp3');
  await vi.waitFor(() => expect(decodeAudio).toHaveBeenCalledTimes(7));
  expect(playSound('purchase')).toBe(true);
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledExactlyOnceWith(3, .075));
  expect(source.buffer).toBe(buffer);
});

it('does not play a purchase cue that finished decoding too late', async () => {
  let finishDecoding!: (clip: typeof buffer) => void;
  const clip = new Promise<typeof buffer>((resolve) => { finishDecoding = resolve; });
  const { source, decodeAudio } = mockAudio(() => clip);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(100);
  const { unlockSound, playSound } = await import('./sound');
  unlockSound();
  playSound('purchase');
  await vi.waitFor(() => expect(decodeAudio).toHaveBeenCalledTimes(7));
  clock.mockReturnValue(600);
  finishDecoding(buffer);
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(source.start).not.toHaveBeenCalled();
});
