import type { BoardMap, Space } from './game/types';

type EditableType = 'property' | 'station' | 'utility' | 'tax' | 'card';
export function SpaceTypeEditor({ space, map, onChange }: { space: Space; map: BoardMap; onChange: (space: Space) => void }) {
  if (!['property', 'station', 'utility', 'tax', 'card'].includes(space.type)) return <p className="editor-note">This corner has a fixed role on the board.</p>;
  const convert = (type: EditableType): Space => {
    const base = { id: space.id, name: space.name, flag: space.flag, tileColor: space.tileColor };
    switch (type) {
      case 'property': return { ...base, type, setId: map.sets[0]?.id ?? '', price: 100, rent: [6, 30, 90, 270, 400, 550] };
      case 'station': return { ...base, type, price: 200 };
      case 'utility': return { ...base, type, price: 150 };
      case 'tax': return { ...base, type, amount: 100 };
      case 'card': return { ...base, type, deckId: map.decks[0]?.id ?? '' };
    }
  };
  return <><label>Space type<select value={space.type} onChange={(e) => onChange(convert(e.target.value as EditableType))}><option value="property">Property</option><option value="station">Station</option><option value="utility">Utility</option><option value="tax">Tax</option><option value="card">Card</option></select></label>{space.type === 'card' && <label>Card deck<select value={space.deckId} onChange={(e) => onChange({ ...space, deckId: e.target.value })}>{map.decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label>}</>;
}
