import { describe, expect, it } from 'vitest';
import { classicMap } from './classic-map';
import { validateMap } from './validate-map';
import { parseMap } from './map-schema';

describe('map validation', () => {
  it('accepts the included map', () => expect(validateMap(classicMap)).toEqual([]));
  it('rejects malformed imported data safely', () => {
    expect(parseMap(classicMap)?.name).toBe(classicMap.name);
    expect(parseMap(classicMap)?.spaces[1].flag).toBe('BR');
    const oldMap = structuredClone(classicMap);
    oldMap.spaces.forEach((space) => { delete space.flag; });
    expect(parseMap(oldMap)?.spaces[1].flag).toBeUndefined();
    expect(parseMap({ version: 1, spaces: 'not a board' })).toBeNull();
  });
  it('reports broken relationships before a map can be played', () => {
    const map = structuredClone(classicMap);
    const firstProperty = map.spaces[1];
    if (firstProperty.type !== 'property') throw new Error('Expected a property');
    firstProperty.setId = 'missing';
    map.decks[0].cards[0].effect = { type: 'move-to', spaceId: 'missing', collectStart: true };
    expect(validateMap(map).join(' ')).toContain('valid set');
    expect(validateMap(map).join(' ')).toContain('missing space');
  });
  it('rejects values that the server cannot accept', () => {
    const map = structuredClone(classicMap);
    map.salary = 1000001;
    expect(validateMap(map).length).toBeGreaterThan(0);
    expect(parseMap(map)).toBeNull();
  });
  it('preserves custom transport economics and rejects negative rent', () => {
    const map = structuredClone(classicMap);
    const station = map.spaces[5]; const utility = map.spaces[12];
    if (station.type !== 'station' || utility.type !== 'utility') throw new Error('Expected station and utility');
    station.rents = [30, 75, 150, 300]; station.tileColor = '#123456'; utility.multipliers = [6, 12];
    expect(parseMap(map)?.spaces[5]).toMatchObject({ rents: [30, 75, 150, 300], tileColor: '#123456' });
    expect(parseMap(map)?.spaces[12]).toMatchObject({ multipliers: [6, 12] });
    expect(validateMap(map)).toEqual([]);
    station.rents[0] = -1;
    expect(validateMap(map).join(' ')).toContain('valid station rents');
  });
});
