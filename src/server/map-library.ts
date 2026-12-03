import { z } from 'zod';
import type { BoardMap } from '../game/types.ts';
import { parseMap } from '../game/map-schema.ts';
import { validateMap } from '../game/validate-map.ts';

type Entry = { id: string; name: string; description: string; author: string; author_id: string };
export type MapLibraryStore = {
  list: (offset: number, limit: number) => Promise<Entry[]>;
  get: (id: string) => Promise<BoardMap | null>;
  publish: (authorId: string, author: string, map: BoardMap) => Promise<void>;
  unpublish: (authorId: string, id: string) => Promise<void>;
};

export const mapRequests = [
  z.strictObject({ type: z.literal('list-maps'), offset: z.number().int().min(0).max(10000) }),
  z.strictObject({ type: z.literal('get-map'), id: z.string().uuid() }),
  z.strictObject({ type: z.literal('publish-map'), author: z.string().trim().min(1).max(30), map: z.unknown() }),
  z.strictObject({ type: z.literal('unpublish-map'), id: z.string().uuid() }),
] as const;
export const mapRequestSchema = z.discriminatedUnion('type', mapRequests);

export async function handleMapRequest(store: MapLibraryStore, user: string, request: z.infer<typeof mapRequestSchema>) {
  switch (request.type) {
    case 'list-maps': {
      const pageSize = 24;
      const page = await store.list(request.offset, pageSize + 1);
      const items = page.slice(0, pageSize).map(({ author_id, ...entry }) => ({ ...entry, mine: author_id === user }));
      return { items, next: page.length > pageSize ? request.offset + pageSize : null };
    }
    case 'get-map': {
      const map = await store.get(request.id);
      if (!map) throw new Error('This map is no longer published.');
      return map;
    }
    case 'publish-map': {
      const map = parseMap(request.map);
      if (!map) throw new Error('This file is not a supported Riskit map.');
      const [error] = validateMap(map);
      if (error) throw new Error(error);
      await store.publish(user, request.author, { ...map, name: map.name.trim(), description: map.description.trim() });
      return { published: true };
    }
    case 'unpublish-map':
      await store.unpublish(user, request.id);
      return { published: false };
  }
}
