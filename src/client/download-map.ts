import type { BoardMap } from '../game/types';

export function downloadMap(map: BoardMap) {
  const slug = map.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const url = URL.createObjectURL(new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug || 'riskit-map'}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
