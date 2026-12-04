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

it('sends available rent to the creditor and automatically pays the remainder from a mortgage', () => {
  const state = newGame(classicMap, { ...defaultSettings, mortgage: true, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  state.players[0].cash = 1;
  state.holdings.orchard.owner = 'b';
  state.holdings.cobbler.owner = 'a';
  let die = 0;
  const rolled = applyCommand(state, 'a', { type: 'roll' }, () => die++);
  expect(rolled.debt).toMatchObject({ playerId: 'a', creditorId: 'b', amount: 3 });
  expect(rolled.players.map((player) => player.cash)).toEqual([0, 1501]);
  const mortgaged = applyCommand(rolled, 'a', { type: 'mortgage', spaceId: 'cobbler', mortgage: true });
  expect(mortgaged.phase).toBe('end');
  expect(mortgaged.debt).toBeNull();
  expect(mortgaged.players.map((player) => player.cash)).toEqual([27, 1504]);
});

it('enforces the current turn for building and unmortgaging', () => {
  const state = newGame(classicMap, { ...defaultSettings, mortgage: true, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  state.holdings.cobbler.owner = state.holdings.orchard.owner = 'b';
  expect(() => applyCommand(state, 'b', { type: 'building', spaceId: 'cobbler', delta: 1 })).toThrow('only on your turn');
  const mortgaged = applyCommand(state, 'b', { type: 'mortgage', spaceId: 'cobbler', mortgage: true });
  expect(() => applyCommand(mortgaged, 'b', { type: 'mortgage', spaceId: 'cobbler', mortgage: false })).toThrow('only on your turn');
  mortgaged.current = 1;
  const redeemed = applyCommand(mortgaged, 'b', { type: 'mortgage', spaceId: 'cobbler', mortgage: false });
  expect(applyCommand(redeemed, 'b', { type: 'building', spaceId: 'cobbler', delta: 1 }).holdings.cobbler.buildings).toBe(1);
});
