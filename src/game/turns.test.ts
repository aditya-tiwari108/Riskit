import { describe, expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { auctionAction, buyProperty, declineProperty, endTurn, newGame, roll, settleDebt } from './turns';

const fresh = () => newGame(classicMap, defaultSettings, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
describe('turn foundations', () => {
  it('lets the current player buy a landed property without modifying the previous state', () => {
    const initial = fresh();
    const landed = roll(initial, 'a', [1, 2]);
    expect(initial.players[0].position).toBe(0);
    expect(landed.phase).toBe('buy');
    const bought = buyProperty(landed, 'a');
    expect(bought.holdings.orchard.owner).toBe('a');
    expect(bought.players[0].cash).toBe(1440);
    expect(() => buyProperty(landed, 'b')).toThrow();
  });
  it('starts an auction when a player declines and the rule is enabled', () => {
    const landed = roll(fresh(), 'a', [1, 2]);
    expect(declineProperty(landed, 'a').phase).toBe('auction');
  });
  it('awards an auction to the highest remaining bidder and charges them once', () => {
    const auction = declineProperty(roll(fresh(), 'a', [1, 2]), 'a');
    const bid = auctionAction(auction, 'a', 80);
    expect(() => auctionAction(bid, 'b', 80)).toThrow();
    const result = auctionAction(bid, 'b', null);
    expect(result.phase).toBe('end');
    expect(result.holdings.orchard.owner).toBe('a');
    expect(result.players[0].cash).toBe(1420);
  });
  it('resumes the third jail roll after a deferred mandatory payment', () => {
    const game = fresh();
    game.players[0].position = 10; game.players[0].inJail = true;
    game.players[0].jailTurns = 2; game.players[0].cash = 0;
    const owing = roll(game, 'a', [1, 2]);
    expect(owing.phase).toBe('debt');
    owing.players[0].cash = 50;
    const paid = settleDebt(owing, 'a');
    expect(paid.players[0].position).toBe(13);
    expect(paid.players[0].inJail).toBe(false);
    expect(paid.phase).toBe('buy');
  });
  it('gives an extra roll after doubles and sends the player to jail on the third', () => {
    let game = fresh();
    // Doubles land on a card first; place the player on an uncomplicated space for this test.
    game.players[0].position = 1;
    game = roll(game, 'a', [1, 1]);
    game = buyProperty(game, 'a');
    game = endTurn(game, 'a');
    expect(game.current).toBe(0);
    game.players[0].position = 3;
    game = roll(game, 'a', [1, 1]);
    game = buyProperty(game, 'a');
    game = endTurn(game, 'a');
    game = roll(game, 'a', [1, 1]);
    expect(game.players[0].inJail).toBe(true);
    expect(game.phase).toBe('end');
    expect(endTurn(game, 'a').current).toBe(1);
  });
  it('rejects rolls from the wrong player and invalid dice', () => {
    expect(() => roll(fresh(), 'b', [1, 2])).toThrow();
    expect(() => roll(fresh(), 'a', [0, 7])).toThrow();
  });
});
