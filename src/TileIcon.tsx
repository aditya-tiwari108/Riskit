import { ArrowUpRight, CircleHelp, Gift, Landmark, Palmtree, TrainFront, Zap, LockKeyhole, ArrowRightToLine } from 'lucide-react';
import type { Space } from './game/types';

export function TileIcon({ space }: { space: Space }) {
  const props = { size: 20, strokeWidth: 2, 'aria-hidden': true as const };
  switch (space.type) {
    case 'start': return <ArrowUpRight {...props} />;
    case 'jail': return <LockKeyhole {...props} />;
    case 'parking': return <Palmtree {...props} />;
    case 'go-to-jail': return <ArrowRightToLine {...props} />;
    case 'station': return <TrainFront {...props} />;
    case 'utility': return <Zap {...props} />;
    case 'tax': return <Landmark {...props} />;
    case 'card': return space.deckId === 'chance' ? <CircleHelp {...props} /> : <Gift {...props} />;
    case 'property': return null;
  }
}
