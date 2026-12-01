import { describe, expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { defaultSettings } from './types';
import { buildingChangeError, mortgageError, rentFor, unmortgageCost, type Holdings } from './economy';

const holdings: Holdings = {
  cobbler: { owner: 'a', buildings: 0, mortgaged: false },
  orchard: { owner: 'a', buildings: 0, mortgaged: false },
  'west-station': { owner: 'a', buildings: 0, mortgaged: false },
  'north-station': { owner: 'a', buildings: 0, mortgaged: true },
};
const cobbler = classicMap.spaces[1];

describe('property economy', () => {
  it('charges the exact mortgage value plus ten percent interest', () => {
    expect(unmortgageCost(100)).toBe(55);
    expect(unmortgageCost(200)).toBe(110);
    expect(unmortgageCost(101)).toBe(55);
    expect(unmortgageCost(102)).toBe(57);
  });
  it('doubles undeveloped full-set rent only when enabled', () => {
    expect(rentFor(classicMap, defaultSettings, holdings, cobbler, 7, false)).toBe(4);
    expect(rentFor(classicMap, { ...defaultSettings, doubleSetRent: false }, holdings, cobbler, 7, false)).toBe(2);
  });
  it('does not collect on a mortgage or when a jailed owner is barred from rent', () => {
    expect(rentFor(classicMap, defaultSettings, holdings, classicMap.spaces[15], 7, false)).toBe(0);
    expect(rentFor(classicMap, { ...defaultSettings, noRentInJail: true }, holdings, cobbler, 7, true)).toBe(0);
  });
  it('counts a mortgaged station toward the set when charging rent elsewhere', () => {
    expect(rentFor(classicMap, defaultSettings, holdings, classicMap.spaces[5], 7, false)).toBe(50);
  });
  it('uses custom station rents and utility multipliers from a map', () => {
    const map = structuredClone(classicMap);
    const station = map.spaces[5]; const utility = map.spaces[12];
    if (station.type !== 'station' || utility.type !== 'utility') throw new Error('Expected station and utility');
    station.rents = [30, 75, 150, 300]; utility.multipliers = [6, 12];
    const owned = { ...holdings, electric: { owner: 'a', buildings: 0, mortgaged: false }, water: { owner: 'a', buildings: 0, mortgaged: false } };
    expect(rentFor(map, defaultSettings, owned, station, 7, false)).toBe(75);
    expect(rentFor(map, defaultSettings, owned, utility, 7, false)).toBe(84);
    expect(rentFor(classicMap, defaultSettings, owned, classicMap.spaces[12], 7, false)).toBe(70);
  });
  it('enforces even building and prohibits mortgaging an improved set', () => {
    const built = { ...holdings, cobbler: { ...holdings.cobbler, buildings: 1 } };
    expect(buildingChangeError(classicMap, defaultSettings, built, 'a', 'cobbler', 1, 100)).toContain('evenly');
    expect(buildingChangeError(classicMap, { ...defaultSettings, evenBuild: false }, built, 'a', 'cobbler', 1, 100)).toBeNull();
    expect(mortgageError(classicMap, defaultSettings, built, 'a', 'orchard', true, 100)).toContain('Sell all buildings');
  });
  it('explains unavailable building actions, including bank shortages', () => {
    const incomplete = { ...holdings, orchard: { ...holdings.orchard, owner: 'b' } };
    expect(buildingChangeError(classicMap, defaultSettings, incomplete, 'a', 'cobbler', 1, 100)).toBe('You need the complete set.');
    expect(buildingChangeError(classicMap, defaultSettings, holdings, 'a', 'cobbler', 1, 0)).toBe('Not enough cash to build.');
    const bankEmpty = Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`other-${index}`, { owner: 'b', buildings: 4, mortgaged: false }]));
    expect(buildingChangeError(classicMap, defaultSettings, { ...holdings, ...bankEmpty }, 'a', 'cobbler', 1, 100)).toBe('The bank has no houses available.');
  });
});
