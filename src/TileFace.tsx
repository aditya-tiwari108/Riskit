import type { Space } from './game/types';
import { TileIcon } from './TileIcon';

export function TileFace({ space }: { space: Space }) {
  const longestWord = Math.max(1, ...space.name.split(/[\s–—/-]+/u).map((word) => [...word].length));
  return <span className="tile-face">
    <span className="tile-icon"><TileIcon space={space} /></span>
    <span className="tile-name" style={{ '--label-chars': longestWord } as React.CSSProperties}>{space.name}</span>
  </span>;
}
