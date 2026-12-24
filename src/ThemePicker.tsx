import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Palette, X } from 'lucide-react';

const themes = ['Obsidian', 'Redline', 'Bookcloth', 'Arcade'];
const ThemeContext = createContext<{ selected: string; select: (theme: string) => void } | null>(null);

function applyTheme(name: string) {
  const root = document.documentElement;
  root.dataset.theme = name;
  const pageColor = getComputedStyle(root).getPropertyValue('--page').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pageColor);
}

function restoreTheme() {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem('riskit-theme');
    if (saved === 'Melon') {
      saved = 'Redline';
      localStorage.setItem('riskit-theme', saved);
    }
  } catch { /* Storage is optional. */ }
  return themes.find(theme => theme === saved) ?? themes[0];
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState(restoreTheme);
  useLayoutEffect(() => applyTheme(selected), [selected]);
  function select(theme: string) {
    setSelected(theme);
    try { localStorage.setItem('riskit-theme', theme); } catch { /* Keep the session preference. */ }
  }
  return <ThemeContext.Provider value={{ selected, select }}>{children}</ThemeContext.Provider>;
}

export function ThemeChoices() {
  const { selected, select } = useContext(ThemeContext)!;
  return <div className="theme-choices" role="group" aria-label="Color theme">
    <span>Theme</span>
    {themes.map(theme => <button key={theme} type="button" data-theme={theme}
      aria-label={theme} title={theme} aria-pressed={theme === selected} onClick={() => select(theme)}>
      <span className="theme-swatch" aria-hidden="true" />
      {theme === selected && <Check size={14} strokeWidth={3} aria-hidden="true" />}
    </button>)}
  </div>;
}

export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { selected, select } = useContext(ThemeContext)!;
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
        <span className="theme-swatch" aria-hidden="true" />{theme}{theme === selected && <Check size={18} aria-hidden="true" />}
      </button>)}
    </dialog>
  </>;
}
