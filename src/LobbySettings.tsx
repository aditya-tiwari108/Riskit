import { useState } from 'react';
import { UsersRound, KeyRound, Bot, Coins, Palmtree, Gavel, LockKeyhole, HandCoins, House, Shuffle, WalletCards, MapPinned, Flag, type LucideIcon } from 'lucide-react';
import type { BoardMap, GameSettings } from './game/types';
import { validateMap } from './game/validate-map';
import { MapLibrary } from './MapLibrary';

type Props = {
  settings: GameSettings;
  map: BoardMap;
  savedMap: BoardMap;
  host: boolean;
  busy: boolean;
  playerCount: number;
  onChange: (settings: GameSettings, map: BoardMap) => Promise<boolean>;
  onEditMap: () => void;
};

const canonical = (value: unknown) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

const rules: Array<{ key: keyof GameSettings; title: string; description: string; icon: LucideIcon }> = [
  { key: 'privateRoom', icon: KeyRound, title: 'Private room', description: 'Only players with the invitation can join.' },
  { key: 'allowBots', icon: Bot, title: 'Allow bots', description: 'Add computer players to the table.' },
  { key: 'doubleSetRent', icon: Coins, title: 'Double rent on a full set', description: 'Double base rent on undeveloped properties.' },
  { key: 'vacationCash', icon: Palmtree, title: 'Vacation cash', description: 'Collect the pot when landing on Vacation.' },
  { key: 'vacationSkipTurn', icon: Palmtree, title: 'Skip a turn on Vacation', description: 'Players who land here miss their next turn.' },
  { key: 'auction', icon: Gavel, title: 'Auctions', description: 'Auction properties when a player declines to buy.' },
  { key: 'noRentInJail', icon: LockKeyhole, title: 'No rent while in jail', description: 'Owners in jail do not collect rent.' },
  { key: 'mortgage', icon: HandCoins, title: 'Mortgages', description: 'Mortgage properties to raise cash.' },
  { key: 'evenBuild', icon: House, title: 'Even building', description: 'Build evenly across each property set.' },
  { key: 'randomizeOrder', icon: Shuffle, title: 'Randomize player order', description: 'Shuffle the order when the game starts.' },
];

export function LobbySettings({ settings, map, savedMap, host, busy, playerCount, onChange, onEditMap }: Props) {
  const disabled = !host || busy;
  const [library, setLibrary] = useState(false);
  const applyMap = (next: BoardMap) => onChange({
    ...settings,
    startingCash: settings.startingCash === map.startCash ? next.startCash : settings.startingCash,
  }, next);
  const cashOptions = [...new Set([500, 1000, 1500, 2000, 2500, 3000, map.startCash, settings.startingCash])].sort((a, b) => a - b);
  const payoutOptions = [...new Set([0, 50, 100, 150, 200, 250, 300, 500, 1000, settings.passStartCash ?? map.salary])].sort((a, b) => a - b);
  const canUseSaved = host && canonical(map) !== canonical(savedMap) && validateMap(savedMap).length === 0;
  return <section className="panel lobby-settings" aria-label="Game settings">
    <div className="lobby-settings-heading"><div><span className="section-number">THE RULES</span><h2>Game settings</h2></div><span>{host ? 'Host controls' : 'Set by host'}</span></div>
    <div className="lobby-setting"><UsersRound className="setting-icon" size={18} aria-hidden="true" /><div className="setting-copy"><strong>Maximum players</strong><small>Seats available at the table.</small></div><select aria-label="Maximum players" value={settings.maxPlayers} disabled={disabled} onChange={(event) => onChange({ ...settings, maxPlayers: Number(event.target.value) }, map)}>{[2, 3, 4, 5, 6, 7, 8].map((number) => <option key={number} disabled={number < playerCount} value={number}>{number}</option>)}</select></div>
    {rules.slice(0, 2).map((rule) => <Rule key={rule.key} title={rule.title} description={rule.description} icon={rule.icon} checked={Boolean(settings[rule.key])} disabled={disabled} onChange={(checked) => onChange({ ...settings, [rule.key]: checked }, map)} />)}
    <div className="lobby-setting lobby-map"><MapPinned className="setting-icon" size={18} aria-hidden="true" /><div className="setting-copy"><strong>Board map</strong><small>{map.name}</small></div>{host && <div><button className="text-button" disabled={busy} onClick={() => setLibrary(true)}>Browse maps</button><button className="text-button" disabled={busy} onClick={onEditMap}>Edit map</button>{canUseSaved && <button className="text-button" disabled={busy} onClick={() => void applyMap(savedMap)}>Use saved map</button>}</div>}</div>
    {host && library && <MapLibrary useLabel="Use in room" onClose={() => setLibrary(false)} onUse={applyMap} />}
    <div className="lobby-rules-title">Gameplay rules</div>
    {rules.slice(2).map((rule) => <Rule key={rule.key} title={rule.title} description={rule.description} icon={rule.icon} checked={Boolean(settings[rule.key])} disabled={disabled} onChange={(checked) => onChange({ ...settings, [rule.key]: checked }, map)} />)}
    <div className="lobby-setting"><WalletCards className="setting-icon" size={18} aria-hidden="true" /><div className="setting-copy"><strong>Starting cash</strong><small>Each player starts with this amount.</small></div><select aria-label="Starting cash" value={settings.startingCash} disabled={disabled} onChange={(event) => onChange({ ...settings, startingCash: Number(event.target.value) }, map)}>{cashOptions.map((amount) => <option key={amount} value={amount}>${amount}</option>)}</select></div>
    <div className="lobby-setting lobby-payout"><Flag className="setting-icon" size={18} aria-hidden="true" /><div className="setting-copy"><strong>Passing Start</strong><small>Cash collected for completing a lap.</small></div><select aria-label="Passing Start" value={settings.passStartCash ?? ''} disabled={disabled} onChange={(event) => onChange({ ...settings, passStartCash: event.target.value === '' ? undefined : Number(event.target.value) }, map)}><option value="">Map default (${map.salary.toLocaleString()})</option>{payoutOptions.map((amount) => <option key={amount} value={amount}>${amount.toLocaleString()}</option>)}</select></div>
  </section>;
}

function Rule({ title, description, icon: Icon, checked, disabled, onChange }: { title: string; description: string; icon: LucideIcon; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return <div className="lobby-setting"><Icon className="setting-icon" size={18} aria-hidden="true" /><div className="setting-copy"><strong>{title}</strong><small>{description}</small></div><button type="button" role="switch" aria-label={title} aria-checked={checked} disabled={disabled} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><span /></button></div>;
}
