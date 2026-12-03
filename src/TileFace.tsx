import type { BoardMap, Space } from './game/types';
import { FlagBackdrop } from './FlagBadge';
import { TileIcon } from './TileIcon';

const postcards: Readonly<Record<string, string>> = {
  umber: '0% 0%', sky: '33.3333% 0%', rose: '66.6667% 0%', orange: '0% 100%',
  red: '100% 0%', yellow: '33.3333% 100%', green: '66.6667% 100%', blue: '100% 100%',
};

export function TileBackdrop({ space, theme }: { space: Space; theme: BoardMap['theme'] }) {
  const position = theme.tileArt === 'gorakhpur-postcards' && space.type === 'property' && Object.hasOwn(postcards, space.setId)
    ? postcards[space.setId] : undefined;
  return position
    ? <span className="tile-postcard" aria-hidden="true" style={{ '--postcard-position': position } as React.CSSProperties} />
    : <FlagBackdrop code={space.flag} />;
}

function nameLines(name: string): string[] {
  const words = name.trim().split(/\s+/).filter((word) => word !== '/');
  if (!words.length) return [name];
  if (words.length < 3) return words;
  let best = [name];
  let imbalance = Infinity;
  for (let index = 1; index < words.length; index++) {
    const split = [words.slice(0, index).join(' '), words.slice(index).join(' ')];
    const difference = Math.abs(split[0].length - split[1].length);
    if (difference < imbalance) { best = split; imbalance = difference; }
  }
  return best;
}

function fitLabels(labels: Iterable<HTMLElement>) {
  for (const label of labels) label.style.removeProperty('--fitted-size');
  const sizes = Array.from(labels, (label) => {
    const available = label.clientWidth;
    const widest = Math.max(0, ...Array.from(label.children, (line) => (line as HTMLElement).offsetWidth));
    if (!available || widest <= available) return undefined;
    const size = Number.parseFloat(getComputedStyle(label).fontSize);
    return { label, size: size * (available - 0.5) / widest };
  });
  for (const fit of sizes) if (fit) fit.label.style.setProperty('--fitted-size', `${fit.size}px`);
}

const observedLabels = new Set<HTMLElement>();
let labelObserver: ResizeObserver | undefined;

function observeLabel(label: HTMLSpanElement | null) {
  if (!label) return;
  const copy = label.parentElement!;
  labelObserver ??= new ResizeObserver((entries) => {
    fitLabels(entries.flatMap(({ target }) => {
      const name = target.querySelector<HTMLElement>('.tile-name');
      return name && observedLabels.has(name) ? [name] : [];
    }));
  });
  if (!observedLabels.size) document.fonts.addEventListener('loadingdone', fitLoadedLabels);
  observedLabels.add(label);
  labelObserver.observe(copy);
  return () => {
    labelObserver?.unobserve(copy);
    observedLabels.delete(label);
    if (!observedLabels.size) document.fonts.removeEventListener('loadingdone', fitLoadedLabels);
  };
}

function fitLoadedLabels() {
  fitLabels(observedLabels);
}

export function tilePrice(space: Space) {
  if ('price' in space) return `$${space.price.toLocaleString()}`;
  if (space.type === 'tax' && space.cashRate) return `${space.cashRate[0]}–${space.cashRate[1]}%`;
  if (space.type === 'tax' || space.type === 'rebate') return `${space.type === 'rebate' ? '+' : '−'}$${space.amount.toLocaleString()}`;
  return undefined;
}

export function TileFace({ space }: { space: Space }) {
  const lines = nameLines(space.type === 'jail' && space.name === 'Jail / visiting' ? 'Jail' : space.name);
  return <span className="tile-face">
    <span className="tile-copy">
      <span className="tile-icon"><TileIcon space={space} /></span>
      <span key={space.name} ref={observeLabel} className="tile-name" style={{ '--label-lines': lines.length } as React.CSSProperties}>
        {lines.map((line, index) => <span key={index}>{line}</span>)}
      </span>
    </span>
  </span>;
}
