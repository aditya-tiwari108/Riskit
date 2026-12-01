import type { BoardMap, GameSettings, Space } from './types';

export type PropertyState = { owner: string | null; buildings: number; mortgaged: boolean };
export type Holdings = Record<string, PropertyState>;

export function ownsSet(map: BoardMap, holdings: Holdings, owner: string, setId: string): boolean {
  const properties = map.spaces.filter((space) => space.type === 'property' && space.setId === setId);
  return properties.length > 0 && properties.every((space) => holdings[space.id]?.owner === owner);
}

/** Calculate rent for a landing, after the server has established the dice total. */
export function rentFor(map: BoardMap, settings: GameSettings, holdings: Holdings, space: Space, diceTotal: number, ownerInJail: boolean): number {
  const holding = holdings[space.id];
  if (!holding?.owner || holding.mortgaged || (settings.noRentInJail && ownerInJail)) return 0;
  if (space.type === 'property') {
    if (holding.buildings > 0) return space.rent[holding.buildings] ?? 0;
    return space.rent[0] * (settings.doubleSetRent && ownsSet(map, holdings, holding.owner, space.setId) ? 2 : 1);
  }
  if (space.type === 'station') {
    const count = map.spaces.filter((s) => s.type === 'station' && holdings[s.id]?.owner === holding.owner).length;
    return count ? (space.rents?.[count - 1] ?? 25 * 2 ** (count - 1)) : 0;
  }
  if (space.type === 'utility') {
    const count = map.spaces.filter((s) => s.type === 'utility' && holdings[s.id]?.owner === holding.owner).length;
    return diceTotal * (space.multipliers?.[count >= 2 ? 1 : 0] ?? (count >= 2 ? 10 : 4));
  }
  return 0;
}

export function buildingChangeError(map: BoardMap, settings: GameSettings, holdings: Holdings, owner: string, spaceId: string, delta: 1 | -1, cash: number): string | null {
  const space = map.spaces.find((item) => item.id === spaceId);
  if (!space || space.type !== 'property') return 'Select a property.';
  const holding = holdings[space.id];
  if (!holding || holding.owner !== owner) return 'You do not own this property.';
  const group = map.spaces.filter((item) => item.type === 'property' && item.setId === space.setId);
  if (!ownsSet(map, holdings, owner, space.setId)) return 'You need the complete set.';
  if (group.some((item) => holdings[item.id]?.mortgaged)) return 'Unmortgage the whole set first.';
  if (delta === 1 && holding.buildings >= 5) return 'This property already has a hotel.';
  if (delta === -1 && holding.buildings <= 0) return 'There are no buildings to sell.';
  const set = map.sets.find((item) => item.id === space.setId);
  if (!set) return 'The property set is missing.';
  if (delta === 1 && cash < set.houseCost) return 'Not enough cash to build.';
  if (settings.evenBuild) {
    const levels = group.map((item) => holdings[item.id]?.buildings ?? 0);
    if (delta === 1 && holding.buildings !== Math.min(...levels)) return 'Build evenly across the set.';
    if (delta === -1 && holding.buildings !== Math.max(...levels)) return 'Sell evenly across the set.';
  }
  const levels = Object.values(holdings).map((item) => item.buildings);
  const housesInUse = levels.reduce((sum, level) => sum + (level < 5 ? level : 0), 0);
  const hotelsInUse = levels.filter((level) => level === 5).length;
  if (delta === 1 && holding.buildings < 4 && housesInUse >= 32) return 'The bank has no houses available.';
  if (delta === 1 && holding.buildings === 4 && hotelsInUse >= 12) return 'The bank has no hotels available.';
  if (delta === -1 && holding.buildings === 5 && housesInUse > 28) return 'The bank needs four available houses to sell this hotel.';
  return null;
}

export function mortgageError(map: BoardMap, settings: GameSettings, holdings: Holdings, owner: string, spaceId: string, mortgage: boolean, cash: number): string | null {
  if (!settings.mortgage) return 'Mortgages are disabled.';
  const space = map.spaces.find((item) => item.id === spaceId);
  if (!space || !('price' in space)) return 'Select an ownable property.';
  const holding = holdings[space.id];
  if (!holding || holding.owner !== owner) return 'You do not own this property.';
  if (holding.mortgaged === mortgage) return mortgage ? 'Already mortgaged.' : 'Not mortgaged.';
  if (space.type === 'property' && mortgage && map.spaces.some((item) => item.type === 'property' && item.setId === space.setId && (holdings[item.id]?.buildings ?? 0) > 0)) return 'Sell all buildings in the set first.';
  if (!mortgage && cash < unmortgageCost(space.price)) return 'Not enough cash to unmortgage.';
  return null;
}

export const mortgageValue = (price: number) => Math.floor(price / 2);
// Calculate interest in integer units to avoid floating-point overcharges (e.g. 50 * 1.1).
export const unmortgageCost = (price: number) => {
  const value = mortgageValue(price);
  return value + Math.ceil(value / 10);
};
