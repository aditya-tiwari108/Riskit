import { expect, it } from 'vitest';
import { outcomeCue } from './game-cues';

it('gives rent its own landing cue even when the player collected salary en route', () => {
  expect(outcomeCue([
    'A passed Start and collected $200.',
    'A landed on Salvador.',
    'A paid $10 in rent to B.',
  ], false, false)).toBe('rent');
  expect(outcomeCue(['A bought Salvador for $60.'], false, false)).toBe('purchase');
});

it('distinguishes trades, tax, jail and turn handoffs', () => {
  expect(outcomeCue(['A offered a trade to B.'], false, false)).toBe('tradeOffer');
  expect(outcomeCue(['B declined A\'s trade.'], false, false)).toBe('tradeDecline');
  expect(outcomeCue(['A and B completed a trade.'], false, false)).toBe('tradeAccept');
  expect(outcomeCue(['A paid $200 in tax.'], false, false)).toBe('tax');
  expect(outcomeCue(['A went to jail.'], false, false)).toBe('jail');
  expect(outcomeCue([], true, false)).toBe('turn');
  expect(outcomeCue([], false, false)).toBeUndefined();
});
