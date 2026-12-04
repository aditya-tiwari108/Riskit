import { useEffect, useId, useRef, useState } from 'react';
import { Gavel } from 'lucide-react';
import { auctionBotDelayMs, auctionRaises, maxAuctionBid } from './game/auction';
import type { TimedAuction } from './game/turns';
import type { BoardMap, GameSettings, Space } from './game/types';
import { FlagBadge } from './FlagBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { RentSchedule } from './PropertyPopover';
import { TileIcon } from './TileIcon';

type Props = {
  auction: TimedAuction;
  map: BoardMap;
  settings: GameSettings;
  space: Extract<Space, { price: number }>;
  players: ReadonlyArray<{ id: string; name: string }>;
  seatId?: string;
  cash: number;
  clockOffset: number;
  busy: boolean;
  error: string;
  playerColor: (id?: string) => string;
  onReady: () => Promise<boolean>;
  onBid: (amount: number) => void;
};

const money = (amount: number) => `$${amount.toLocaleString()}`;

export function AuctionDialog({ auction, map, settings, space, players, seatId, cash, clockOffset, busy, error, playerColor, onReady, onBid }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [now, setNow] = useState(Date.now);
  const readyCallback = useRef(onReady);
  const needsReady = Boolean(seatId && auction.waiting?.players.includes(seatId));
  const leader = players.find((player) => player.id === auction.highestBidder);
  const starting = now + clockOffset < (auction.startsAt ?? 0);
  const waiting = Boolean(auction.waiting);
  const remaining = Math.max(0, auction.closesAt - now - clockOffset);
  const windowMs = auction.closesAt - auction.botBidAt + auctionBotDelayMs;
  const seconds = Math.ceil(remaining / 1000);
  const canBid = Boolean(seatId && auction.bidders.includes(seatId) && seatId !== leader?.id);
  const cashLimit = Math.min(cash, maxAuctionBid);
  const set = space.type === 'property' ? map.sets.find((group) => group.id === space.setId) : undefined;

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { readyCallback.current = onReady; }, [onReady]);
  useEffect(() => {
    if (!needsReady) return;
    let frame = 0;
    let retry: number | undefined;
    let disposed = false;
    const queue = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(retry);
      if (document.hidden || !navigator.onLine) return;
      frame = requestAnimationFrame(() => {
        // The second frame follows the first paint with the dialog open.
        frame = requestAnimationFrame(() => {
          if (disposed || document.hidden || !dialog.current?.matches(':modal') || !dialog.current.getClientRects().length) return;
          void readyCallback.current().then((sent) => {
            if (!disposed && !sent) retry = window.setTimeout(queue, 750);
          });
        });
      });
    };
    document.addEventListener('visibilitychange', queue);
    window.addEventListener('online', queue);
    queue();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(retry);
      document.removeEventListener('visibilitychange', queue);
      window.removeEventListener('online', queue);
    };
  }, [needsReady]);
  useEffect(() => {
    if (waiting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [waiting]);

  return <dialog ref={dialog} className="auction-dialog" aria-labelledby={titleId} onCancel={(event) => event.preventDefault()}
    style={{ '--deed-accent': space.tileColor ?? set?.color ?? 'var(--accent)' } as React.CSSProperties}>
    <header className="auction-heading">
      <span><Gavel size={14} /> Auction</span>
      <h2 id={titleId} tabIndex={-1} autoFocus>{space.flag ? <FlagBadge code={space.flag} /> : <TileIcon space={space} />} {space.name}</h2>
    </header>
    <div className="auction-layout">
      <div className="auction-bidding">
        <div className="auction-leading" role="status">
          {leader && <PlayerAvatar color={playerColor(leader.id)} />}
          <div><span>{leader ? `${leader.name}${leader.id === seatId ? ' (you)' : ''}` : 'No bids yet'}</span><strong>{money(auction.bid)}</strong></div>
        </div>
        <div className="auction-clock">
          <span>{waiting ? 'Opening on all devices…' : starting ? 'Starting…' : seconds ? `${seconds}s left` : 'Closing…'}</span>
          <progress aria-label={waiting ? 'Opening auction' : 'Auction time remaining'} max={windowMs} value={waiting ? undefined : Math.min(remaining, windowMs)} />
        </div>
        <div className="auction-raises" role="group" aria-label="Raise the bid">
          {auctionRaises.map((raise) => {
            const bid = auction.bid + raise;
            return <button type="button" key={raise} className="primary" disabled={!canBid || waiting || starting || !remaining || busy || bid > cashLimit} onClick={() => onBid(bid)}>
              <strong>{money(bid)}</strong><small>+{money(raise)}</small>
            </button>;
          })}
        </div>
        {leader?.id === seatId && <p className="auction-note">You have the highest bid.</p>}
        {canBid && auction.bid + auctionRaises[0] > cashLimit && <p className="auction-note">You don’t have enough cash to raise.</p>}
        {error && <p className="trade-error" role="alert">{error}</p>}
        {auction.recentBids.length > 0 && <ul className="auction-history" aria-label="Recent bids">
          {auction.recentBids.map((bid) => <li key={bid.amount}><PlayerAvatar color={playerColor(bid.playerId)} /><span>{players.find((player) => player.id === bid.playerId)?.name}</span><strong>{money(bid.amount)}</strong></li>)}
        </ul>}
      </div>
      <section className="auction-deed" aria-label="Property details">
        {map.theme.showPropertySets && set && <p>{set.name}</p>}
        <RentSchedule space={space} map={map} settings={settings} game={null} level={0} paused={false} />
        <div className="auction-price"><span>List price</span><strong>{money(space.price)}</strong></div>
      </section>
    </div>
  </dialog>;
}
