import type { BoardMap, Space } from './game/types';

/** Optional per-space economics; older maps keep the classic defaults. */
export function TransportFields({ space, map, onChange }: { space: Space; map: BoardMap; onChange: (space: Space) => void }) {
  if (space.type === 'station') {
    const count = map.spaces.filter((item) => item.type === 'station').length;
    const values = Array.from({ length: count }, (_, index) => space.rents?.[index] ?? Math.min(1000000, 25 * 2 ** index));
    return <><div className="rent-heading">Station rent <span>BY STATIONS OWNED</span></div><div className="rent-grid">{values.map((rent, index) => <label key={index}>{index + 1} station{index ? 's' : ''}<input type="number" min="0" max="1000000" value={rent} onChange={(event) => { const rents = [...(space.rents ?? [])]; values.forEach((value, i) => { if (rents[i] === undefined) rents[i] = value; }); rents[index] = Number(event.target.value); onChange({ ...space, rents }); }} /></label>)}</div></>;
  }
  if (space.type === 'utility') {
    const values = space.multipliers ?? [4, 10];
    return <><div className="rent-heading">Utility rent <span>MULTIPLIER × DICE</span></div><div className="two-fields">{values.map((value, index) => <label key={index}>{index + 1} utilit{index ? 'ies' : 'y'}<input type="number" min="0" max="1000000" value={value} onChange={(event) => { const multipliers: [number, number] = [...values]; multipliers[index] = Number(event.target.value); onChange({ ...space, multipliers }); }} /></label>)}</div></>;
  }
  return null;
}
