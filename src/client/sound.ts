import { limitedConnection } from './connection';

const clips = {
  start: 'start', dice: 'dice', turn: 'turn', playerIn: 'player-in', playerOut: 'player-out',
  chatIn: 'chat-in', chatMention: 'chat-mention', chatOut: 'chat-out',
  tradeOffer: 'trade-offer', tradeOfferOther: 'trade-offer-other',
  tradeAccept: 'trade-accept', tradeDecline: 'trade-decline',
  purchase: 'purchase', jail: 'jail-entry', jailRelease: 'jail-release', build: 'build', sellBuilding: 'sell-building',
  rent: 'payment', tax: 'payment', income: 'earnings', card: 'card',
  win: 'win', loss: 'loss', bid: 'bid', mortgage: 'mortgage', unmortgage: 'unmortgage',
} as const;

export type Sound = keyof typeof clips | 'move' | 'land';
type Clip = typeof clips[keyof typeof clips];
const volume = .52;
const buffers = new Map<Clip, Promise<AudioBuffer | undefined>>();
const playing = new Set<AudioBufferSourceNode>();
let audio: AudioContext | undefined;
let output: GainNode | undefined;
let resuming: Promise<void> | undefined;
let noise: AudioBuffer | undefined;
let enabled: boolean | undefined;
let muteRevision = 0;

function soundEnabled() {
  if (enabled !== undefined) return enabled;
  try { return localStorage.getItem('riskit-sound') !== 'off'; } catch { return true; }
}

function loadClip(context: AudioContext, clip: Clip) {
  let pending = buffers.get(clip);
  if (!pending) {
    pending = fetch(`/sounds/${clip}.mp3`).then((response) => {
      if (!response.ok) throw new Error('Sound unavailable.');
      return response.arrayBuffer();
    }).then((bytes) => context.decodeAudioData(bytes)).catch(() => {
      buffers.delete(clip);
      return undefined;
    });
    buffers.set(clip, pending);
  }
  return pending;
}

export function unlockSound() {
  if (!soundEnabled()) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = volume;
      output.connect(audio.destination);
      if (!limitedConnection()) {
        for (const clip of ['dice', 'start', 'turn', 'purchase', 'payment', 'earnings', 'jail-entry'] as const) {
          void loadClip(audio, clip);
        }
      }
    }
    if (audio.state !== 'running' && !resuming) {
      resuming = audio.resume().catch(() => {}).finally(() => { resuming = undefined; });
    }
  } catch { /* Game controls remain available when audio is unsupported. */ }
}

export function setSoundEnabled(next: boolean) {
  enabled = next;
  muteRevision++;
  try { localStorage.setItem('riskit-sound', next ? 'on' : 'off'); } catch { /* Keep the setting for this session. */ }
  if (output && audio) output.gain.setTargetAtTime(next ? volume : 0, audio.currentTime, .015);
  if (next) unlockSound();
  else for (const source of playing) source.stop();
}

// The pack has no movement or landing sample.
const taps = { move: [750, .13], land: [490, .22] } as const;
function playTap(context: AudioContext, destination: AudioNode, at: number, pitch: number, strength: number) {
  const duration = .075;
  if (!noise) {
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = 1.2;
  const gain = context.createGain();
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(strength, at + .009);
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
  source.connect(filter).connect(gain).connect(destination);
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  source.start(at);
  source.stop(at + duration);
}

export function playSound(kind: Sound, delay = 0) {
  const context = audio;
  const destination = output;
  if (!soundEnabled() || !context || !destination || (context.state !== 'running' && !resuming)) return false;
  const scheduledAt = context.currentTime + delay;
  const revision = muteRevision;
  if (kind === 'move' || kind === 'land') {
    const [pitch, strength] = taps[kind];
    try { playTap(context, destination, scheduledAt, pitch, strength); } catch { /* Audio is optional. */ }
    return true;
  }
  const started = performance.now();
  // Skip the silent lead-in of the purchase recording so the first note lands with the UI.
  const offset = kind === 'purchase' ? .075 : 0;
  const maxWait = kind === 'purchase' ? 150 : 1500;
  void Promise.all([loadClip(context, clips[kind]), resuming]).then(([buffer]) => {
    if (!buffer || revision !== muteRevision || context.state !== 'running' || performance.now() - started > maxWait) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    source.onended = () => { playing.delete(source); source.disconnect(); };
    source.start(Math.max(context.currentTime, scheduledAt), offset);
    playing.add(source);
  }).catch(() => { /* Sound must never delay or interrupt a turn. */ });
  return true;
}
