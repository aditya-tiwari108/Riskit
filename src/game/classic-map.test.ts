import { expect, it } from 'vitest';
import { classicMap, upgradeLegacyMap } from './classic-map';

function oldWorldMap() {
  const map = structuredClone(classicMap);
  const originalCardText: Record<string, string> = {
    'chance/back': 'Take a detour. Move back three spaces.',
    'community/release': 'Keep this card to leave jail free.',
    'community/fund': 'A community fund matures. Collect $100.',
    'community/doctor': 'Pay a $50 bill.',
  };
  map.theme = { board: '#0c0c0c', accent: '#bea98e' };
  map.description = 'Travel the world and build your property empire.';
  map.spaces = map.spaces.map((space) => {
    if (space.type === 'card') return { ...space, name: space.deckId === 'chance' ? 'Opportunity' : 'Community' };
    if (space.type === 'jail') return { ...space, name: 'Jail / visiting' };
    if (space.type === 'tax' && space.id === 'income-tax') {
      const { cashRate: _old, ...rest } = space;
      return { ...rest, amount: 200 };
    }
    return space;
  });
  map.decks = map.decks.map((deck) => ({
    ...deck,
    name: deck.id === 'chance' ? 'Opportunity' : 'Community',
    cards: deck.cards.map((card) => ({ ...card, text: originalCardText[`${deck.id}/${card.id}`] ?? card.text })),
  }));
  return map;
}

it('updates an untouched bundled map but preserves customized maps', () => {
  const old = oldWorldMap();
  expect(upgradeLegacyMap(old)).toEqual(classicMap);
  const custom = oldWorldMap();
  custom.spaces[1] = { ...custom.spaces[1], flag: undefined };
  expect(upgradeLegacyMap(custom)).toEqual(custom);
  const renamed = oldWorldMap();
  renamed.spaces[1] = { ...renamed.spaces[1], name: 'My city' };
  expect(upgradeLegacyMap(renamed)).toEqual(renamed);
  const early = oldWorldMap();
  early.theme = { board: '#c5ded1', accent: '#172c2d' };
  early.spaces = early.spaces.map((space) => {
    const { flag: _flag, ...withoutFlag } = space;
    return withoutFlag;
  });
  early.decks = early.decks.map((deck) => ({ ...deck, cards: deck.cards.slice(0, 6) }));
  expect(upgradeLegacyMap(early)).toEqual(classicMap);
  early.decks[0].cards[0].text = 'My custom card';
  expect(upgradeLegacyMap(early)).toEqual(early);
});
