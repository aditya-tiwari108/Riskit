import { expect, it } from 'vitest';
import { classicMap } from '../game/classic-map';
import { handleMapRequest } from './map-library';
import { memoryMaps } from './memory-maps';

it('validates drafts, exposes published maps, and leaves removal to their authors', async () => {
  const store = memoryMaps();
  await expect(handleMapRequest(store, 'owner', { type: 'publish-map', author: 'Host', map: { ...classicMap, spaces: [] } })).rejects.toThrow(/supported/);
  await handleMapRequest(store, 'owner', { type: 'publish-map', author: 'Host', map: classicMap });
  await handleMapRequest(store, 'owner', { type: 'publish-map', author: 'Host', map: { ...classicMap, description: 'Revised map' } });
  const page = await handleMapRequest(store, 'guest', { type: 'list-maps', offset: 0 });
  if (!('items' in page) || !page.items) throw new Error('Missing public catalog response');
  expect(page.items).toHaveLength(1);
  const [entry] = page.items;
  expect(entry).toMatchObject({ author: 'Host', description: 'Revised map', mine: false });
  expect(entry).not.toHaveProperty('author_id');
  await handleMapRequest(store, 'guest', { type: 'unpublish-map', id: entry.id });
  expect(await handleMapRequest(store, 'guest', { type: 'get-map', id: entry.id })).toMatchObject({ name: classicMap.name, description: 'Revised map' });
  await handleMapRequest(store, 'owner', { type: 'unpublish-map', id: entry.id });
  await expect(handleMapRequest(store, 'guest', { type: 'get-map', id: entry.id })).rejects.toThrow(/no longer published/);
});
