import { randomId } from './client/random-id';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowLeftRight, ArrowRight, Check, Copy, Dices, Ellipsis, Flag, Gavel, History, House, Hotel, MessageCircle, Play, Plus, RefreshCw, ShoppingBag, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { invitation, RoomConnectionError, roomConnectionMessage, roomRequest, supabase, type RoomView } from './client/online';
import { TileBackdrop, TileFace, tilePrice } from './TileFace';
import { TileIcon } from './TileIcon';
import { FlagBadge } from './FlagBadge';
import { Board } from './Board';
import { LobbySettings } from './LobbySettings';
import { RoomChat } from './RoomChat';
import { RoomDrawer } from './RoomDrawer';
import { TokenPicker } from './TokenPicker';
import { ThemePicker } from './ThemePicker';
import { PlayerAvatar } from './PlayerAvatar';
import { PropertyPopover, buildingLabel, type Inspection } from './PropertyPopover';
import { Die } from './Die';
import { diceFlightDuration } from './game/dice';
import { CardEmblem, deckStyle } from './CardEmblem';
import { tokenColors, tokens, type TokenId } from './game/tokens';
import type { BoardMap, Space } from './game/types';
import { boardStyle } from './board-color';
import { spacesPerSide, tileEdge, tilePosition } from './game/board-geometry';
import { cardPath, jailPath, newLogEntries, readRoll, rollPath, slideDuration, slideKeyframes } from './game/visual-motion';
import { previewEndTurn, previewMortgage, previewPurchase } from './client/optimistic';
import { playSound, setSoundEnabled, unlockSound } from './client/sound';
import { mentionsPlayer, netCash, newlyCompletedPropertySets, outcomeCue } from './client/game-cues';
import { canDeclareBankruptcy, tradeAcceptanceAllowed, type TradeOffer } from './game/turns';
import { normalizeRoomCode } from './game/room-code';
import { auctionBotOffer } from './game/auction';
import { AuctionDialog } from './AuctionDialog';

type Props = { initialRoom: RoomView; inviteSecret: string | null; savedMap: BoardMap; onEditMap: (room: RoomView) => void; onExit: () => void };
const dollars = (value: number) => `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString()}`;
const diceReadTime = 180;
const purchaseRevealDelay = 160;
const botTurnPause = 310;
const ownershipGlow = [
  { filter: 'brightness(1) drop-shadow(0 0 0 transparent)' },
  { filter: 'brightness(1.4) drop-shadow(0 0 8px var(--owner-color))', offset: .3 },
  { filter: 'brightness(1) drop-shadow(0 0 0 transparent)' },
];
const completedSetGlow = [
  ownershipGlow[0],
  { filter: 'brightness(1.58) drop-shadow(0 0 12px var(--owner-color))', offset: .28 },
  { filter: 'brightness(1.35) drop-shadow(0 0 8px var(--owner-color))', offset: .63 },
  ownershipGlow[2],
];
type Movement = { id: string; path: number[]; teleport: boolean; jailCue?: boolean; silent?: boolean };
type Presentation = { readyAt: number; movement?: Movement; onArrival?: () => void };
type CashChange = { amount: number; version: number; purchasedSpace?: string };
type PurchaseFeedback = { space: string; actor: string; entry: string; cash: CashChange };
type PurchasePause = { space: string; actor: string; ready: Promise<void>; finish: () => void };
type Drawer = 'chat' | 'trades' | 'activity' | 'room';
const phoneLayout = '(width < 600px), (height <= 500px) and (width <= 1100px)';
const tabletLayout = '(width < 1280px), (pointer: coarse) and (width <= 1366px)';
const sidebarTabs = [['players', 'Players'], ['properties', 'Properties'], ['trades', 'Trades'], ['chat', 'Chat']] as const;
const drawerTitles = { chat: 'Chat', trades: 'Trades', activity: 'Activity', room: 'Room options' };
type SidebarTab = (typeof sidebarTabs)[number][0];

function getRoomLayout() {
  return window.matchMedia(phoneLayout).matches ? 'phone' : window.matchMedia(tabletLayout).matches ? 'tablet' : 'desktop';
}

function subscribeRoomLayout(change: () => void) {
  const queries = [window.matchMedia(phoneLayout), window.matchMedia(tabletLayout)];
  queries.forEach((query) => query.addEventListener('change', change));
  return () => queries.forEach((query) => query.removeEventListener('change', change));
}

export function OnlineGame({ initialRoom, inviteSecret, savedMap, onEditMap, onExit }: Props) {
  const [room, setRoom] = useState(initialRoom);
  const layout = useSyncExternalStore(subscribeRoomLayout, getRoomLayout);
  const phone = layout === 'phone';
  const compact = layout !== 'desktop';
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('players');
  const [seenChat, setSeenChat] = useState(initialRoom.chat.at(-1)?.id);
  const [diceHost] = useState(() => {
    const host = document.createElement('div');
    host.className = 'center-dice';
    host.setAttribute('aria-hidden', 'true');
    return host;
  });
  const diceSlot = useRef<HTMLDivElement>(null);
  const lobbyDiceBounds = useRef<DOMRect | null>(null);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState(false);
  const roomContact = useRef(0);
  const connectionFailures = useRef(0);
  const roomRefresh = useRef<Promise<number | null> | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!busy) { setWaiting(false); return; }
    const timer = window.setTimeout(() => setWaiting(true), 2500);
    return () => window.clearTimeout(timer);
  }, [busy]);
  const [rolling, setRolling] = useState(false);
  const [rollingReplay, setRollingReplay] = useState(false);
  const [optimistic, setOptimistic] = useState<{ version: number; game: NonNullable<RoomView['state']> } | null>(null);
  const requestInFlight = useRef(false);
  const resumeRoomSync = useRef<(() => void) | null>(null);
  const presentedPurchase = useRef<PurchaseFeedback | null>(null);
  const purchaseToPresent = useRef<PurchaseFeedback | null>(null);
  const purchasePause = useRef<PurchasePause | null>(null);
  const localRollStarted = useRef<number | null>(null);
  const localTurnEnded = useRef(0);
  const [displayRoll, setDisplayRoll] = useState(() => initialRoom.state?.log.map(readRoll).filter((roll) => roll !== null).at(-1));
  const [cardReveal, setCardReveal] = useState<{ id: string; deck: string; deckId: string; text: string } | null>(null);
  const [cashChanges, setCashChanges] = useState<Record<string, CashChange>>({});
  const [visibleCash, setVisibleCash] = useState<Record<string, number>>({});
  const [visibleLog, setVisibleLog] = useState(initialRoom.state?.log ?? []);
  const cashTimers = useRef<number[]>([]);
  const [moving, setMoving] = useState(false);
  const motionQueue = useRef<Presentation[]>([]);
  const [activeMotion, setActiveMotion] = useState<{ id: string; path: number[]; duration: number } | null>(null);
  const teleporting = useRef<Record<string, boolean>>({});
  const motionTimer = useRef<number | null>(null);
  const revealTimer = useRef<number | null>(null);
  const rollTimer = useRef<number | null>(null);
  const replayTimer = useRef<number | null>(null);
  const [visualPositions, setVisualPositions] = useState<Record<string, number>>({});
  const visualPositionsRef = useRef<Record<string, number>>({});
  const previousGame = useRef(initialRoom.state);
  const gameBoard = useRef<HTMLDivElement>(null);
  const attemptedDrawVersion = useRef<number | null>(null);
  const [requestedInspection, setInspection] = useState<Inspection | null>(null);
  const inspection = requestedInspection && room.map.spaces[requestedInspection.index]?.id === requestedInspection.spaceId
    ? requestedInspection : null;
  const side = spacesPerSide(room.map.spaces.length);
  const [tokenDraft, setTokenDraft] = useState<TokenId>();
  const [editingToken, setEditingToken] = useState(false);
  const [bid, setBid] = useState(10);
  const [tradeTarget, setTradeTarget] = useState('');
  const [giveCash, setGiveCash] = useState(0);
  const [receiveCash, setReceiveCash] = useState(0);
  const [giveProperties, setGiveProperties] = useState<string[]>([]);
  const [receiveProperties, setReceiveProperties] = useState<string[]>([]);
  const [giveCards, setGiveCards] = useState<Array<{ deckId: string; cardId: string }>>([]);
  const [receiveCards, setReceiveCards] = useState<Array<{ deckId: string; cardId: string }>>([]);
  const [showTrade, setShowTrade] = useState(false);
  const [reviewOfferId, setReviewOfferId] = useState<string>();
  const latestRoom = useRef(room);
  const [copied, setCopied] = useState(false);
  const [soundOn, setSoundOn] = useState(() => { try { return localStorage.getItem('riskit-sound') !== 'off'; } catch { return true; } });
  const previousChat = useRef(initialRoom.chat);
  const previousSeats = useRef(initialRoom.seats);
  const connectionRestored = useCallback(() => {
    roomContact.current++;
    connectionFailures.current = 0;
    setConnectionError(false);
    setError((message) => message === roomConnectionMessage ? '' : message);
  }, []);
  const connectionFailed = useCallback((lastContact: number) => {
    // A slow request can fail after another request has already reached the room.
    if (roomContact.current !== lastContact) return;
    connectionFailures.current++;
    if (!navigator.onLine || connectionFailures.current >= 2) setConnectionError(true);
  }, []);
  const receiveRoom = useCallback((next: RoomView) => {
    connectionRestored();
    function apply() {
      if (next.version < latestRoom.current.version) return;
      if (next.version === latestRoom.current.version) {
        if (next.mapKey) latestRoom.current = next;
        return;
      }
      if (latestRoom.current.status === 'lobby' && next.state && diceHost.isConnected) {
        lobbyDiceBounds.current = diceHost.getBoundingClientRect();
      }
      latestRoom.current = next;
      setRoom(next);
    }
    const pause = purchasePause.current;
    if (pause && next.state?.holdings[pause.space]?.owner === pause.actor) void pause.ready.then(apply);
    else apply();
  }, [connectionRestored, diceHost]);
  const refresh = useCallback(() => {
    if (roomRefresh.current) return roomRefresh.current;
    const lastContact = roomContact.current;
    roomRefresh.current = roomRequest<RoomView>({ type: 'get', roomId: initialRoom.id }, latestRoom.current).then((latest) => {
      receiveRoom(latest);
      return latest.version;
    }).catch(() => {
      connectionFailed(lastContact);
      return null;
    }).finally(() => { roomRefresh.current = null; resumeRoomSync.current?.(); });
    return roomRefresh.current;
  }, [initialRoom.id, receiveRoom, connectionFailed]);


  useEffect(() => {
    const client = supabase;
    const roomId = initialRoom.id;
    let disposed = false;
    let timer: number | undefined;
    let checking = false;
    let subscribed = false;
    let channel: ReturnType<NonNullable<typeof client>['channel']> | undefined;
    let wantedVersion = latestRoom.current.version;
    let needsVersionCheck = false;
    let lastVersionCheck = -Infinity;

    const behind = () => latestRoom.current.version < wantedVersion;
    const available = () => !disposed && !document.hidden && navigator.onLine;

    async function checkVersion(forceRoom = false) {
      if (!available() || checking || requestInFlight.current) return;
      checking = true;
      needsVersionCheck = false;
      lastVersionCheck = performance.now();
      try {
        if (!client || forceRoom || behind() || connectionFailures.current) {
          await refresh();
          return;
        }
        const { data, error } = await client.from('riskit_updates').select('version')
          .eq('room_id', roomId).abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
        if (disposed) return;
        if (data) wantedVersion = Math.max(wantedVersion, data.version);
        if (!data || error || behind() || connectionFailures.current) await refresh();
      } catch {
        if (!disposed) await refresh();
      } finally {
        checking = false;
        scheduleCheck();
      }
    }

    function scheduleCheck() {
      window.clearTimeout(timer);
      if (!available() || checking || requestInFlight.current) return;
      const failures = connectionFailures.current;
      // A socket can silently miss updates while it still reports SUBSCRIBED.
      const delay = failures ? Math.min(8000, 1100 * 2 ** (failures - 1)) : behind() ? 450
        : subscribed && !needsVersionCheck ? 12_000 : client ? 1500 : 750;
      timer = window.setTimeout(() => {
        subscribe();
        void checkVersion();
      }, delay);
    }

    function subscribe() {
      if (!client || channel || !available()) return;
      channel = client.channel(`riskit-room-${roomId}`, { config: { postgres_changes_options: { wait: true } } })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'riskit_updates', filter: `room_id=eq.${roomId}` }, (event) => {
          wantedVersion = Math.max(wantedVersion, event.new.version);
          if (available() && !requestInFlight.current && behind()) void refresh();
        }).subscribe((status) => {
          if (disposed) return;
          subscribed = status === 'SUBSCRIBED';
          // Realtime retries failed joins. It drops closed channels, so recreate those when needed.
          if (status === 'CLOSED') channel = undefined;
          if (subscribed) {
            needsVersionCheck = true;
            void checkVersion();
          }
          scheduleCheck();
        });
    }

    const resume = (forceRoom = false) => {
      if (!available()) { scheduleCheck(); return; }
      subscribe();
      if (client && channel && !client.realtime.isConnected()) client.realtime.connect();
      if (forceRoom || performance.now() - lastVersionCheck > 250) {
        needsVersionCheck = true;
        void checkVersion(forceRoom);
      }
      scheduleCheck();
    };
    const reconnect = () => resume(true);
    const foreground = () => resume();
    const offline = () => {
      connectionFailed(roomContact.current);
      scheduleCheck();
    };
    resumeRoomSync.current = scheduleCheck;
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', foreground);
    window.addEventListener('pageshow', foreground);
    document.addEventListener('visibilitychange', foreground);
    subscribe();
    if (!navigator.onLine) offline();
    scheduleCheck();

    return () => {
      disposed = true;
      resumeRoomSync.current = null;
      window.clearTimeout(timer);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', foreground);
      window.removeEventListener('pageshow', foreground);
      document.removeEventListener('visibilitychange', foreground);
      if (channel) void client?.removeChannel(channel);
    };
  }, [initialRoom.id, refresh, connectionFailed]);
  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound, { passive: true });
    document.addEventListener('keydown', unlockSound);
    return () => {
      document.removeEventListener('pointerdown', unlockSound);
      document.removeEventListener('keydown', unlockSound);
    };
  }, []);

  const showCashChanges = useCallback((changes: Record<string, CashChange>) => {
    if (!Object.keys(changes).length) return;
    setCashChanges((current) => ({ ...current, ...changes }));
    const timer = window.setTimeout(() => {
      setCashChanges((current) => Object.fromEntries(Object.entries(current).filter(([id, change]) => changes[id] !== change)));
      cashTimers.current = cashTimers.current.filter((item) => item !== timer);
    }, 1500);
    cashTimers.current.push(timer);
  }, []);

  useLayoutEffect(() => {
    const purchase = purchaseToPresent.current;
    const game = optimistic?.version === room.version ? optimistic.game : room.state;
    if (!purchase || game?.holdings[purchase.space]?.owner !== purchase.actor) return;
    purchaseToPresent.current = null;
    presentedPurchase.current = purchase;
    if (purchase.cash.amount) showCashChanges({ [purchase.actor]: purchase.cash });
    playSound('purchase');
  }, [optimistic, room.state, room.version, showCashChanges]);

  async function send(body: Record<string, unknown>) {
    if (requestInFlight.current) return false;
    const lastContact = roomContact.current;
    requestInFlight.current = true;
    setBusy(true); setError('');
    const command = body.command as { type?: string; spaceId?: string; mortgage?: boolean; tradeId?: string } | undefined;
    const isRoll = body.type === 'act' && command?.type === 'roll';
    let purchase: PurchaseFeedback | undefined;
    let pause: PurchasePause | undefined;
    const rollStarted = performance.now();
    if (isRoll) {
      if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
      localRollStarted.current = rollStarted;
      setRolling(true);
      playSound('dice');
    }
    if (body.type === 'act' && command?.type === 'end' && room.state && room.yourSeatId) {
      const preview = previewEndTurn(room.state, room.yourSeatId);
      if (preview) {
        localTurnEnded.current = performance.now();
        setOptimistic({ version: room.version, game: preview });
      }
    }
    if (body.type === 'act' && command?.type === 'mortgage' && room.state && room.yourSeatId && typeof command.spaceId === 'string' && typeof command.mortgage === 'boolean') {
      const preview = previewMortgage(room.state, room.yourSeatId, command.spaceId, command.mortgage);
      if (preview) { setOptimistic({ version: room.version, game: preview }); playSound(command.mortgage ? 'mortgage' : 'unmortgage'); }
    }
    if (body.type === 'act' && command?.type === 'buy' && room.state?.pendingSpace && room.yourSeatId) {
      const preview = previewPurchase(room.state, room.yourSeatId);
      const entry = preview?.log.at(-1);
      if (preview && entry) {
        const actor = room.yourSeatId;
        const space = room.state.pendingSpace;
        const amount = preview.players[preview.current].cash - room.state.players[room.state.current].cash;
        const feedback = { space, actor, entry, cash: { amount, version: room.version + 1, purchasedSpace: space } };
        purchase = feedback;
        let finish!: () => void;
        const ready = new Promise<void>((resolve) => { finish = resolve; });
        const endPause = () => {
          window.clearTimeout(timer);
          purchasePause.current = null;
          finish();
        };
        // Run the network request during the pause. A fast confirmation still follows the same reveal.
        const timer = window.setTimeout(() => {
          const latest = latestRoom.current;
          if (latest.state?.pendingSpace === space) {
            const game = latest.version === room.version ? preview : previewPurchase(latest.state, actor);
            if (game) {
              purchaseToPresent.current = feedback;
              setOptimistic({ version: latest.version, game });
            }
          }
          endPause();
        }, purchaseRevealDelay);
        pause = purchasePause.current = { space, actor, ready, finish: endPause };
      }
    }
    try {
      let next: RoomView;
      const request = { ...body, roomId: room.id, requestId: randomId() };
      try {
        next = await roomRequest<RoomView>(request, latestRoom.current);
      } catch (cause) {
        if (body.type !== 'act' || !(cause instanceof Error) || !cause.message.includes('refresh')) throw cause;
        const latest = await roomRequest<RoomView>({ type: 'get', roomId: room.id }, latestRoom.current);
        receiveRoom(latest);
        // A chat message can advance the room version without changing the game.
        // Only retry automatically when the authoritative game is unchanged.
        const reviewStillMatches = command?.type === 'review-trade' && latest.state?.trade?.id === command.tradeId;
        if (!reviewStillMatches && (JSON.stringify(latest.state) !== JSON.stringify(room.state) || JSON.stringify(latest.settings) !== JSON.stringify(room.settings))) throw cause;
        next = await roomRequest<RoomView>({ ...request, version: latest.version }, latest);
      }
      if (pause) await pause.ready;
      receiveRoom(next);
      return true;
    } catch (cause) {
      pause?.finish();
      if (purchase && purchaseToPresent.current === purchase) purchaseToPresent.current = null;
      if (purchase && presentedPurchase.current === purchase) {
        presentedPurchase.current = null;
        const failed = purchase;
        setCashChanges((current) => Object.fromEntries(Object.entries(current).filter(([, change]) => change !== failed.cash)));
      }
      setOptimistic(null);
      const message = cause instanceof Error ? cause.message : 'Could not complete that action.';
      if (cause instanceof RoomConnectionError) {
        connectionFailed(lastContact);
        if (roomContact.current === lastContact && body.type !== 'continue-bots') setError(message);
      } else if (body.type !== 'continue-bots' || !message.includes('refresh')) setError(message);
      void refresh();
      return false;
    }
    finally {
      setOptimistic(null); requestInFlight.current = false; setBusy(false);
      resumeRoomSync.current?.();
      if (isRoll) rollTimer.current = window.setTimeout(() => {
        setRolling(false);
        localRollStarted.current = null;
      }, Math.max(0, diceFlightDuration - (performance.now() - rollStarted)));
    }
  }
  const act = (command: Record<string, unknown>) => send({ type: 'act', version: room.version, command });
  const sendMessage = async (text: string) => {
    const lastContact = roomContact.current;
    try {
      const next = await roomRequest<RoomView>({ type: 'chat', roomId: room.id, requestId: randomId(), text }, latestRoom.current);
      receiveRoom(next);
      playSound('chatOut'); return true;
    } catch (cause) {
      if (cause instanceof RoomConnectionError) {
        connectionFailed(lastContact);
        if (roomContact.current === lastContact) setError(roomConnectionMessage);
        void refresh();
      } else {
        setError(cause instanceof Error ? cause.message : 'Could not send your message.');
      }
      return false;
    }
  };
  const leave = async () => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true); setError('');
    try {
      await roomRequest({ type: 'leave-room', roomId: room.id });
      try { if (localStorage.getItem('riskit-last-room') === room.id) localStorage.removeItem('riskit-last-room'); } catch { /* Leaving succeeded even if storage is unavailable. */ }
      onExit();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not leave the room.'); }
    finally { requestInFlight.current = false; setBusy(false); resumeRoomSync.current?.(); }
  };
  const game = optimistic?.version === room.version ? optimistic.game : room.state;
  const me = game?.players.find((player) => player.id === room.yourSeatId);
  const mySeat = room.seats.find((seat) => seat.id === room.yourSeatId);
  const current = game?.players[game.current];
  const myTurn = current?.id === room.yourSeatId;
  const debtor = game?.debt?.playerId === room.yourSeatId;
  const canSendTrade = Boolean(game && !game.trade && (['roll', 'buy', 'end'].includes(game.phase) || debtor));
  const myAuction = game?.auction?.turn === room.yourSeatId;
  const pending = room.map.spaces.find((item) => item.id === game?.pendingSpace);
  const auction = game?.auction?.id ? game.auction : undefined;
  const auctionWakeAt = auction && game ? auction.waiting?.expiresAt
    ?? (auctionBotOffer(game) ? Math.min(auction.botBidAt, auction.closesAt) : auction.closesAt) : undefined;
  const clockOffset = useMemo(() => room.serverTime ? room.serverTime - Date.now() : 0, [room.serverTime]);
  const buyPrice = pending && 'price' in pending ? pending.price : 0;
  const host = room.hostSeatId === room.yourSeatId;
  const botTradeRecipient = game?.trade && tradeAcceptanceAllowed(game) && game.players.some((player) => player.id === game.trade?.to && player.isBot) ? game.trade.to : undefined;
  const activeBot = game && (botTradeRecipient ?? (game.phase === 'debt' ? game.debt?.playerId : game.phase === 'auction' ? game.auction?.turn : game.phase === 'trade' ? game.trade?.to : current?.id));
  const botPending = game?.phase !== 'finished' && game?.players.some((player) => player.id === activeBot && player.isBot);
  const diceRolling = rolling || rollingReplay;
  const presentingTurn = diceRolling || moving;
  const finished = game?.phase === 'finished';
  const winner = finished ? game.players.find((player) => player.id === game.winner) : undefined;
  const won = Boolean(winner && winner.id === room.yourSeatId);
  const displayDice = displayRoll?.dice ?? game?.dice ?? [1, 1];
  const hasExtraRoll = Boolean(game?.doubles && game.phase !== 'finished' && !current?.inJail);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); setInspection(null); }, [room.status]);
  useLayoutEffect(() => {
    if (!finished) return;
    setInspection(null);
    setShowTrade(false);
    setReviewOfferId(undefined);
    setDrawer(null);
    setSidebarTab('players');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [finished]);
  useEffect(() => {
    const known = new Set(previousChat.current.map((message) => message.id));
    const incoming = room.chat.filter((message) => !known.has(message.id) && message.seatId !== room.yourSeatId);
    if (incoming.length) playSound(mySeat && incoming.some((message) => mentionsPlayer(message.text, mySeat.name)) ? 'chatMention' : 'chatIn');
    previousChat.current = room.chat;
    if (room.status === 'lobby') {
      const earlier = new Set(previousSeats.current.map((seat) => seat.id));
      const latest = new Set(room.seats.map((seat) => seat.id));
      if (room.seats.some((seat) => seat.id !== room.yourSeatId && !earlier.has(seat.id))) playSound('playerIn');
      if (previousSeats.current.some((seat) => seat.id !== room.yourSeatId && !latest.has(seat.id))) playSound('playerOut');
    }
    previousSeats.current = room.seats;
  }, [room.status, room.chat, room.seats, room.yourSeatId, mySeat?.name]);
  useEffect(() => {
    if (!myTurn || game?.phase !== 'roll' || hasExtraRoll || presentingTurn || me?.bankrupt) return;
    const timer = window.setTimeout(() => playSound('turn'), 60_000);
    return () => window.clearTimeout(timer);
  }, [myTurn, game?.phase, game?.turnSerial, hasExtraRoll, presentingTurn, me?.bankrupt]);
  useEffect(() => { if (game?.auction) setBid(game.auction.bid + 10); }, [game?.auction?.bid]);
  // Keep visual motion separate from server state and queue successive authoritative moves.
  function runNextMovement() {
    if (motionTimer.current !== null) return;
    const job = motionQueue.current[0];
    if (!job) { setMoving(false); return; }
    setMoving(true);
    const delay = job.readyAt - performance.now();
    if (delay > 0) {
      motionTimer.current = window.setTimeout(() => {
        motionTimer.current = null;
        runNextMovement();
      }, Math.ceil(delay));
      return;
    }
    motionQueue.current.shift();
    const step = job.movement;
    if (!step) {
      job.onArrival?.();
      runNextMovement();
      return;
    }
    if (!step.teleport && !step.silent) playSound('move');
    const duration = step.teleport ? 0 : slideDuration(step.path.length);
    setActiveMotion({ id: step.id, path: step.path, duration });
    teleporting.current[step.id] = step.teleport;
    visualPositionsRef.current = { ...visualPositionsRef.current, [step.id]: step.path[step.path.length - 1] };
    setVisualPositions(visualPositionsRef.current);
    motionTimer.current = window.setTimeout(() => {
      motionTimer.current = null;
      setActiveMotion(null);
      if (step.jailCue) playSound('jail');
      job.onArrival?.();
      runNextMovement();
    }, duration);
  }
  useEffect(() => () => {
    purchasePause.current?.finish();
    if (motionTimer.current !== null) window.clearTimeout(motionTimer.current);
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
    if (replayTimer.current !== null) window.clearTimeout(replayTimer.current);
    cashTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);
  useLayoutEffect(() => {
    const game = room.state;
    const old = previousGame.current;
    previousGame.current = game;
    if (!game) {
      if (old) {
        for (const timer of [motionTimer, revealTimer, rollTimer, replayTimer]) {
          if (timer.current !== null) window.clearTimeout(timer.current);
          timer.current = null;
        }
        cashTimers.current.forEach((timer) => window.clearTimeout(timer));
        cashTimers.current = [];
        visualPositionsRef.current = {};
        teleporting.current = {};
        motionQueue.current = [];
        localRollStarted.current = null;
        localTurnEnded.current = 0;
        setVisualPositions({});
        setVisibleCash({});
        setVisibleLog([]);
        setCashChanges({});
        setDisplayRoll(undefined);
        setRolling(false);
        setRollingReplay(false);
        setMoving(false);
        setActiveMotion(null);
        setCardReveal(null);
        setShowTrade(false);
        setReviewOfferId(undefined);
        setSidebarTab('players');
      }
      return;
    }
    if (!old) playSound('start');
    const newLog = old ? newLogEntries(old.log, game.log) : game.log;
    const rolls = newLog.map(readRoll).filter((roll) => roll !== null);
    const lastRoll = rolls.at(-1);
    const now = performance.now();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (old && !reduced && gameBoard.current) {
      const complete = newlyCompletedPropertySets(room.map, old.holdings, game.holdings);
      const transferred = new Set(Object.keys(game.holdings).filter((id) => {
        const oldOwner = old.holdings[id]?.owner;
        const owner = game.holdings[id].owner;
        return oldOwner && owner && oldOwner !== owner;
      }));
      for (const band of complete.size || transferred.size ? gameBoard.current.querySelectorAll<HTMLElement>('[data-property-id]') : []) {
        if (complete.has(band.dataset.propertySet ?? '')) band.animate(completedSetGlow, { duration: 460, easing: 'ease-out' });
        else if (transferred.has(band.dataset.propertyId ?? '')) band.animate(ownershipGlow, { duration: 300, easing: 'ease-out' });
      }
    }
    let readyAt = now;
    if (lastRoll) {
      setDisplayRoll(lastRoll);
      const settledAt = Math.max(now, (localRollStarted.current ?? now) + diceFlightDuration);
      readyAt = settledAt + diceReadTime;
      if (localRollStarted.current === null) {
        playSound('dice');
        setRollingReplay(true);
        if (replayTimer.current !== null) window.clearTimeout(replayTimer.current);
        replayTimer.current = window.setTimeout(() => setRollingReplay(false), diceFlightDuration);
      }
    }
    const knownDraws = new Set(old?.cardDraws?.map((draw) => draw.id));
    const draw = game.cardDraws?.filter((event) => !knownDraws.has(event.id)).at(-1);
    const deck = room.map.decks.find((item) => item.id === draw?.deckId);
    const card = deck?.cards.find((item) => item.id === draw?.cardId);
    if (draw && deck && card) {
      playSound('card');
      setCardReveal({ id: draw.id, deck: deck.name, deckId: deck.id, text: card.text });
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(() => setCardReveal(null), 4500);
    }
    if (!Object.keys(visualPositionsRef.current).length) {
      visualPositionsRef.current = Object.fromEntries(game.players.map((player) => [player.id, old?.players.find((item) => item.id === player.id)?.position ?? (rolls.length ? 0 : player.position)]));
      setVisualPositions(visualPositionsRef.current);
      setVisibleCash(Object.fromEntries((old ?? game).players.map((player) => [player.id, netCash(player, (old ?? game).debt)])));
    }
    const movements: Movement[] = [];
    const boardSize = room.map.spaces.length;
    const jailCorner = room.map.spaces.findIndex((space) => space.type === 'go-to-jail');
    let jailCueAtCorner = false;
    for (const player of game.players) {
      const from = old?.players.find((item) => item.id === player.id)?.position ?? visualPositionsRef.current[player.id] ?? player.position;
      const roll = rolls.find((entry) => entry.player === player.name && !entry.utility);
      const effect = draw?.playerId === player.id ? card?.effect : undefined;
      const jailed = player.inJail && newLog.includes(`${player.name} went to jail.`);
      const landsOnCorner = jailed && jailCorner >= 0 && newLog.includes(`${player.name} landed on ${room.map.spaces[jailCorner].name}.`);
      const landed = newLog.includes(`${player.name} landed on ${room.map.spaces[player.position].name}.`);
      if (from === player.position && !landsOnCorner && (!landed || !roll || old?.players[old.current]?.id !== player.id)) continue;
      const landing = landsOnCorner ? jailCorner : player.position;
      let path = !jailed || landsOnCorner
        ? roll ? rollPath(from, landing, roll.dice, boardSize) : effect ? cardPath(from, landing, boardSize, effect) : []
        : [];
      if (jailed) {
        if (landsOnCorner) {
          const snapToCorner = reduced || !path.length;
          movements.push({ id: player.id, path: snapToCorner ? [landing] : path, teleport: snapToCorner, jailCue: true });
          jailCueAtCorner = true;
        }
        path = jailPath(landsOnCorner ? landing : from, player.position);
      }
      const teleport = reduced || !path.length;
      movements.push({ id: player.id, path: teleport ? [player.position] : path, teleport, silent: landsOnCorner });
    }
    const changes = game.players.flatMap((player) => {
      const before = old?.players.find((item) => item.id === player.id);
      const amount = before && old ? netCash(player, game.debt) - netCash(before, old.debt) : 0;
      return amount ? [[player.id, { amount, version: room.version }] as const] : [];
    });
    const turnStarted = Boolean(old && old.players[old.current]?.id !== room.yourSeatId && game.players[game.current]?.id === room.yourSeatId && game.phase === 'roll');
    const assetChange = Object.entries(game.holdings).find(([id, holding]) => {
      const previous = old?.holdings[id];
      return previous?.owner && previous.owner === holding.owner &&
        (previous.buildings !== holding.buildings || (holding.owner !== room.yourSeatId && previous.mortgaged !== holding.mortgaged));
    });
    const cashIncrease = changes.some(([id, change]) => id === room.yourSeatId && change.amount > 0);
    const purchase = presentedPurchase.current;
    const alreadyPresented = purchase && game.holdings[purchase.space]?.owner === purchase.actor && newLog.includes(purchase.entry) ? purchase : null;
    if (alreadyPresented) presentedPurchase.current = null;
    const cue = outcomeCue(alreadyPresented ? newLog.filter((entry) => entry !== alreadyPresented.entry) : newLog, {
      turnStarted,
      finished: game.phase === 'finished' && old?.phase !== 'finished' ? game.winner === room.yourSeatId ? 'win' : 'loss' : undefined,
      auctionStarted: Boolean(game.auction && (!old?.auction || game.pendingSpace !== old.pendingSpace)),
      tradeInvolvesSeat: Boolean(game.trade && (game.trade.from === room.yourSeatId || game.trade.to === room.yourSeatId)),
      rentReceived: Boolean(mySeat && cashIncrease && newLog.some((entry) => entry.endsWith(` in rent to ${mySeat.name}.`))),
      incomeReceived: card?.effect.type === 'collect' || cashIncrease && newLog.some((entry) => entry.endsWith(' to another player.')),
      releasedFromJail: game.players.some((player) => !player.inJail && !player.bankrupt && old?.players.some((previous) => previous.id === player.id && previous.inJail)),
    });
    const onArrival = () => {
      setVisibleLog(game.log);
      if (changes.length) setVisibleCash(Object.fromEntries(game.players.map((player) => [player.id, netCash(player, game.debt)])));
      if (cue) {
        if (cue !== 'jail' || !jailCueAtCorner) playSound(cue, draw && !movements.length ? .23 : 0);
      }
      else if (assetChange) {
        const [id, holding] = assetChange;
        const previous = old!.holdings[id];
        if (holding.buildings > previous.buildings) playSound('build');
        else if (holding.buildings < previous.buildings) playSound('sellBuilding');
        else playSound(holding.mortgaged ? 'mortgage' : 'unmortgage');
      }
      else if (movements.length && !draw) playSound('land');
      if (turnStarted && cue !== 'turn') playSound('turn', .23);
      showCashChanges(Object.fromEntries(changes.filter(([id, change]) => id !== alreadyPresented?.actor || change.amount !== alreadyPresented.cash.amount)));
    };
    for (const movement of movements) motionQueue.current.push({ readyAt, movement });
    motionQueue.current.push({ readyAt, onArrival });
    runNextMovement();
  // An update version is processed once; repeated fetches cannot restart the animation.
  }, [room.version]);
  useEffect(() => {
    if (busy || connectionError) return;
    if (auctionWakeAt === undefined && !botPending) { localTurnEnded.current = 0; return; }
    if (auctionWakeAt === undefined && presentingTurn) return;
    const delay = auctionWakeAt !== undefined ? Math.max(120, auctionWakeAt - Date.now() - clockOffset)
      : botTradeRecipient ? 450 : game?.phase === 'end' ? 720 : game?.phase === 'roll'
        ? Math.max(0, botTurnPause - (localTurnEnded.current ? performance.now() - localTurnEnded.current : 0)) : 500;
    if (game?.phase === 'roll' && !botTradeRecipient && auctionWakeAt === undefined) localTurnEnded.current = 0;
    const timer = window.setTimeout(() => { void send({ type: 'continue-bots', version: room.version }); }, delay);
    return () => window.clearTimeout(timer);
  }, [auctionWakeAt, clockOffset, botPending, botTradeRecipient, busy, connectionError, game?.phase, presentingTurn, room.version]);

  const offer = game?.trade;
  const showReview = Boolean(offer && offer.id === reviewOfferId);
  const incomingTrade = offer && offer.to === room.yourSeatId ? offer : null;
  const reviewId = showReview ? incomingTrade?.id : undefined;
  useEffect(() => {
    if (!reviewId) return;
    const timer = window.setInterval(() => {
      if (!requestInFlight.current) void send({ type: 'act', version: latestRoom.current.version, command: { type: 'review-trade', tradeId: reviewId, active: true } });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [reviewId]);

  const roomCode = inviteSecret && normalizeRoomCode(inviteSecret);
  const sharePanel = <aside className="panel lobby-side"><h2>Invite players</h2>{inviteSecret ? <div className="invite-controls"><label htmlFor="invite-link" className="sr-only">{roomCode ? 'Room code' : 'Invitation link'}</label><input id="invite-link" className={roomCode ? 'room-code' : undefined} readOnly value={roomCode?.toUpperCase() ?? invitation(room.id, inviteSecret)} onFocus={(event) => event.currentTarget.select()} />{navigator.clipboard && <button className="outline-button" onClick={() => { void navigator.clipboard.writeText(invitation(room.id, inviteSecret)).then(() => setCopied(true)).catch(() => setError(roomCode ? 'Share the room code to invite someone.' : 'Select the invitation link to copy it.')); }}><Copy size={15} /> {copied ? 'Copied' : 'Copy link'}</button>}</div> : <p className="muted">Ask the host for the invite link.</p>}</aside>;
  // Only the active human asks the server to draw; keep a failed attempt retryable.
  useEffect(() => {
    if (game?.phase !== 'card' || !myTurn || busy || moving || rolling || rollingReplay || motionTimer.current !== null || motionQueue.current.length || attemptedDrawVersion.current === room.version) return;
    attemptedDrawVersion.current = room.version;
    void act({ type: 'draw' });
  }, [game?.phase, myTurn, busy, moving, rolling, rollingReplay, room.version]);
  const roomControls = <div className="room-tools">
    <ThemePicker compact />
    <button className="room-icon-button" aria-label="Leave room" title="Leave room" disabled={busy} onClick={() => void leave()}><ArrowLeft size={17} /></button>
    <button className="room-icon-button" aria-label={soundOn ? 'Mute sound' : 'Turn sound on'} title={soundOn ? 'Mute sound' : 'Turn sound on'} onClick={() => { setSoundEnabled(!soundOn); setSoundOn(!soundOn); }}>{soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
    <button className="room-icon-button" aria-label="Refresh room" title="Refresh room" onClick={() => void refresh()}><RefreshCw size={17} /></button>
  </div>;
  const choosingToken = room.status === 'lobby' && (!mySeat?.token || editingToken);
  useLayoutEffect(() => {
    if (!diceSlot.current) return;
    diceSlot.current.appendChild(diceHost);
    const before = lobbyDiceBounds.current;
    lobbyDiceBounds.current = null;
    if (!before?.width || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const after = diceHost.getBoundingClientRect();
    if (!after.width) return;
    const x = (before.left + before.right - after.left - after.right) / 2;
    const y = (before.top + before.bottom - after.top - after.bottom) / 2;
    diceHost.animate([
      { transform: `translate(${x}px, ${y}px) scale(${before.width / after.width})` },
      { transform: 'none' },
    ], { duration: 290, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  }, [room.status, choosingToken, finished, diceHost]);
  const reservedTokens = new Set(room.seats.filter((seat) => seat.id !== room.yourSeatId).flatMap((seat) => seat.token ? [seat.token] : []));
  const proposedToken = tokenDraft ?? mySeat?.token;
  const selectedToken = proposedToken && !reservedTokens.has(proposedToken) ? proposedToken : tokens.find((token) => !reservedTokens.has(token.id))!.id;
  const colors = tokenColors(room.seats);
  const playerColor = (id?: string) => colors.get(id ?? '') ?? tokens[0].color;
  const inspect = (index: number, anchor: HTMLButtonElement, source: Inspection['source'] = 'board') => {
    setError('');
    setInspection((current) => current?.anchor === anchor ? null : { index, spaceId: room.map.spaces[index].id, anchor, source });
  };
  const canReview = offer && (offer.from === room.yourSeatId || offer.to === room.yourSeatId);
  const openTradeReview = () => {
    if (!canReview || !game?.trade) return;
    setDrawer(null);
    setReviewOfferId(game.trade.id);
    if (incomingTrade) void act({ type: 'review-trade', tradeId: incomingTrade.id, active: true });
  };
  const closeTradeReview = () => {
    setReviewOfferId(undefined);
    if (incomingTrade) void act({ type: 'review-trade', tradeId: incomingTrade.id, active: false });
  };
  const chatActivity = room.chat.at(-1)?.id;
  const phoneChat = phone && Boolean(game);
  const chatOpen = !compact || drawer === 'chat' || (phoneChat && sidebarTab === 'chat');
  useEffect(() => {
    if (chatOpen) setSeenChat(chatActivity);
    if (!compact || (phone && drawer === 'trades') || (!phone && drawer === 'activity') || (phoneChat && drawer === 'chat')) setDrawer(null);
  }, [chatOpen, compact, phone, phoneChat, drawer, chatActivity]);
  const unreadChat = room.chat.slice(room.chat.findIndex((message) => message.id === seenChat) + 1)
    .some((message) => message.seatId !== room.yourSeatId);
  const showDrawer = (panel: Drawer) => {
    setInspection(null);
    setDrawer(panel);
  };
  const quickActions = compact && <div className="room-quick-actions" role="group" aria-label="Room controls">
    {!phoneChat && <button type="button" className="room-quick-button room-quick-chat" aria-label={unreadChat ? 'Open chat, unread messages' : 'Open chat'} aria-haspopup="dialog" aria-controls="room-drawer" onClick={() => showDrawer('chat')}>
      <MessageCircle size={18} aria-hidden="true" />Chat{unreadChat && <span className="room-quick-dot" />}
    </button>}
    {game && (phone ? <button type="button" className="room-quick-button" aria-label="Open activity" aria-haspopup="dialog" aria-controls="room-drawer" onClick={() => showDrawer('activity')}>
      <History size={20} aria-hidden="true" />
    </button> : <button type="button" className="room-quick-button" aria-label={incomingTrade ? 'Open trades, incoming offer' : 'Open trades'} aria-haspopup="dialog" aria-controls="room-drawer" onClick={() => showDrawer('trades')}>
      <ArrowLeftRight size={20} aria-hidden="true" />{incomingTrade && <span className="room-quick-dot" />}
    </button>)}
    <button type="button" className="room-quick-button" aria-label="Room options" aria-haspopup="dialog" aria-controls="room-drawer" onClick={() => showDrawer('room')}>
      <Ellipsis size={21} aria-hidden="true" />
    </button>
  </div>;
  const tradePanel = game && <TradePanel room={room} color={playerColor} busy={busy} inDrawer={compact && !phone} canTrade={Boolean(me && !me.bankrupt)}
    onCreate={() => { setDrawer(null); setError(''); setTradeTarget(''); setShowTrade(true); }}
    onReview={openTradeReview}
    onCancel={() => void act({ type: 'respond-trade', accept: false })} />;
  const activityPanel = <section className="panel game-log" id="room-activity">
    {!phone && <div className="section-number">RECENT MOVES</div>}
    {visibleLog.slice(-8).reverse().map((entry, index) => <p key={`${index}-${entry}`}>{entry}</p>)}
  </section>;
  const lobbyStart = host
    ? <button className="primary" disabled={busy || room.seats.length < 2} onClick={() => void send({ type: 'start' })}><Play size={16} aria-hidden="true" />Start game</button>
    : <p>Waiting for the host</p>;
  const roomChat = <RoomChat room={room} send={sendMessage} controls={roomControls} canChat={!choosingToken} />;
  const rematchAction = host
    ? <button className="primary" disabled={busy} onClick={() => void send({ type: 'rematch' })}><RefreshCw size={16} aria-hidden="true" />Set up next match</button>
    : <p className="turn-hint">Waiting for the host to set up the next match.</p>;
  const canConcede = Boolean(game && room.yourSeatId && canDeclareBankruptcy(game, room.yourSeatId));
  const concede = () => {
    if (window.confirm('Declare bankruptcy and leave this match? You can still play the next match in this room.')) void act({ type: 'concede' });
  };
  const turnActions = game && <section className="panel action-panel turn-actions" data-action-pending={busy || undefined} aria-label="Current turn">
    {finished ? rematchAction : presentingTurn ? (
      <p className="turn-status" role="status">{diceRolling
        ? myTurn ? 'Rolling…' : `${current?.name} is rolling…`
        : activeMotion
          ? myTurn ? 'Moving…' : `${current?.name} is moving…`
          : ''}</p>
    ) : game.phase === 'auction' ? (
      <>
        <p>{auction ? `${pending?.name} is up for auction` : `${pending?.name} auction, current bid ${dollars(game.auction?.bid ?? 0)}`}</p>
        {!auction && myAuction && <div className="inline-actions">
          <label className="sr-only" htmlFor="bid">Your bid</label>
          <input id="bid" type="number" min={(game.auction?.bid ?? 0) + 1} value={bid} onChange={(event) => setBid(Number(event.target.value))} />
          <button className="primary" disabled={busy} onClick={() => void act({ type: 'auction', bid })}>Bid</button>
          <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'auction', bid: null })}>Pass</button>
        </div>}
      </>
    ) : game.phase === 'debt' && debtor ? (
      <p>You owe {dollars(game.debt!.amount)}. Raise cash by selling buildings, mortgaging, or trading. Payments are automatic.</p>
    ) : game.phase === 'debt' ? (
      <p className="turn-status" role="status">{game.players.find((player) => player.id === game.debt?.playerId)?.name} is raising cash.</p>
    ) : !myTurn ? (
      <p className="turn-status" role="status"><span className="turn-marker" style={{ background: playerColor(current?.id) }} />{current?.name}{hasExtraRoll && game.phase === 'roll' ? ' has an extra roll' : ' is playing…'}</p>
    ) : game.phase === 'roll' ? (
      <>
        <button className="primary" disabled={busy} onClick={() => void act({ type: 'roll' })}><Dices size={17} aria-hidden="true" />{hasExtraRoll ? 'Roll again' : 'Roll dice'}</button>
        {me?.inJail && <div className="inline-actions">
          <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'pay-jail' })}>Pay $50</button>
          {me.jailCards.length > 0 && <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'use-jail-card', index: 0 })}>Use jail card</button>}
        </div>}
      </>
    ) : game.phase === 'buy' ? (
      <>
        <p className="turn-deed"><FlagBadge code={pending?.flag} />{pending?.name}</p>
        <div className="inline-actions">
          <button className="primary" disabled={busy || (me?.cash ?? 0) < buyPrice} onClick={() => void act({ type: 'buy' })}><ShoppingBag size={16} aria-hidden="true" />Buy for {dollars(buyPrice)}</button>
          <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'decline' })}>{room.settings.auction ? <><Gavel size={16} aria-hidden="true" />Auction</> : 'Pass'}</button>
        </div>
        {(me?.cash ?? 0) < buyPrice && <p className="turn-hint">You don’t have enough cash.</p>}
      </>
    ) : game.phase === 'card' ? (
      error
        ? <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'draw' })}>Retry drawing card</button>
        : <p className="turn-status" role="status">Drawing card…</p>
    ) : game.phase === 'end' && (hasExtraRoll ? (
      <button className="primary" disabled={busy} onClick={() => void act({ type: 'roll' })}><Dices size={17} aria-hidden="true" />Roll again</button>
    ) : (
      <button className="primary" disabled={busy} onClick={() => void act({ type: 'end' })}><Check size={17} aria-hidden="true" />End turn</button>
    ))}
  </section>;
  const drawerTitle = drawer ? drawerTitles[drawer] : drawerTitles.chat;
  return <main className="online-page" data-room-layout={layout}>
    {createPortal(<><Die value={displayDice[0]} rolling={diceRolling} direction={-1} /><Die value={displayDice[1]} rolling={diceRolling} /></>, diceHost)}
    {(connectionError || waiting) && <div className="sync-status" role="status">{connectionError ? 'Connection interrupted. Reconnecting…' : 'Waiting for the room…'}</div>}
    {error && !connectionError && <div className="online-error" role="alert">{error}</div>}
    {room.status === 'lobby' && <div className="lobby-layout">
      {!compact && <div className="room-left">
        {sharePanel}
        {roomChat}
      </div>}
      <div className="lobby-board">
        {choosingToken ? <TokenPicker selected={selectedToken} taken={reservedTokens} busy={busy} onSelect={setTokenDraft}
          onConfirm={async () => {
            if (await send({ type: 'select-token', token: selectedToken })) {
              setEditingToken(false);
              setTokenDraft(undefined);
            }
          }}
          onCancel={mySeat?.token ? () => { setEditingToken(false); setTokenDraft(undefined); } : undefined}
        /> : <>
          <Board map={room.map} selectLabel="Inspect" selected={inspection?.index} onInspect={inspect}>
            <div ref={diceSlot} className="dice-slot" />
            {!phone && lobbyStart}
            <p>Room {(roomCode || room.id.slice(0, 8)).toUpperCase()}</p>
          </Board>
        </>}
      </div>
      <div className="lobby-panels">
        {quickActions}
        {phone && !choosingToken && <div className="panel phone-lobby-start">{lobbyStart}</div>}
        <section className="panel lobby-main">
          <h1>Players</h1>
          <div className="lobby-list">{room.seats.map((seat) => (
            <div className="lobby-seat" key={seat.id}>
              <PlayerAvatar className="player-token" color={playerColor(seat.id)} />
              <div><strong>{seat.name}{seat.id === room.yourSeatId ? ' (you)' : ''}</strong><small>{seat.id === room.hostSeatId ? 'Host' : seat.isBot ? 'Bot' : 'Player'}</small></div>
              {host && seat.isBot && <button className="text-button remove-bot" disabled={busy} onClick={() => void send({ type: 'remove-bot', seatId: seat.id })}>Remove</button>}
            </div>
          ))}</div>
          <div className="lobby-actions">
            <button className="outline-button" disabled={busy} onClick={() => void leave()}>Leave room</button>
            {!choosingToken && <button className="outline-button" disabled={busy} onClick={() => setEditingToken(true)}>Change token</button>}
            {host && room.settings.allowBots && room.seats.length < room.settings.maxPlayers && <button className="outline-button" disabled={busy} onClick={() => void send({ type: 'add-bot', name: `Bot ${room.seats.filter((seat) => seat.isBot).length + 1}` })}><Plus size={16} /> Add bot</button>}
          </div>
        </section>
        <LobbySettings settings={room.settings} map={room.map} savedMap={savedMap} host={host} busy={busy} playerCount={room.seats.length}
          onChange={(settings, map) => send({ type: 'update-lobby', version: room.version, settings, map })} onEditMap={() => onEditMap(room)} />
      </div>
    </div>}
    {game && <div className="game-layout">{!compact && <div className="room-left">{sharePanel}{roomChat}</div>}<div className="board-column"><div ref={gameBoard} className="game-board" style={boardStyle(room.map)}>{room.map.spaces.map((item, index) => {
      const set = item.type === 'property' ? room.map.sets.find((group) => group.id === item.setId) : undefined;
      const price = tilePrice(item);
      const occupants = game.players.filter((player) => !player.bankrupt && (visualPositions[player.id] ?? player.position) === index);
      const ownerId = game.holdings[item.id]?.owner; const ownerIndex = game.players.findIndex((player) => player.id === ownerId);
      const owner = ownerIndex >= 0 ? game.players[ownerIndex] : null; const buildings = game.holdings[item.id]?.buildings ?? 0;
      const justPurchased = owner && cashChanges[owner.id]?.purchasedSpace === item.id;
      const style = { ...tilePosition(index, side), '--tile-accent': item.tileColor ?? set?.color ?? '#686185', '--owner-color': owner ? playerColor(owner.id) : undefined } as React.CSSProperties;
      return <button key={item.id} data-tile-index={index} className={`game-tile tile-${item.type} ${item.tileColor ? 'custom-tile-color' : ''} ${tileEdge(index, side)} ${price ? 'has-price' : ''} ${item.flag ? 'has-flag' : ''} ${inspection?.index === index ? 'selected' : ''} ${owner ? 'is-owned' : ''} ${game.holdings[item.id]?.mortgaged ? 'is-mortgaged' : ''}`} style={style} onClick={(event) => inspect(index, event.currentTarget)} aria-haspopup="dialog" aria-expanded={inspection?.source === 'board' && inspection.index === index} title={item.name} aria-label={`${item.name}${owner ? `, owned by ${owner.name}` : ''}${buildings ? `, ${buildingLabel(buildings)}` : ''}${occupants.length ? `, players: ${occupants.map((player) => player.name).join(', ')}` : ''}`}><TileBackdrop space={item} theme={room.map.theme} /><span className="tile-color" style={{ background: set?.color ?? 'transparent' }} /><TileFace space={item} /><FlagBadge code={item.flag} />{price && (owner ? <span className={`tile-owner-band${justPurchased ? ' purchase-reveal' : ''}`} data-property-id={item.id} data-property-set={set?.id} aria-hidden="true">
        {buildings > 0 && <span className={`tile-improvements${buildings === 5 ? ' hotel' : ''}`}>
          {buildings === 5 ? <Hotel strokeWidth={2.5} /> : <><House strokeWidth={2.5} /><b>×{buildings}</b></>}
        </span>}
      </span> : <span className="tile-price">{price}</span>)}</button>;
    })}{game.players.filter((player) => !player.bankrupt).map((player) => {
      const index = visualPositions[player.id] ?? player.position;
      const occupants = game.players.filter((p) => !p.bankrupt && (visualPositions[p.id] ?? p.position) === index);
      const offset = occupants.findIndex((p) => p.id === player.id) - (occupants.length - 1) / 2;
      return <MovingToken key={player.id} index={index} side={side} offset={offset} color={playerColor(player.id)} name={player.name} animate={!teleporting.current[player.id]} motion={activeMotion?.id === player.id ? activeMotion : null} />;
    })}
      <div className="game-center" data-match-complete={finished || undefined}>
        {/* The dice slot contains an imperatively attached portal host. Never reuse it for the trophy. */}
        {finished ? <div key="result" className="match-result">
          <div className="match-trophy" aria-hidden="true">
            {won && <div className="victory-confetti">{Array.from({ length: 36 }, (_, i) => (
              <i key={i} style={{ '--angle': `${i * 137.5}deg`, '--distance': `${14 + (i * 7) % 13}cqw`, animationDelay: `${120 + (i % 6) * 80}ms` } as React.CSSProperties} />
            ))}</div>}
            <PlayerAvatar color={playerColor(winner?.id)} /><Trophy size={22} />
          </div>
          <h2 role="status">{won ? 'You win!' : `${winner?.name ?? 'A player'} wins!`}</h2>
          {!phone && rematchAction}
        </div> : <>
        <div className="roll-display">
          <div ref={diceSlot} className="dice-slot" />
          <span className="sr-only" role="status" aria-atomic="true">
            {displayRoll && !diceRolling && `${displayRoll.player} rolled ${displayDice[0]} and ${displayDice[1]}.`}
          </span>
        </div>
        {!phone && turnActions}
        <div className="center-log" aria-label="Recent moves">
          {visibleLog.filter((entry) => !readRoll(entry)).slice(-4).reverse().map((entry, index) => <div key={`${index}-${entry}`}>{entry}</div>)}
        </div>
        </>}
      </div>
    </div>{!finished && cardReveal && <div key={cardReveal.id} className={`card-reveal ${deckStyle(cardReveal.deckId)}`}>
      <CardEmblem deckId={cardReveal.deckId} />
      <div className="card-copy" role="status"><span>{cardReveal.deck}</span><strong>{cardReveal.text}</strong></div>
      <button type="button" aria-label="Dismiss card" onClick={() => setCardReveal(null)}><X size={15} /></button>
    </div>}</div><aside className="game-sidebar" data-chat-active={phoneChat && sidebarTab === 'chat' || undefined}>
      {quickActions}
      {phone && <>
        {turnActions}
        <div className="phone-sidebar-tabs" role="group" aria-label="Game panels">
          {sidebarTabs.map(([tab, label]) => <button type="button" key={tab} aria-pressed={sidebarTab === tab} aria-controls={`room-${tab}`}
            data-unread={tab === 'chat' && unreadChat || undefined} aria-label={tab === 'chat' && unreadChat ? 'Chat, unread messages' : undefined}
            onClick={() => { setInspection(null); setSidebarTab(tab); }}>{label}</button>)}
        </div>
      </>}
      {compact && incomingTrade && (!phone || sidebarTab !== 'trades') && <div className="incoming-trade">
        <PlayerAvatar color={playerColor(incomingTrade.from)} />
        <strong role="status">Incoming trade</strong>
        <button type="button" className="primary" aria-haspopup="dialog" onClick={openTradeReview}>Review offer</button>
      </div>}
      <div className="game-sidebar-panels" data-sidebar-tab={sidebarTab}>
      <section className="panel" data-sidebar-panel="players" id="room-players">
        <div className="section-number">AT THE TABLE</div>
        <div className="player-list">{game.players.map((player) => {
          const balance = (game === room.state ? visibleCash[player.id] : undefined) ?? netCash(player, game.debt);
          const status = player.bankrupt ? "Bankrupt"
            : player.id === winner?.id ? "Winner"
            : room.seats.some((seat) => seat.id === player.id && seat.away) ? "Away"
            : game.debt?.playerId === player.id ? "In debt"
            : player.inJail ? "In jail" : player.onVacation ? "On vacation"
            : player.id === current?.id ? "Playing now" : "Waiting";
          const impact = cashChanges[player.id];
          return <div className={player.id === (winner ?? current)?.id && !player.bankrupt ? "player-row current" : "player-row"} data-bankrupt={player.bankrupt || undefined} key={player.id}>
            <PlayerAvatar className="player-token" color={playerColor(player.id)} bankrupt={player.bankrupt} />
            <div><strong>{player.name}{player.id === room.yourSeatId ? ' (you)' : ''}</strong><small>{status}</small></div>
            <b className={balance < 0 ? "cash-negative" : undefined}>{dollars(balance)}</b>
            {impact && <span key={impact.version} className={impact.amount < 0 ? "cash-impact loss" : "cash-impact gain"} aria-hidden="true">
              <span>{impact.amount > 0 ? "+" : ""}{dollars(impact.amount)}</span>
            </span>}
          </div>;
        })}</div>
        {!me?.bankrupt && !finished && <button type="button" className="text-button concede-button" disabled={busy || !canConcede} onClick={concede}><Flag size={14} aria-hidden="true" />Declare bankruptcy</button>}
      </section>
      {(!compact || phone) && tradePanel}
      <section className="panel owned-panel" data-sidebar-panel="properties" id="room-properties"><h2>My properties ({room.map.spaces.filter((item) => game.holdings[item.id]?.owner === room.yourSeatId).length})</h2><div className="owned-list">{room.map.spaces.map((item, index) => game.holdings[item.id]?.owner === room.yourSeatId ? <button key={item.id} onClick={(event) => inspect(index, event.currentTarget, 'list')} aria-haspopup="dialog" aria-expanded={inspection?.source === 'list' && inspection.index === index}>{item.type === 'station' || item.type === 'utility' ? <span className="owned-icon"><TileIcon space={item} /></span> : <FlagBadge code={item.flag} />}<span>{item.name}</span>{game.holdings[item.id]?.mortgaged && <small>Mortgaged</small>}</button> : null)}</div></section>
      {phone && <div id="room-chat" className="phone-chat-panel" data-sidebar-panel="chat"><RoomChat room={room} send={sendMessage} compact active={sidebarTab === 'chat'} /></div>}
      {!phone && activityPanel}</div></aside></div>}
    {compact && <RoomDrawer open={Boolean(drawer) && !auction && !showTrade && !showReview} title={drawerTitle} onClose={() => setDrawer(null)}>
      {!phoneChat && <div className="room-drawer-chat" hidden={drawer !== 'chat'}><RoomChat room={room} send={sendMessage} compact active={drawer === 'chat'} canChat={!choosingToken} /></div>}
      <div className="room-drawer-trades" hidden={drawer !== 'trades'}>{!phone && tradePanel}</div>
      {phone && drawer === 'activity' && <div className="room-drawer-activity">{activityPanel}</div>}
      <div className="room-drawer-options" hidden={drawer !== 'room'}>{sharePanel}{roomControls}</div>
    </RoomDrawer>}
    {inspection && <PropertyPopover key={`${inspection.source}-${inspection.index}`} inspection={inspection}
      map={room.map} settings={room.settings} game={game} seatId={room.yourSeatId} busy={busy} error={error}
      playerColor={playerColor} onAction={(command) => void act(command)}
      onClose={() => setInspection((active) => active === inspection ? null : active)} />}
    {showReview && game && canReview && <TradeReviewDialog room={room} busy={busy} allowed={tradeAcceptanceAllowed(game)}
      onClose={closeTradeReview} onRespond={async (accept) => { if (await act({ type: 'respond-trade', accept })) setReviewOfferId(undefined); }} />}
    {showTrade && game && me && <TradeDialog room={room} me={me} target={tradeTarget} setTarget={(id) => { setTradeTarget(id); setReceiveCash(0); setReceiveProperties([]); setReceiveCards([]); }} giveCash={giveCash} setGiveCash={setGiveCash} receiveCash={receiveCash} setReceiveCash={setReceiveCash} giveProperties={giveProperties} setGiveProperties={setGiveProperties} receiveProperties={receiveProperties} setReceiveProperties={setReceiveProperties} giveCards={giveCards} setGiveCards={setGiveCards} receiveCards={receiveCards} setReceiveCards={setReceiveCards} busy={busy} canSend={canSendTrade} error={error} onClose={() => setShowTrade(false)} onSend={async () => { if (await act({ type: 'propose-trade', offer: { to: tradeTarget, giveCash, receiveCash, giveProperties, receiveProperties, giveCards, receiveCards } })) { setShowTrade(false); setGiveCash(0); setReceiveCash(0); setGiveProperties([]); setReceiveProperties([]); setGiveCards([]); setReceiveCards([]); } }} />}
    {auction && game && pending && 'price' in pending && <AuctionDialog key={auction.id} auction={auction} map={room.map} settings={room.settings}
      space={pending} players={game.players} seatId={room.yourSeatId} cash={me?.cash ?? 0} clockOffset={clockOffset} busy={busy} error={error}
      playerColor={playerColor} onReady={() => act({ type: 'auction-ready', auctionId: auction.id })}
      onBid={(bid) => void act({ type: 'auction', auctionId: auction.id, bid })} />}
  </main>;
}

function MovingToken({ index, side, offset, color, name, animate, motion }: { index: number; side: number; offset: number; color: string; name: string; animate: boolean; motion: { path: number[]; duration: number } | null }) {
  const element = useRef<HTMLSpanElement>(null);
  const previous = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    const node = element.current;
    if (!node) return;
    node.getAnimations().forEach((animation) => animation.cancel());
    const next = node.getBoundingClientRect();
    const before = previous.current;
    // Keep the previous committed layout: React has already moved the grid item
    // by the time this layout effect runs for the next position.
    previous.current = next;
    if (animate && before && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const destinationTile = node.parentElement?.querySelector(`[data-tile-index="${index}"]`)?.getBoundingClientRect();
      const start = { x: before.left + before.width / 2, y: before.top + before.height / 2 };
      const end = { x: next.left + next.width / 2, y: next.top + next.height / 2 };
      const shift = destinationTile ? { x: end.x - (destinationTile.left + destinationTile.width / 2), y: end.y - (destinationTile.top + destinationTile.height / 2) } : { x: 0, y: 0 };
      const middle = (motion?.path.slice(0, -1) ?? []).flatMap((step) => {
        const rect = node.parentElement?.querySelector(`[data-tile-index="${step}"]`)?.getBoundingClientRect();
        return rect ? [{ x: rect.left + rect.width / 2 + shift.x, y: rect.top + rect.height / 2 + shift.y }] : [];
      });
      const frames = slideKeyframes([start, ...middle, end]);
      if (frames.length) node.animate(frames, { duration: motion?.duration ?? 250, easing: 'linear' });
    }
  }, [index, offset, animate, motion]);
  const edge = tileEdge(index, side);
  return <span ref={element} className="board-token" style={{ ...tilePosition(index, side), marginLeft: `${offset * 14}px` }} title={name} aria-label={name}><PlayerAvatar className="mini-token" color={color} gaze={edge === 'edge-left' ? 'right' : edge === 'edge-right' ? 'left' : 'center'} /></span>;
}

function TradePanel({ room, color, busy, inDrawer, canTrade, onCreate, onReview, onCancel }: {
  room: RoomView; color: (id: string) => string; busy: boolean;
  inDrawer: boolean; canTrade: boolean;
  onCreate: () => void; onReview: () => void; onCancel: () => void;
}) {
  const pending = room.state?.trade;
  const sent = Boolean(pending && pending.from === room.yourSeatId);
  const incoming = Boolean(pending && pending.to === room.yourSeatId);
  const player = (id: string) => <span role="img" aria-label={room.state?.players.find((seat) => seat.id === id)?.name ?? 'Player'}><PlayerAvatar color={color(id)} /></span>;
  return <section className="panel trade-panel" id="room-trades" data-sidebar-panel="trades">
    <div className="sidebar-heading">{!inDrawer && <h2>Trades</h2>}<button className="primary" disabled={!canTrade || Boolean(pending) || room.state?.phase === 'finished'} aria-label="Create trade" onClick={onCreate}>{inDrawer ? 'Create trade' : 'Create'}</button></div>
    {pending && <div className="trade-pending" data-incoming={incoming || undefined}>
      <div className="trade-parties">{player(pending.from)}<ArrowRight size={16} aria-label="to" />{player(pending.to)}</div>
      <p className="trade-result" role="status">{incoming ? 'Incoming offer' : pending.reviewingUntil && pending.reviewingUntil > Date.now() ? 'Reviewing offer' : 'Offer pending'}</p>
      {(sent || incoming) && <div className="inline-actions">
        <button className={incoming ? 'primary' : 'outline-button'} aria-haspopup="dialog" disabled={busy} onClick={onReview}>{incoming ? 'Review offer' : 'View offer'}</button>
        {sent && <button className="outline-button" disabled={busy} onClick={onCancel}>Cancel</button>}
      </div>}
    </div>}
  </section>;
}

type TradeCard = { deckId: string; cardId: string };
type TradeTerms = Pick<TradeOffer, 'giveCash' | 'receiveCash' | 'giveProperties' | 'receiveProperties' | 'giveCards' | 'receiveCards'>;
type TradeDialogProps = {
  room: RoomView; me: NonNullable<RoomView['state']>['players'][number];
  target: string; setTarget: (id: string) => void;
  giveCash: number; setGiveCash: (amount: number) => void;
  receiveCash: number; setReceiveCash: (amount: number) => void;
  giveProperties: string[]; setGiveProperties: (ids: string[]) => void;
  receiveProperties: string[]; setReceiveProperties: (ids: string[]) => void;
  giveCards: TradeCard[]; setGiveCards: (cards: TradeCard[]) => void;
  receiveCards: TradeCard[]; setReceiveCards: (cards: TradeCard[]) => void;
  busy: boolean; canSend: boolean; error: string; onClose: () => void; onSend: () => void;
};

function TradeDialog(props: TradeDialogProps) {
  const colors = tokenColors(props.room.seats);
  const dialog = useRef<HTMLDialogElement>(null);
  const target = props.room.state?.players.find((player) => player.id === props.target);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const cash = (label: string, amount: number, max: number, set: (value: number) => void) => <div className="trade-cash"><label>{label}<input type="range" min="0" max={max} value={Math.min(amount, max)} onChange={(event) => set(Number(event.target.value))} /></label><div className="trade-cash-value"><span>$</span><input aria-label={`${label} amount`} type="number" min="0" max={max} value={amount} onChange={(event) => set(Math.max(0, Math.min(max, Number(event.target.value))))} /></div><small>Available {dollars(max)}</small></div>;
  return <dialog ref={dialog} className={`trade-dialog ${target ? '' : 'is-picking'}`} aria-labelledby="trade-title" onClose={props.onClose}>
    <header><h2 id="trade-title">Create a trade</h2><button className="trade-close" aria-label="Close trade" onClick={() => dialog.current?.close()}><X size={19} /></button></header>
    {!target ? <div className="trade-picker"><p>Select a player to trade with:</p>{props.room.state?.players.filter((player) => player.id !== props.me.id && !player.bankrupt).map((player) => <button key={player.id} className="trade-player" onClick={() => props.setTarget(player.id)}><PlayerAvatar className="player-token" color={colors.get(player.id) ?? tokens[0].color} />{player.name}</button>)}</div> : <div className="trade-form trade-dialog-form">
      <div className="trade-columns"><section><h3>{props.me.name} <small>(you)</small></h3>{cash('You offer', props.giveCash, props.me.cash, props.setGiveCash)}<PropertyChecks title="Your properties" ids={props.giveProperties} setIds={props.setGiveProperties} owner={props.me.id} room={props.room} /><CardChecks title="Your jail cards" cards={props.giveCards} setCards={props.setGiveCards} owner={props.me.id} room={props.room} /></section><section><h3>{target.name}</h3>{cash('You request', props.receiveCash, target.cash, props.setReceiveCash)}<PropertyChecks title={`${target.name}'s properties`} ids={props.receiveProperties} setIds={props.setReceiveProperties} owner={target.id} room={props.room} /><CardChecks title={`${target.name}'s jail cards`} cards={props.receiveCards} setCards={props.setReceiveCards} owner={target.id} room={props.room} /></section></div>
      <TradeSummary map={props.room.map} offer={props} />
      {!props.canSend && <p className="trade-wait">{props.room.state?.trade ? 'An offer is already pending.' : 'You can send this offer after the current action.'}</p>}
      {props.error && <p className="trade-error" role="alert">{props.error}</p>}
      <footer><button className="outline-button" onClick={() => props.setTarget('')} disabled={props.busy}>Back</button><button className="primary" disabled={props.busy || !props.canSend || !(props.giveCash || props.receiveCash || props.giveProperties.length || props.receiveProperties.length || props.giveCards.length || props.receiveCards.length)} onClick={props.onSend}>{props.busy ? 'Sending…' : 'Send trade'}</button></footer>
    </div>}
  </dialog>;
}

function TradeReviewDialog({ room, busy, allowed, onClose, onRespond }: { room: RoomView; busy: boolean; allowed: boolean; onClose: () => void; onRespond: (accept: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const offer = room.state?.trade;
  const incoming = Boolean(offer && offer.to === room.yourSeatId);
  const partner = room.state?.players.find((player) => player.id === (incoming ? offer?.from : offer?.to))?.name ?? 'A player';
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="trade-dialog trade-review-dialog" aria-labelledby="review-trade-title" onClose={onClose}>
    <header><h2 id="review-trade-title">Trade {incoming ? 'from' : 'with'} {partner}</h2><button className="trade-close" aria-label="Close trade review" onClick={() => dialog.current?.close()}><X size={19} /></button></header>
    {offer && <TradeSummary map={room.map} offer={offer} incoming={incoming} />}
    {incoming && !allowed && <p className="trade-wait">Finish the current action before accepting.</p>}
    <div className="trade-review-actions"><button className="outline-button" disabled={busy} onClick={() => onRespond(false)}>{incoming ? 'Decline' : 'Cancel offer'}</button>{incoming && <button className="primary" disabled={busy || !allowed} onClick={() => onRespond(true)}>Accept trade</button>}</div>
  </dialog>;
}

function TradeSummary({ map, offer, incoming = false }: { map: BoardMap; offer: TradeTerms; incoming?: boolean }) {
  const describe = (cash: number, ids: string[], cards: TradeCard[]) => [
    cash ? dollars(cash) : '',
    ...ids.map((id) => map.spaces.find((space) => space.id === id)?.name ?? 'Unknown property'),
    cards.length ? `${cards.length} jail ${cards.length === 1 ? 'card' : 'cards'}` : '',
  ].filter(Boolean).join(', ') || 'Nothing';
  const offered = describe(offer.giveCash, offer.giveProperties, offer.giveCards);
  const requested = describe(offer.receiveCash, offer.receiveProperties, offer.receiveCards);
  return <div className="trade-summary"><p><strong>You give</strong> {incoming ? requested : offered}</p><p><strong>You receive</strong> {incoming ? offered : requested}</p></div>;
}

function PropertyChecks({ title, ids, setIds, owner, room }: { title: string; ids: string[]; setIds: (ids: string[]) => void; owner: string; room: RoomView }) {
  const spaces = room.map.spaces.filter((space) => room.state?.holdings[space.id]?.owner === owner);
  if (!spaces.length) return null;
  return <fieldset className="trade-items"><legend>{title}</legend>{spaces.map((space) => <button type="button" key={space.id} className="trade-item" aria-pressed={ids.includes(space.id)} onClick={() => setIds(ids.includes(space.id) ? ids.filter((id) => id !== space.id) : [...ids, space.id])}><FlagBadge code={space.flag} /><span>{space.name}{room.state?.holdings[space.id]?.mortgaged && <small> (mortgaged)</small>}</span>{'price' in space && <b>{dollars(space.price)}</b>}</button>)}</fieldset>;
}

function CardChecks({ title, cards, setCards, owner, room }: { title: string; cards: Array<{ deckId: string; cardId: string }>; setCards: (cards: Array<{ deckId: string; cardId: string }>) => void; owner: string; room: RoomView }) {
  const held = room.state?.players.find((player) => player.id === owner)?.jailCards ?? [];
  if (!held.length) return null;
  return <fieldset><legend>{title}</legend>{held.map((card) => {
    const checked = cards.some((item) => item.deckId === card.deckId && item.cardId === card.cardId);
    return <label className="checkbox-label" key={`${card.deckId}:${card.cardId}`}><input type="checkbox" checked={checked} onChange={(event) => setCards(event.target.checked ? [...cards, card] : cards.filter((item) => item.deckId !== card.deckId || item.cardId !== card.cardId))} /> Jail card from {room.map.decks.find((deck) => deck.id === card.deckId)?.name}</label>;
  })}</fieldset>;
}
