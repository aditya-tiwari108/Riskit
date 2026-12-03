import { Dice5 } from 'lucide-react';
import type { BoardMap } from './game/types';
import { TileBackdrop, TileFace, tilePrice } from './TileFace';
import { FlagBadge } from './FlagBadge';
import { boardStyle } from './board-color';
import { spacesPerSide, tileEdge, tilePosition } from './game/board-geometry';

export function Board({ map, selected, onSelect, onInspect, children, compact = false, selectLabel = 'Edit' }: {
  map: BoardMap; selected?: number; onSelect?: (index: number) => void; onInspect?: (index: number, anchor: HTMLButtonElement) => void;
  children?: React.ReactNode; compact?: boolean; selectLabel?: 'Edit' | 'Inspect';
}) {
  const side = spacesPerSide(map.spaces.length);
  return <div className={`board ${compact ? 'board--compact' : ''}`} aria-label={`Board preview: ${map.name}`} style={boardStyle(map)}>
    {map.spaces.map((space, index) => {
      const set = space.type === 'property' ? map.sets.find((item) => item.id === space.setId) : undefined;
      const price = tilePrice(space);
      const content = <><TileBackdrop space={space} theme={map.theme} /><span className="tile-color" style={{ background: set?.color ?? 'transparent' }} /><TileFace space={space} /><FlagBadge code={space.flag} />{price && <span className="tile-price">{price}</span>}</>;
      const style = { ...tilePosition(index, side), '--tile-accent': space.tileColor ?? set?.color ?? '#686185' } as React.CSSProperties;
      const className = `tile tile-${space.type} ${space.tileColor ? 'custom-tile-color' : ''} ${tileEdge(index, side)} ${price ? 'has-price' : ''} ${space.flag ? 'has-flag' : ''} ${selected === index ? 'selected' : ''}`;
      return onSelect || onInspect ? <button key={space.id} className={className} style={style}
        onClick={(event) => onInspect ? onInspect(index, event.currentTarget) : onSelect?.(index)}
        aria-haspopup={onInspect ? 'dialog' : undefined} aria-expanded={onInspect ? selected === index : undefined}
        aria-label={`${selectLabel} ${space.name}`}>{content}</button> : <div key={space.id} className={className} style={style} title={space.name}>{content}</div>;
    })}
    <div className={`board-center ${children ? 'board-center-lobby' : 'board-watermark'}`}>
      {children ?? <><Dice5 aria-hidden="true" strokeWidth={1.5} /><span className="board-watermark-name">{map.name}</span></>}
    </div>
  </div>;
}

