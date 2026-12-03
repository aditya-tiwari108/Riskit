import { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Download, FolderOpen, MapPinned } from 'lucide-react';
import { Board } from './Board';
import { MapLibrary } from './MapLibrary';
import { CardEditor } from './CardEditor';
import { SetEditor } from './SetEditor';
import { SpaceTypeEditor } from './SpaceTypeEditor';
import { TransportFields } from './TransportFields';
import { flagOptions } from './FlagBadge';
import { downloadMap } from './client/download-map';
import { parseMap } from './game/map-schema';
import { spacesPerSide } from './game/board-geometry';
import { incomeTaxRate, type BoardMap, type Space } from './game/types';

type Props = {
  map: BoardMap;
  errors: string[];
  author: string;
  backLabel: string;
  onBack: () => void;
  onChange: (map: BoardMap) => void;
};
const sections = ['Spaces', 'Board', 'Property sets', 'Card decks'] as const;

export function MapEditor({ map, errors, author, backLabel, onBack, onChange }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [section, setSection] = useState<typeof sections[number]>('Spaces');
  const [selected, setSelected] = useState(1);
  const [previousMap, setPreviousMap] = useState<BoardMap>();
  const [library, setLibrary] = useState(false);
  const [notice, setNotice] = useState('');
  const space = map.spaces[selected];
  const side = spacesPerSide(map.spaces.length);

  function selectSpace(index: number) {
    setSelected(index);
    setSection('Spaces');
  }

  function replaceMap(next: BoardMap, message: string) {
    setPreviousMap(map);
    onChange(next);
    selectSpace(1);
    setNotice(message);
  }

  async function importMap(file?: File) {
    if (!file) return;
    if (file.size > 1024 * 1024) { setNotice('Map files must be smaller than 1 MB.'); return; }
    try {
      const next = parseMap(JSON.parse(await file.text()));
      if (!next) { setNotice('This file is not a supported Riskit map.'); return; }
      replaceMap(next, 'Map imported.');
    } catch { setNotice('Could not read this map file.'); }
  }

  function updateSpace(next: Space) {
    onChange({ ...map, spaces: map.spaces.map((item, index) => index === selected ? next : item) });
  }

  function moveSpace(direction: -1 | 1) {
    let to = selected + direction;
    if (to % side === 0) to += direction;
    if (to < 1 || to >= map.spaces.length || selected % side === 0) return;
    const spaces = [...map.spaces];
    [spaces[selected], spaces[to]] = [spaces[to], spaces[selected]];
    onChange({ ...map, spaces });
    setSelected(to);
  }

  return <main className="page editor-page">
    <button className="back" onClick={onBack}><ArrowLeft size={16} /> {backLabel}</button>
    <header className="studio-heading">
      <h1>Map editor</h1>
      <div className="editor-actions">
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(event) => {
          void importMap(event.target.files?.[0]);
          event.target.value = '';
        }} />
        <button className="outline-button" onClick={() => fileInput.current?.click()}><FolderOpen size={15} /> Import</button>
        <button className="outline-button" onClick={() => downloadMap(map)}><Download size={15} /> Export JSON</button>
        <button className="primary" onClick={() => setLibrary(true)}><MapPinned size={16} /> Browse maps</button>
      </div>
    </header>
    <div className="studio-status">
      <span className={`validation ${errors.length ? 'has-errors' : ''}`}>
        {!errors.length && <Check size={14} />} {errors.length ? `${errors.length} ${errors.length === 1 ? 'issue' : 'issues'}` : 'Ready to play'}
      </span>
      <span>Saved on this device</span>
      {previousMap && <button className="text-button" onClick={() => {
        onChange(previousMap); setPreviousMap(undefined); selectSpace(1); setNotice('Previous map restored.');
      }}>Undo replacement</button>}
      {notice && <p role="status">{notice}</p>}
    </div>
    <div className="editor-layout studio-layout">
      <div className="studio-board">
        <Board map={map} selected={section === 'Spaces' ? selected : undefined} onSelect={selectSpace} />
      </div>
      <div className="studio-inspector">
        <div className="studio-switcher" role="group" aria-label="Editor section">
          {sections.map((item) => <button key={item} aria-pressed={item === section} onClick={() => setSection(item)}>{item}</button>)}
        </div>
        {section === 'Spaces' && <section className="panel editor-panel studio-fields" aria-label="Space settings">
          <div className="studio-space-heading">
            <label>Space<select value={selected} onChange={(event) => selectSpace(Number(event.target.value))}>
              {map.spaces.map((item, index) => <option key={item.id} value={index}>{index + 1} · {item.name}</option>)}
            </select></label>
            {selected % side !== 0 && <div className="studio-reorder">
              <button className="outline-button" aria-label="Move space earlier" title="Move earlier" disabled={selected === 1} onClick={() => moveSpace(-1)}><ArrowUp size={16} /></button>
              <button className="outline-button" aria-label="Move space later" title="Move later" disabled={selected === map.spaces.length - 1} onClick={() => moveSpace(1)}><ArrowDown size={16} /></button>
            </div>}
          </div>
          <label>Space name<input value={space.name} maxLength={100} onChange={(event) => updateSpace({ ...space, name: event.target.value })} /></label>
          <SpaceTypeEditor space={space} map={map} onChange={updateSpace} />
          <label>Country flag<select value={space.flag ?? ''} onChange={(event) => updateSpace({ ...space, flag: event.target.value || undefined })}>
            <option value="">No flag</option>
            {flagOptions.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select></label>
          <div className="studio-tile-color">
            <label className="tile-color-toggle"><input type="checkbox" checked={Boolean(space.tileColor)} onChange={(event) => updateSpace({ ...space, tileColor: event.target.checked ? '#765f82' : undefined })} /> Custom tile color</label>
            {space.tileColor && <input className="color-input" type="color" aria-label="Tile color" value={space.tileColor} onChange={(event) => updateSpace({ ...space, tileColor: event.target.value })} />}
          </div>
          {'price' in space && <label>Purchase price<input type="number" min="0" value={space.price} onChange={(event) => updateSpace({ ...space, price: Number(event.target.value) })} /></label>}
          <TransportFields space={space} map={map} onChange={updateSpace} />
          {space.type === 'property' && <PropertyFields space={space} map={map} onChange={onChange} updateSpace={updateSpace} />}
          {space.type === 'tax' && <label>Tax type<select value={space.cashRate ? 'cash' : 'fixed'} onChange={(event) => updateSpace(event.target.value === 'cash'
            ? { ...space, amount: undefined, cashRate: [...incomeTaxRate] }
            : { ...space, cashRate: undefined, amount: 100 })}><option value="fixed">Fixed amount</option><option value="cash">Percentage of cash</option></select></label>}
          {space.type === 'tax' && space.cashRate && <div className="field-pair">
            <label>Minimum rate (%)<input type="number" min="0" max="100" value={space.cashRate[0]} onChange={(event) => updateSpace({ ...space, cashRate: [Number(event.target.value), space.cashRate![1]] })} /></label>
            <label>Maximum rate (%)<input type="number" min="0" max="100" value={space.cashRate[1]} onChange={(event) => updateSpace({ ...space, cashRate: [space.cashRate![0], Number(event.target.value)] })} /></label>
          </div>}
          {(space.type === 'rebate' || (space.type === 'tax' && !space.cashRate)) && <label>{space.type === 'tax' ? 'Tax amount' : 'Rebate amount'}<input type="number" min="0" value={space.amount} onChange={(event) => updateSpace({ ...space, amount: Number(event.target.value) })} /></label>}
        </section>}
        {section === 'Board' && <section className="panel editor-panel studio-fields" aria-label="Board settings">
          <label>Map name<input value={map.name} maxLength={100} onChange={(event) => onChange({ ...map, name: event.target.value })} /></label>
          <label>Map description<textarea value={map.description} maxLength={1000} onChange={(event) => onChange({ ...map, description: event.target.value })} /></label>
          <label>Salary for passing Start<input type="number" min="0" value={map.salary} onChange={(event) => onChange({ ...map, salary: Number(event.target.value) })} /></label>
          <label>Starting cash<input type="number" min="0" value={map.startCash} onChange={(event) => onChange({ ...map, startCash: Number(event.target.value) })} /></label>
          <label className="tile-color-toggle"><input type="checkbox" checked={Boolean(map.theme.showPropertySets)} onChange={(event) => onChange({ ...map, theme: { ...map.theme, showPropertySets: event.target.checked || undefined } })} /> Show set details on property cards</label>
          <label>Board color<input className="color-input" type="color" value={map.theme.board} onChange={(event) => onChange({ ...map, theme: { ...map.theme, board: event.target.value } })} /></label>
        </section>}
        {section === 'Property sets' && <SetEditor map={map} onChange={onChange} />}
        {section === 'Card decks' && <CardEditor map={map} onChange={onChange} />}
        {errors.length > 0 && <details className="errors" open><summary>Fix before playing</summary><ul>{errors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul></details>}
      </div>
    </div>
    {library && <MapLibrary useLabel="Open in editor" onUse={(next) => replaceMap(next, `${next.name} loaded.`)}
      onClose={() => setLibrary(false)} draft={{ map, author, valid: errors.length === 0 }} />}
  </main>;
}

function PropertyFields({ space, map, updateSpace, onChange }: {
  space: Extract<Space, { type: 'property' }>; map: BoardMap; updateSpace: (space: Space) => void; onChange: (map: BoardMap) => void;
}) {
  const set = map.sets.find((item) => item.id === space.setId);
  return <>
    <label>Property set<select value={space.setId} onChange={(event) => updateSpace({ ...space, setId: event.target.value })}>
      {map.sets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    {set && <div className="two-fields">
      <label>Set color<input className="color-input" type="color" value={set.color} onChange={(event) => onChange({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, color: event.target.value } : item) })} /></label>
      <label>House cost<input type="number" min="0" value={set.houseCost} onChange={(event) => onChange({ ...map, sets: map.sets.map((item) => item.id === set.id ? { ...item, houseCost: Number(event.target.value) } : item) })} /></label>
    </div>}
    <h3 className="rent-heading">Rent schedule</h3>
    <div className="rent-grid">{space.rent.map((rent, index) => <label key={index}>
      {index === 0 ? 'Base' : index === 5 ? 'Hotel' : `${index} house${index === 1 ? '' : 's'}`}
      <input type="number" min="0" value={rent} onChange={(event) => {
        const next = [...space.rent] as typeof space.rent;
        next[index] = Number(event.target.value);
        updateSpace({ ...space, rent: next });
      }} />
    </label>)}</div>
  </>;
}
