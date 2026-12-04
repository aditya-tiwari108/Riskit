import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Board } from './Board';
import { downloadMap } from './client/download-map';
import { onlineConfigured, roomRequest } from './client/online';
import { featuredCommunityMaps, mapPresets } from './game/map-presets';
import type { CommunityMap } from './game/community-map';
import type { BoardMap } from './game/types';

type Page = { items: CommunityMap[]; next: number | null };
type Props = {
  useLabel: string;
  onUse: (map: BoardMap) => void | Promise<boolean>;
  onClose: () => void;
  draft?: { map: BoardMap; author: string; valid: boolean };
};

export function MapLibrary({ useLabel, onUse, onClose, draft }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<'presets' | 'community'>('presets');
  const [presetsId, setPresetsId] = useState(mapPresets[0].id);
  const [page, setPage] = useState<Page>();
  const [featuredId, setFeaturedId] = useState<string>(featuredCommunityMaps[0].id);
  const [community, setCommunity] = useState<{ entry: CommunityMap; map: BoardMap }>();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const preset = mapPresets.find((item) => item.id === presetsId)!;
  const featured = featuredCommunityMaps.find((item) => item.id === featuredId)!;
  const selected = section === 'presets' ? preset.map : community?.map ?? featured.map;
  const selectedId = section === 'presets' ? preset.id : community?.entry.id ?? featured.id;

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function loadPage(offset = 0) {
    const next = await roomRequest<Page>({ type: 'list-maps', offset });
    setPage((current) => offset && current ? { ...next, items: [...current.items, ...next.items] } : next);
  }

  async function run(action: () => Promise<void>) {
    setWorking(true);
    setMessage('');
    setFailure('');
    try { await action(); }
    catch (error) { setFailure(error instanceof Error ? error.message : 'Something went wrong. Try again.'); }
    finally { setWorking(false); }
  }

  const switchSection = (next: typeof section) => {
    setSection(next);
    setMessage('');
    setFailure('');
    if (next === 'community' && !page && onlineConfigured) void run(loadPage);
  };

  return <dialog className="map-library panel" ref={dialog} aria-labelledby="map-library-title" onClose={onClose}>
    <header className="map-library-heading">
      <h2 id="map-library-title">Map library</h2>
      <button className="room-icon-button" onClick={() => dialog.current?.close()} aria-label="Close map library"><X size={19} /></button>
    </header>
    <div className="studio-switcher" role="group" aria-label="Map collection">
      <button type="button" aria-pressed={section === 'presets'} disabled={working} onClick={() => switchSection('presets')}>Presets</button>
      <button type="button" aria-pressed={section === 'community'} disabled={working} onClick={() => switchSection('community')}>Community maps</button>
    </div>
    <div className="map-library-layout">
      <div className="map-library-list">
        {section === 'presets' ? mapPresets.map(({ id, map }) => <button type="button" key={id}
          disabled={working} aria-pressed={id === selectedId} onClick={() => setPresetsId(id)}>{map.name}</button>) : <>
          {featuredCommunityMaps.map(({ id, map }) => <button type="button" key={id}
            aria-pressed={id === selectedId} disabled={working} onClick={() => { setFeaturedId(id); setCommunity(undefined); }}>
            <strong>{map.name}</strong><small>By Aditya</small>
          </button>)}
          {page?.items.map((entry) => <button type="button" key={entry.id} disabled={working} aria-pressed={entry.id === selectedId}
            onClick={() => void run(async () => {
              const map = await roomRequest<BoardMap>({ type: 'get-map', id: entry.id });
              setCommunity({ entry, map });
            })}><strong>{entry.name}</strong><small>By {entry.author}</small></button>)}
          {page?.next != null && <button type="button" disabled={working} onClick={() => void run(() => loadPage(page.next!))}>More maps</button>}
          {working && !page && <p role="status">Loading maps…</p>}
          {page && !page.items.length && <p>No player-published maps yet.</p>}
          {!page && failure && <button type="button" onClick={() => void run(loadPage)}>Retry</button>}
          {!onlineConfigured && <p>Community maps require an online connection.</p>}
        </>}
      </div>
      <section className="map-library-preview" aria-label="Selected map">
        <div><h3>{selected.name}</h3><p>{selected.description}{section === 'presets' && preset.id !== 'grand-tour' ? ' The places change each match.' : ''}</p></div>
        <Board map={selected} />
        <div className="map-library-actions">
          <button className="primary" disabled={working} onClick={() => void run(async () => {
            if (await onUse(structuredClone(selected)) === false) throw new Error('Could not apply the map. Check the room status and try again.');
            dialog.current?.close();
          })}>{useLabel}</button>
          <button className="outline-button" disabled={working} onClick={() => downloadMap(selected)}><Download size={15} /> JSON</button>
          {section === 'community' && community?.entry.mine && <button className="text-button" disabled={working} onClick={() => void run(async () => {
            if (!window.confirm(`Remove “${community.entry.name}” from the community library?`)) return;
            await roomRequest({ type: 'unpublish-map', id: community.entry.id });
            setCommunity(undefined);
            await loadPage();
            setMessage('Map unpublished.');
          })}>Unpublish</button>}
        </div>
      </section>
    </div>
    {section === 'community' && draft && <footer className="map-library-publish">
      <span>{draft.valid ? <>Make <strong>{draft.map.name}</strong> available to other players.</> : 'Resolve the errors in your draft before publishing.'}</span>
      <button className="outline-button" type="button" disabled={working || !draft.valid || !onlineConfigured} onClick={() => void run(async () => {
        await roomRequest({ type: 'publish-map', author: draft.author, map: draft.map });
        setCommunity(undefined);
        await loadPage();
        setMessage('Map published.');
      })}>Publish draft</button>
    </footer>}
    {failure && <p className="map-library-status" role="alert">{failure}</p>}
    {message && <p className="map-library-status" role="status">{message}</p>}
  </dialog>;
}
