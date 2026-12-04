import { describe, expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { defaultSettings } from '../game/types';
import { buyProperty, changeMortgage, newGame, roll } from '../game/turns';
import { publicGameState } from '../server/commands';
import { previewMortgage, previewPurchase } from './optimistic';

it('previews cash and ownership using the same purchase rules as the server', () => {
  const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  const landed = roll(game, 'a', [1, 2]);
  const visible = publicGameState(landed);
  expect(previewPurchase(visible, 'a')).toEqual(publicGameState(buyProperty(landed, 'a')));
  expect(visible.holdings.orchard.owner).toBeNull();
  expect(previewPurchase(visible, 'b')).toBeNull();
  landed.players[0].cash = 0;
  expect(previewPurchase(publicGameState(landed), 'a')).toBeNull();
});

describe('mortgage preview', () => {
  it('matches the authoritative result without changing the original state', () => {
    const initial = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
    const bought = buyProperty(roll(initial, 'a', [1, 2]), 'a');
    const visible = publicGameState(bought);
    const preview = previewMortgage(visible, 'a', 'orchard', true);
    expect(preview).toEqual(publicGameState(changeMortgage(bought, 'a', 'orchard', true)));
    expect(visible.holdings.orchard.mortgaged).toBe(false);
    expect(previewMortgage(visible, 'b', 'orchard', true)).toBeNull();
    const mortgaged = changeMortgage(bought, 'a', 'orchard', true);
    expect(previewMortgage(publicGameState(mortgaged), 'a', 'orchard', false)).toEqual(publicGameState(changeMortgage(mortgaged, 'a', 'orchard', false)));
  });
});
