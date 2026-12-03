import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, House, Hotel, Plus, RefreshCw, Volume2, VolumeX, X } from 'lucide-react';
import { invitation, roomRequest, supabase, type RoomView } from './client/online';
import { TileIcon } from './TileIcon';
import { FlagBackdrop, FlagBadge } from './FlagBadge';
import { Board } from './Board';
import { LobbySettings } from './LobbySettings';
import { RoomChat } from './RoomChat';
import { TokenPicker } from './TokenPicker';
import { Die } from './Die';
import { diceFlightDuration } from './game/dice';
import { CardEmblem, deckStyle } from './CardEmblem';
import { tokenColors, tokens, type TokenId } from './game/tokens';
import type { BoardMap, Space } from './game/types';
import { boardTextColor } from './board-color';
import { cardPath, newLogEntries, readRoll, rollPath, slideDuration, slideKeyframes } from './game/visual-motion';
import { buildingChangeError, mortgageError, ownsSet } from './game/economy';
import { previewMortgage } from './client/optimistic';
import { playSound, setSoundEnabled, unlockSound } from './client/sound';
import { mentionsPlayer, outcomeCue } from './client/game-cues';
import { tradeAcceptanceAllowed } from './game/turns';
import { normalizeRoomCode } from './game/room-code';

type Props = { initialRoom: RoomView; inviteSecret: string | null; savedMap: BoardMap; onEditMap: (room: RoomView) => void; onExit: () => void };
const dollars = (value: number) => `$${value.toLocaleString()}`;
const diceReadTime = 180;
const buildingLabel = (level: number) => level === 5 ? 'hotel' : level === 1 ? '1 house' : `${level} houses`;
type Movement = { id: string; path: number[]; teleport: boolean };
type Presentation = { readyAt: number; movement?: Movement; onArrival?: () => void };
function position(index: number) {
  if (index <= 10) return { gridColumn: index + 1, gridRow: 1 };
  if (index <= 20) return { gridColumn: 11, gridRow: index - 9 };
  if (index <= 30) return { gridColumn: 31 - index, gridRow: 11 };
  return { gridColumn: 1, gridRow: 41 - index };
}

export function OnlineGame({ initialRoom, inviteSecret, savedMap, onEditMap, onExit }: Props) {
  const [room, setRoom] = useState(initialRoom);
  const [error, setError] = useState('');
  const [connectionError, setConnectionError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rolling, setRolling] = useState(false);
  const [rollingReplay, setRollingReplay] = useState(false);
  const [optimistic, setOptimistic] = useState<{ version: number; game: NonNullable<RoomView['state']> } | null>(null);
  const requestInFlight = useRef(false);
  const localRollStarted = useRef<number | null>(null);
  const [displayRoll, setDisplayRoll] = useState(() => initialRoom.state?.log.map(readRoll).filter((roll) => roll !== null).at(-1));
  const [cardReveal, setCardReveal] = useState<{ id: string; deck: string; deckId: string; text: string; player: string } | null>(null);
  const [cashChanges, setCashChanges] = useState<Record<string, { amount: number; version: number }>>({});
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
  const attemptedDrawVersion = useRef<number | null>(null);
  const [selected, setSelected] = useState(0);
  const [tokenDraft, setTokenDraft] = useState<TokenId>();
  const [editingToken, setEditingToken] = useState(false);
  const [lobbySelected, setLobbySelected] = useState<number | null>(null);
  const [bid, setBid] = useState(10);
  const [tradeTarget, setTradeTarget] = useState('');
  const [giveCash, setGiveCash] = useState(0);
  const [receiveCash, setReceiveCash] = useState(0);
  const [giveProperties, setGiveProperties] = useState<string[]>([]);
  const [receiveProperties, setReceiveProperties] = useState<string[]>([]);
  const [giveCards, setGiveCards] = useState<Array<{ deckId: string; cardId: string }>>([]);
  const [receiveCards, setReceiveCards] = useState<Array<{ deckId: string; cardId: string }>>([]);
  const [showTrade, setShowTrade] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const latestRoom = useRef(room);
  latestRoom.current = room;
  const [copied, setCopied] = useState(false);
  const [soundOn, setSoundOn] = useState(() => { try { return localStorage.getItem('riskit-sound') !== 'off'; } catch { return true; } });
  const previousChat = useRef(initialRoom.chat);
  const previousSeats = useRef(initialRoom.seats);
  const refresh = useCallback(async () => {
    try {
      const latest = await roomRequest<RoomView>({ type: 'get', roomId: initialRoom.id });
      setRoom((current) => latest.version > current.version ? latest : current);
      setConnectionError(false);
    } catch { setConnectionError(true); }
  }, [initialRoom.id]);

  useEffect(() => {
    const roomId = initialRoom.id;
    let disposed = false;
    let timer: number | undefined;
    let checking = false;
    let fetchingVersion = -1;
    let lastNotification = -Infinity;

    async function refreshVersion(version: number) {
      if (disposed || version <= latestRoom.current.version || version <= fetchingVersion) return;
      fetchingVersion = version;
      try { await refresh(); }
      finally { if (version === fetchingVersion) fetchingVersion = -1; }
    }

    // Recover missed WebSocket messages with a one-row version check.
    async function checkVersion() {
      if (checking || disposed) return;
      checking = true;
      try {
        if (!supabase) {
          await refresh();
          return;
        }
        const { data, error } = await supabase.from('riskit_updates').select('version')
          .eq('room_id', roomId).abortSignal(AbortSignal.timeout(3000)).maybeSingle();
        if (disposed) return;
        if (error || !data) await refresh();
        else if (data.version > latestRoom.current.version) await refreshVersion(data.version);
        else setConnectionError(false);
      } catch {
        if (!disposed) await refresh();
      } finally {
        checking = false;
      }
    }

    function scheduleCheck() {
      if (disposed) return;
      const delay = performance.now() - lastNotification < 2000 ? 2000 : 1080;
      timer = window.setTimeout(async () => {
        await checkVersion();
        scheduleCheck();
      }, delay);
    }

    const channel = supabase?.channel(`riskit-room-${roomId}`, { config: { postgres_changes_options: { wait: true } } })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'riskit_updates', filter: `room_id=eq.${roomId}` }, (event) => {
        lastNotification = performance.now();
        void refreshVersion(event.new.version);
      }).subscribe((status) => {
        if (status === 'SUBSCRIBED') void checkVersion();
        else lastNotification = -Infinity;
      });
    const onVisible = () => { if (!document.hidden) void checkVersion(); };
    window.addEventListener('online', checkVersion);
    document.addEventListener('visibilitychange', onVisible);
    scheduleCheck();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', checkVersion);
      document.removeEventListener('visibilitychange', onVisible);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [initialRoom.id, refresh]);
  useEffect(() => {
    document.addEventListener('pointerdown', unlockSound, { passive: true });
    document.addEventListener('keydown', unlockSound);
    return () => {
      document.removeEventListener('pointerdown', unlockSound);
      document.removeEventListener('keydown', unlockSound);
    };
  }, []);

  async function send(body: Record<string, unknown>) {
    if (requestInFlight.current) return false;
    requestInFlight.current = true;
    setBusy(true); setError('');
    const command = body.command as { type?: string; spaceId?: string; mortgage?: boolean; tradeId?: string } | undefined;
    const isRoll = body.type === 'act' && command?.type === 'roll';
    const rollStarted = performance.now();
    if (isRoll) {
      if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
      localRollStarted.current = rollStarted;
      setRolling(true);
      playSound('dice');
    }
    if (body.type === 'act' && command?.type === 'mortgage' && room.state && room.yourSeatId && typeof command.spaceId === 'string' && typeof command.mortgage === 'boolean') {
      const preview = previewMortgage(room.state, room.yourSeatId, command.spaceId, command.mortgage);
      if (preview) { setOptimistic({ version: room.version, game: preview }); playSound(command.mortgage ? 'mortgage' : 'unmortgage'); }
    }
    try {
      let next: RoomView;
      try {
        next = await roomRequest<RoomView>({ ...body, roomId: room.id, requestId: crypto.randomUUID() });
      } catch (cause) {
        if (body.type !== 'act' || !(cause instanceof Error) || !cause.message.includes('refresh')) throw cause;
        const latest = await roomRequest<RoomView>({ type: 'get', roomId: room.id });
        // A chat message can advance the room version without changing the game.
        // Only retry automatically when the authoritative game is unchanged.
        const reviewStillMatches = command?.type === 'review-trade' && latest.state?.trade?.id === command.tradeId;
        if (!reviewStillMatches && (JSON.stringify(latest.state) !== JSON.stringify(room.state) || JSON.stringify(latest.settings) !== JSON.stringify(room.settings))) throw cause;
        next = await roomRequest<RoomView>({ ...body, version: latest.version, roomId: room.id, requestId: crypto.randomUUID() });
      }
      setRoom((current) => next.version >= current.version ? next : current);
      return true;
    } catch (cause) { setOptimistic(null); const message = cause instanceof Error ? cause.message : 'Could not complete that action.'; if (body.type !== 'continue-bots' || !message.includes('refresh')) setError(message); await refresh(); return false; }
    finally {
      setOptimistic(null); requestInFlight.current = false; setBusy(false);
      if (isRoll) rollTimer.current = window.setTimeout(() => {
        setRolling(false);
        localRollStarted.current = null;
      }, Math.max(0, diceFlightDuration - (performance.now() - rollStarted)));
    }
  }
  const act = (command: Record<string, unknown>) => send({ type: 'act', version: room.version, command });
  const sendMessage = async (text: string) => {
    try {
      const next = await roomRequest<RoomView>({ type: 'chat', roomId: room.id, requestId: crypto.randomUUID(), text });
      setRoom((current) => next.version >= current.version ? next : current);
      playSound('chatOut'); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send your message.'); return false; }
  };
  const leave = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await roomRequest({ type: 'leave-lobby', roomId: room.id });
      try { if (localStorage.getItem('riskit-last-room') === room.id) localStorage.removeItem('riskit-last-room'); } catch { /* Leaving succeeded even if storage is unavailable. */ }
      onExit();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not leave the room.'); }
    finally { setBusy(false); }
  };
  const game = optimistic?.version === room.version ? optimistic.game : room.state;
  const me = game?.players.find((player) => player.id === room.yourSeatId);
  const mySeat = room.seats.find((seat) => seat.id === room.yourSeatId);
  const current = game?.players[game.current];
  const myTurn = current?.id === room.yourSeatId;
  const debtor = game?.debt?.playerId === room.yourSeatId;
  const canSendTrade = Boolean(game && !game.trade && (['roll', 'buy', 'end'].includes(game.phase) || debtor));
  const myAuction = game?.auction?.turn === room.yourSeatId;
  const space = room.map.spaces[selected];
  const pending = room.map.spaces.find((item) => item.id === game?.pendingSpace);
  const buyPrice = pending && 'price' in pending ? pending.price : 0;
  const holding = game?.holdings[space.id];
  const buildError = game && me && space.type === 'property' ? buildingChangeError(room.map, room.settings, game.holdings, me.id, space.id, 1, me.cash) : null;
  const sellError = game && me && space.type === 'property' ? buildingChangeError(room.map, room.settings, game.holdings, me.id, space.id, -1, me.cash) : null;
  const mortgageProblem = game && me && holding && 'price' in space ? mortgageError(room.map, room.settings, game.holdings, me.id, space.id, !holding.mortgaged, me.cash) : null;
  const canSellSet = Boolean(game && me && space.type === 'property' && ownsSet(room.map, game.holdings, me.id, space.setId) && room.map.spaces.some((item) => item.type === 'property' && item.setId === space.setId && (game.holdings[item.id]?.buildings ?? 0) > 0));
  const host = room.hostSeatId === room.yourSeatId;
  const lastTradeResult = game?.log.slice().reverse().find((entry) => /(?:completed a trade|declined .*trade|cancelled the trade|trade expired)/i.test(entry) && (entry.includes(me?.name ?? '\0') || entry.includes('trade expired')));
  const botTradeRecipient = game?.trade && tradeAcceptanceAllowed(game) && game.players.some((player) => player.id === game.trade?.to && player.isBot) ? game.trade.to : undefined;
  const activeBot = game && (botTradeRecipient ?? (game.phase === 'debt' ? game.debt?.playerId : game.phase === 'auction' ? game.auction?.turn : game.phase === 'trade' ? game.trade?.to : current?.id));
  const botPending = game?.phase !== 'finished' && game?.players.some((player) => player.id === activeBot && player.isBot);
  const diceRolling = rolling || rollingReplay;
  const presentingTurn = diceRolling || moving;
  const displayDice = displayRoll?.dice ?? game?.dice ?? [1, 1];
  const hasExtraRoll = Boolean(game?.doubles && game.phase !== 'finished' && !current?.inJail);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [room.status]);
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
  useEffect(() => { if (current && !presentingTurn) setSelected(current.position); }, [current?.id, current?.position, presentingTurn]);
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
    if (!step.teleport) playSound('move');
    const duration = step.teleport ? 0 : slideDuration(step.path.length);
    setActiveMotion({ id: step.id, path: step.path, duration });
    teleporting.current[step.id] = step.teleport;
    visualPositionsRef.current = { ...visualPositionsRef.current, [step.id]: step.path[step.path.length - 1] };
    setVisualPositions(visualPositionsRef.current);
    motionTimer.current = window.setTimeout(() => {
      motionTimer.current = null;
      setActiveMotion(null);
      job.onArrival?.();
      runNextMovement();
    }, duration);
  }
  useEffect(() => () => {
    if (motionTimer.current !== null) window.clearTimeout(motionTimer.current);
    if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
    if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
    if (replayTimer.current !== null) window.clearTimeout(replayTimer.current);
    cashTimers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);
  useLayoutEffect(() => {
    const game = room.state;
    if (!game) return;
    const old = previousGame.current;
    previousGame.current = game;
    if (!old) playSound('start');
    const newLog = old ? newLogEntries(old.log, game.log) : game.log;
    const rolls = newLog.map(readRoll).filter((roll) => roll !== null);
    const lastRoll = rolls.at(-1);
    const now = performance.now();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    const drawer = game.players.find((player) => player.id === draw?.playerId);
    if (draw && deck && card && drawer) {
      playSound('card');
      setCardReveal({ id: draw.id, deck: deck.name, deckId: deck.id, text: card.text, player: drawer.name });
      if (revealTimer.current !== null) window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(() => setCardReveal(null), 4500);
    }
    if (!Object.keys(visualPositionsRef.current).length) {
      visualPositionsRef.current = Object.fromEntries(game.players.map((player) => [player.id, old?.players.find((item) => item.id === player.id)?.position ?? (rolls.length ? 0 : player.position)]));
      setVisualPositions(visualPositionsRef.current);
      setVisibleCash(Object.fromEntries(game.players.map((player) => [player.id, old?.players.find((item) => item.id === player.id)?.cash ?? room.settings.startingCash])));
    }
    const movements: Movement[] = [];
    for (const player of game.players) {
      const from = old?.players.find((item) => item.id === player.id)?.position ?? visualPositionsRef.current[player.id] ?? player.position;
      if (from === player.position) continue;
      let path: number[] = [];
      const roll = rolls.find((entry) => entry.player === player.name && !entry.utility);
      const jailed = newLog.includes(`${player.name} went to jail.`);
      if (roll && !reduced) {
        const { dice } = roll;
        const landing = (from + dice[0] + dice[1]) % room.map.spaces.length;
        if (jailed && room.map.spaces[landing].type === 'go-to-jail' && newLog.includes(`${player.name} landed on ${room.map.spaces[landing].name}.`)) {
          movements.push({ id: player.id, path: rollPath(from, landing, dice, room.map.spaces.length), teleport: false });
        } else if (!jailed) {
          path = rollPath(from, player.position, dice, room.map.spaces.length);
        }
      } else if (!reduced && card && draw?.playerId === player.id && !jailed) {
        path = cardPath(from, player.position, room.map.spaces.length, card.effect);
      }
      movements.push({ id: player.id, path: path.length ? path : [player.position], teleport: !path.length });
    }
    const changes = game.players.flatMap((player) => {
      const before = old?.players.find((item) => item.id === player.id)?.cash ?? room.settings.startingCash;
      const amount = player.cash - before;
      return amount ? [[player.id, { amount, version: room.version }] as const] : [];
    });
    const turnStarted = Boolean(old && old.players[old.current]?.id !== room.yourSeatId && game.players[game.current]?.id === room.yourSeatId && game.phase === 'roll');
    const assetChange = Object.entries(game.holdings).find(([id, holding]) => {
      const previous = old?.holdings[id];
      return previous?.owner && previous.owner === holding.owner &&
        (previous.buildings !== holding.buildings || (holding.owner !== room.yourSeatId && previous.mortgaged !== holding.mortgaged));
    });
    const cashIncrease = changes.some(([id, change]) => id === room.yourSeatId && change.amount > 0);
    const cue = outcomeCue(newLog, {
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
      setVisibleCash(Object.fromEntries(game.players.map((player) => [player.id, player.cash])));
      if (cue) playSound(cue, draw && !movements.length ? .23 : 0);
      else if (assetChange) {
        const [id, holding] = assetChange;
        const previous = old!.holdings[id];
        if (holding.buildings > previous.buildings) playSound('build');
        else if (holding.buildings < previous.buildings) playSound('sellBuilding');
        else playSound(holding.mortgaged ? 'mortgage' : 'unmortgage');
      }
      else if (movements.length && !draw) playSound('land');
      if (turnStarted && cue !== 'turn') playSound('turn', .23);
      if (changes.length) {
        setCashChanges((current) => ({ ...current, ...Object.fromEntries(changes) }));
        const version = room.version;
        const timer = window.setTimeout(() => {
          setCashChanges((current) => Object.fromEntries(Object.entries(current).filter(([, change]) => change.version !== version)));
          cashTimers.current = cashTimers.current.filter((item) => item !== timer);
        }, 1500);
        cashTimers.current.push(timer);
      }
    };
    for (const movement of movements) motionQueue.current.push({ readyAt, movement });
    motionQueue.current.push({ readyAt, onArrival });
    runNextMovement();
  // An update version is processed once; repeated fetches cannot restart the animation.
  }, [room.version]);
  useEffect(() => {
    if (!botPending || busy || presentingTurn) return;
    const delay = botTradeRecipient ? 450 : game?.phase === 'end' ? 720 : game?.phase === 'roll' ? 620 : 500;
    const timer = window.setTimeout(() => { void send({ type: 'continue-bots', version: room.version }); }, delay);
    return () => window.clearTimeout(timer);
  }, [botPending, botTradeRecipient, busy, game?.phase, presentingTurn, room.version]);

  const reviewId = showReview && game?.trade && game.trade.to === room.yourSeatId ? game.trade.id : undefined;
  useEffect(() => {
    if (!reviewId) return;
    const timer = window.setInterval(() => {
      if (!requestInFlight.current) void send({ type: 'act', version: latestRoom.current.version, command: { type: 'review-trade', tradeId: reviewId, active: true } });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [reviewId]);
  useEffect(() => { if (!game?.trade) setShowReview(false); }, [game?.trade]);

  const roomCode = inviteSecret && normalizeRoomCode(inviteSecret);
  const sharePanel = <aside className="panel lobby-side"><h2>Invite players</h2>{inviteSecret ? <div className="invite-controls"><label htmlFor="invite-link" className="sr-only">{roomCode ? 'Room code' : 'Invitation link'}</label><input id="invite-link" className={roomCode ? 'room-code' : undefined} readOnly value={roomCode?.toUpperCase() ?? invitation(room.id, inviteSecret)} onFocus={(event) => event.currentTarget.select()} /><button className="outline-button" onClick={() => { void navigator.clipboard.writeText(invitation(room.id, inviteSecret)).then(() => setCopied(true)).catch(() => setError(roomCode ? 'Share the room code to invite someone.' : 'Select the invitation link to copy it.')); }}><Copy size={15} /> {copied ? 'Copied' : 'Copy link'}</button></div> : <p className="muted">Ask the host for the invite link.</p>}</aside>;
  // Only the active human asks the server to draw; keep a failed attempt retryable.
  useEffect(() => {
    if (game?.phase !== 'card' || !myTurn || busy || moving || rolling || rollingReplay || motionTimer.current !== null || motionQueue.current.length || attemptedDrawVersion.current === room.version) return;
    attemptedDrawVersion.current = room.version;
    void act({ type: 'draw' });
  }, [game?.phase, myTurn, busy, moving, rolling, rollingReplay, room.version]);
  const roomControls = <div className="room-tools">
    <button className="room-icon-button" aria-label="Back home" title="Back home" onClick={() => room.status === 'lobby' ? void leave() : onExit()}><ArrowLeft size={17} /></button>
    <button className="room-icon-button" aria-label={soundOn ? 'Mute sound' : 'Turn sound on'} title={soundOn ? 'Mute sound' : 'Turn sound on'} onClick={() => { setSoundEnabled(!soundOn); setSoundOn(!soundOn); }}>{soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
    <button className="room-icon-button" aria-label="Refresh room" title="Refresh room" onClick={() => void refresh()}><RefreshCw size={17} /></button>
  </div>;
  const choosingToken = room.status === 'lobby' && (!mySeat?.token || editingToken);
  const reservedTokens = new Set(room.seats.filter((seat) => seat.id !== room.yourSeatId).flatMap((seat) => seat.token ? [seat.token] : []));
  const proposedToken = tokenDraft ?? mySeat?.token;
  const selectedToken = proposedToken && !reservedTokens.has(proposedToken) ? proposedToken : tokens.find((token) => !reservedTokens.has(token.id))!.id;
  const colors = tokenColors(room.seats);
  const playerColor = (id?: string) => colors.get(id ?? '') ?? tokens[0].color;
  const lobbySpace = lobbySelected === null ? null : room.map.spaces[lobbySelected];
  return <main className="online-page">{connectionError && <div className="online-error" role="status">Connection interrupted. Trying to reconnect…</div>}{error && <div className="online-error" role="alert">{error}</div>}
    {room.status === 'lobby' && <div className="lobby-layout">
      <div className="room-left">
        {sharePanel}
        <RoomChat room={room} send={sendMessage} controls={roomControls} canChat={!choosingToken} />
      </div>
      <div className="lobby-board">
        {choosingToken ? <TokenPicker selected={selectedToken} taken={reservedTokens} busy={busy} initial={mySeat?.name.slice(0, 1).toUpperCase() ?? 'R'} onSelect={setTokenDraft}
          onConfirm={async () => {
            if (await send({ type: 'select-token', token: selectedToken })) {
              setEditingToken(false);
              setTokenDraft(undefined);
            }
          }}
          onCancel={mySeat?.token ? () => { setEditingToken(false); setTokenDraft(undefined); } : undefined}
        /> : <>
          <Board map={room.map} selectLabel="Inspect" selected={lobbySelected ?? undefined} onSelect={setLobbySelected}>
            <div className="center-dice"><Die value={1} /><Die value={1} /></div>
            {host ? <button className="primary" disabled={busy || room.seats.length < 2} onClick={() => void send({ type: 'start' })}>Start game</button> : <p>Waiting for the host</p>}
            <p>Room {(roomCode || room.id.slice(0, 8)).toUpperCase()}</p>
          </Board>
          {lobbySpace && <div className="lobby-deed panel property-card" style={{ '--deed-color': lobbySpace.type === 'property' ? room.map.sets.find((set) => set.id === lobbySpace.setId)?.color : '#66738a' } as React.CSSProperties}>
            <FlagBackdrop code={lobbySpace.flag} />
            <button className="deed-close" aria-label="Close property details" onClick={() => setLobbySelected(null)}><X size={16} /></button>
            <h2><FlagBadge code={lobbySpace.flag} />{lobbySpace.name}</h2>
            {'price' in lobbySpace && <p>Price {dollars(lobbySpace.price)}</p>}
            <SpaceDetails space={lobbySpace} map={room.map} />
          </div>}
        </>}
      </div>
      <div className="lobby-panels">
        <section className="panel lobby-main">
          <h1>Players</h1>
          <div className="lobby-list">{room.seats.map((seat) => (
            <div className="lobby-seat" key={seat.id}>
              <span className="player-token" style={{ background: playerColor(seat.id) }}>{seat.name.slice(0, 1).toUpperCase()}</span>
              <div><strong>{seat.name}</strong><small>{seat.id === room.hostSeatId ? 'Host' : seat.isBot ? 'Bot' : 'Player'}{seat.id === room.yourSeatId ? ' · You' : ''}</small></div>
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
          onChange={(settings, map) => void send({ type: 'update-lobby', version: room.version, settings, map })} onEditMap={() => onEditMap(room)} />
      </div>
    </div>}
    {game && <div className="game-layout"><div className="room-left">{sharePanel}<RoomChat room={room} send={sendMessage} controls={roomControls} /></div><div className="board-column"><div className="game-board" style={{ background: room.map.theme.board, "--board-text": boardTextColor(room.map.theme.board) } as React.CSSProperties}>{room.map.spaces.map((item, index) => {
      const set = item.type === 'property' ? room.map.sets.find((group) => group.id === item.setId) : undefined;
      const occupants = game.players.filter((player) => !player.bankrupt && (visualPositions[player.id] ?? player.position) === index);
      const ownerId = game.holdings[item.id]?.owner; const ownerIndex = game.players.findIndex((player) => player.id === ownerId);
      const owner = ownerIndex >= 0 ? game.players[ownerIndex] : null; const buildings = game.holdings[item.id]?.buildings ?? 0;
      const style = { ...position(index), '--tile-accent': item.tileColor ?? set?.color ?? '#686185', '--owner-color': owner ? playerColor(owner.id) : undefined } as React.CSSProperties;
      return <button key={item.id} data-tile-index={index} className={`game-tile tile-${item.type} ${item.tileColor ? "custom-tile-color" : ""} ${index % 10 === 0 ? 'corner' : index < 10 ? 'edge-top' : index < 20 ? 'edge-right' : index < 30 ? 'edge-bottom' : 'edge-left'} ${selected === index ? 'selected' : ''} ${owner ? 'is-owned' : ''} ${game.holdings[item.id]?.mortgaged ? 'is-mortgaged' : ''}`} style={style} onClick={() => setSelected(index)} aria-label={`${item.name}${owner ? `, owned by ${owner.name}` : ''}${buildings ? `, ${buildingLabel(buildings)}` : ''}${occupants.length ? `, players: ${occupants.map((player) => player.name).join(', ')}` : ''}`}><FlagBackdrop code={item.flag} /><span className="tile-color" style={{ background: set?.color ?? 'transparent' }} /><span className="tile-icon"><TileIcon space={item} /></span><span className="tile-name">{item.name}</span><FlagBadge code={item.flag} />{'price' in item && (owner ? <span className="tile-owner-band" aria-hidden="true">
        {buildings > 0 && <span className={`tile-improvements${buildings === 5 ? ' hotel' : ''}`}>
          {buildings === 5 ? <Hotel strokeWidth={2.5} /> : <><House strokeWidth={2.5} /><b>×{buildings}</b></>}
        </span>}
      </span> : <span className="tile-price">{dollars(item.price)}</span>)}</button>;
    })}{game.players.filter((player) => !player.bankrupt).map((player) => {
      const index = visualPositions[player.id] ?? player.position;
      const occupants = game.players.filter((p) => !p.bankrupt && (visualPositions[p.id] ?? p.position) === index);
      const offset = occupants.findIndex((p) => p.id === player.id) - (occupants.length - 1) / 2;
      return <MovingToken key={player.id} index={index} offset={offset} color={playerColor(player.id)} name={player.name} animate={!teleporting.current[player.id]} motion={activeMotion?.id === player.id ? activeMotion : null} />;
    })}
      <div className="game-center">
        <div className="roll-display">
          <div className="center-dice" aria-hidden="true">
            <Die value={displayDice[0]} rolling={diceRolling} direction={-1} />
            <Die value={displayDice[1]} rolling={diceRolling} />
          </div>
          <span className="sr-only" role="status" aria-atomic="true">
            {displayRoll && !diceRolling && `${displayRoll.player} rolled ${displayDice[0]} and ${displayDice[1]}.`}
          </span>
        </div>
        <section className="panel action-panel turn-actions" aria-label="Current turn">
          {presentingTurn ? (
            <p className="turn-status" role="status">{diceRolling
              ? myTurn ? 'Rolling…' : `${current?.name} is rolling…`
              : activeMotion
                ? myTurn ? 'Moving…' : `${current?.name} is moving…`
                : ''}</p>
          ) : game.phase === 'finished' ? (
            <p className="turn-status" role="status">{game.players.find((player) => player.id === game.winner)?.name ?? 'A player'} wins!</p>
          ) : game.phase === 'auction' ? (
            <>
              <p>Auction · {pending?.name} · {dollars(game.auction?.bid ?? 0)}</p>
              {myAuction && <div className="inline-actions">
                <label className="sr-only" htmlFor="bid">Your bid</label>
                <input id="bid" type="number" min={(game.auction?.bid ?? 0) + 1} value={bid} onChange={(event) => setBid(Number(event.target.value))} />
                <button className="primary" disabled={busy} onClick={() => void act({ type: 'auction', bid })}>Bid</button>
                <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'auction', bid: null })}>Pass</button>
              </div>}
            </>
          ) : game.phase === 'debt' && debtor ? (
            <>
              <p>You owe {dollars(game.debt!.amount)}. Sell buildings or mortgage properties, then settle.</p>
              <div className="inline-actions">
                <button className="primary" disabled={busy || (me?.cash ?? 0) < game.debt!.amount} onClick={() => void act({ type: 'settle-debt' })}>Pay debt</button>
                <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'bankrupt' })}>Declare bankruptcy</button>
              </div>
            </>
          ) : !myTurn ? (
            <p className="turn-status" role="status"><span className="turn-marker" style={{ background: playerColor(current?.id) }} />{current?.name}{hasExtraRoll && game.phase === 'roll' ? ' has an extra roll' : ' is playing…'}</p>
          ) : game.phase === 'roll' ? (
            <>
              <button className="primary" disabled={busy} onClick={() => void act({ type: 'roll' })}>{hasExtraRoll ? 'Roll again' : 'Roll dice'}</button>
              {me?.inJail && <div className="inline-actions">
                <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'pay-jail' })}>Pay $50</button>
                {me.jailCards.length > 0 && <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'use-jail-card', index: 0 })}>Use jail card</button>}
              </div>}
            </>
          ) : game.phase === 'buy' ? (
            <>
              <p className="turn-deed"><FlagBadge code={pending?.flag} />{pending?.name}</p>
              <div className="inline-actions">
                <button className="primary" disabled={busy || (me?.cash ?? 0) < buyPrice} onClick={() => void act({ type: 'buy' })}>Buy for {dollars(buyPrice)}</button>
                <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'decline' })}>{room.settings.auction ? 'Auction' : 'Pass'}</button>
              </div>
              {(me?.cash ?? 0) < buyPrice && <p className="turn-hint">You don’t have enough cash.</p>}
            </>
          ) : game.phase === 'card' ? (
            error
              ? <button className="outline-button" disabled={busy} onClick={() => void act({ type: 'draw' })}>Retry drawing card</button>
              : <p className="turn-status" role="status">Drawing card…</p>
          ) : game.phase === 'end' && (hasExtraRoll ? (
            <button className="primary" disabled={busy} onClick={() => void act({ type: 'roll' })}>Roll again</button>
          ) : (
            <button className="primary" disabled={busy} onClick={() => void act({ type: 'end' })}>End turn</button>
          ))}
        </section>
        <div className="center-log" aria-label="Recent moves">
          {visibleLog.filter((entry) => !readRoll(entry)).slice(-4).reverse().map((entry, index) => <div key={`${index}-${entry}`}>{entry}</div>)}
        </div>
      </div>
    </div>{cardReveal && <div key={cardReveal.id} className={`card-reveal ${deckStyle(cardReveal.deckId)}`}>
      <CardEmblem deckId={cardReveal.deckId} />
      <div className="card-copy" role="status"><span>{cardReveal.deck} · {cardReveal.player}</span><strong>{cardReveal.text}</strong></div>
      <button type="button" aria-label="Dismiss card" onClick={() => setCardReveal(null)}><X size={15} /></button>
    </div>}</div><aside className="game-sidebar"><section className="panel"><div className="section-number">AT THE TABLE</div><div className="player-list">{game.players.map((player) => <div className={`player-row ${player.id === current?.id ? 'current' : ''}`} key={player.id}><span className="player-token" style={{ background: playerColor(player.id) }}>{player.name.slice(0, 1).toUpperCase()}</span><div><strong>{player.name}{player.id === room.yourSeatId ? ' · You' : ''}</strong><small>{player.bankrupt ? 'Bankrupt' : player.inJail ? 'In jail' : player.id === current?.id ? 'Playing now' : 'Waiting'}</small></div><b>{dollars(game === room.state ? visibleCash[player.id] ?? player.cash : player.cash)}</b>{cashChanges[player.id] && <span key={`${player.id}-${cashChanges[player.id].version}`} className={`cash-impact ${cashChanges[player.id].amount < 0 ? "loss" : "gain"}`} aria-hidden="true"><span>{cashChanges[player.id].amount < 0 ? "−" : "+"}{dollars(Math.abs(cashChanges[player.id].amount))}</span></span>}</div>)}</div></section>{!me?.bankrupt && <section className="panel trade-panel"><div className="sidebar-heading"><h2>Trades</h2><button className="primary" disabled={Boolean(game.trade) || game.phase === 'finished'} onClick={() => { setError(''); setTradeTarget(''); setShowTrade(true); }}>Create</button></div>{game.trade ? <div className="trade-pending"><p>{game.trade.from === room.yourSeatId ? `Waiting for ${game.players.find((player) => player.id === game.trade?.to)?.name}…` : game.trade.to === room.yourSeatId ? `Offer from ${game.players.find((player) => player.id === game.trade?.from)?.name}` : `${game.players.find((player) => player.id === game.trade?.from)?.name} → ${game.players.find((player) => player.id === game.trade?.to)?.name}`}</p>{game.trade.from === room.yourSeatId && Boolean(game.trade.reviewingUntil && game.trade.reviewingUntil > Date.now()) && <p className="trade-reviewing">Looking at your offer…</p>}{game.trade.from === room.yourSeatId && <><TradeSummary room={room} /><button className="outline-button" disabled={busy} onClick={() => void act({ type: 'respond-trade', accept: false })}>Cancel</button></>}{game.trade.to === room.yourSeatId && <button className="primary" disabled={busy} onClick={() => { setShowReview(true); if (game.trade?.id) void act({ type: 'review-trade', tradeId: game.trade.id, active: true }); }}>Review trade</button>}</div> : lastTradeResult && <p className="trade-result" role="status">{lastTradeResult}</p>}</section>}<section className="panel owned-panel"><h2>My properties ({room.map.spaces.filter((item) => game.holdings[item.id]?.owner === room.yourSeatId).length})</h2><div className="owned-list">{room.map.spaces.map((item, index) => game.holdings[item.id]?.owner === room.yourSeatId ? <button key={item.id} onClick={() => setSelected(index)}><FlagBadge code={item.flag} /><span>{item.name}</span>{game.holdings[item.id]?.mortgaged && <small>Mortgaged</small>}</button> : null)}</div></section><section className="panel property-card" style={{ "--deed-color": space.type === "property" ? room.map.sets.find((set) => set.id === space.setId)?.color : "#66738a" } as React.CSSProperties}><FlagBackdrop code={space.flag} /><div className="section-number">PROPERTY DETAILS</div><h2><FlagBadge code={space.flag} />{space.name}</h2>{'price' in space && <p>{dollars(space.price)} · {holding?.owner ? `Owned by ${game.players.find((player) => player.id === holding.owner)?.name ?? 'a player'}` : 'Unowned'}{holding?.mortgaged ? ' · Mortgaged' : ''}{holding?.buildings ? ` · ${buildingLabel(holding.buildings)}` : ''}</p>}<SpaceDetails space={space} map={room.map} />{holding?.owner === room.yourSeatId && (['roll', 'buy', 'end'].includes(game.phase) || debtor) && <div className="inline-actions">{space.type === 'property' && <><button className="outline-button" disabled={busy || Boolean(buildError)} title={buildError ?? 'Build on this property'} onClick={() => void act({ type: 'building', spaceId: space.id, delta: 1 })}>Build</button><button className="outline-button" disabled={busy || Boolean(sellError)} title={sellError ?? 'Sell a building'} onClick={() => void act({ type: 'building', spaceId: space.id, delta: -1 })}>Sell building</button><button className="outline-button" disabled={busy || !canSellSet} title={canSellSet ? 'Sell all buildings in this set' : 'There are no buildings to sell in this set.'} onClick={() => void act({ type: 'sell-set', setId: space.setId })}>Sell set buildings</button></>}{buildError && space.type === 'property' && <small className="management-hint">{buildError}</small>}{room.settings.mortgage && <button className="outline-button" disabled={busy || Boolean(mortgageProblem)} title={mortgageProblem ?? (holding!.mortgaged ? 'Unmortgage this property' : 'Mortgage this property')} onClick={() => void act({ type: 'mortgage', spaceId: space.id, mortgage: !holding!.mortgaged })}>{holding!.mortgaged ? 'Unmortgage' : 'Mortgage'}</button>}</div>}</section><section className="panel game-log"><div className="section-number">RECENT MOVES</div>{game.log.slice(-8).reverse().map((entry, index) => <p key={`${index}-${entry}`}>{entry}</p>)}</section></aside></div>}
    {showReview && game?.trade && game.trade.to === room.yourSeatId && <TradeReviewDialog room={room} busy={busy} allowed={tradeAcceptanceAllowed(game)} onClose={() => { setShowReview(false); if (game.trade?.id) void act({ type: 'review-trade', tradeId: game.trade.id, active: false }); }} onRespond={async (accept) => { if (await act({ type: 'respond-trade', accept })) setShowReview(false); }} />}
    {showTrade && game && me && <TradeDialog room={room} me={me} target={tradeTarget} setTarget={(id) => { setTradeTarget(id); setReceiveProperties([]); setReceiveCards([]); }} giveCash={giveCash} setGiveCash={setGiveCash} receiveCash={receiveCash} setReceiveCash={setReceiveCash} giveProperties={giveProperties} setGiveProperties={setGiveProperties} receiveProperties={receiveProperties} setReceiveProperties={setReceiveProperties} giveCards={giveCards} setGiveCards={setGiveCards} receiveCards={receiveCards} setReceiveCards={setReceiveCards} busy={busy} canSend={canSendTrade} error={error} onClose={() => setShowTrade(false)} onSend={async () => { if (await act({ type: 'propose-trade', offer: { to: tradeTarget, giveCash, receiveCash, giveProperties, receiveProperties, giveCards, receiveCards } })) { setShowTrade(false); setGiveCash(0); setReceiveCash(0); setGiveProperties([]); setReceiveProperties([]); setGiveCards([]); setReceiveCards([]); } }} />}
  </main>;
}

function MovingToken({ index, offset, color, name, animate, motion }: { index: number; offset: number; color: string; name: string; animate: boolean; motion: { path: number[]; duration: number } | null }) {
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
  }, [index, offset, animate]);
  return <span ref={element} className="board-token" style={{ ...position(index), marginLeft: `${offset * 14}px`, '--token-color': color } as React.CSSProperties} title={name} aria-label={name}><span className="mini-token" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span></span>;
}

type TradeCard = { deckId: string; cardId: string };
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
    {!target ? <div className="trade-picker"><p>Select a player to trade with:</p>{props.room.state?.players.filter((player) => player.id !== props.me.id && !player.bankrupt).map((player) => <button key={player.id} className="trade-player" onClick={() => props.setTarget(player.id)}><span className="player-token" style={{ background: colors.get(player.id) }}>{player.name.slice(0, 1).toUpperCase()}</span>{player.name}</button>)}</div> : <div className="trade-form trade-dialog-form">
      <div className="trade-columns"><section><h3>{props.me.name} <small>· You</small></h3>{cash('You offer', props.giveCash, props.me.cash, props.setGiveCash)}<PropertyChecks title="Your properties" ids={props.giveProperties} setIds={props.setGiveProperties} owner={props.me.id} room={props.room} /><CardChecks title="Your jail cards" cards={props.giveCards} setCards={props.setGiveCards} owner={props.me.id} room={props.room} /></section><section><h3>{target.name}</h3>{cash('You request', props.receiveCash, target.cash, props.setReceiveCash)}<PropertyChecks title={`${target.name}'s properties`} ids={props.receiveProperties} setIds={props.setReceiveProperties} owner={target.id} room={props.room} /><CardChecks title={`${target.name}'s jail cards`} cards={props.receiveCards} setCards={props.setReceiveCards} owner={target.id} room={props.room} /></section></div>
      {!props.canSend && <p className="trade-wait">{props.room.state?.trade ? 'An offer is already pending.' : 'You can send this offer after the current action.'}</p>}
      {props.error && <p className="trade-error" role="alert">{props.error}</p>}
      <footer><button className="outline-button" onClick={() => props.setTarget('')} disabled={props.busy}>Back</button><button className="primary" disabled={props.busy || !props.canSend || !(props.giveCash || props.receiveCash || props.giveProperties.length || props.receiveProperties.length || props.giveCards.length || props.receiveCards.length)} onClick={props.onSend}>{props.busy ? 'Sending…' : 'Send trade'}</button></footer>
    </div>}
  </dialog>;
}

function SpaceDetails({ space, map }: { space: Space; map: BoardMap }) {
  if (space.type === 'property') return <div className="space-details"><p>Building cost: {dollars(map.sets.find((set) => set.id === space.setId)?.houseCost ?? 0)}</p><dl>{space.rent.map((rent, index) => <div key={index}><dt>{index === 0 ? 'Base rent' : index === 5 ? 'Hotel' : `${index} house${index === 1 ? '' : 's'}`}</dt><dd>{dollars(rent)}</dd></div>)}</dl></div>;
  if (space.type === 'station') { const count = map.spaces.filter((item) => item.type === 'station').length; return <div className="space-details"><dl>{Array.from({ length: count }, (_, index) => <div key={index}><dt>{index + 1} station{index ? 's' : ''}</dt><dd>{dollars(space.rents?.[index] ?? 25 * 2 ** index)}</dd></div>)}</dl></div>; }
  if (space.type === 'utility') { const [one, two] = space.multipliers ?? [4, 10]; return <p>Rent is {one}× the dice total for one utility, or {two}× for two or more.</p>; }
  if (space.type === 'tax') return <p>Pay {dollars(space.amount)} to the bank.</p>;
  return null;
}

function TradeReviewDialog({ room, busy, allowed, onClose, onRespond }: { room: RoomView; busy: boolean; allowed: boolean; onClose: () => void; onRespond: (accept: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sender = room.state?.players.find((player) => player.id === room.state?.trade?.from)?.name ?? 'A player';
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="trade-dialog trade-review-dialog" aria-labelledby="review-trade-title" onClose={onClose}>
    <header><h2 id="review-trade-title">Trade from {sender}</h2><button className="trade-close" aria-label="Close trade review" onClick={() => dialog.current?.close()}><X size={19} /></button></header>
    <TradeSummary room={room} />
    {!allowed && <p className="trade-wait">Finish the current action before accepting.</p>}
    <div className="trade-review-actions"><button className="outline-button" disabled={busy} onClick={() => onRespond(false)}>Decline</button><button className="primary" disabled={busy || !allowed} onClick={() => onRespond(true)}>Accept trade</button></div>
  </dialog>;
}

function TradeSummary({ room }: { room: RoomView }) {
  const offer = room.state?.trade;
  if (!offer) return null;
  const names = (ids: string[]) => ids.map((id) => room.map.spaces.find((space) => space.id === id)?.name ?? 'Unknown').join(', ') || 'None';
  return <div className="trade-summary"><p><strong>Offered:</strong> {dollars(offer.giveCash)}; {names(offer.giveProperties)}; {offer.giveCards.length} jail cards</p><p><strong>Requested:</strong> {dollars(offer.receiveCash)}; {names(offer.receiveProperties)}; {offer.receiveCards.length} jail cards</p></div>;
}

function PropertyChecks({ title, ids, setIds, owner, room }: { title: string; ids: string[]; setIds: (ids: string[]) => void; owner: string; room: RoomView }) {
  const spaces = room.map.spaces.filter((space) => room.state?.holdings[space.id]?.owner === owner);
  if (!spaces.length) return null;
  return <fieldset className="trade-items"><legend>{title}</legend>{spaces.map((space) => <button type="button" key={space.id} className="trade-item" aria-pressed={ids.includes(space.id)} onClick={() => setIds(ids.includes(space.id) ? ids.filter((id) => id !== space.id) : [...ids, space.id])}><FlagBadge code={space.flag} /><span>{space.name}{room.state?.holdings[space.id]?.mortgaged && <small> · Mortgaged</small>}</span>{'price' in space && <b>{dollars(space.price)}</b>}</button>)}</fieldset>;
}

function CardChecks({ title, cards, setCards, owner, room }: { title: string; cards: Array<{ deckId: string; cardId: string }>; setCards: (cards: Array<{ deckId: string; cardId: string }>) => void; owner: string; room: RoomView }) {
  const held = room.state?.players.find((player) => player.id === owner)?.jailCards ?? [];
  if (!held.length) return null;
  return <fieldset><legend>{title}</legend>{held.map((card) => {
    const checked = cards.some((item) => item.deckId === card.deckId && item.cardId === card.cardId);
    return <label className="checkbox-label" key={`${card.deckId}:${card.cardId}`}><input type="checkbox" checked={checked} onChange={(event) => setCards(event.target.checked ? [...cards, card] : cards.filter((item) => item.deckId !== card.deckId || item.cardId !== card.cardId))} /> Jail card · {room.map.decks.find((deck) => deck.id === card.deckId)?.name}</label>;
  })}</fieldset>;
}
