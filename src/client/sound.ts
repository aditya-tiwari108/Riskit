type Tone = [frequency: number, at: number, duration: number, volume: number];

const melodies = {
  purchase: [[587, 0, .12, .12], [784, .055, .18, .11]],
  rent: [[440, 0, .085, .13], [294, .06, .16, .11]],
  tax: [[294, 0, .15, .17], [196, .075, .15, .09]],
  income: [[523, 0, .11, .08], [659, .055, .14, .11], [880, .1, .15, .09]],
  surprise: [[392, 0, .09, .11], [554, .065, .11, .09], [466, .14, .18, .11]],
  treasure: [[440, 0, .12, .11], [659, .05, .16, .09], [880, .11, .2, .1]],
  jail: [[220, 0, .1, .16], [131, .082, .19, .16]],
  mortgage: [[392, 0, .09, .12], [311, .06, .13, .09]],
  unmortgage: [[311, 0, .09, .12], [392, .06, .13, .09]],
  tradeOffer: [[440, 0, .09, .08], [587, .075, .14, .09]],
  tradeAccept: [[523, 0, .1, .1], [698, .075, .13, .1], [880, .145, .17, .09]],
  tradeDecline: [[392, 0, .09, .09], [349, .085, .15, .08]],
  bid: [[523, 0, .09, .08], [523, .06, .11, .07]],
  build: [[349, 0, .095, .13], [523, .07, .12, .09]],
  hotel: [[349, 0, .1, .12], [523, .075, .11, .1], [698, .15, .17, .1]],
  sellBuilding: [[523, 0, .1, .1], [392, .068, .12, .09]],
  turn: [[659, 0, .12, .09], [784, .1, .18, .1]],
  start: [[392, 0, .14, .11], [523, .1, .14, .1], [659, .2, .19, .12]],
  finish: [[523, 0, .2, .12], [659, .11, .2, .1], [784, .22, .24, .1], [1047, .32, .25, .08]],
  chatIn: [[784, 0, .09, .06], [659, .055, .09, .055]],
  chatOut: [[659, 0, .08, .055], [784, .045, .08, .05]],
} satisfies Record<string, Tone[]>;

export type Sound = keyof typeof melodies | 'dice' | 'diceSettle' | 'move' | 'land';
let audio: AudioContext | undefined;
let output: GainNode | undefined;
let noise: AudioBuffer | undefined;
let enabled: boolean | undefined;

function soundEnabled() {
  if (enabled !== undefined) return enabled;
  try { return localStorage.getItem('riskit-sound') !== 'off'; } catch { return true; }
}

export function unlockSound() {
  if (!soundEnabled()) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = .48;
      output.connect(audio.destination);
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* Game controls remain available when audio is unsupported. */ }
}

export function setSoundEnabled(next: boolean) {
  enabled = next;
  try { localStorage.setItem('riskit-sound', next ? 'on' : 'off'); } catch { /* Keep the setting for this session. */ }
  if (output && audio) output.gain.setTargetAtTime(next ? .48 : 0, audio.currentTime, .015);
  if (next) unlockSound();
}

function envelope(context: AudioContext, destination: AudioNode, at: number, duration: number, volume: number) {
  const gain = context.createGain();
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + .009);
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
  gain.connect(destination);
  return gain;
}

function playTap(context: AudioContext, destination: AudioNode, at: number, pitch: number, volume: number, duration: number) {
  if (!noise) {
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * .08), context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  const source = context.createBufferSource();
  source.buffer = noise;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = pitch;
  filter.Q.value = 1.2;
  const gain = envelope(context, destination, at, duration, volume);
  source.connect(filter).connect(gain);
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  source.start(at);
  source.stop(at + duration);
}

export function playSound(kind: Sound, delay = 0) {
  if (!soundEnabled() || !audio || !output || audio.state !== 'running') return;
  try {
    const context = audio;
    const destination = output;
    const now = context.currentTime + delay;
    if (kind === 'dice') {
      [0, .075, .17, .29].forEach((offset, index) => playTap(context, destination, now + offset, 1050 - index * 160, .28, .06));
    } else if (kind === 'diceSettle') {
      playTap(context, destination, now, 420, .27, .075);
      playTap(context, destination, now + .035, 615, .18, .065);
    } else if (kind === 'move' || kind === 'land') {
      playTap(context, destination, now, kind === 'move' ? 750 : 490, kind === 'move' ? .13 : .22, .07);
    } else {
      for (const [frequency, offset, duration, volume] of melodies[kind]) {
        const tone = context.createOscillator();
        const gain = envelope(context, destination, now + offset, duration, volume);
        tone.type = 'triangle';
        tone.frequency.value = frequency;
        tone.connect(gain);
        tone.onended = () => { tone.disconnect(); gain.disconnect(); };
        tone.start(now + offset);
        tone.stop(now + offset + duration);
      }
    }
  } catch { /* Sound must never delay or interrupt a turn. */ }
}
