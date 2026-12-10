import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Award,
  Banknote,
  Camera,
  CheckCircle2,
  FileText,
  FolderOpen,
  Move,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { makeWorkPaperwork } from '../../app/paperwork';
import { imageFields } from '../../app/photos';
import { returnItems } from '../../domain/consign';
import { daysLabel, dimensions, fmtDate, money } from '../../domain/format';
import { listLocations } from '../../domain/places';
import { listSales, owed, isPaid } from '../../domain/sales';
import { CATEGORIES, ITEM_STATUS_LABEL, type ItemView } from '../../domain/types';
import { daysBetween, token, uid } from '../../domain/util';
import {
  deleteWork,
  getWork,
  getItems,
  hasHistory,
  parsePalette,
  priceHistory,
  setArchived,
  setItemStatus,
  setWorkImage,
  updateWork,
  workDocuments,
  workEvents,
} from '../../domain/works';
import { useApp, useLive } from '../context';
import { href, navigate } from '../router';
import { PriceLine } from '../components/charts';
import { Confirm, Empty, Field, Modal, StatusPill, Swatches } from '../components/ui';
import { ConsignDialog } from '../dialogs/ConsignDialog';
import { PaymentDialog, SaleDialog } from '../dialogs/SaleDialogs';
import { WorkDialog } from '../dialogs/WorkDialog';

function MoveDialog({ item, close }: { item: ItemView; close: () => void }) {
  const app = useApp();
  const { data } = useLive((db) => listLocations(db));
  const own = (data ?? []).filter((l) => l.kind === 'studio' || l.kind === 'storage');
  const [status, setStatus] = useState<'available' | 'reserved' | 'gifted' | 'lost'>(
    item.status === 'reserved' || item.status === 'gifted' || item.status === 'lost'
      ? item.status
      : 'available',
  );
  const [locationId, setLocationId] = useState(item.locationId ?? '');
  const [note, setNote] = useState('');
  return (
    <Modal
      title="Move or change status"
      subtitle={item.label === 'Original' ? undefined : item.label}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              const ok = await app.attempt(
                () =>
                  setItemStatus(
                    app.db,
                    item.id,
                    status,
                    status === 'gifted' || status === 'lost' ? null : locationId || null,
                    note || undefined,
                  ),
                'Updated',
              );
              if (ok !== undefined) close();
            }}
          >
            Save
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Status" span={3}>
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {(['available', 'reserved', 'gifted', 'lost'] as const).map((s) => (
              <option key={s} value={s}>
                {ITEM_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        {(status === 'available' || status === 'reserved') && (
          <Field label="Kept at" span={3}>
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {own.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Note (optional)">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Reserved for Ana until June"
          />
        </Field>
      </div>
    </Modal>
  );
}

function EditionGrid({
  items,
  picked,
  onPick,
}: {
  items: ItemView[];
  picked: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className="stack tight">
      <div className="edition-grid">
        {items.map((i) => (
          <button
            key={i.id}
            type="button"
            className={`ed-cell ${i.status} ${picked === i.id ? 'picked' : ''}`}
            title={`${i.label} · ${ITEM_STATUS_LABEL[i.status]}${i.locationName ? ` · ${i.locationName}` : ''}`}
            onClick={() => onPick(i.id)}
          >
            {i.isAp ? `AP${i.editionNo}` : i.editionNo}
          </button>
        ))}
      </div>
      <div className="legend">
        <span>
          <i style={{ background: 'var(--sap-wash)', boxShadow: 'inset 0 0 0 1px var(--sap)' }} />{' '}
          In studio
        </span>
        <span>
          <i
            style={{ background: 'var(--indigo-wash)', boxShadow: 'inset 0 0 0 1px var(--indigo)' }}
          />{' '}
          On consignment
        </span>
        <span>
          <i style={{ background: 'var(--accent)' }} /> Sold
        </span>
        <span>
          <i
            style={{ background: 'var(--ochre-wash)', boxShadow: 'inset 0 0 0 1px var(--ochre)' }}
          />{' '}
          Reserved
        </span>
      </div>
    </div>
  );
}

export function WorkDetail({ id }: { id: string }) {
  const app = useApp();
  const { db, platform, settings } = app;
  const { data, loading } = useLive(
    async (d) => {
      const work = await getWork(d, id);
      if (!work) return null;
      const [items, prices, events, docs, sales, history] = await Promise.all([
        getItems(d, id),
        priceHistory(d, id),
        workEvents(d, id),
        workDocuments(d, id),
        listSales(d, { workId: id }),
        hasHistory(d, id),
      ]);
      return { work, items, prices, events, docs, sales, history };
    },
    [id],
  );
  const [pickedId, setPickedId] = useState<string | null>(null);

  if (loading && !data) return <div className="page" />;
  if (!data) {
    return (
      <div className="page">
        <Empty
          title="This work is no longer in your inventory"
          action={
            <a className="btn" href={href('/inventory')}>
              Back to inventory
            </a>
          }
        />
      </div>
    );
  }
  const { work, items, prices, events, docs, sales } = data;
  const isEdition = items.length > 1 || work.editionSize !== null;
  const picked =
    items.find((i) => i.id === pickedId) ??
    (isEdition ? (items.find((i) => i.status === 'available') ?? items[0]) : items[0]);
  const palette = parsePalette(work);
  const displayUrl = platform.imageUrl(work.imageDisplay ?? work.imageThumb);
  const category = CATEGORIES.find((c) => c.value === work.category)?.label ?? work.category;
  const pickedSale = picked?.saleId ? sales.find((s) => s.id === picked.saleId) : undefined;

  async function replacePhoto() {
    const [source] = await platform.pickPhotos();
    if (!source) return;
    await app.attempt(async () => {
      const img = await platform.importPhoto(source, `${uid().slice(0, 8)}${token(4)}`);
      const old = work.imageThumb?.split('/').slice(0, -1).join('/');
      await setWorkImage(db, work.id, imageFields(img));
      if (old) await platform.removePath(old).catch(() => {});
    }, 'Photo updated');
  }

  const actions = picked && (
    <div className="btn-row">
      {picked.status === 'available' && (
        <button
          className="btn primary"
          onClick={() =>
            app.openDialog((close) => <ConsignDialog workIds={[work.id]} close={close} />)
          }
        >
          <Send /> Consign
        </button>
      )}
      {(picked.status === 'available' ||
        picked.status === 'consigned' ||
        picked.status === 'reserved') && (
        <button
          className="btn"
          onClick={() => app.openDialog((close) => <SaleDialog itemId={picked.id} close={close} />)}
        >
          <Banknote /> Record sale
        </button>
      )}
      {picked.status === 'consigned' && picked.consignmentId && (
        <button
          className="btn"
          onClick={() =>
            app.openDialog((close) => (
              <Confirm
                title="Return to the studio?"
                body={`Mark ${work.title}${isEdition ? ` (${picked.label})` : ''} as back from ${picked.locationName}.`}
                confirmLabel="Mark returned"
                onConfirm={() =>
                  app.attempt(
                    () => returnItems(db, picked.consignmentId!, [picked.id]),
                    'Marked as returned',
                  )
                }
                close={close}
              />
            ))
          }
        >
          <Undo2 /> Returned
        </button>
      )}
      {(picked.status === 'available' ||
        picked.status === 'reserved' ||
        picked.status === 'gifted' ||
        picked.status === 'lost') && (
        <button
          className="btn"
          onClick={() => app.openDialog((close) => <MoveDialog item={picked} close={close} />)}
        >
          <Move /> Move
        </button>
      )}
      <button
        className="btn"
        title="Certificate of authenticity and provenance record"
        onClick={() =>
          app.attempt(async () => {
            const { certificatePath } = await makeWorkPaperwork(
              { db, platform, settings },
              picked.id,
              picked.saleId ?? undefined,
            );
            await platform.openFile(certificatePath).catch(() => {});
          }, 'Certificate and provenance record saved')
        }
      >
        <Award /> Certificate
      </button>
    </div>
  );

  return (
    <div className="page">
      <a className="back" href={href('/inventory')}>
        <ArrowLeft size={15} /> Inventory
      </a>
      <div className="work-layout">
        <div className="work-image">
          <div className="frame">
            {displayUrl ? (
              <img src={displayUrl} alt={work.title} />
            ) : (
              <button
                className="dropzone"
                style={{ width: '100%', cursor: 'pointer' }}
                onClick={replacePhoto}
              >
                <Camera />
                <span>Add a photo</span>
              </button>
            )}
          </div>
          <div className="row between">
            <Swatches colors={palette} />
            <button className="btn ghost small" onClick={replacePhoto}>
              <Camera /> {displayUrl ? 'Replace photo' : 'Add photo'}
            </button>
          </div>
          {(work.photoTakenAt || work.camera || work.sourceFile) && (
            <div className="muted" style={{ fontSize: 12 }}>
              {[
                work.sourceFile,
                work.photoTakenAt ? `taken ${fmtDate(work.photoTakenAt)}` : null,
                work.camera,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
        </div>

        <div className="stack loose">
          {work.needsReview ? (
            <div className="review-banner">
              <Sparkles size={18} />
              <div className="grow">
                Created from <b>{work.sourceFile ?? 'a photo'}</b>. Check the title, medium and
                size, then confirm.
              </div>
              <button
                className="btn small"
                onClick={() => app.openDialog((close) => <WorkDialog work={work} close={close} />)}
              >
                Edit
              </button>
              <button
                className="btn small primary"
                onClick={() => app.attempt(() => updateWork(db, work.id, { needsReview: 0 }))}
              >
                <CheckCircle2 /> Looks right
              </button>
            </div>
          ) : null}

          <div>
            <div className="eyebrow">
              {work.inventoryNo} · {category}
              {work.archived ? ' · Archived' : ''}
            </div>
            <h1 style={{ fontSize: 38, marginTop: 4 }}>{work.title}</h1>
            <p className="subtitle" style={{ fontSize: 15.5 }}>
              {[work.medium, dimensions(work), work.year].filter(Boolean).join(' · ') ||
                'Add the medium, size and year'}
            </p>
          </div>

          <div className="card pad">
            <div className="row between top">
              <div>
                <div className="stat-label">Retail price</div>
                <div className="price-big">
                  {work.price ? money(work.price, settings.currency) : '—'}
                </div>
                {prices.length > 1 && (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {prices.length} prices since {fmtDate(prices[0]!.effectiveAt)}
                  </div>
                )}
              </div>
              <div style={{ width: 230 }}>
                <PriceLine points={prices} />
              </div>
            </div>
          </div>

          <div className="card pad stack">
            {isEdition ? (
              <>
                <div className="row between">
                  <h3>
                    Edition of {work.editionSize}
                    {work.apCount ? ` + ${work.apCount} AP` : ''}
                  </h3>
                  <span className="muted" style={{ fontSize: 12.5 }}>
                    {items.filter((i) => i.status === 'sold').length} sold ·{' '}
                    {items.filter((i) => i.status === 'consigned').length} out
                  </span>
                </div>
                <EditionGrid items={items} picked={picked?.id ?? null} onPick={setPickedId} />
                {picked && (
                  <div
                    className="row between wrap"
                    style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}
                  >
                    <div>
                      <strong>{picked.label}</strong> <StatusPill status={picked.status} />
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        {picked.status === 'sold' && pickedSale
                          ? `Sold ${fmtDate(pickedSale.saleDate)}${pickedSale.locationName ? ` through ${pickedSale.locationName}` : ''}`
                          : (picked.locationName ?? '')}
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              picked && (
                <div className="row between top">
                  <div>
                    <div className="stat-label">Where it is</div>
                    <div style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
                      {picked.status === 'sold'
                        ? pickedSale?.buyerName
                          ? `With ${pickedSale.buyerName}`
                          : 'Sold'
                        : (picked.locationName ?? ITEM_STATUS_LABEL[picked.status])}
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {picked.status === 'consigned' && picked.consignmentId ? (
                        <a href={href(`/consignment/${picked.consignmentId}`)}>
                          {picked.consignmentNumber} · out{' '}
                          {daysLabel(
                            daysBetween(
                              events.filter((e) => e.kind === 'consigned').at(-1)?.date ??
                                work.createdAt,
                            ),
                          )}
                        </a>
                      ) : picked.status === 'sold' && pickedSale ? (
                        `Sold ${fmtDate(pickedSale.saleDate)} for ${money(pickedSale.salePrice, settings.currency)}`
                      ) : (
                        ITEM_STATUS_LABEL[picked.status]
                      )}
                    </div>
                  </div>
                  <StatusPill status={picked.status} />
                </div>
              )
            )}
            {actions}
            {pickedSale && !isPaid(pickedSale) && (
              <div className="callout warn">
                <Banknote />
                <div className="grow">
                  {pickedSale.locationName ?? pickedSale.buyerName ?? 'The buyer'} still owes you{' '}
                  <b>{money(owed(pickedSale), settings.currency, true)}</b>
                  {pickedSale.dueDate ? `, due ${fmtDate(pickedSale.dueDate)}` : ''}.
                </div>
                <button
                  className="btn small"
                  onClick={() =>
                    app.openDialog((close) => <PaymentDialog sale={pickedSale} close={close} />)
                  }
                >
                  Record payment
                </button>
              </div>
            )}
          </div>

          <dl className="facts">
            <div>
              <dt>Medium</dt>
              <dd>{work.medium ?? '—'}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{dimensions(work) || '—'}</dd>
            </div>
            <div>
              <dt>Year</dt>
              <dd>{work.year ?? '—'}</dd>
            </div>
            <div>
              <dt>Edition</dt>
              <dd>
                {work.editionSize
                  ? `${work.editionSize}${work.apCount ? ` + ${work.apCount} AP` : ''}`
                  : 'Unique'}
              </dd>
            </div>
            {work.description && (
              <div style={{ gridColumn: 'span 2' }}>
                <dt>Description</dt>
                <dd>{work.description}</dd>
              </div>
            )}
            {work.notes && (
              <div style={{ gridColumn: 'span 2' }}>
                <dt>Notes</dt>
                <dd style={{ whiteSpace: 'pre-wrap' }}>{work.notes}</dd>
              </div>
            )}
          </dl>

          <div className="btn-row">
            <button
              className="btn small"
              onClick={() => app.openDialog((close) => <WorkDialog work={work} close={close} />)}
            >
              <Pencil /> Edit details
            </button>
            <button
              className="btn small ghost"
              onClick={() =>
                app.attempt(
                  () => setArchived(db, work.id, !work.archived),
                  work.archived ? 'Restored' : 'Archived',
                )
              }
            >
              {work.archived ? <ArchiveRestore /> : <Archive />}{' '}
              {work.archived ? 'Unarchive' : 'Archive'}
            </button>
            {!data.history && (
              <button
                className="btn small ghost danger"
                onClick={() =>
                  app.openDialog((close) => (
                    <Confirm
                      danger
                      title={`Delete “${work.title}”?`}
                      body="This removes the record and its photos from your library. Works that were consigned or sold can only be archived."
                      confirmLabel="Delete"
                      onConfirm={async () => {
                        const dir = await app.attempt(() => deleteWork(db, work.id));
                        if (dir) await platform.removePath(dir).catch(() => {});
                        navigate('/inventory');
                      }}
                      close={close}
                    />
                  ))
                }
              >
                <Trash2 /> Delete
              </button>
            )}
          </div>

          <section className="card">
            <div className="card-head">
              <h3>History</h3>
              <span className="muted" style={{ fontSize: 12.5 }}>
                The provenance record is built from this
              </span>
            </div>
            <div className="card-body">
              <ul className="timeline">
                {[...events].reverse().map((e) => (
                  <li key={e.id}>
                    <span className="when">{fmtDate(e.date)}</span>
                    <span className={`node ${e.kind}`} />
                    <div>
                      <div className="what">{e.title}</div>
                      {(e.detail || e.locationName) && (
                        <div className="detail">
                          {[
                            e.title.includes(e.locationName ?? '\u0000') ? null : e.locationName,
                            e.detail,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {docs.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h3>Documents</h3>
              </div>
              <div className="list">
                {docs.map((d) => (
                  <div
                    key={d.id}
                    className="list-item clickable"
                    onClick={() => app.attempt(() => platform.openFile(d.path))}
                  >
                    <FileText size={18} className="muted" />
                    <div className="grow">
                      <div className="list-title">{d.title}</div>
                      <div className="list-sub truncate">{d.path}</div>
                    </div>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {fmtDate(d.createdAt)}
                    </span>
                    {platform.kind === 'desktop' && (
                      <button
                        className="btn small ghost icon"
                        aria-label="Show in folder"
                        onClick={(e) => {
                          e.stopPropagation();
                          void app.attempt(() => platform.revealInFolder(d.path));
                        }}
                      >
                        <FolderOpen />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
