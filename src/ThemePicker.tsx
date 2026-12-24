import { useRef, useState } from 'react';
import { Check, Palette, X } from 'lucide-react';

const themes = ['Obsidian', 'Midnight', 'Evergreen', 'Amethyst', 'Ember'];

function applyTheme(name: string) {
  const root = document.documentElement;
  root.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--page').trim());
}

export function restoreTheme() {
  let saved: string | null = null;
  try { saved = localStorage.getItem('riskit-theme'); } catch { /* Storage is optional. */ }
  applyTheme(themes.find(theme => theme === saved) ?? themes[0]);
}

export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState(document.documentElement.dataset.theme);
  function select(theme: string) {
    applyTheme(theme);
    setSelected(theme);
    try { localStorage.setItem('riskit-theme', theme); } catch { /* Keep the session preference. */ }
  }
  return <>
    <button type="button" className={compact ? 'room-icon-button' : 'outline-button theme-trigger'}
      aria-label="Change theme" title="Change theme" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Palette size={17} />{!compact && 'Theme'}
    </button>
    <dialog ref={dialog} className="theme-picker" aria-label="Color theme" onClose={event => event.stopPropagation()}>
      <header><h2>Color theme</h2>
        <button className="room-icon-button" aria-label="Close themes" onClick={() => dialog.current?.close()}><X size={19} /></button>
      </header>
      {themes.map(theme => <button key={theme} type="button" className="theme-option" data-theme={theme}
        aria-pressed={theme === selected} onClick={() => select(theme)}>
        <span aria-hidden="true" />{theme}{theme === selected && <Check size={18} aria-hidden="true" />}
      </button>)}
    </dialog>
  </>;
}
