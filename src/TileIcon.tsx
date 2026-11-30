import { ArrowUpRight, CircleHelp, Gift, Landmark, Palmtree, Plane, Zap, LockKeyhole, ArrowRightToLine, Droplets } from 'lucide-react';
import type { Space } from './game/types';

/** Distinct, readable symbols for special spaces, independent of map names. */
export function TileIcon({ space }: { space: Space }) {
  const props = { size: 20, strokeWidth: 2.3, 'aria-hidden': true as const };
  switch (space.type) {
    case 'start': return <ArrowUpRight {...props} />;
    case 'jail': return <LockKeyhole {...props} />;
    case 'parking': return <Palmtree {...props} />;
    case 'go-to-jail': return <ArrowRightToLine {...props} />;
    case 'station': return <Plane {...props} />;
    case 'utility': return /water/i.test(space.id + space.name) ? <Droplets {...props} /> : <Zap {...props} />;
    case 'tax': return <Landmark {...props} />;
    case 'card': return space.deckId === 'chance' ? <span className="surprise-symbol" aria-hidden="true">?</span> : <Gift {...props} className="treasure-symbol" />;
    case 'property': return null;
  }
}
