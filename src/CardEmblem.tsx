import { Layers } from 'lucide-react';

export function deckStyle(deckId: string) {
  return deckId === 'community' ? 'treasure' : deckId === 'chance' ? 'surprise' : 'custom';
}

export function CardEmblem({ deckId }: { deckId: string }) {
  const style = deckStyle(deckId);
  return <span className={`deck-emblem deck-${style}`} aria-hidden="true">
    {style === 'treasure' ? <span className="deck-chest" /> :
      style === 'surprise' ? <span className="deck-question">?</span> : <Layers strokeWidth={1.8} />}
  </span>;
}
