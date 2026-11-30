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
  it('enforces even building and prohibits mortgaging an improved set', () => {
    const built = { ...holdings, cobbler: { ...holdings.cobbler, buildings: 1 } };
    expect(buildingChangeError(classicMap, defaultSettings, built, 'a', 'cobbler', 1, 100)).toContain('evenly');
    expect(buildingChangeError(classicMap, { ...defaultSettings, evenBuild: false }, built, 'a', 'cobbler', 1, 100)).toBeNull();
    expect(mortgageError(classicMap, defaultSettings, built, 'a', 'orchard', true, 100)).toContain('Sell all buildings');
  });
});
