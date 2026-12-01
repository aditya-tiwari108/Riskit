import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Dice5, Map as MapIcon, RotateCcw, UsersRound } from 'lucide-react';
import { classicMap } from './game/classic-map';
import { defaultSettings, type BoardMap, type GameSettings, type Space } from './game/types';
import { validateMap } from './game/validate-map';
import { CardEditor } from './CardEditor';
import { SetEditor } from './SetEditor';
import { SpaceTypeEditor } from './SpaceTypeEditor';
import { TransportFields } from './TransportFields';
import { flagOptions } from './FlagBadge';
import { Board } from './Board';
import { OnlineGame } from './OnlineGame';
import { onlineConfigured, readInvitation, roomRequest, type RoomView } from './client/online';
import type { PublicRoom } from './server/rooms';
import { parseMap } from './game/map-schema';
import './style.css';

type View = 'home' | 'settings' | 'editor' | 'online' | 'browse';
const money = (n: number) => `$${n.toLocaleString()}`;
const clone = <T,>(item: T): T => structuredClone(item);


function App() {
  const [view, setView] = useState<View>('home');
  const [map, setMap] = useState<BoardMap>(() => {
    try { return parseMap(JSON.parse(localStorage.getItem('riskit-map-v1') ?? 'null')) ?? clone(classicMap); }
    catch { return clone(classicMap); }
  });
  const [settings, setSettings] = useState<GameSettings>(defaultSettings);
  const [nickname, setNickname] = useState(() => { try { return localStorage.getItem('riskit-nickname') ?? ''; } catch { return ''; } });
  const [onlineRoom, setOnlineRoom] = useState<RoomView | null>(null);
  const [inviteSecret, setInviteSecret] = useState<string | null>(null);
  const [pendingInvite, setPendingInvite] = useState(readInvitation);
  const [onlineError, setOnlineError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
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
  const setting = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const openRoom = (room: RoomView, secret: string | null) => {
    setOnlineRoom(room); setInviteSecret(secret); setPendingInvite(null); setView('online');
    try { localStorage.setItem('riskit-last-room', room.id); localStorage.setItem('riskit-nickname', nickname.trim()); if (secret) localStorage.setItem(`riskit-invite-${room.id}`, secret); } catch { /* The active room still works without local storage. */ }
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  };
  const browseRooms = async () => {
    setView('browse'); setOnlineError(''); setConnecting(true);
    try { setPublicRooms(await roomRequest<PublicRoom[]>({ type: 'list' })); }
    catch (cause) { setOnlineError(cause instanceof Error ? cause.message : 'Could not load rooms.'); }
    finally { setConnecting(false); }
  };
  const connect = async (mode: 'create' | 'join' | 'resume' | 'public', publicRoomId?: string) => {
    if (!nickname.trim() && mode !== 'resume') { setOnlineError('Enter a nickname first.'); return; }
    setConnecting(true); setOnlineError('');
    try {
      if (mode === 'create') {
        const result = await roomRequest<{ room: RoomView; inviteSecret: string }>({ type: 'create', name: nickname.trim(), map, settings });
        openRoom(result.room, result.inviteSecret);
      } else if (mode === 'join' && pendingInvite) {
        const room = await roomRequest<RoomView>({ type: 'join', roomId: pendingInvite.roomId, secret: pendingInvite.secret, name: nickname.trim() });
        openRoom(room, pendingInvite.secret);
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
    <header className="topbar"><button className="brand" onClick={() => setView('home')} aria-label="Riskit home"><span className="brand-mark"><Dice5 size={20} strokeWidth={2.4} /></span>riskit<span className="brand-dot">.</span></button><nav aria-label="Main navigation"><button className={view === 'home' ? 'active' : ''} onClick={() => setView('home')}>Home</button><button className={view === 'editor' ? 'active' : ''} onClick={() => setView('editor')}>Map studio</button></nav><span className="top-note"><span /> MADE FOR GAME NIGHT</span></header>
    {view === 'home' && <main className="home-lobby"><div className="home-die" aria-hidden="true"><Dice5 size={72} strokeWidth={1.6} /></div><h1>riskit<span>.</span></h1><p>Gather your friends. Make your move.</p><label className="sr-only" htmlFor="home-nickname">Your nickname</label><input id="home-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="Your nickname..." />{pendingInvite ? <button className="primary home-play" disabled={!onlineConfigured || connecting || !nickname.trim()} onClick={() => void connect('join')}>Join game <ArrowRight size={19} /></button> : <button className="primary home-play" onClick={() => setView('settings')}>Create a game <ArrowRight size={19} /></button>}<div className="home-links"><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => void browseRooms()}><UsersRound size={16} /> All rooms</button><button className="outline-button" disabled={!onlineConfigured || connecting} onClick={() => void connect('resume')}>Rejoin a game</button><button className="outline-button" onClick={() => setView('editor')}><MapIcon size={16} /> Map studio</button></div>{onlineError && <p className="online-error" role="alert">{onlineError}</p>}<p className="home-status"><span className="status-dot" />{onlineConfigured ? 'Guest rooms are open' : 'Online rooms are not configured'}</p></main>}
    {view === 'settings' && <main className="page"><button className="back" onClick={() => setView('home')}><ArrowLeft size={16} /> Back home</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> GET THE TABLE READY</div><h1>Set up your game<span className="brand-dot">.</span></h1><p>Choose the rules for your group before creating the room.</p></div><div className="step-pill">ROOM SETTINGS <span>01</span></div></div><div className="settings-layout"><section className="panel"><div className="section-heading"><div><span className="section-number">01</span><h2>The essentials</h2></div><p>Who’s joining and where you’re playing.</p></div><div className="form-row"><div><strong>Your nickname</strong><p>Friends will see this at the table.</p></div><input className="nickname-input" aria-label="Your nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} /></div><div className="form-row"><div><strong>Maximum players</strong><p>How many people can join this game.</p></div><select aria-label="Maximum players" value={settings.maxPlayers} onChange={(e) => setting('maxPlayers', Number(e.target.value))}>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} players</option>)}</select></div><Toggle label="Private room" description="Only people with the invite link can join." checked={settings.privateRoom} onChange={(v) => setting('privateRoom', v)} /><Toggle label="Allow bots" description="Let computer players join the table." checked={settings.allowBots} onChange={(v) => setting('allowBots', v)} /><div className="form-row"><div><strong>Board map</strong><p>{map.name} · {errors.length ? 'Needs attention' : 'Ready to play'}</p></div><button className="outline-button" onClick={() => setView('editor')}>Edit map <ArrowRight size={15} /></button></div><div className="section-heading secondary"><div><span className="section-number">02</span><h2>House rules</h2></div><p>Agree on the details before the dice roll.</p></div><Toggle label="Double rent on a complete set" description="Double base rent on undeveloped properties when the full set is owned." checked={settings.doubleSetRent} onChange={(v) => setting('doubleSetRent', v)} /><Toggle label="Vacation cash" description="Collect taxes and bank payments when landing on Vacation." checked={settings.vacationCash} onChange={(v) => setting('vacationCash', v)} /><Toggle label="Auctions" description="Auction a property when its purchase is declined." checked={settings.auction} onChange={(v) => setting('auction', v)} /><Toggle label="No rent while in jail" description="Players in jail do not collect rent." checked={settings.noRentInJail} onChange={(v) => setting('noRentInJail', v)} /><Toggle label="Mortgages" description="Mortgage properties for cash; mortgaged properties collect no rent." checked={settings.mortgage} onChange={(v) => setting('mortgage', v)} /><Toggle label="Even building" description="Build and sell evenly across a property set." checked={settings.evenBuild} onChange={(v) => setting('evenBuild', v)} /><Toggle label="Randomize player order" description="Shuffle the turn order when the game begins." checked={settings.randomizeOrder} onChange={(v) => setting('randomizeOrder', v)} /><div className="form-row"><div><strong>Starting cash</strong><p>How much money each player begins with.</p></div><select aria-label="Starting cash" value={settings.startingCash} onChange={(e) => setting('startingCash', Number(e.target.value))}>{[500, 1000, 1500, 2000, 2500, 3000].map((n) => <option key={n} value={n}>{money(n)}</option>)}</select></div></section><aside className="setup-aside"><div className="aside-board"><Board map={map} compact /></div><div className="aside-content"><div className="eyebrow">YOUR TABLE</div><h2>Almost game time.</h2><p>Your settings are ready. Invite friends to join once the room is created.</p><button className="primary" disabled={!onlineConfigured || connecting || !nickname.trim() || errors.length > 0} onClick={() => void connect("create")}>Create room <ArrowRight size={18} /></button>{onlineError && <p className="online-error" role="alert">{onlineError}</p>}<small>{onlineConfigured ? "Your friends can join with an invitation." : "Online rooms are not configured yet."}</small></div></aside></div></main>}
    {view === 'editor' && <main className="page editor-page"><button className="back" onClick={() => setView('home')}><ArrowLeft size={16} /> Back home</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> BUILT BY YOU</div><h1>Map studio<span className="brand-dot">.</span></h1><p>Start with the classic board, then make every space your own.</p></div><div className="editor-actions"><input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void importMap(e.target.files?.[0]); e.target.value = ""; }} /><button className="outline-button" onClick={() => importRef.current?.click()}>Import map</button>{previousMap && <button className="outline-button" onClick={() => { setMap(previousMap); setPreviousMap(null); setNotice("Previous map restored."); }}>Undo replacement</button>}<button className="outline-button" onClick={() => { setPreviousMap(map); setMap(clone(classicMap)); setNotice('Classic board restored.'); }}><RotateCcw size={15} /> Reset</button><button className="primary" onClick={() => { const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'riskit-map.json'; link.click(); URL.revokeObjectURL(url); setNotice('Map exported to your device.'); }}>Export map <ArrowRight size={16} /></button></div></div><div className="editor-layout"><div><div className="editor-board-wrap"><Board map={map} selected={selected} onSelect={setSelected} /></div><label className="space-select">Choose a space<select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>{map.spaces.map((space, index) => <option key={space.id} value={index}>{String(index + 1).padStart(2, "0")} · {space.name}</option>)}</select></label><p className="editor-hint">Select any space on the board to edit it.</p></div><section className="panel editor-panel"><div className="editor-panel-title"><div><span className="section-number">MAP DETAILS</span><h2>Make it yours</h2></div><span className={`validation ${errors.length ? 'has-errors' : ''}`}><Check size={14} /> {errors.length ? `${errors.length} to fix` : 'Valid map'}</span></div><label>Map name<input value={map.name} maxLength={50} onChange={(e) => setMap({ ...map, name: e.target.value })} /></label><label>Map description<input value={map.description} maxLength={200} onChange={(e) => setMap({ ...map, description: e.target.value })} /></label><label>Salary for passing Start<input type="number" min="0" value={map.salary} onChange={(e) => setMap({ ...map, salary: Number(e.target.value) })} /></label><label>Board color<input className="color-input" type="color" value={map.theme.board} onChange={(e) => setMap({ ...map, theme: { ...map.theme, board: e.target.value } })} /></label><div className="divider" /><div className="editor-panel-title"><div><span className="section-number">SPACE {String(selected + 1).padStart(2, '0')}</span><h2>{map.spaces[selected].name}</h2></div><span className="type-chip">{map.spaces[selected].type.replaceAll('-', ' ')}</span></div><SpaceTypeEditor space={map.spaces[selected]} map={map} onChange={updateSpace} />{selected % 10 !== 0 && <div className="inline-actions"><button className="outline-button" disabled={selected === 1} onClick={() => moveSpace(-1)}>Move earlier</button><button className="outline-button" disabled={selected === 39} onClick={() => moveSpace(1)}>Move later</button></div>}<label>Country flag<select value={map.spaces[selected].flag ?? ""} onChange={(e) => updateSpace({ ...map.spaces[selected], flag: e.target.value || undefined })}><option value="">No flag</option>{flagOptions.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}</select></label><label className="tile-color-toggle"><input type="checkbox" checked={Boolean(map.spaces[selected].tileColor)} onChange={(event) => updateSpace({ ...map.spaces[selected], tileColor: event.target.checked ? "#765f82" : undefined })} /> Use a custom tile color</label>{map.spaces[selected].tileColor && <label>Tile color<input className="color-input" type="color" value={map.spaces[selected].tileColor} onChange={(event) => updateSpace({ ...map.spaces[selected], tileColor: event.target.value })} /></label>}<label>Space name<input value={map.spaces[selected].name} maxLength={30} onChange={(e) => updateSpace({ ...map.spaces[selected], name: e.target.value })} /></label>{'price' in map.spaces[selected] && <label>Purchase price<input type="number" min="0" step="1" value={(map.spaces[selected] as Extract<Space, { price: number }>).price} onChange={(e) => updateSpace({ ...map.spaces[selected], price: Number(e.target.value) } as Space)} /></label>}<TransportFields space={map.spaces[selected]} map={map} onChange={updateSpace} />{map.spaces[selected].type === 'property' && <PropertyFields space={map.spaces[selected] as Extract<Space, { type: 'property' }>} map={map} updateSpace={updateSpace} setMap={setMap} />}{map.spaces[selected].type === 'tax' && <label>Tax amount<input type="number" min="0" value={(map.spaces[selected] as Extract<Space, { type: 'tax' }>).amount} onChange={(e) => updateSpace({ ...map.spaces[selected], amount: Number(e.target.value) } as Space)} /></label>}{errors.length > 0 && <div className="errors"><strong>Before this map can be played</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}{notice && <p className="notice" role="status">{notice}</p>}<p className="editor-note">Map editing is in progress. Changes are saved on this device when browser storage is available. Export a copy to share or keep a backup.</p></section></div><SetEditor map={map} onChange={setMap} /><CardEditor map={map} onChange={setMap} /></main>}
    {view === "browse" && <main className="page"><button className="back" onClick={() => setView("home")}><ArrowLeft size={16} /> Back home</button><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> FIND A TABLE</div><h1>Public rooms<span className="brand-dot">.</span></h1><p>Join a waiting game or start your own table.</p></div><button className="outline-button" disabled={connecting} onClick={() => void browseRooms()}>Refresh rooms</button></div><section className="panel public-rooms"><label htmlFor="browse-nickname">Your nickname</label><input id="browse-nickname" maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} />{onlineError && <p className="online-error" role="alert">{onlineError}</p>}{connecting ? <p>Loading rooms…</p> : publicRooms.length ? publicRooms.map((room) => <div className="public-room" key={room.id}><div><strong>{room.hostName}’s table</strong><p>{room.mapName} · {room.players}/{room.maxPlayers} players</p></div><button className="outline-button" disabled={!nickname.trim()} onClick={() => void connect("public", room.id)}>Join room <ArrowRight size={15} /></button></div>) : <p className="muted">No public rooms are waiting right now.</p>}</section></main>}
    {view === "online" && onlineRoom && <OnlineGame initialRoom={onlineRoom} inviteSecret={inviteSecret} onExit={() => setView("home")} />}
  </div>;
}

function Toggle({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <div className="form-row"><div><strong>{label}</strong><p>{description}</p></div><button className={`switch ${checked ? 'on' : ''}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button></div>;
}

function PropertyFields({ space, map, updateSpace, setMap }: { space: Extract<Space, { type: 'property' }>; map: BoardMap; updateSpace: (space: Space) => void; setMap: (map: BoardMap) => void }) {
  const set = map.sets.find((item) => item.id === space.setId);
  return <><label>Property set <span className="select-wrap"><select value={space.setId} onChange={(e) => updateSpace({ ...space, setId: e.target.value })}>{map.sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={14} /></span></label>{set && <div className="two-fields"><label>Set color<input className="color-input" type="color" value={set.color} onChange={(e) => setMap({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, color: e.target.value } : item) })} /></label><label>House cost<input type="number" min="0" value={set.houseCost} onChange={(e) => setMap({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, houseCost: Number(e.target.value) } : item) })} /></label></div>}<div className="rent-heading">Rent schedule <span>BASE TO HOTEL</span></div><div className="rent-grid">{space.rent.map((rent, i) => <label key={i}>{i === 0 ? 'Base' : i === 5 ? 'Hotel' : `${i} house${i === 1 ? '' : 's'}`}<input type="number" min="0" value={rent} onChange={(e) => { const next = [...space.rent] as typeof space.rent; next[i] = Number(e.target.value); updateSpace({ ...space, rent: next }); }} /></label>)}</div></>;
}

createRoot(document.getElementById('root')!).render(<App />);
