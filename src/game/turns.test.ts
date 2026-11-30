import { describe, expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { auctionAction, buyProperty, declareBankruptcy, declineProperty, drawCard, endTurn, newGame, proposeTrade, respondToTrade, roll, settleDebt, useJailCard } from './turns';

const fresh = () => newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
describe('turn foundations', () => {
  it('shuffles the starting order when selected', () => {
    const game = newGame(classicMap, defaultSettings, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], () => 0);
    expect(game.players.map((player) => player.id)).toEqual(['b', 'a']);
  });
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
  it('holds a jail card outside the deck until it is used', () => {
    const game = fresh();
    game.phase = 'card'; game.pendingDeck = 'chance';
    game.deckOrder.chance = ['release'];
    const drawn = drawCard(game, 'a');
    expect(drawn.players[0].jailCards).toHaveLength(1);
    expect(drawn.deckOrder.chance).toEqual([]);
    drawn.phase = 'roll'; drawn.players[0].inJail = true;
    const used = useJailCard(drawn, 'a', 0);
    expect(used.players[0].inJail).toBe(false);
    expect(used.deckOrder.chance).toEqual(['release']);
  });
  it('pauses a card payment for a debtor and resumes after settlement', () => {
    const game = fresh();
    game.phase = 'card'; game.pendingDeck = 'community';
    game.deckOrder.community = ['birthday']; game.players[1].cash = 0;
    const owing = drawCard(game, 'a');
    expect(owing.phase).toBe('debt');
    expect(owing.debt?.playerId).toBe('b');
    owing.players[1].cash = 10;
    const settled = settleDebt(owing, 'b');
    expect(settled.phase).toBe('end');
    expect(settled.players[0].cash).toBe(1510);
  });
  it('applies the special utility rent using a new server-generated roll', () => {
    const game = fresh();
    game.players[0].position = 7; game.phase = 'card'; game.pendingDeck = 'chance';
    game.deckOrder.chance = ['utility-trip']; game.holdings.electric.owner = 'b';
    const result = drawCard(game, 'a', () => 2);
    expect(result.players[0].position).toBe(12);
    expect(result.players[0].cash).toBe(1440);
    expect(result.players[1].cash).toBe(1560);
  });
  it('requires the recipient to accept a trade and collects mortgage interest', () => {
    const game = fresh();
    game.holdings.cobbler = { owner: 'a', buildings: 0, mortgaged: true };
    const offer = proposeTrade(game, 'a', { to: 'b', giveCash: 0, receiveCash: 20, giveProperties: ['cobbler'], receiveProperties: [], giveCards: [], receiveCards: [] });
    expect(() => respondToTrade(offer, 'a', true)).toThrow();
    const traded = respondToTrade(offer, 'b', true);
    expect(traded.holdings.cobbler.owner).toBe('b');
    expect(traded.players[0].cash).toBe(1520);
    expect(traded.players[1].cash).toBe(1477);
    expect(traded.phase).toBe('roll');
  });
  it('lets a debtor sell an unmortgaged property to raise cash before settling', () => {
    const game = fresh(); game.players[0].cash = 0; game.holdings.cobbler.owner = 'a';
    const owing = roll(game, 'a', [1, 3]);
    const offer = proposeTrade(owing, 'a', { to: 'b', giveCash: 0, receiveCash: 200, giveProperties: ['cobbler'], receiveProperties: [], giveCards: [], receiveCards: [] });
    const sold = respondToTrade(offer, 'b', true);
    expect(sold.phase).toBe('debt');
    expect(settleDebt(sold, 'a').phase).toBe('end');
  });
  it('auctions a bankrupt player’s bank-owned properties before moving to the next turn', () => {
    const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    game.players[0].cash = 0; game.holdings.cobbler.owner = 'a';
    const owing = roll(game, 'a', [1, 3]);
    const bankrupt = declareBankruptcy(owing, 'a');
    expect(bankrupt.players[0].bankrupt).toBe(true);
    expect(bankrupt.auction?.reason).toBe('bankruptcy');
    const bPasses = auctionAction(bankrupt, 'b', null);
    const allPass = auctionAction(bPasses, 'c', null);
    expect(allPass.holdings.cobbler.owner).toBeNull();
    expect(allPass.current).toBe(1);
    expect(allPass.phase).toBe('roll');
  });
  it('ends the game when only one player remains', () => {
    const game = fresh(); game.players[0].cash = 0;
    const bankrupt = declareBankruptcy(roll(game, 'a', [1, 3]), 'a');
    expect(bankrupt.phase).toBe('finished');
    expect(bankrupt.winner).toBe('b');
  });
});
