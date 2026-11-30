import { expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { defaultSettings } from '../game/types';
import { newGame } from '../game/turns';
import { applyCommand, publicGameState } from './commands';

it('rejects client-supplied dice and non-player actions', () => {
  const state = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  expect(() => applyCommand(state, 'a', { type: 'roll', dice: [6, 6] })).toThrow();
  expect(() => applyCommand(state, 'outsider', { type: 'roll' })).toThrow();
  let count = 0;
  const rolled = applyCommand(state, 'a', { type: 'roll' }, () => count++ ? 1 : 0);
  expect(rolled.dice).toEqual([1, 2]);
  expect(publicGameState(rolled)).not.toHaveProperty('deckOrder');
});
