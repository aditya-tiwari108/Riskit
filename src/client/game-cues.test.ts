import { expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { mentionsPlayer, netCash, newlyCompletedPropertySets, outcomeCue } from './game-cues';

it('gives rent its own landing cue even when the player collected salary en route', () => {
  const landing = [
    'A passed Start and collected $200.',
    'A landed on Salvador.',
    'A paid $10 in rent to B.',
  ];
  expect(outcomeCue(landing)).toBe('rent');
  expect(outcomeCue(landing, { rentReceived: true })).toBe('income');
  expect(outcomeCue(['A bought Salvador for $60.'])).toBe('purchase');
});

it('distinguishes trades, tax, jail and turn handoffs', () => {
  expect(outcomeCue(['A offered a trade to B.'], { tradeInvolvesSeat: true })).toBe('tradeOffer');
  expect(outcomeCue(['A offered a trade to B.'])).toBe('tradeOfferOther');
  expect(outcomeCue(['B declined A\'s trade.'])).toBe('tradeDecline');
  expect(outcomeCue(['A and B completed a trade.'])).toBe('tradeAccept');
  expect(outcomeCue(['A paid $200 in tax.'])).toBe('tax');
  expect(outcomeCue(['A went to jail.'])).toBe('jail');
  expect(outcomeCue([], { releasedFromJail: true })).toBe('jailRelease');
  expect(outcomeCue([], { auctionStarted: true })).toBe('bid');
  expect(outcomeCue([], { turnStarted: true })).toBe('turn');
  expect(outcomeCue([], { finished: 'loss' })).toBe('loss');
  expect(outcomeCue([], { finished: 'win' })).toBe('win');
  expect(outcomeCue(['A paid $0 for repairs.'])).toBeUndefined();
});

it('only plays the mention cue for a matching @nickname', () => {
  expect(mentionsPlayer('Thanks, @casey+robin!', 'Casey+Robin')).toBe(true);
  expect(mentionsPlayer('Thanks, Casey.', 'Casey')).toBe(false);
  expect(mentionsPlayer('Hey @CaseyOther', 'Casey')).toBe(false);
  expect(mentionsPlayer('Thanks, @Élodie.', 'Élodie')).toBe(true);
});

it('identifies newly completed two- and three-property sets once', () => {
  const owned = { owner: 'a', buildings: 0, mortgaged: false };
  const partial = { cobbler: owned, harbor: owned, marina: owned, lighthouse: { ...owned, owner: 'b' } };
  const complete = { ...partial, orchard: owned, lighthouse: owned };
  expect(newlyCompletedPropertySets(classicMap, {}, partial).size).toBe(0);
  expect(newlyCompletedPropertySets(classicMap, partial, complete)).toEqual(new Set(['umber', 'sky']));
  expect(newlyCompletedPropertySets(classicMap, complete, { ...complete, orchard: { ...owned, mortgaged: true } }).size).toBe(0);
});

it('shows the outstanding shortfall only for the player who owes the bill', () => {
  const debt = { playerId: 'a', creditorId: 'b', amount: 200, reason: 'in rent', resume: 'end', toVacation: false } as const;
  expect(netCash({ id: 'a', cash: 50 }, debt)).toBe(-150);
  expect(netCash({ id: 'a', cash: 250 }, debt)).toBe(50);
  expect(netCash({ id: 'b', cash: 50 }, debt)).toBe(50);
  expect(netCash({ id: 'a', cash: 50 }, null)).toBe(50);
});
