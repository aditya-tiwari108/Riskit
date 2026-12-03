import { useRef } from 'react';
import { Palette } from 'lucide-react';

const palettes = {
  plum: 'Plum',
  obsidian: 'Obsidian',
  indigo: 'Indigo Ink',
  garden: 'Night Garden',
  lacquer: 'Red Lacquer',
};

export type PaletteId = keyof typeof palettes;
const storageKey = 'riskit-palette';

export function storedPalette(): PaletteId {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved && Object.hasOwn(palettes, saved)) return saved as PaletteId;
  } catch { /* The default also works without storage. */ }
  return 'plum';
}

export function applyPalette(id: PaletteId) {
  document.documentElement.dataset.palette = id;
  try { localStorage.setItem(storageKey, id); } catch { /* The palette still applies for this visit. */ }
}

export function PalettePicker({ value, onChange }: { value: PaletteId; onChange: (id: PaletteId) => void }) {
  const menu = useRef<HTMLDetailsElement>(null);
  return <details className="palette-picker" ref={menu} onKeyDown={(event) => {
    if (event.key !== 'Escape' || !menu.current?.open) return;
    menu.current.open = false;
    menu.current.querySelector('summary')?.focus();
  }}>
    <summary><Palette size={16} aria-hidden="true" /> Palette</summary>
    <fieldset className="palette-options panel">
      <legend className="sr-only">Color palette</legend>
      {(Object.keys(palettes) as PaletteId[]).map((id) => <label key={id}>
        <input type="radio" name="palette" value={id} checked={value === id} onChange={() => onChange(id)} />
        <span className="palette-swatches" data-palette={id} aria-hidden="true"><i /><i /><i /></span>
        <span>{palettes[id]}</span>
      </label>)}
    </fieldset>
  </details>;
}
