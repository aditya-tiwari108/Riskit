import { randomId } from './client/random-id';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BoardMap, CardEffect } from './game/types';

type Props = { map: BoardMap; onChange: (map: BoardMap) => void };
const effectLabels: Record<CardEffect['type'], string> = {
  collect: 'Collect from the bank', pay: 'Pay the bank', 'move-to': 'Move to a space',
  'move-by': 'Move by spaces', 'move-nearest': 'Move to the next station or utility', 'go-to-jail': 'Go to jail', 'get-out-of-jail': 'Get out of jail free',
  'pay-each': 'Pay every player', 'collect-from-each': 'Collect from every player', repairs: 'Pay for repairs',
};

function newEffect(type: CardEffect['type'], map: BoardMap): CardEffect {
  switch (type) {
    case 'collect': case 'pay': case 'pay-each': case 'collect-from-each': return { type, amount: 50 };
    case 'move-to': return { type, spaceId: map.spaces[0].id, collectStart: true };
    case 'move-nearest': return { type, target: 'station', specialRent: true };
    case 'move-by': return { type, spaces: -3 };
    case 'repairs': return { type, house: 25, hotel: 100 };
    case 'go-to-jail': case 'get-out-of-jail': return { type };
  }
}

export function CardEditor({ map, onChange }: Props) {
  const [deckId, setDeckId] = useState(map.decks[0]?.id ?? '');
  const deck = map.decks.find((item) => item.id === deckId) ?? map.decks[0];
  const addDeck = () => {
    if (map.decks.length >= 10) return;
    const id = randomId();
    onChange({ ...map, decks: [...map.decks, { id, name: 'New deck', cards: [{ id: randomId(), text: 'Collect $50.', effect: { type: 'collect', amount: 50 } }] }] });
    setDeckId(id);
  };
  if (!deck) return <section className="panel card-editor"><h2>Card decks</h2><p className="editor-note">Add a deck to create cards.</p><button className="outline-button" onClick={addDeck}><Plus size={15} /> Add deck</button></section>;
  const update = (cards: typeof deck.cards) => onChange({ ...map, decks: map.decks.map((item) => item.id === deck.id ? { ...item, cards } : item) });
  return <section className="panel card-editor"><div className="editor-panel-title"><div><span className="section-number">THE DECKS</span><h2>Write the surprises</h2></div><select aria-label="Choose a card deck" value={deck.id} onChange={(e) => setDeckId(e.target.value)}>{map.decks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><div className="deck-controls"><label>Deck name<input maxLength={40} value={deck.name} onChange={(e) => onChange({ ...map, decks: map.decks.map((item) => item.id === deck.id ? { ...item, name: e.target.value } : item) })} /></label><button className="outline-button" disabled={map.decks.length >= 10} onClick={addDeck}><Plus size={15} /> Add deck</button><button className="outline-button" disabled={map.decks.length <= 1} onClick={() => { onChange({ ...map, decks: map.decks.filter((item) => item.id !== deck.id) }); setDeckId(''); }}>Remove deck</button></div><p className="editor-note">Choose an effect for each card. Its message is what players will read.</p><div className="card-list">{deck.cards.map((card, index) => {
    const replace = (next: typeof card) => update(deck.cards.map((item, i) => i === index ? next : item));
    const effect = card.effect;
    return <div className="card-entry" key={card.id}><div className="card-entry-head"><strong>Card {String(index + 1).padStart(2, '0')}</strong><button className="icon-button" aria-label={`Delete card ${index + 1}`} onClick={() => update(deck.cards.filter((_, i) => i !== index))}><Trash2 size={15} /></button></div><label>Message<input maxLength={140} value={card.text} onChange={(e) => replace({ ...card, text: e.target.value })} /></label><label>Effect<select value={effect.type} onChange={(e) => replace({ ...card, effect: newEffect(e.target.value as CardEffect['type'], map) })}>{Object.entries(effectLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>{'amount' in effect && <label>Amount<input type="number" min="0" value={effect.amount} onChange={(e) => replace({ ...card, effect: { ...effect, amount: Number(e.target.value) } })} /></label>}{effect.type === 'move-to' && <><label>Destination<select value={effect.spaceId} onChange={(e) => replace({ ...card, effect: { ...effect, spaceId: e.target.value } })}>{map.spaces.map((space) => <option value={space.id} key={space.id}>{space.name}</option>)}</select></label><label className="checkbox-label"><input type="checkbox" checked={effect.collectStart} onChange={(e) => replace({ ...card, effect: { ...effect, collectStart: e.target.checked } })} /> Collect salary if passing Start</label></>}{effect.type === 'move-nearest' && <><label>Destination type<select value={effect.target} onChange={(e) => replace({ ...card, effect: { ...effect, target: e.target.value as 'station' | 'utility' } })}><option value="station">Station</option><option value="utility">Utility</option></select></label><label className="checkbox-label"><input type="checkbox" checked={effect.specialRent} onChange={(e) => replace({ ...card, effect: { ...effect, specialRent: e.target.checked } })} /> Use special rent</label></>}{effect.type === 'move-by' && <label>Spaces (negative moves backward)<input type="number" value={effect.spaces} onChange={(e) => replace({ ...card, effect: { ...effect, spaces: Number(e.target.value) } })} /></label>}{effect.type === 'repairs' && <div className="two-fields"><label>Per house<input type="number" min="0" value={effect.house} onChange={(e) => replace({ ...card, effect: { ...effect, house: Number(e.target.value) } })} /></label><label>Per hotel<input type="number" min="0" value={effect.hotel} onChange={(e) => replace({ ...card, effect: { ...effect, hotel: Number(e.target.value) } })} /></label></div>}</div>;
  })}</div><button className="outline-button" onClick={() => update([...deck.cards, { id: randomId(), text: 'New card', effect: { type: 'collect', amount: 50 } }])}><Plus size={15} /> Add card</button></section>;
}
