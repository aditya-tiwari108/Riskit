import { describe, expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { stepBot } from './bot';
import { applyCommand } from '../server/commands';
import { auctionAction, auctionReady, buyProperty, declareBankruptcy, declineProperty, drawCard, endTurn, newGame, proposeTrade, resolveAuction, respondToTrade, reviewTrade, roll, settleDebt, useJailCard } from './turns';

const fresh = () => newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
function landOnFixedTax(game: ReturnType<typeof fresh>) {
  game.players[0].position = game.map.spaces.findIndex((space) => space.id === 'luxury-tax') - 4;
  return roll(game, 'a', [1, 3]);
}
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
  it.each([false, true])('transfers rent to the owner when the visitor is bot: %s', (isBot) => {
    const game = newGame(classicMap, { ...defaultSettings, allowBots: true, randomizeOrder: false }, [{ id: 'a', name: 'Visitor', isBot }, { id: 'b', name: 'Owner' }]);
    game.holdings.orchard.owner = 'b';
    let die = 0;
    const result = isBot ? stepBot(game, 'a', () => die++ ? 1 : 0)! : roll(game, 'a', [1, 2]);
    const rent = 4;
    expect(result.players[0].cash).toBe(1500 - rent);
    expect(result.players[1].cash).toBe(1500 + rent);
    expect(result.log.at(-1)).toContain('in rent to Owner');
  });
  it('starts an auction when a player declines and the rule is enabled', () => {
    const landed = roll(fresh(), 'a', [1, 2]);
    expect(declineProperty(landed, 'a').phase).toBe('auction');
  });
  it('opens bidding to every seat and settles exactly once at the deadline', () => {
    const waiting = declineProperty(roll(fresh(), 'a', [1, 2]), 'a', 1_000);
    const id = waiting.auction!.id!;
    const firstReady = auctionReady(waiting, id, ['a'], 1_100);
    expect(firstReady.auction).toMatchObject({ waiting: { players: ['b'] } });
    expect(() => auctionAction(firstReady, 'a', 70, 2_000)).toThrow('not started');
    expect(resolveAuction(firstReady, 11_000)).toBe(firstReady);
    const auction = auctionReady(firstReady, id, ['b'], 2_000);
    expect(auction.auction).toMatchObject({ startsAt: 2_400, closesAt: 12_400 });
    expect(() => auctionAction(auction, 'b', 70, 2_399)).toThrow('not started');
    const opening = auctionAction(auction, 'b', 70, 2_500);
    expect(() => auctionAction(opening, 'a', 71, 2_000)).toThrow();
    expect(() => auctionAction(opening, 'a', 1600, 2_000)).toThrow();
    const bid = auctionAction(opening, 'a', 80, 10_000);
    expect(bid.players.map((player) => player.cash)).toEqual([1500, 1500]);
    expect(bid.auction).toMatchObject({ highestBidder: 'a', closesAt: 15_000 });
    expect(resolveAuction(bid, 14_999)).toBe(bid);
    expect(() => auctionAction(bid, 'b', 90, 15_000)).toThrow('ended');
    const result = resolveAuction(bid, 15_000);
    expect(result.phase).toBe('end');
    expect(result.holdings.orchard.owner).toBe('a');
    expect(result.players[0].cash).toBe(1420);
    expect(resolveAuction(result, 16_000)).toBe(result);
  });
  it.each([[0, 10, 150], [5, 15, 226]])('uses the rolled income tax rate from current cash', (sample, rate, tax) => {
    const game = fresh();
    game.settings.vacationCash = true;
    game.players[0].cash = 1507;
    const result = roll(game, 'a', [1, 3], () => sample);
    expect(result.players[0].cash).toBe(1507 - tax);
    expect(result.vacationPot).toBe(tax);
    expect(result.log.at(-1)).toContain(`${rate}% of cash`);
  });
  it('skips one turn on Vacation and pays out the optional pot', () => {
    const game = fresh();
    game.players[0].position = 16;
    game.settings.vacationCash = true;
    game.vacationPot = 125;
    const landed = roll(game, 'a', [2, 2]);
    expect(landed.players[0]).toMatchObject({ position: 20, onVacation: true, cash: 1625 });
    expect(landed.doubles).toBe(0);
    expect(landed.vacationPot).toBe(0);
    const next = endTurn(landed, 'a');
    const skipped = endTurn({ ...next, phase: 'end' }, 'b');
    expect(skipped.players[skipped.current].id).toBe('b');
    expect(skipped.log.at(-1)).toBe('A skipped a turn on Vacation.');
    expect(endTurn({ ...skipped, phase: 'end' }, 'b').current).toBe(0);
    game.settings.vacationSkipTurn = false;
    expect(roll(game, 'a', [2, 2]).players[0].onVacation).toBeUndefined();
  });
  it('uses the room payout for dice and cards that cross Start, including zero', () => {
    const game = fresh();
    game.players[0].position = 38;
    game.settings.passStartCash = 300;
    expect(roll(game, 'a', [1, 2]).players[0].cash).toBe(1800);
    game.phase = 'card';
    game.pendingDeck = 'chance';
    game.deckOrder.chance = ['advance'];
    expect(drawCard(game, 'a').players[0].cash).toBe(1800);
    game.settings.passStartCash = 0;
    expect(drawCard(game, 'a').players[0].cash).toBe(1500);
  });
  it('does not pay the Start bonus when sent directly to jail', () => {
    const game = fresh();
    game.settings.passStartCash = 300;
    game.players[0].position = 27;
    const jailed = roll(game, 'a', [1, 2]);
    expect(jailed.players[0]).toMatchObject({ position: 10, inJail: true, cash: 1500 });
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
  it('takes a bonus roll directly from the end phase and keeps normal turns gated', () => {
    const initial = fresh();
    initial.players[0].position = 1;
    const bought = buyProperty(roll(initial, 'a', [1, 1]), 'a');
    expect(bought.phase).toBe('end');
    expect(() => applyCommand(bought, 'b', { type: 'roll' }, () => 0)).toThrow();
    const next = applyCommand(bought, 'a', { type: 'roll' }, () => 0);
    expect(next.players[0].position).toBe(5);
    expect(next.doubles).toBe(2);
    const normal = buyProperty(roll(fresh(), 'a', [1, 2]), 'a');
    expect(() => applyCommand(normal, 'a', { type: 'roll' }, () => 0)).toThrow();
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
  it('keeps turns moving while a trade waits and accepts against the current phase', () => {
    const game = fresh();
    game.holdings.cobbler.owner = 'a';
    const offered = proposeTrade(game, 'a', { to: 'b', giveCash: 0, receiveCash: 20, giveProperties: ['cobbler'], receiveProperties: [], giveCards: [], receiveCards: [] });
    expect(offered.phase).toBe('roll');
    const landed = roll(offered, 'a', [1, 2]);
    expect(landed.phase).toBe('buy');
    expect(landed.trade).not.toBeNull();
    const traded = respondToTrade(landed, 'b', true);
    expect(traded.phase).toBe('buy');
    expect(traded.pendingSpace).toBe(landed.pendingSpace);
    expect(traded.holdings.cobbler.owner).toBe('b');
    expect(buyProperty(traded, 'a').phase).toBe('end');
  });
  it('expires an offer when a player spends the offered money', () => {
    const game = fresh(); game.players[0].cash = 100;
    const offer = proposeTrade(game, 'a', { to: 'b', giveCash: 100, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
    const spent = buyProperty(roll(offer, 'a', [1, 2]), 'a');
    const result = respondToTrade(spent, 'b', true);
    expect(result.trade).toBeNull();
    expect(result.players.map((player) => player.cash)).toEqual([40, 1500]);
    expect(result.log.at(-1)).toContain('trade expired');
    expect(result.phase).toBe('end');
  });
  it('lets an auction continue and defers acceptance without losing the offer', () => {
    const game = fresh();
    const offer = proposeTrade(game, 'a', { to: 'b', giveCash: 20, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
    const auction = declineProperty(roll(offer, 'a', [1, 2]), 'a', 1_000);
    expect(() => respondToTrade(auction, 'b', true)).toThrow('Finish the current action');
    expect(auction.trade).not.toBeNull();
    const result = resolveAuction(auction, 26_000);
    expect(respondToTrade(result, 'b', true).phase).toBe('end');
  });
  it('honors legacy rooms paused on a trade', () => {
    const game = fresh();
    const offer = proposeTrade(game, 'a', { to: 'b', giveCash: 10, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
    offer.phase = 'trade';
    expect(respondToTrade(offer, 'b', true).phase).toBe('roll');
  });
  it('lets only the recipient indicate they are reviewing the current offer', () => {
    const offer = proposeTrade(fresh(), 'a', { to: 'b', giveCash: 10, receiveCash: 0, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
    const id = offer.trade!.id!;
    expect(() => reviewTrade(offer, 'a', id, true, 1000)).toThrow();
    expect(() => reviewTrade(offer, 'b', crypto.randomUUID(), true, 1000)).toThrow();
    const reviewing = reviewTrade(offer, 'b', id, true, 1000);
    expect(reviewing.trade?.reviewingUntil).toBe(31000);
    expect(reviewing.phase).toBe('roll');
    expect(reviewTrade(reviewing, 'b', id, false, 2000).trade?.reviewingUntil).toBe(0);
  });
  it('lets a debtor sell an unmortgaged property to raise cash before settling', () => {
    const game = fresh(); game.players[0].cash = 0; game.holdings.cobbler.owner = 'a';
    const owing = landOnFixedTax(game);
    const offer = proposeTrade(owing, 'a', { to: 'b', giveCash: 0, receiveCash: 200, giveProperties: ['cobbler'], receiveProperties: [], giveCards: [], receiveCards: [] });
    const sold = respondToTrade(offer, 'b', true);
    expect(sold.phase).toBe('debt');
    expect(settleDebt(sold, 'a').phase).toBe('end');
  });
  it('auctions a bankrupt player’s bank-owned properties before moving to the next turn', () => {
    const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    game.players[0].cash = 0; game.holdings.cobbler.owner = 'a';
    const owing = landOnFixedTax(game);
    const bankrupt = declareBankruptcy(owing, 'a', 1_000);
    expect(bankrupt.players[0].bankrupt).toBe(true);
    expect(bankrupt.auction?.reason).toBe('bankruptcy');
    const active = auctionReady(bankrupt, bankrupt.auction!.id!, ['b', 'c'], 1_000);
    const allPass = resolveAuction(active, 11_400);
    expect(allPass.holdings.cobbler.owner).toBeNull();
    expect(allPass.current).toBe(1);
    expect(allPass.phase).toBe('roll');
  });
  it('cancels an offer when a participant goes bankrupt', () => {
    const game = newGame(classicMap, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    game.players[0].cash = 0;
    const offer = proposeTrade(game, 'a', { to: 'b', giveCash: 0, receiveCash: 100, giveProperties: [], receiveProperties: [], giveCards: [], receiveCards: [] });
    const result = declareBankruptcy(landOnFixedTax(offer), 'a');
    expect(result.trade).toBeNull();
    expect(result.log.some((entry) => entry.includes('pending trade was cancelled'))).toBe(true);
  });
  it('ends the game when only one player remains', () => {
    const game = fresh(); game.players[0].cash = 0;
    const bankrupt = declareBankruptcy(landOnFixedTax(game), 'a');
    expect(bankrupt.phase).toBe('finished');
    expect(bankrupt.winner).toBe('b');
  });
});
