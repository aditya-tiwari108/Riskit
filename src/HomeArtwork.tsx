import { House, Landmark, Plane } from 'lucide-react';
import { CardEmblem } from './CardEmblem';
import { PlayerAvatar } from './PlayerAvatar';

export function HomeArtwork() {
  return <div className="home-artwork" aria-hidden="true">
    <div className="table-art table-art-west">
      <span className="table-prop table-ticket"><Plane /></span>
      <span className="table-prop table-deed"><House /><span /><span /></span>
      <span className="table-prop table-chip table-chip-green" />
      <PlayerAvatar color="#45c2cf" gaze="right" className="table-prop table-piece" />
    </div>
    <div className="table-art table-art-east">
      <span className="table-prop table-bank"><Landmark /></span>
      <span className="table-prop table-deck"><CardEmblem deckId="community" /></span>
      <span className="table-prop table-chip table-chip-gold" />
      <PlayerAvatar color="#ea81ad" gaze="left" className="table-prop table-piece" />
    </div>
  </div>;
}
