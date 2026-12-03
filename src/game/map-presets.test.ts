import { expect, it } from 'vitest';
import { parseMap } from './map-schema';
import { featuredCommunityMaps, mapPresets } from './map-presets';
import { validateMap } from './validate-map';
import { spacesPerSide, tileEdge, tilePosition } from './board-geometry';
import { districtSiege, fortuneCircuit, globalExchange, monumentSprint } from './preset-boards';
import { buyProperty, changeBuilding, newGame, roll } from './turns';
import { defaultSettings } from './types';

it.each([...mapPresets, ...featuredCommunityMaps])('$map.name imports and passes the game rules', ({ map }) => {
  const imported = parseMap(JSON.parse(JSON.stringify(map)));
  expect(imported).toEqual(map);
  expect(validateMap(imported!)).toEqual([]);
});

it.each([globalExchange, monumentSprint])('$name maps every space to a distinct perimeter position', (map) => {
  const side = spacesPerSide(map.spaces.length);
  const positions = map.spaces.map((_, index) => tilePosition(index, side));
  expect(new Set(positions.map(({ gridColumn, gridRow }) => `${gridColumn},${gridRow}`)).size).toBe(map.spaces.length);
  expect(positions.every(({ gridColumn, gridRow }) => [gridColumn, gridRow].some((axis) => axis === 1 || axis === side + 1))).toBe(true);
  expect(map.spaces.filter((_, index) => tileEdge(index, side) === 'corner').map(({ type }) => type)).toEqual(['start', 'jail', 'parking', 'go-to-jail']);
});

it('places an entire large property set on each side of District Siege', () => {
  const side = spacesPerSide(districtSiege.spaces.length);
  expect(districtSiege.sets).toHaveLength(4);
  for (const [index, set] of districtSiege.sets.entries()) {
    const spaces = districtSiege.spaces.slice(index * side + 1, (index + 1) * side);
    const properties = spaces.filter((space) => space.type === 'property');
    expect(properties).toHaveLength(6);
    expect(properties.every((space) => space.setId === set.id)).toBe(true);
  }
});

it('uses card draws on half of Fortune Circuit’s non-corner spaces', () => {
  expect(fortuneCircuit.spaces.filter((space) => space.type === 'card')).toHaveLength((fortuneCircuit.spaces.length - 4) / 2);
});

it('allows immediate building on a purchased landmark in a compact match', () => {
  const game = newGame(monumentSprint, { ...defaultSettings, randomizeOrder: false }, [{ id: 'a', name: 'Alex' }, { id: 'b', name: 'Morgan' }]);
  game.players[0].position = game.map.spaces.length - 1;
  const landed = roll(game, 'a', [1, 1]);
  expect(landed.phase).toBe('buy');
  expect(landed.players[0].cash).toBe(defaultSettings.startingCash + monumentSprint.salary);
  const built = changeBuilding(buyProperty(landed, 'a'), 'a', 'alhambra-1', 1);
  expect(built.holdings['alhambra-1']).toMatchObject({ owner: 'a', buildings: 1 });
});
