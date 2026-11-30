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
