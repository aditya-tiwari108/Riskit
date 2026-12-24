import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Palette, X } from 'lucide-react';

const themes = ['Obsidian', 'Redline', 'Bookcloth', 'Arcade'];
const ThemeContext = createContext<{ selected: string; select: (theme: string) => void } | null>(null);

// Use the same R! silhouette for the header and browser tab at every resolution.
function brandMark(background: string, ink: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
    <rect width="192" height="192" rx="42" fill="${background}"/>
    <path fill="${ink}" fill-rule="evenodd" d="M18 47L75 43Q107 41 109 68Q111 87 87 97L87 100Q99 101 107 116L121 139L89 142L70 111Q65 100 50 103L53 144L25 146Z M47 62L49 87L65 86Q82 85 81 72Q80 59 63 61Z M133 43L160 45L150 111L134 110Z M129 120L154 122L152 144L127 142Z"/>
  </svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

function applyTheme(name: string) {
  const root = document.documentElement;
  root.dataset.theme = name;
  const styles = getComputedStyle(root);
  const color = (key: string) => styles.getPropertyValue(key).trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color('--page'));
  const logo = brandMark(color('--primary-bg'), color('--primary-ink'));
  root.style.setProperty('--brand-mark', `url("${logo}")`);
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    icon.type = 'image/svg+xml';
    icon.sizes.value = 'any';
    icon.href = logo;
  }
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
