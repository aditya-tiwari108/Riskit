import { expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { newGame } from './turns';
import { stepBot } from './bot';

it('lets a bot roll, buy a property, and yield its turn', () => {
  let state = newGame(classicMap, { ...defaultSettings, randomizeOrder: false, allowBots: true }, [{ id: 'bot', name: 'Bot', isBot: true }, { id: 'human', name: 'Human' }]);
  let dice = 0;
  state = stepBot(state, 'bot', () => dice++ ? 1 : 0)!;
  expect(state.phase).toBe('buy');
  state = stepBot(state, 'bot')!;
  expect(state.holdings.orchard.owner).toBe('bot');
  state = stepBot(state, 'bot')!;
  expect(state.players[state.current].id).toBe('human');
});

it('completes seeded games without getting stuck', () => {
  for (const initialSeed of [3, 42, 901]) {
    let seed = initialSeed;
    const random = (max: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 0x100000000 * max); };
    let state = newGame(classicMap, { ...defaultSettings, allowBots: true }, [{ id: 'a', name: 'A', isBot: true }, { id: 'b', name: 'B', isBot: true }, { id: 'c', name: 'C', isBot: true }], random);
    for (let steps = 0; steps < 10000 && state.phase !== 'finished'; steps++) {
      const actor = state.phase === 'debt' ? state.debt!.playerId : state.phase === 'auction' ? state.auction!.turn : state.phase === 'trade' ? state.trade!.to : state.players[state.current].id;
      const next = stepBot(state, actor, random);
      if (!next) throw new Error(`Bot stopped during ${state.phase}.`);
      state = next;
    }
    expect(state.phase).toBe('finished');
    expect(state.winner).toBeTruthy();
  }
});
