import { expect, it } from 'vitest';
import { parseMap } from './map-schema';
import { featuredCommunityMaps, mapPresets } from './map-presets';
import { validateMap } from './validate-map';
import { spacesPerSide, tileEdge, tilePosition } from './board-geometry';
import { fortuneBelt, fourFrontiers, landmarkStakes } from './preset-boards';
import { randomizePreset } from './randomized-presets';
import { buyProperty, changeBuilding, newGame, roll } from './turns';
import { defaultSettings } from './types';
import { outcomeCue } from '../client/game-cues';

const players = [{ id: 'a', name: 'Alex' }, { id: 'b', name: 'Morgan' }];

it.each([fourFrontiers, fortuneBelt, landmarkStakes])('draws new places for $name while preserving its rules and property IDs', (preset) => {
  const variant = randomizePreset(preset, () => 0);
  expect(variant).not.toEqual(randomizePreset(preset, (max) => max - 1));
  expect(validateMap(variant)).toEqual([]);
  expect(variant.spaces.map(({ id }) => id)).toEqual(preset.spaces.map(({ id }) => id));
  const flags = variant.sets.map(({ id }) => {
    const spaces = variant.spaces.filter((space) => space.type === 'property' && space.setId === id);
    const setFlags = new Set(spaces.map((space) => space.flag));
    expect(setFlags.size).toBe(1);
    return spaces[0].flag;
  });
  expect(new Set(flags).size).toBe(variant.sets.length);
});

it('preserves Grand Tour, community boards, and edited versions of the presets', () => {
  const modified = { ...fortuneBelt, salary: 250 };
  for (const map of [mapPresets[0].map, ...featuredCommunityMaps.map((entry) => entry.map), modified]) {
    expect(randomizePreset(map)).toBe(map);
  }
});

it.each([...mapPresets, ...featuredCommunityMaps])('$map.name imports and passes the game rules', ({ map }) => {
  const imported = parseMap(JSON.parse(JSON.stringify(map)));
  expect(imported).toEqual(map);
  expect(validateMap(imported!)).toEqual([]);
});

it.each(featuredCommunityMaps)('$map.name keeps each geographic set together', ({ map }) => {
  for (const set of map.sets) {
    const positions = map.spaces.flatMap((space, index) => space.type === 'property' && space.setId === set.id ? [index] : []);
    expect(positions.length).toBeGreaterThanOrEqual(2);
    expect(positions.length).toBeLessThanOrEqual(3);
    expect(positions).toEqual(positions.map((_, i) => positions[0] + i));
  }
});

it('uses one distinct country per Asia set', () => {
  const asia = featuredCommunityMaps.find(({ id }) => id === 'asia')!.map;
  const flags = asia.sets.map((set) => {
    const members = asia.spaces.filter((space) => space.type === 'property' && space.setId === set.id);
    const groupFlags = new Set(members.map((space) => space.flag));
    expect(groupFlags.size).toBe(1);
    return [...groupFlags][0];
  });
  expect(new Set(flags)).toEqual(new Set(['OM', 'IN', 'NP', 'KZ', 'VN', 'MY', 'KR', 'JP']));
});

it.each([fourFrontiers, landmarkStakes])('$name maps every space to a distinct perimeter position', (map) => {
  const side = spacesPerSide(map.spaces.length);
  const positions = map.spaces.map((_, index) => tilePosition(index, side));
  expect(new Set(positions.map(({ gridColumn, gridRow }) => `${gridColumn},${gridRow}`)).size).toBe(map.spaces.length);
  expect(positions.every(({ gridColumn, gridRow }) => [gridColumn, gridRow].some((axis) => axis === 1 || axis === side + 1))).toBe(true);
  expect(map.spaces.filter((_, index) => tileEdge(index, side) === 'corner').map(({ type }) => type)).toEqual(['start', 'jail', 'parking', 'go-to-jail']);
});

it('places one complete set on each side of Four Frontiers', () => {
  const side = spacesPerSide(fourFrontiers.spaces.length);
  expect(fourFrontiers.sets).toHaveLength(4);
  for (const [index, set] of fourFrontiers.sets.entries()) {
    const spaces = fourFrontiers.spaces.slice(index * side + 1, (index + 1) * side);
    const properties = spaces.filter((space) => space.type === 'property');
    expect(properties).toHaveLength([5, 6, 6, 5][index]);
    expect(properties.every((space) => space.setId === set.id)).toBe(true);
  }
});

it('puts Fortune Belt cities on the horizontal edges and cards on the vertical edges', () => {
  const side = spacesPerSide(fortuneBelt.spaces.length);
  const edges = (type: 'card' | 'property') => fortuneBelt.spaces.flatMap((space, index) => space.type === type ? [tileEdge(index, side)] : []);
  expect(edges('card')).toEqual([...Array(6).fill('edge-right'), ...Array(6).fill('edge-left')]);
  expect(edges('property')).toEqual([...Array(8).fill('edge-top'), ...Array(8).fill('edge-bottom')]);
});

it('pays the Fortune Belt rebate and plays the income cue', () => {
  const game = newGame(fortuneBelt, { ...defaultSettings, randomizeOrder: false }, players);
  const index = game.map.spaces.findIndex((space) => space.type === 'rebate');
  game.players[0].position = index - 3;
  const landed = roll(game, 'a', [1, 2]);
  expect(landed.players[0].cash).toBe(defaultSettings.startingCash + 60);
  expect(landed.phase).toBe('end');
  expect(outcomeCue(landed.log.slice(game.log.length))).toBe('income');
});

it('allows immediate building on a purchased landmark in a compact match', () => {
  expect(landmarkStakes.spaces).toHaveLength(12);
  expect(landmarkStakes.spaces.filter((space) => space.type === 'card')).toHaveLength(1);
  const game = newGame(landmarkStakes, { ...defaultSettings, startingCash: landmarkStakes.startCash, randomizeOrder: false }, players);
  game.players[0].position = game.map.spaces.length - 1;
  const landed = roll(game, 'a', [1, 1]);
  expect(landed.phase).toBe('buy');
  expect(landed.players[0].cash).toBe(landmarkStakes.startCash + landmarkStakes.salary);
  const built = changeBuilding(buyProperty(landed, 'a'), 'a', 'alhambra-1', 1);
  expect(built.holdings['alhambra-1']).toMatchObject({ owner: 'a', buildings: 1 });
});
