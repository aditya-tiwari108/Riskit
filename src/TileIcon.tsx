import { ArrowRight, BusFront, HandCoins, Landmark, Palmtree, Plane, TrainFront, Zap, LockKeyhole, Siren, Droplets } from 'lucide-react';
import type { Space } from './game/types';
import { CardEmblem } from './CardEmblem';

/** Distinct, readable symbols for special spaces, independent of map names. */
export function TileIcon({ space }: { space: Space }) {
  const props = { size: 20, strokeWidth: 2.3, 'aria-hidden': true as const };
  switch (space.type) {
    case 'start': return <ArrowRight {...props} />;
    case 'jail': return <LockKeyhole {...props} />;
    case 'parking': return <Palmtree {...props} />;
    case 'go-to-jail': return <Siren {...props} />;
    case 'station': return space.mode === 'rail' ? <TrainFront {...props} /> : space.mode === 'bus' ? <BusFront {...props} /> : <Plane {...props} />;
    case 'utility': return /water/i.test(space.id + space.name) ? <Droplets {...props} /> : <Zap {...props} />;
    case 'tax': return <Landmark {...props} />;
    case 'rebate': return <HandCoins {...props} />;
    case 'card': return <CardEmblem deckId={space.deckId} />;
    case 'property': return null;
  }
}
