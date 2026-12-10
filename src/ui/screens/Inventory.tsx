import { Camera, Check, ImagePlus, Plus, Search, Send, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { dimensions, money } from '../../domain/format';
import { CATEGORIES, type WorkSummary } from '../../domain/types';
import { plural } from '../../domain/util';
import { listWorks, parsePalette } from '../../domain/works';
import { useApp, useLive } from '../context';
import { href, navigate, type Route } from '../router';
import { Empty, PageHead, Segmented, StatusPill } from '../components/ui';
import { ConsignDialog } from '../dialogs/ConsignDialog';
import { WorkDialog } from '../dialogs/WorkDialog';

type Filter = 'all' | 'available' | 'consigned' | 'sold' | 'review' | 'archived';

function matches(w: WorkSummary, filter: Filter): boolean {
  switch (filter) {
    case 'available':
      return w.availableCount > 0;
    case 'consigned':
      return w.consignedCount > 0;
    case 'sold':
      return w.soldCount > 0;
    case 'review':
      return Boolean(w.needsReview);
    default:
      return true;
  }
}

export function ArtCard(props: { work: WorkSummary; selected?: boolean; onToggle?: () => void }) {
  const { platform, settings } = useApp();
  const w = props.work;
  const url = platform.imageUrl(w.imageThumb);
  const palette = parsePalette(w);
  const isEdition = w.itemCount > 1;
  const sub = [w.medium, w.year].filter(Boolean).join(', ') || dimensions(w);
  return (
    <div
      className={`art-card ${props.selected ? 'selected' : ''}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) {
          props.onToggle?.();
          return;
        }
        navigate(`/work/${w.id}`);
      }}
      role="link"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && navigate(`/work/${w.id}`)}
    >
      <div
        className="art-frame"
        style={
          !url && palette.length
            ? { background: `linear-gradient(160deg, ${palette.join(', ')})` }
            : undefined
        }
      >
        {url && <img src={url} alt={w.title} loading="lazy" draggable={false} />}
        {props.onToggle && (
          <button
            type="button"
            className="art-check"
            aria-label={props.selected ? 'Deselect' : 'Select'}
            onClick={(e) => {
              e.stopPropagation();
              props.onToggle?.();
            }}
          >
            {props.selected && <Check />}
          </button>
        )}
        {w.needsReview ? (
          <span className="flag pill warn">
            <Sparkles /> New
          </span>
        ) : null}
        <span className="status">
          {isEdition ? (
            <span className="pill" style={{ background: 'var(--surface)' }}>
              Edition of {w.editionSize}
            </span>
          ) : (
            <StatusPill
              status={w.status}
              label={w.status === 'consigned' && w.locationName ? w.locationName : undefined}
            />
          )}
        </span>
      </div>
      <div className="art-meta">
        <div className="row between top" style={{ gap: 8 }}>
          <span className="art-title truncate">{w.title}</span>
          <span className="art-price">{w.price ? money(w.price, settings.currency) : ''}</span>
        </div>
        <span className="art-sub truncate">{sub || w.inventoryNo}</span>
        {isEdition && (
          <>
            <div
              className="ed-bar"
              title={`${w.soldCount} sold · ${w.consignedCount} out · ${w.availableCount} in studio`}
            >
              <i
                style={{
                  width: `${(w.soldCount / w.itemCount) * 100}%`,
                  background: 'var(--accent)',
                }}
              />
              <i
                style={{
                  width: `${(w.consignedCount / w.itemCount) * 100}%`,
                  background: 'var(--indigo)',
                }}
              />
            </div>
            <span className="art-sub" style={{ fontSize: 11.5 }}>
              {w.soldCount} sold · {w.consignedCount} out · {w.availableCount} in studio
            </span>
          </>
        )}
      </div>
    </div>
  );
}

export function Inventory({ route, onAddPhotos }: { route: Route; onAddPhotos: () => void }) {
  const app = useApp();
  const filter = (route.query.get('filter') as Filter) || 'all';
  const [query, setQuery] = useState(route.query.get('q') ?? '');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<'newest' | 'title' | 'price' | 'year'>('newest');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { data } = useLive(
    async (db) => ({
      works: await listWorks(db, { archived: filter === 'archived' }),
    }),
    [filter === 'archived'],
  );

  const all = useMemo(() => data?.works ?? [], [data]);
  const counts = useMemo(
    () => ({
      all: all.length,
      available: all.filter((w) => matches(w, 'available')).length,
      consigned: all.filter((w) => matches(w, 'consigned')).length,
      sold: all.filter((w) => matches(w, 'sold')).length,
      review: all.filter((w) => matches(w, 'review')).length,
    }),
    [all],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = all
      .filter((w) => matches(w, filter))
      .filter((w) => !category || w.category === category)
      .filter(
        (w) =>
          !q ||
          [w.title, w.medium, w.inventoryNo, w.locationName, w.year, w.description]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(q),
      );
    const sorted = [...list];
    if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'price') sorted.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
    if (sort === 'year') sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    return sorted;
  }, [all, filter, category, query, sort]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setFilter = (f: Filter) =>
    navigate(f === 'all' ? '/inventory' : `/inventory?filter=${f}`, { replace: true });
  const selectedWorks = shown.filter((w) => selected.has(w.id));
  const consignable = selectedWorks.filter((w) => w.availableCount > 0);

  return (
    <div className={`page ${selected.size ? 'selecting' : ''}`}>
      <PageHead
        title="Inventory"
        subtitle={`${plural(counts.all, 'work')}${filter === 'archived' ? ' archived' : ''}. Select works to consign them together.`}
        actions={
          <>
            <button
              className="btn"
              onClick={() => app.openDialog((close) => <WorkDialog close={close} />)}
            >
              <Plus /> Add by hand
            </button>
            <button className="btn primary" onClick={onAddPhotos}>
              <Camera /> Add from photos
            </button>
          </>
        }
      />
      <div className="toolbar">
        <div className="search">
          <Search />
          <input
            className="input"
            placeholder="Search titles, mediums, numbers…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Segmented
          value={filter}
          onChange={setFilter}
          label="Filter"
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'available', label: 'In studio', count: counts.available },
            { value: 'consigned', label: 'Out', count: counts.consigned },
            { value: 'sold', label: 'Sold', count: counts.sold },
            ...(counts.review
              ? [{ value: 'review' as Filter, label: 'New', count: counts.review }]
              : []),
          ]}
        />
        <select
          className="select-inline"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Category"
        >
          <option value="">All kinds</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          className="select-inline"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          aria-label="Sort"
        >
          <option value="newest">Newest first</option>
          <option value="year">By year</option>
          <option value="title">By title</option>
          <option value="price">By price</option>
        </select>
        <a
          className="btn ghost small"
          href={href(filter === 'archived' ? '/inventory' : '/inventory?filter=archived')}
        >
          {filter === 'archived' ? 'Back to current' : 'Archived'}
        </a>
      </div>

      {data && all.length === 0 && filter !== 'archived' ? (
        <button
          type="button"
          className="dropzone"
          style={{ width: '100%', cursor: 'pointer', font: 'inherit' }}
          onClick={onAddPhotos}
        >
          <ImagePlus />
          <h2>Drop photos of your work here</h2>
          <p className="muted" style={{ margin: 0, maxWidth: '52ch' }}>
            Each photo becomes a record. Name files like{' '}
            <span className="kbd">Blue Heron - oil on canvas - 24x36 - 2024.jpg</span> and Easelkeep
            fills in the title, medium, size and year for you.
          </p>
          <span className="btn primary" style={{ marginTop: 8 }}>
            <Camera /> Choose photos
          </span>
        </button>
      ) : shown.length === 0 ? (
        <div className="card">
          <Empty icon={<Search />} title="No works match">
            Try a different search or filter.
          </Empty>
        </div>
      ) : (
        <div className="art-grid">
          {shown.map((w) => (
            <ArtCard
              key={w.id}
              work={w}
              selected={selected.has(w.id)}
              onToggle={() => toggle(w.id)}
            />
          ))}
        </div>
      )}

      {selected.size > 0 && (
        <div className="selection-bar" role="toolbar" aria-label="Selection">
          <span style={{ fontWeight: 600 }}>{plural(selected.size, 'work')} selected</span>
          <button
            className="btn ghost small"
            onClick={() => setSelected(new Set(shown.map((w) => w.id)))}
          >
            Select all
          </button>
          <button
            className="btn ghost small icon"
            aria-label="Clear selection"
            onClick={() => setSelected(new Set())}
          >
            <X />
          </button>
          <button
            className="btn primary"
            disabled={consignable.length === 0}
            title={consignable.length === 0 ? 'None of these are in the studio' : undefined}
            onClick={() =>
              app.openDialog((close) => (
                <ConsignDialog
                  workIds={consignable.map((w) => w.id)}
                  close={() => {
                    close();
                    setSelected(new Set());
                  }}
                />
              ))
            }
          >
            <Send /> Consign {consignable.length !== selected.size ? `${consignable.length} ` : ''}
          </button>
        </div>
      )}
    </div>
  );
}
