import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, KeyRound, UsersRound } from 'lucide-react';
import { classicMap, upgradeLegacyMap } from './game/classic-map';
import { fourFrontiers, legacyDefaultFrontiers } from './game/preset-boards';
import { defaultSettings, type BoardMap } from './game/types';
import { validateMap } from './game/validate-map';
import { MapEditor } from './MapEditor';
import { OnlineGame } from './OnlineGame';
import { Die } from './Die';
import { HomeArtwork } from './HomeArtwork';
import { ThemeChoices, ThemePicker, ThemeProvider } from './ThemePicker';
import { invitation, onlineConfigured, readInvitation, roomRequest, trackRoomTab, type RoomView } from './client/online';
import { unlockSound } from './client/sound';
import { limitedConnection } from './client/connection';
import { parseInvitation, type Invitation } from './client/invitation-code';
import type { PublicRoom } from './server/rooms';
import { rankedRooms } from './client/matchmaking';
import { parseMap } from './game/map-schema';
import './style.css';
import './riskit-refresh.css';
import './map-studio.css';
import './board-layout.css';
import './room-responsive.css';
import './themes.css';

type View = 'home' | 'editor' | 'online' | 'browse';
const clone = <T,>(item: T): T => structuredClone(item);


function App() {
  const [view, setView] = useState<View>('home');
  const [map, setMap] = useState<BoardMap>(() => {
    try {
      const saved = parseMap(JSON.parse(localStorage.getItem('riskit-map-v1') ?? 'null'));
      // Four Frontiers was saved on first load even when the editor had never been opened.
      const wasDefault = saved && [fourFrontiers, legacyDefaultFrontiers].some((preset) => JSON.stringify(saved) === JSON.stringify(parseMap(preset)));
      return saved && !wasDefault ? upgradeLegacyMap(saved) : clone(classicMap);
    } catch { return clone(classicMap); }
  });
  const settings = defaultSettings;
  const [nickname, setNickname] = useState(() => { try { return localStorage.getItem('riskit-nickname') ?? ''; } catch { return ''; } });
  const [onlineRoom, setOnlineRoom] = useState<RoomView | null>(null);
  const [inviteSecret, setInviteSecret] = useState<string | null>(null);
  const [pendingInvite, setPendingInvite] = useState(readInvitation);
  const [onlineError, setOnlineError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [showJoin, setShowJoin] = useState(false);
  const [joinLink, setJoinLink] = useState('');
  const activeRoomId = onlineRoom?.id;
  useEffect(() => activeRoomId ? trackRoomTab(activeRoomId) : undefined, [activeRoomId]);
  useEffect(() => { try { localStorage.setItem('riskit-map-v1', JSON.stringify(map)); } catch { /* Export remains available if browser storage is unavailable. */ } }, [map]);
  const errors = validateMap(map);
  const openRoom = (room: RoomView, secret: string | null) => {
    setOnlineRoom(room); setInviteSecret(secret); setPendingInvite(null); setView('online');
    try { localStorage.setItem('riskit-last-room', room.id); localStorage.setItem('riskit-nickname', nickname.trim()); if (secret) localStorage.setItem(`riskit-invite-${room.id}`, secret); } catch { /* The active room still works without local storage. */ }
    if (secret) history.replaceState(null, '', invitation(room.id, secret));
    else if (location.hash || location.pathname.startsWith('/join/')) history.replaceState(null, '', '/');
  };
  const browseRooms = async () => {
    setView('browse'); setOnlineError(''); setConnecting(true);
    try { setPublicRooms(await roomRequest<PublicRoom[]>({ type: 'list' })); }
    catch (cause) { setOnlineError(cause instanceof Error ? cause.message : 'Could not load rooms.'); }
    finally { setConnecting(false); }
  };
  const connect = async (mode: 'create' | 'join' | 'resume' | 'public' | 'match', publicRoomId?: string, invite?: Invitation) => {
    if (!nickname.trim() && mode !== 'resume') { setOnlineError('Enter a nickname first.'); return; }
    setConnecting(true); setOnlineError('');
    unlockSound();
    try {
      if (mode === 'match') {
        const rooms = rankedRooms(await roomRequest<PublicRoom[]>({ type: 'list' }));
        for (const candidate of rooms) {
          try {
            const room = await roomRequest<RoomView>({ type: 'join', roomId: candidate.id, secret: null, name: nickname.trim() });
            openRoom(room, null); return;
          } catch (cause) {
            if (!(cause instanceof Error) || !cause.message.toLowerCase().includes('unavailable')) throw cause;
          }
        }
        const result = await roomRequest<{ room: RoomView; inviteSecret: string }>({ type: 'create', name: nickname.trim(), map: classicMap, settings: { ...settings, privateRoom: false, startingCash: classicMap.startCash } });
        openRoom(result.room, result.inviteSecret);
      } else if (mode === 'create') {
        const result = await roomRequest<{ room: RoomView; inviteSecret: string }>({ type: 'create', name: nickname.trim(), map, settings: { ...settings, startingCash: map.startCash } });
        openRoom(result.room, result.inviteSecret);
      } else if (mode === 'join' && (invite || pendingInvite)) {
        const selectedInvite = invite ?? pendingInvite!;
        const name = nickname.trim();
        if ('code' in selectedInvite) {
          const room = await roomRequest<RoomView>({ type: 'join-code', code: selectedInvite.code, name });
          openRoom(room, selectedInvite.code);
        } else {
          const room = await roomRequest<RoomView>({ type: 'join', ...selectedInvite, name });
          openRoom(room, selectedInvite.secret);
        }
      } else if (mode === 'public' && publicRoomId) {
        const room = await roomRequest<RoomView>({ type: 'join', roomId: publicRoomId, secret: null, name: nickname.trim() });
        openRoom(room, null);
      } else if (mode === 'resume') {
        const roomId = localStorage.getItem('riskit-last-room');
        if (!roomId) throw new Error('There is no recent room on this device.');
        const room = await roomRequest<RoomView>({ type: 'get', roomId });
        openRoom(room, localStorage.getItem(`riskit-invite-${roomId}`));
      }
    } catch (cause) { setOnlineError(cause instanceof Error ? cause.message : 'Could not connect.'); }
    finally { setConnecting(false); }
  };

  return <div className="app-shell">
    {view !== 'online' && <header className="topbar">
      <button className="brand" onClick={() => setView('home')} aria-label="Riskit home">
        <img className="brand-logo" src="/riskit-mark.png" width={32} height={32} alt="" />
        {view !== 'home' && <span>riskit<span className="brand-dot">!</span></span>}
      </button>
      <nav aria-label="Main navigation"><button className={view === 'editor' ? 'active' : ''} onClick={() => setView('editor')}>Map editor</button></nav>
      <ThemePicker />
    </header>}
    {view === 'home' && <main className="home-lobby"><HomeArtwork /><div className="home-die" aria-hidden="true"><Die value={5} /></div><h1>Riskit<span>!</span></h1><label className="sr-only" htmlFor="home-nickname">Your nickname</label><input id="home-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="Your nickname" />
      {pendingInvite && <ThemeChoices />}
      {pendingInvite ? <button className="primary home-play" disabled={!onlineConfigured || connecting || !nickname.trim()} onClick={() => void connect('join')}>Join game <ArrowRight size={19} /></button> : <button className="primary home-play" disabled={!onlineConfigured || connecting || !nickname.trim()} onClick={() => void connect('match')}>Play <ArrowRight size={19} /></button>}<div className="home-links"><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => void browseRooms()}><UsersRound size={16} /> Public rooms</button><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => { setShowJoin(!showJoin); setOnlineError(''); }}><KeyRound size={16} /> Join a room</button><button className="outline-button home-create" disabled={!onlineConfigured || connecting || !nickname.trim() || errors.length > 0} onClick={() => void connect('create')}>Create private game</button></div>{showJoin && <form className="join-link-form" onSubmit={(event) => { event.preventDefault(); try { const parsed = parseInvitation(joinLink.trim(), location.origin); if (!parsed) throw new Error(); void connect('join', undefined, parsed); } catch { setOnlineError('Enter the room code or invitation link.'); } }}><label htmlFor="join-link">Room code or invitation link</label><div><input id="join-link" value={joinLink} onChange={(event) => setJoinLink(event.target.value)} placeholder="Enter a code or paste a link" autoComplete="off" /><button className="primary" disabled={connecting || !nickname.trim() || !joinLink.trim()} type="submit">Join</button></div></form>}{onlineError && <p className="online-error" role="alert">{onlineError}</p>}{!onlineConfigured && <p className="online-error">Online rooms are not configured.</p>}</main>}
    {view === 'editor' && <MapEditor map={map} errors={errors} author={nickname.trim() || 'Guest'}
      backLabel={onlineRoom ? 'Back to room' : 'Back home'} onBack={() => setView(onlineRoom ? 'online' : 'home')} onChange={setMap} />}
    {view === "browse" && <main className="page"><button className="back" onClick={() => setView("home")}><ArrowLeft size={16} /> Back home</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> FIND A TABLE</div><h1>Public rooms<span className="brand-dot">.</span></h1><p>Join a waiting game or start your own table.</p></div><button className="outline-button" disabled={connecting} onClick={() => void browseRooms()}>Refresh rooms</button></div><section className="panel public-rooms"><label htmlFor="browse-nickname">Your nickname</label><input id="browse-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} />{onlineError && <p className="online-error" role="alert">{onlineError}</p>}{connecting ? <p>Loading rooms…</p> : publicRooms.length ? publicRooms.map((room) => <div className="public-room" key={room.id}><div><strong>{room.hostName}’s table</strong><p>{room.mapName}, {room.players}/{room.maxPlayers} players</p></div><button className="outline-button" disabled={!nickname.trim()} onClick={() => void connect("public", room.id)}>Join room <ArrowRight size={15} /></button></div>) : <p className="muted">No public rooms are waiting right now.</p>}</section></main>}
    {view === "online" && onlineRoom && <OnlineGame initialRoom={onlineRoom} inviteSecret={inviteSecret} savedMap={map} onEditMap={(room) => { setOnlineRoom(room); setView("editor"); }} onExit={() => { history.replaceState(null, '', '/'); setOnlineRoom(null); setView("home"); }} />}
  </div>;
}

if (!limitedConnection()) {
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600&family=Yanone+Kaffeesatz:wght@400;700&display=swap';
  document.head.append(fonts);
}
createRoot(document.getElementById('root')!).render(<ThemeProvider><App /></ThemeProvider>);
