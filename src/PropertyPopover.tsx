import { useId, useLayoutEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, Hotel, House, Landmark, LockKeyhole, UnlockKeyhole, X } from 'lucide-react';
import { FlagBadge } from './FlagBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { TileIcon } from './TileIcon';
import type { RoomView } from './client/online';
import { buildingChangeError, mortgageError, mortgageValue, ownsSet, unmortgageCost } from './game/economy';
import { spacesPerSide } from './game/board-geometry';
import { canImproveProperty } from './game/turns';
import { startPayout, type BoardMap, type GameSettings, type Space } from './game/types';

export type Inspection = { index: number; spaceId: string; source: 'board' | 'list'; anchor: HTMLButtonElement };
type Game = NonNullable<RoomView['state']>;
type Props = {
  inspection: Inspection;
  map: BoardMap;
  settings: GameSettings;
  game: Game | null;
  seatId?: string;
  busy: boolean;
  error: string;
  playerColor: (id?: string) => string;
  onAction: (command: Record<string, unknown>) => void;
  onClose: () => void;
};

const money = (amount: number) => `$${amount.toLocaleString()}`;
export const buildingLabel = (level: number) => level === 5 ? 'Hotel' : level === 1 ? '1 house' : `${level} houses`;

function placement({ source, index }: Inspection, side: number) {
  if (source === 'list') return 'left';
  if (index <= side) return 'bottom';
  if (index < side * 2) return 'left';
  if (index <= side * 3) return 'top';
  return 'right';
}

export function PropertyPopover({ inspection, map, settings, game, seatId, busy, error, playerColor, onAction, onClose }: Props) {
  const popup = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const space = map.spaces[inspection.index];
  const ownable = 'price' in space;
  const holding = game?.holdings[space.id];
  const owner = game?.players.find((player) => player.id === holding?.owner);
  const me = game?.players.find((player) => player.id === seatId);
  const set = space.type === 'property' ? map.sets.find((group) => group.id === space.setId) : undefined;
  const showSet = map.theme.showPropertySets && set;
  const setMembers = showSet ? map.spaces.filter((item) => item.type === 'property' && item.setId === showSet.id) : [];
  const level = holding?.buildings ?? 0;
  const mortgaged = Boolean(holding?.mortgaged);
  const rentPaused = mortgaged || Boolean(owner?.inJail && settings.noRentInJail);
  const canManage = Boolean(game && me && owner?.id === seatId && !me.bankrupt &&
    (['roll', 'buy', 'end'].includes(game.phase) || (game.phase === 'debt' && game.debt?.playerId === seatId)));
  const canBuild = canManage && space.type === 'property' && game && me;
  const buildError = canBuild ? !canImproveProperty(game, me.id) ? 'You can build only on your turn.'
    : buildingChangeError(map, settings, game.holdings, me.id, space.id, 1, me.cash) : null;
  const sellError = canBuild ? buildingChangeError(map, settings, game.holdings, me.id, space.id, -1, me.cash) : null;
  const canSellSet = canBuild && ownsSet(map, game.holdings, me.id, space.setId) &&
    map.spaces.some((item) => item.type === 'property' && item.setId === space.setId && game.holdings[item.id]?.buildings > 0);
  const mortgageProblem = canManage && settings.mortgage && game && me
    ? mortgaged && !canImproveProperty(game, me.id) ? 'You can unmortgage only on your turn.'
      : mortgageError(map, settings, game.holdings, me.id, space.id, !mortgaged, me.cash) : null;

  useLayoutEffect(() => {
    const panel = popup.current;
    const content = card.current;
    if (!panel || !content) return;
    panel.showPopover({ source: inspection.anchor });
    heading.current?.focus({ preventScroll: true });
    const fit = () => {
      const height = content.getBoundingClientRect().height;
      panel.style.setProperty('--deed-height', `${height}px`);
      panel.toggleAttribute('data-tall', height > window.innerHeight - 24);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(content);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [inspection.anchor]);

  return <div ref={popup} role="dialog" aria-labelledby={titleId} popover="auto"
    className="deed-popover" data-placement={placement(inspection, spacesPerSide(map.spaces.length))}
    style={{ '--deed-accent': space.tileColor ?? set?.color ?? '#a99bd5' } as React.CSSProperties}
    onClick={(event) => { if (event.target === event.currentTarget) popup.current?.hidePopover(); }}
    onToggle={(event) => { if (event.newState === 'closed') onClose(); }}>
    <article ref={card} className="deed-card">
    <header className="deed-heading">
      {space.flag ? <FlagBadge code={space.flag} /> : <TileIcon space={space} />}
      <h2 id={titleId} ref={heading} tabIndex={-1}>{space.name}</h2>
      <button className="deed-dismiss" aria-label="Close property card" onClick={() => popup.current?.hidePopover()}><X size={17} /></button>
    </header>
    {ownable ? <>
      {showSet && <div className="deed-set" aria-label="Property set">
        <strong>{showSet.name}</strong><span>{setMembers.length} {setMembers.length === 1 ? 'property' : 'properties'}</span>
        {setMembers.length > 1 && <p>{setMembers.map(({ name }) => name).join(', ')}</p>}
      </div>}
      <RentSchedule space={space} map={map} game={game} settings={settings} owner={owner?.id} level={level} paused={rentPaused} />
      {rentPaused && <p className="deed-note">{mortgaged ? 'Rent paused while mortgaged.' : 'Rent paused while the owner is in jail.'}</p>}
      {canManage && (
        <div className="deed-management">
          {canBuild && <div className="deed-controls">
            <button className="primary" disabled={busy || Boolean(buildError)} title={buildError ?? undefined}
              onClick={() => onAction({ type: 'building', spaceId: space.id, delta: 1 })}><ArrowUp size={16} /> {level === 4 ? 'Build hotel' : 'Build house'}</button>
            <button className="outline-button" disabled={busy || Boolean(sellError)} title={sellError ?? undefined}
              onClick={() => onAction({ type: 'building', spaceId: space.id, delta: -1 })}><ArrowDown size={16} /> Sell building</button>
          </div>}
          {canBuild && buildError && <p className="deed-note">{buildError}</p>}
          <div className="deed-controls deed-secondary">
            {canSellSet && <button className="outline-button" disabled={busy} onClick={() => onAction({ type: 'sell-set', setId: space.setId })}>Sell all in set</button>}
            {settings.mortgage && <button className="outline-button" disabled={busy || Boolean(mortgageProblem)} title={mortgageProblem ?? undefined}
              onClick={() => onAction({ type: 'mortgage', spaceId: space.id, mortgage: !mortgaged })}>
              {mortgaged ? <UnlockKeyhole size={15} /> : <LockKeyhole size={15} />}
              {mortgaged ? 'Unmortgage' : 'Mortgage'} {money(mortgaged ? unmortgageCost(space.price) : mortgageValue(space.price))}
            </button>}
          </div>
          {error && <p className="deed-note deed-error" role="status">{error}</p>}
        </div>
      )}
      <footer className="deed-footer">
        <div className="deed-owner"><span>Owner</span><strong>{owner && <PlayerAvatar color={playerColor(owner.id)} />}{owner?.name ?? 'Unowned'}</strong></div>
        <dl className="deed-facts">
          <div><dt><Landmark size={14} /> Price</dt><dd>{money(space.price)}</dd></div>
          {set && <>
            <div><dt><House size={14} /> House</dt><dd>{money(set.houseCost)}</dd></div>
            <div><dt><Hotel size={14} /> Hotel</dt><dd>{money(set.houseCost)}</dd></div>
          </>}
        </dl>
      </footer>
    </> : <SpaceNote space={space} map={map} settings={settings} />}
    </article>
  </div>;
}

type RentProps = {
  space: Extract<Space, { price: number }>; map: BoardMap; game: Game | null;
  settings: GameSettings; owner?: string; level: number; paused: boolean;
};

export function RentSchedule({ space, map, game, settings, owner, level, paused }: RentProps) {
  let active: number;
  let rows: { label: string; rate: string }[];
  if (space.type === 'property') {
    const fullSet = Boolean(owner && game && settings.doubleSetRent && ownsSet(map, game.holdings, owner, space.setId));
    active = level;
    rows = space.rent.map((rent, index) => ({
      label: index ? buildingLabel(index) : fullSet ? 'Full set rent' : 'Base rent',
      rate: money(!index && fullSet ? rent * 2 : rent),
    }));
  } else {
    const spaces = map.spaces.filter((item) => item.type === space.type);
    const count = owner ? spaces.filter((item) => game?.holdings[item.id]?.owner === owner).length : 0;
    if (space.type === 'station') {
      active = count - 1;
      rows = spaces.map((_, index) => ({ label: `${index + 1} station${index ? 's' : ''}`, rate: money(space.rents?.[index] ?? 25 * 2 ** index) }));
    } else {
      active = Math.min(count, 2) - 1;
      const [one, two] = space.multipliers ?? [4, 10];
      rows = [{ label: '1 utility', rate: `${one}× roll` }, { label: '2+ utilities', rate: `${two}× roll` }];
    }
  }
  return <dl className="deed-rents" aria-label="Rent schedule">
    {rows.map(({ label, rate }, index) => <div key={label} className={owner && !paused && active === index ? 'current-rent' : undefined}>
      <dt>{label}{owner && !paused && active === index && <span className="sr-only">, current rent</span>}</dt><dd>{rate}</dd>
    </div>)}
  </dl>;
}

function SpaceNote({ space, map, settings }: { space: Space; map: BoardMap; settings: GameSettings }) {
  const note = space.type === 'tax' ? (space.cashRate ? `Pay ${space.cashRate[0]}–${space.cashRate[1]}% of your cash to the bank.` : `Pay ${money(space.amount)} to the bank.`)
    : space.type === 'rebate' ? `Collect ${money(space.amount)} from the bank.`
    : space.type === 'start' ? `Collect ${money(startPayout(map, settings))} when you pass Start.`
    : space.type === 'card' ? `Draw a card from ${map.decks.find((deck) => deck.id === space.deckId)?.name ?? 'this deck'}.`
    : space.type === 'go-to-jail' ? 'Go directly to jail.'
    : space.type === 'jail' ? 'Visiting players carry on with their turn.'
    : space.type === 'parking' ? [settings.vacationSkipTurn && 'Miss your next turn when you land here.', settings.vacationCash && 'Collect the pot from taxes and bank payments.'].filter(Boolean).join(' ') || 'Take a break here until your next turn.'
    : null;
  return note && <p className="deed-space-note">{note}</p>;
}
