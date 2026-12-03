import { Dice5 } from 'lucide-react';
import type { BoardMap } from './game/types';
import { TileIcon } from './TileIcon';
import { FlagBackdrop, FlagBadge } from './FlagBadge';
import { boardBackground, boardTextColor } from './board-color';
const money = (n: number) => `$${n.toLocaleString()}`;

function spacePosition(index: number) {
  if (index <= 10) return { gridColumn: index + 1, gridRow: 1 };
  if (index <= 20) return { gridColumn: 11, gridRow: index - 9 };
  if (index <= 30) return { gridColumn: 31 - index, gridRow: 11 };
  return { gridColumn: 1, gridRow: 41 - index };
}

export function Board({ map, selected, onSelect, onInspect, children, compact = false, selectLabel = 'Edit' }: {
  map: BoardMap; selected?: number; onSelect?: (index: number) => void; onInspect?: (index: number, anchor: HTMLButtonElement) => void;
  children?: React.ReactNode; compact?: boolean; selectLabel?: 'Edit' | 'Inspect';
}) {
  return <div className={`board ${compact ? 'board--compact' : ''}`} aria-label={`Board preview: ${map.name}`} style={{ background: boardBackground(map.theme.board), '--board-text': boardTextColor(map.theme.board) } as React.CSSProperties}>
    {map.spaces.map((space, index) => {
      const set = space.type === 'property' ? map.sets.find((item) => item.id === space.setId) : undefined;
      const content = <><FlagBackdrop code={space.flag} /><span className="tile-color" style={{ background: set?.color ?? 'transparent' }} /><span className="tile-icon"><TileIcon space={space} /></span><span className="tile-name">{space.name}</span><FlagBadge code={space.flag} />{'price' in space && <span className="tile-price">{money(space.price)}</span>}</>;
      const style = { ...spacePosition(index), '--tile-accent': space.tileColor ?? set?.color ?? '#686185' } as React.CSSProperties;
      const edge = index % 10 === 0 ? 'corner' : index < 10 ? 'edge-top' : index < 20 ? 'edge-right' : index < 30 ? 'edge-bottom' : 'edge-left';
      const className = `tile tile-${space.type} ${space.tileColor ? 'custom-tile-color' : ''} ${edge} ${selected === index ? 'selected' : ''}`;
      return onSelect || onInspect ? <button key={space.id} className={className} style={style}
        onClick={(event) => onInspect ? onInspect(index, event.currentTarget) : onSelect?.(index)}
        aria-haspopup={onInspect ? 'dialog' : undefined} aria-expanded={onInspect ? selected === index : undefined}
        aria-label={`${selectLabel} ${space.name}`}>{content}</button> : <div key={space.id} className={className} style={style} title={space.name}>{content}</div>;
    })}
    <div className={`board-center ${children ? "board-center-lobby" : ""}`}>{children ?? <><span className="board-overline">{map.name}</span><div className="board-wordmark">risk<span>i</span>t<span className="wordmark-dot">.</span></div><div className="board-center-line" /><Dice5 size={31} strokeWidth={1.5} /></>}</div>
  </div>;
}

