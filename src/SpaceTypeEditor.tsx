import type { BoardMap, Space } from './game/types';

type EditableType = 'property' | 'station' | 'utility' | 'tax' | 'rebate' | 'card';
const typeLabels: Record<EditableType, string> = { property: 'Property', station: 'Station', utility: 'Utility', tax: 'Tax', rebate: 'Rebate', card: 'Card' };
export function SpaceTypeEditor({ space, map, onChange }: { space: Space; map: BoardMap; onChange: (space: Space) => void }) {
  if (!(space.type in typeLabels)) return <p className="editor-note">This corner has a fixed role on the board.</p>;
  const convert = (type: EditableType): Space => {
    const base = { id: space.id, name: space.name, flag: space.flag, tileColor: space.tileColor };
    switch (type) {
      case 'property': return { ...base, type, setId: map.sets[0]?.id ?? '', price: 100, rent: [6, 30, 90, 270, 400, 550] };
      case 'station': return { ...base, type, price: 200 };
      case 'utility': return { ...base, type, price: 150 };
      case 'tax': return { ...base, type, amount: 100 };
      case 'rebate': return { ...base, type, amount: 60 };
      case 'card': return { ...base, type, deckId: map.decks[0]?.id ?? '' };
    }
  };
  return <><label>Space type<select value={space.type} onChange={(e) => onChange(convert(e.target.value as EditableType))}>{Object.entries(typeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}</select></label>{space.type === 'card' && <label>Card deck<select value={space.deckId} onChange={(e) => onChange({ ...space, deckId: e.target.value })}>{map.decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label>}</>;
}
