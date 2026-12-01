const files = { dice: 'dice', mortgage: 'mortgage', unmortgage: 'unmortgage', money: 'purchase', move: 'move', chatIn: 'chat-in', chatOut: 'chat-out', turn: 'turn', start: 'start' } as const;
type Sound = keyof typeof files;
const cache = new Map<Sound, HTMLAudioElement>();

export function playSound(kind: Sound) {
  try {
    if (localStorage.getItem('riskit-sound') === 'off') return;
    let sound = cache.get(kind);
    if (!sound) {
      sound = new Audio(`/sounds/${files[kind]}.mp3`);
      sound.volume = 0.55;
      cache.set(kind, sound);
    }
    sound.currentTime = 0;
    void sound.play().catch(() => { /* Browsers can block sound until the first interaction. */ });
  } catch { /* Sound must never interrupt the game. */ }
}
