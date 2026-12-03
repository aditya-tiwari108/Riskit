import { Gem, Layers, Sparkles } from 'lucide-react';

export function deckStyle(deckId: string) {
  return deckId === 'community' ? 'treasure' : deckId === 'chance' ? 'surprise' : 'custom';
}

export function CardEmblem({ deckId }: { deckId: string }) {
  const style = deckStyle(deckId);
  const Icon = style === 'treasure' ? Gem : style === 'surprise' ? Sparkles : Layers;
  return <span className={`deck-emblem deck-${style}`} aria-hidden="true"><Icon strokeWidth={1.8} /></span>;
}
