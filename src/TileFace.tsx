import type { BoardMap, Space } from './game/types';
import { FlagBackdrop } from './FlagBadge';
import { TileIcon } from './TileIcon';

const postcards: Readonly<Record<string, string>> = {
  umber: '0% 0%', sky: '33.3333% 0%', rose: '66.6667% 0%', orange: '100% 0%',
  red: '0% 100%', yellow: '33.3333% 100%', green: '66.6667% 100%', blue: '100% 100%',
};

export function TileBackdrop({ space, theme }: { space: Space; theme: BoardMap['theme'] }) {
  const position = theme.tileArt === 'gorakhpur-postcards' && space.type === 'property' && Object.hasOwn(postcards, space.setId)
    ? postcards[space.setId] : undefined;
  return position
    ? <span className="tile-postcard" aria-hidden="true" style={{ '--postcard-position': position } as React.CSSProperties} />
    : <FlagBackdrop code={space.flag} />;
}

function nameLines(name: string): string[] {
  const words = name.trim().split(/\s+/).filter((word) => word !== '/');
  if (words.length < 3) return words;
  let best = [name];
  let imbalance = Infinity;
  for (let index = 1; index < words.length; index++) {
    const split = [words.slice(0, index).join(' '), words.slice(index).join(' ')];
    const difference = Math.abs(split[0].length - split[1].length);
    if (difference < imbalance) { best = split; imbalance = difference; }
  }
  return best;
}

export function tilePrice(space: Space) {
  if ('price' in space) return `$${space.price.toLocaleString()}`;
  if ('amount' in space) return `${space.type === 'rebate' ? '+' : '−'}$${space.amount.toLocaleString()}`;
  return undefined;
}

export function TileFace({ space }: { space: Space }) {
  const lines = nameLines(space.name);
  const longest = Math.max(1, ...lines.map((line) => [...line].length));
  return <span className="tile-face">
    <span className="tile-copy">
      <span className="tile-icon"><TileIcon space={space} /></span>
      <span className="tile-name" style={{ '--label-chars': longest, '--label-lines': lines.length } as React.CSSProperties}>
        {lines.map((line, index) => <span key={index}>{line}</span>)}
      </span>
    </span>
  </span>;
}
