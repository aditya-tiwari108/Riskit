import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Dice5, KeyRound, Plane, Gift, Zap, House, CircleDollarSign, RotateCcw, UsersRound } from 'lucide-react';
import { classicMap, upgradeLegacyMap } from './game/classic-map';
import { defaultSettings, type BoardMap, type Space } from './game/types';
import { validateMap } from './game/validate-map';
import { CardEditor } from './CardEditor';
import { SetEditor } from './SetEditor';
import { SpaceTypeEditor } from './SpaceTypeEditor';
import { TransportFields } from './TransportFields';
import { flagOptions } from './FlagBadge';
import { Board } from './Board';
import { OnlineGame } from './OnlineGame';
import { Die } from './Die';
import { onlineConfigured, readInvitation, roomRequest, type RoomView } from './client/online';
import { parseInvitation, type Invitation } from './client/invitation-code';
import type { PublicRoom } from './server/rooms';
import { rankedRooms } from './client/matchmaking';
import { parseMap } from './game/map-schema';
import './style.css';
import './riskit-refresh.css';

type View = 'home' | 'editor' | 'online' | 'browse';
const clone = <T,>(item: T): T => structuredClone(item);


function App() {
  const [view, setView] = useState<View>('home');
  const [map, setMap] = useState<BoardMap>(() => {
    try { const saved = parseMap(JSON.parse(localStorage.getItem('riskit-map-v1') ?? 'null')); return saved ? upgradeLegacyMap(saved) : clone(classicMap); }
    catch { return clone(classicMap); }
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
  const [previousMap, setPreviousMap] = useState<BoardMap | null>(null);
  const [selected, setSelected] = useState(1);
  const [notice, setNotice] = useState('');
  const importRef = useRef<HTMLInputElement>(null);
  useEffect(() => { try { localStorage.setItem('riskit-map-v1', JSON.stringify(map)); } catch { /* Export remains available if browser storage is unavailable. */ } }, [map]);
  const importMap = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1024 * 1024) { setNotice('Map files must be smaller than 1 MB.'); return; }
    try {
      const parsed = parseMap(JSON.parse(await file.text()));
      if (!parsed) { setNotice('This file is not a supported Riskit map.'); return; }
      setPreviousMap(map); setMap(parsed); setSelected(0); setNotice('Map imported.');
    } catch { setNotice('Could not read this map file.'); }
  };
  const errors = validateMap(map);
  const updateSpace = (next: Space) => setMap((current) => ({ ...current, spaces: current.spaces.map((space, i) => i === selected ? next : space) }));
  const moveSpace = (direction: -1 | 1) => {
    const editable = map.spaces.map((_, index) => index).filter((index) => index % 10 !== 0);
    const destination = editable[editable.indexOf(selected) + direction];
    if (destination === undefined) return;
    const spaces = [...map.spaces]; [spaces[selected], spaces[destination]] = [spaces[destination], spaces[selected]];
    setMap({ ...map, spaces }); setSelected(destination);
  };
  const openRoom = (room: RoomView, secret: string | null) => {
    setOnlineRoom(room); setInviteSecret(secret); setPendingInvite(null); setView('online');
    try { localStorage.setItem('riskit-last-room', room.id); localStorage.setItem('riskit-nickname', nickname.trim()); if (secret) localStorage.setItem(`riskit-invite-${room.id}`, secret); } catch { /* The active room still works without local storage. */ }
    if (location.hash || location.pathname.startsWith('/join/')) history.replaceState(null, '', '/');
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
        const result = await roomRequest<{ room: RoomView; inviteSecret: string }>({ type: 'create', name: nickname.trim(), map: classicMap, settings: { ...settings, privateRoom: false } });
        openRoom(result.room, result.inviteSecret);
      } else if (mode === 'create') {
        const result = await roomRequest<{ room: RoomView; inviteSecret: string }>({ type: 'create', name: nickname.trim(), map, settings });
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
    {view !== 'online' && <header className="topbar"><button className="brand" onClick={() => setView('home')} aria-label="Riskit home"><span className="brand-mark"><Dice5 size={20} strokeWidth={2.4} /></span>riskit<span className="brand-dot">.</span></button><nav aria-label="Main navigation"><button className={view === 'editor' ? 'active' : ''} onClick={() => setView('editor')}>Map editor</button></nav></header>}
    {view === 'home' && <main className="home-lobby"><div className="home-art" aria-hidden="true"><span className="art-icon art-plane"><Plane /></span><span className="art-icon art-gift"><Gift /></span><span className="art-icon art-zap"><Zap /></span><span className="art-icon art-house"><House /></span><span className="art-icon art-coin"><CircleDollarSign /></span><span className="art-question">?</span></div><div className="home-die" aria-hidden="true"><Die value={5} /></div><h1>RISKIT<span>.</span></h1><label className="sr-only" htmlFor="home-nickname">Your nickname</label><input id="home-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="Your nickname" />{pendingInvite ? <button className="primary home-play" disabled={!onlineConfigured || connecting || !nickname.trim()} onClick={() => void connect('join')}>Join game <ArrowRight size={19} /></button> : <button className="primary home-play" disabled={!onlineConfigured || connecting || !nickname.trim()} onClick={() => void connect('match')}>Play <ArrowRight size={19} /></button>}<div className="home-links"><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => void browseRooms()}><UsersRound size={16} /> Public rooms</button><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => { setShowJoin(!showJoin); setOnlineError(''); }}><KeyRound size={16} /> Join a room</button><button className="outline-button home-create" disabled={!onlineConfigured || connecting || !nickname.trim() || errors.length > 0} onClick={() => void connect('create')}>Create private game</button></div>{showJoin && <form className="join-link-form" onSubmit={(event) => { event.preventDefault(); try { const parsed = parseInvitation(joinLink.trim(), location.origin); if (!parsed) throw new Error(); void connect('join', undefined, parsed); } catch { setOnlineError('Enter the room code or invitation link.'); } }}><label htmlFor="join-link">Room code or invitation link</label><div><input id="join-link" value={joinLink} onChange={(event) => setJoinLink(event.target.value)} placeholder="Enter a code or paste a link" autoComplete="off" /><button className="primary" disabled={connecting || !nickname.trim() || !joinLink.trim()} type="submit">Join</button></div></form>}{onlineError && <p className="online-error" role="alert">{onlineError}</p>}{!onlineConfigured && <p className="online-error">Online rooms are not configured.</p>}</main>}
    {view === 'editor' && <main className="page editor-page"><button className="back" onClick={() => setView(onlineRoom ? 'online' : 'home')}><ArrowLeft size={16} /> {onlineRoom ? 'Back to room' : 'Back home'}</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> BUILT BY YOU</div><h1>Map studio<span className="brand-dot">.</span></h1><p>Start with the classic board, then make every space your own.</p></div><div className="editor-actions"><input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void importMap(e.target.files?.[0]); e.target.value = ""; }} /><button className="outline-button" onClick={() => importRef.current?.click()}>Import map</button>{previousMap && <button className="outline-button" onClick={() => { setMap(previousMap); setPreviousMap(null); setNotice("Previous map restored."); }}>Undo replacement</button>}<button className="outline-button" onClick={() => { setPreviousMap(map); setMap(clone(classicMap)); setNotice('Classic board restored.'); }}><RotateCcw size={15} /> Reset</button><button className="primary" onClick={() => { const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'riskit-map.json'; link.click(); URL.revokeObjectURL(url); setNotice('Map exported to your device.'); }}>Export map <ArrowRight size={16} /></button></div></div><div className="editor-layout"><div><div className="editor-board-wrap"><Board map={map} selected={selected} onSelect={setSelected} /></div><label className="space-select">Choose a space<select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>{map.spaces.map((space, index) => <option key={space.id} value={index}>{String(index + 1).padStart(2, "0")} · {space.name}</option>)}</select></label><p className="editor-hint">Select any space on the board to edit it.</p></div><section className="panel editor-panel"><div className="editor-panel-title"><div><span className="section-number">MAP DETAILS</span><h2>Make it yours</h2></div><span className={`validation ${errors.length ? 'has-errors' : ''}`}><Check size={14} /> {errors.length ? `${errors.length} to fix` : 'Valid map'}</span></div><label>Map name<input value={map.name} maxLength={50} onChange={(e) => setMap({ ...map, name: e.target.value })} /></label><label>Map description<input value={map.description} maxLength={200} onChange={(e) => setMap({ ...map, description: e.target.value })} /></label><label>Salary for passing Start<input type="number" min="0" value={map.salary} onChange={(e) => setMap({ ...map, salary: Number(e.target.value) })} /></label><label>Board color<input className="color-input" type="color" value={map.theme.board} onChange={(e) => setMap({ ...map, theme: { ...map.theme, board: e.target.value } })} /></label><div className="divider" /><div className="editor-panel-title"><div><span className="section-number">SPACE {String(selected + 1).padStart(2, '0')}</span><h2>{map.spaces[selected].name}</h2></div><span className="type-chip">{map.spaces[selected].type.replaceAll('-', ' ')}</span></div><SpaceTypeEditor space={map.spaces[selected]} map={map} onChange={updateSpace} />{selected % 10 !== 0 && <div className="inline-actions"><button className="outline-button" disabled={selected === 1} onClick={() => moveSpace(-1)}>Move earlier</button><button className="outline-button" disabled={selected === 39} onClick={() => moveSpace(1)}>Move later</button></div>}<label>Country flag<select value={map.spaces[selected].flag ?? ""} onChange={(e) => updateSpace({ ...map.spaces[selected], flag: e.target.value || undefined })}><option value="">No flag</option>{flagOptions.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}</select></label><label className="tile-color-toggle"><input type="checkbox" checked={Boolean(map.spaces[selected].tileColor)} onChange={(event) => updateSpace({ ...map.spaces[selected], tileColor: event.target.checked ? "#765f82" : undefined })} /> Use a custom tile color</label>{map.spaces[selected].tileColor && <label>Tile color<input className="color-input" type="color" value={map.spaces[selected].tileColor} onChange={(event) => updateSpace({ ...map.spaces[selected], tileColor: event.target.value })} /></label>}<label>Space name<input value={map.spaces[selected].name} maxLength={30} onChange={(e) => updateSpace({ ...map.spaces[selected], name: e.target.value })} /></label>{'price' in map.spaces[selected] && <label>Purchase price<input type="number" min="0" step="1" value={(map.spaces[selected] as Extract<Space, { price: number }>).price} onChange={(e) => updateSpace({ ...map.spaces[selected], price: Number(e.target.value) } as Space)} /></label>}<TransportFields space={map.spaces[selected]} map={map} onChange={updateSpace} />{map.spaces[selected].type === 'property' && <PropertyFields space={map.spaces[selected] as Extract<Space, { type: 'property' }>} map={map} updateSpace={updateSpace} setMap={setMap} />}{map.spaces[selected].type === 'tax' && <label>Tax amount<input type="number" min="0" value={(map.spaces[selected] as Extract<Space, { type: 'tax' }>).amount} onChange={(e) => updateSpace({ ...map.spaces[selected], amount: Number(e.target.value) } as Space)} /></label>}{errors.length > 0 && <div className="errors"><strong>Before this map can be played</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}{notice && <p className="notice" role="status">{notice}</p>}<p className="editor-note">Map editing is in progress. Changes are saved on this device when browser storage is available. Export a copy to share or keep a backup.</p></section></div><SetEditor map={map} onChange={setMap} /><CardEditor map={map} onChange={setMap} /></main>}
    {view === "browse" && <main className="page"><button className="back" onClick={() => setView("home")}><ArrowLeft size={16} /> Back home</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> FIND A TABLE</div><h1>Public rooms<span className="brand-dot">.</span></h1><p>Join a waiting game or start your own table.</p></div><button className="outline-button" disabled={connecting} onClick={() => void browseRooms()}>Refresh rooms</button></div><section className="panel public-rooms"><label htmlFor="browse-nickname">Your nickname</label><input id="browse-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} />{onlineError && <p className="online-error" role="alert">{onlineError}</p>}{connecting ? <p>Loading rooms…</p> : publicRooms.length ? publicRooms.map((room) => <div className="public-room" key={room.id}><div><strong>{room.hostName}’s table</strong><p>{room.mapName} · {room.players}/{room.maxPlayers} players</p></div><button className="outline-button" disabled={!nickname.trim()} onClick={() => void connect("public", room.id)}>Join room <ArrowRight size={15} /></button></div>) : <p className="muted">No public rooms are waiting right now.</p>}</section></main>}
    {view === "online" && onlineRoom && <OnlineGame initialRoom={onlineRoom} inviteSecret={inviteSecret} savedMap={map} onEditMap={(room) => { setOnlineRoom(room); setView("editor"); }} onExit={() => { setOnlineRoom(null); setView("home"); }} />}
  </div>;
}

function PropertyFields({ space, map, updateSpace, setMap }: { space: Extract<Space, { type: 'property' }>; map: BoardMap; updateSpace: (space: Space) => void; setMap: (map: BoardMap) => void }) {
  const set = map.sets.find((item) => item.id === space.setId);
  return <><label>Property set <span className="select-wrap"><select value={space.setId} onChange={(e) => updateSpace({ ...space, setId: e.target.value })}>{map.sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={14} /></span></label>{set && <div className="two-fields"><label>Set color<input className="color-input" type="color" value={set.color} onChange={(e) => setMap({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, color: e.target.value } : item) })} /></label><label>House cost<input type="number" min="0" value={set.houseCost} onChange={(e) => setMap({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, houseCost: Number(e.target.value) } : item) })} /></label></div>}<div className="rent-heading">Rent schedule <span>BASE TO HOTEL</span></div><div className="rent-grid">{space.rent.map((rent, i) => <label key={i}>{i === 0 ? 'Base' : i === 5 ? 'Hotel' : `${i} house${i === 1 ? '' : 's'}`}<input type="number" min="0" value={rent} onChange={(e) => { const next = [...space.rent] as typeof space.rent; next[i] = Number(e.target.value); updateSpace({ ...space, rent: next }); }} /></label>)}</div></>;
}

createRoot(document.getElementById('root')!).render(<App />);
