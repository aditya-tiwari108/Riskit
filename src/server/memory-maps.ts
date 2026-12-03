import type { BoardMap } from '../game/types.ts';
import type { MapLibraryStore } from './map-library.ts';

export function memoryMaps(): MapLibraryStore {
  const entries = new Map<string, { id: string; author_id: string; author: string; name: string; description: string; map: BoardMap }>();
  return {
    async list(offset, limit) {
      return [...entries.values()].reverse().slice(offset, offset + limit).map(({ id, author_id, author, name, description }) => ({ id, author_id, author, name, description }));
    },
    async get(id) { return entries.get(id)?.map ?? null; },
    async publish(authorId, author, map) {
      const id = [...entries.values()].find((entry) => entry.author_id === authorId && entry.name === map.name)?.id ?? crypto.randomUUID();
      entries.delete(id);
      entries.set(id, { id, author_id: authorId, author, name: map.name, description: map.description, map });
    },
    async unpublish(authorId, id) { if (entries.get(id)?.author_id === authorId) entries.delete(id); },
  };
}
