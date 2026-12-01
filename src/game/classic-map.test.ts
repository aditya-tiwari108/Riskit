import { expect, it } from 'vitest';
import { classicMap, upgradeLegacyMap } from './classic-map';

function oldWorldMap() {
  const map = structuredClone(classicMap);
  map.theme = { board: '#0c0c0c', accent: '#bea98e' };
  map.spaces = map.spaces.map((space) => space.type === 'card'
    ? { ...space, name: space.deckId === 'chance' ? 'Opportunity' : 'Community' }
    : space);
  map.decks = map.decks.map((deck) => ({ ...deck, name: deck.id === 'chance' ? 'Opportunity' : 'Community' }));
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
