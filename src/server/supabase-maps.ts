import type { SupabaseClient } from '@supabase/supabase-js';
import type { MapLibraryStore } from './map-library.ts';

export function supabaseMaps(db: SupabaseClient): MapLibraryStore {
  const table = () => db.from('riskit_public_maps');
  return {
    async list(offset, limit) {
      const { data, error } = await table().select('id,name,description,author,author_id')
        .order('published_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1);
      if (error) throw new Error('Could not load community maps.');
      return data;
    },
    async get(id) {
      const { data, error } = await table().select('map').eq('id', id).maybeSingle();
      if (error) throw new Error('Could not open this map.');
      return data?.map ?? null;
    },
    async publish(authorId, author, map) {
      const { error } = await table().upsert({ author_id: authorId, author, name: map.name, description: map.description, map, published_at: new Date().toISOString() }, { onConflict: 'author_id,name' });
      if (error) throw new Error('Could not publish this map.');
    },
    async unpublish(authorId, id) {
      const { error } = await table().delete().eq('id', id).eq('author_id', authorId);
      if (error) throw new Error('Could not unpublish this map.');
    },
  };
}
