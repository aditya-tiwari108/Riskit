import type { BoardMap } from './types';
import { parseMap } from './map-schema.ts';
import { maxBoardSpaces, minBoardSpaces, spacesPerSide, validBoardSize } from './board-geometry.ts';

/** Returns all problems rather than making an editor fix them one at a time. */
export function validateMap(map: BoardMap): string[] {
  const errors: string[] = [];
  if (!parseMap(map)) errors.push('The map exceeds an allowed size or contains an invalid value.');
  const unique = (values: string[], label: string) => {
    if (values.some((value) => !value.trim())) errors.push(`${label} IDs cannot be empty.`);
    if (new Set(values).size !== values.length) errors.push(`${label} IDs must be unique.`);
  };
  const money = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 1000000;
  if (!map.name.trim()) errors.push('Give the map a name.');
  if (map.version !== 1) errors.push('This map version is not supported.');
  const side = spacesPerSide(map.spaces.length);
  if (!validBoardSize(map.spaces.length)) errors.push(`The board needs ${minBoardSpaces} to ${maxBoardSpaces} spaces, divided equally across four sides.`);
  if (map.spaces[0]?.type !== 'start') errors.push('The first space must be Start.');
  if (map.spaces[side]?.type !== 'jail' || map.spaces[2 * side]?.type !== 'parking' || map.spaces[3 * side]?.type !== 'go-to-jail') errors.push('Jail, Vacation and Go to jail must be on their board corners.');
  for (const type of ['start', 'jail', 'parking', 'go-to-jail'] as const) {
    if (map.spaces.filter((space) => space.type === type).length !== 1) errors.push(`The board needs exactly one ${type} space.`);
  }
  if (!money(map.startCash) || !money(map.salary)) errors.push('Starting cash and salary must be non-negative whole numbers.');
  unique(map.spaces.map((space) => space.id), 'Space');
  unique(map.sets.map((set) => set.id), 'Set');
  unique(map.decks.map((deck) => deck.id), 'Deck');
  const setIds = new Set(map.sets.map((set) => set.id));
  const deckIds = new Set(map.decks.map((deck) => deck.id));
  const spaceIds = new Set(map.spaces.map((space) => space.id));
  for (const set of map.sets) {
    if (!set.name.trim() || !/^#[0-9a-f]{6}$/i.test(set.color) || !money(set.houseCost)) errors.push(`Set “${set.name || set.id}” needs a name, color and valid building cost.`);
    const count = map.spaces.filter((space) => space.type === 'property' && space.setId === set.id).length;
    if (count < 1 || count >= side) errors.push(`Set “${set.name || set.id}” needs between 1 and ${side - 1} properties.`);
  }
  for (const space of map.spaces) {
    if (!space.name.trim()) errors.push(`Space ${space.id} needs a name.`);
    if (space.type === 'property' && (!setIds.has(space.setId) || !money(space.price) || space.rent.length !== 6 || !space.rent.every(money))) errors.push(`Property “${space.name}” needs a valid set, price and six rent values.`);
    if ((space.type === 'station' || space.type === 'utility') && !money(space.price)) errors.push(`“${space.name}” needs a valid price.`);
    if (space.type === 'station' && space.rents && !space.rents.every(money)) errors.push(`“${space.name}” needs valid station rents.`);
    if (space.type === 'utility' && space.multipliers && !space.multipliers.every(money)) errors.push(`“${space.name}” needs valid utility multipliers.`);
    if ((space.type === 'rebate' || (space.type === 'tax' && !space.cashRate)) && !money(space.amount)) errors.push(`“${space.name}” needs a valid ${space.type}.`);
    if (space.type === 'tax' && space.cashRate && (space.cashRate[0] > space.cashRate[1] || space.cashRate.some((rate) => !Number.isInteger(rate) || rate < 0 || rate > 100))) errors.push(`“${space.name}” needs a cash tax range from 0% to 100%.`);
    if (space.type === 'card' && !deckIds.has(space.deckId)) errors.push(`“${space.name}” needs a valid deck.`);
  }
  for (const deck of map.decks) {
    if (!deck.name.trim() || !deck.cards.length) errors.push(`Deck “${deck.name || deck.id}” needs a name and at least one card.`);
    unique(deck.cards.map((card) => card.id), `Card in ${deck.name || deck.id}`);
    for (const card of deck.cards) {
      if (!card.text.trim()) errors.push(`A card in “${deck.name}” needs text.`);
      const effect = card.effect;
      if (effect.type === 'move-to' && !spaceIds.has(effect.spaceId)) errors.push(`Card “${card.text}” points to a missing space.`);
      if (effect.type === 'move-nearest' && !map.spaces.some((space) => space.type === effect.target)) errors.push(`Card “${card.text}” needs a ${effect.target} on the board.`);
      if ('amount' in effect && !money(effect.amount)) errors.push(`Card “${card.text}” needs a valid amount.`);
      if (effect.type === 'repairs' && (!money(effect.house) || !money(effect.hotel))) errors.push(`Card “${card.text}” needs valid repair costs.`);
      if (effect.type === 'move-by' && (!Number.isSafeInteger(effect.spaces) || effect.spaces === 0)) errors.push(`Card “${card.text}” needs a valid movement.`);
    }
  }
  return errors;
}
