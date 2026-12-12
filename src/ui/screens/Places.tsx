import { ArrowLeft, Clock, Landmark, Mail, Pencil, Phone, Plus, Scale } from 'lucide-react';
import { PLACE_ICON } from '../place-icons';
import { listConsignments } from '../../domain/consign';
import { daysLabel, fmtDate, money, percent } from '../../domain/format';
import {
  getLocation,
  isVenue,
  listLocations,
  placeAddress,
  setLocationArchived,
} from '../../domain/places';
import { listSales, owed } from '../../domain/sales';
import { LOCATION_KINDS } from '../../domain/types';
import { daysBetween, plural } from '../../domain/util';
import { listWorks } from '../../domain/works';
import { lawFor, lawSummary, stateName, verificationNote } from '../../law/states';
import { useApp, useLive } from '../context';
import { href, navigate } from '../router';
import { Empty, PageHead, StatusPill } from '../components/ui';
import { PlaceDialog } from '../dialogs/PlaceDialog';
import { ArtCard } from './Inventory';

export function Places() {
  const app = useApp();
  const cur = app.settings.currency;
  const { data } = useLive((db) => listLocations(db));
  const venues = (data ?? []).filter((p) => isVenue(p.kind));
  const own = (data ?? []).filter((p) => !isVenue(p.kind));

  const card = (p: NonNullable<typeof data>[number]) => {
    const Icon = PLACE_ICON[p.kind];
    const venue = isVenue(p.kind);
    const days = p.oldestOut ? daysBetween(p.oldestOut) : null;
    return (
      <a key={p.id} className="card place-card" href={href(`/place/${p.id}`)}>
        <div className="row top">
          <span className="place-icon">
            <Icon />
          </span>
          <div className="grow">
            <div className="name">{p.name}</div>
            <div className="where">
              {LOCATION_KINDS.find((k) => k.value === p.kind)?.label}
              {p.city || p.region ? ` · ${[p.city, p.region].filter(Boolean).join(', ')}` : ''}
            </div>
          </div>
        </div>
        <div className="kv">
          <span>
            <b>{venue ? p.consignedCount : p.itemCount}</b> {venue ? 'out now' : 'pieces'}
          </span>
          {venue && (
            <>
              <span>
                <b>{p.soldCount}</b> sold
              </span>
              <span>
                <b>{percent(p.commissionPct)}</b> commission
              </span>
            </>
          )}
        </div>
        {(days !== null || p.owed > 0) && (
          <div
            className="row between"
            style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}
          >
            {days !== null ? (
              <span className={`days ${days >= 120 ? 'long' : ''}`}>
                <Clock /> oldest out {daysLabel(days)}
              </span>
            ) : (
              <span />
            )}
            {p.owed > 0 && <span className="pill sold">{money(p.owed, cur)} owed</span>}
          </div>
        )}
      </a>
    );
  };

  return (
    <div className="page">
      <PageHead
        title="Places"
        subtitle="Where your work lives: galleries, shops and shows, and your own studio and storage."
        actions={
          <button
            className="btn primary"
            onClick={() =>
              app.openDialog((close) => (
                <PlaceDialog close={close} onSaved={(id) => navigate(`/place/${id}`)} />
              ))
            }
          >
            <Plus /> Add place
          </button>
        }
      />
      <section>
        <div className="section-head">
          <h2>Galleries, shops & shows</h2>
          <span className="muted">{plural(venues.length, 'place')}</span>
        </div>
        {venues.length === 0 ? (
          <div className="card">
            <Empty icon={<Landmark />} title="No galleries yet">
              Add the galleries, shops and juried shows you work with. Their state decides which
              consignment law your agreements cite.
            </Empty>
          </div>
        ) : (
          <div className="place-grid wide">{venues.map(card)}</div>
        )}
      </section>
      <section className="section">
        <div className="section-head">
          <h2>Your spaces</h2>
        </div>
        <div className="place-grid wide">{own.map(card)}</div>
      </section>
    </div>
  );
}

export function PlaceDetail({ id }: { id: string }) {
  const app = useApp();
  const cur = app.settings.currency;
  const { data } = useLive(
    async (db) => {
      const place = await getLocation(db, id);
      if (!place) return null;
      const [works, consignments, sales] = await Promise.all([
        listWorks(db),
        listConsignments(db, id),
        listSales(db, { locationId: id }),
      ]);
      const here = works.filter(
        (w) => w.locationId === id || (w.itemCount > 1 && w.consignedCount > 0),
      );
      // For editions, confirm an impression is really here.
      const editionIds = here.filter((w) => w.itemCount > 1).map((w) => w.id);
      const editionHere = new Set(
        editionIds.length
          ? (
              await db.all<{ workId: string }>(
                `SELECT DISTINCT work_id FROM items WHERE location_id = ? AND work_id IN (${editionIds.map(() => '?').join(',')})`,
                [id, ...editionIds],
              )
            ).map((r) => r.workId)
          : [],
      );
      return {
        place,
        works: here.filter((w) => (w.itemCount <= 1 ? w.status !== 'sold' : editionHere.has(w.id))),
        consignments,
        sales,
      };
    },
    [id],
  );

  if (data === undefined) return <div className="page" />;
  if (data === null)
    return (
      <div className="page">
        <Empty title="This place no longer exists" />
      </div>
    );
  const { place, works, consignments, sales } = data;
  const law = lawFor(place.region);
  const venue = isVenue(place.kind);
  const unpaid = sales.filter((s) => owed(s) > 0);

  return (
    <div className="page">
      <a className="back" href={href('/places')}>
        <ArrowLeft size={15} /> Places
      </a>
      <PageHead
        eyebrow={LOCATION_KINDS.find((k) => k.value === place.kind)?.label}
        title={place.name}
        subtitle={placeAddress(place) || undefined}
        actions={
          <>
            <button
              className="btn"
              onClick={() => app.openDialog((close) => <PlaceDialog place={place} close={close} />)}
            >
              <Pencil /> Edit
            </button>
            {!place.isHome && (
              <button
                className="btn ghost"
                onClick={() =>
                  app.attempt(
                    async () => {
                      await setLocationArchived(app.db, place.id, !place.archived);
                      if (!place.archived) navigate('/places');
                    },
                    place.archived ? 'Restored' : 'Archived',
                  )
                }
              >
                {place.archived ? 'Unarchive' : 'Archive'}
              </button>
            )}
          </>
        }
      />
      <div className="grid-2">
        <div className="stack loose">
          <section>
            <div className="section-head">
              <h2>{venue ? 'There now' : 'Kept here'}</h2>
              <span className="muted">{plural(works.length, 'work')}</span>
            </div>
            {works.length === 0 ? (
              <div className="card">
                <Empty title="Nothing here right now" />
              </div>
            ) : (
              <div
                className="art-grid"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))' }}
              >
                {works.map((w) => (
                  <ArtCard key={w.id} work={w} />
                ))}
              </div>
            )}
          </section>
          {venue && (
            <section>
              <div className="section-head">
                <h2>Consignments</h2>
              </div>
              <div className="card">
                {consignments.length === 0 ? (
                  <Empty title="No consignments yet" />
                ) : (
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Number</th>
                        <th>Delivered</th>
                        <th className="right">Works</th>
                        <th className="right">Retail</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consignments.map((c) => (
                        <tr
                          key={c.id}
                          className="clickable"
                          onClick={() => navigate(`/consignment/${c.id}`)}
                        >
                          <td className="num" style={{ fontWeight: 600 }}>
                            {c.number}
                          </td>
                          <td>{fmtDate(c.dateOut)}</td>
                          <td className="right num">
                            {c.outCount}/{c.lineCount}
                          </td>
                          <td className="right num">{money(c.retailValue, cur)}</td>
                          <td>
                            <span className={`pill ${c.status === 'open' ? 'consigned' : ''}`}>
                              {c.status === 'open' ? 'Open' : 'Closed'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          )}
        </div>
        <div className="stack loose">
          {venue && (
            <div className="card pad stack">
              <h3>Contact</h3>
              {place.contactName && <div style={{ fontWeight: 600 }}>{place.contactName}</div>}
              {place.email && (
                <a className="row" style={{ gap: 8 }} href={`mailto:${place.email}`}>
                  <Mail size={15} className="muted" /> {place.email}
                </a>
              )}
              {place.phone && (
                <div className="row" style={{ gap: 8 }}>
                  <Phone size={15} className="muted" /> {place.phone}
                </div>
              )}
              <div className="kv" style={{ marginTop: 6 }}>
                <span>
                  <b>{percent(place.commissionPct)}</b> commission
                </span>
                <span>
                  <b>{place.paymentDays ?? '—'} days</b> to pay
                </span>
              </div>
            </div>
          )}
          {venue && (
            <div className={`callout ${law ? 'law' : 'warn'}`}>
              <Scale />
              <div>
                {law ? (
                  <>
                    <b>{law.name} law.</b> {lawSummary(law)} {law.notes}{' '}
                    <span className="muted">({law.citation})</span>
                    <span
                      className="muted"
                      style={{ display: 'block', marginTop: 4, fontSize: 12 }}
                    >
                      {verificationNote(law)}
                    </span>
                  </>
                ) : (
                  <>
                    <b>{place.region ? stateName(place.region) : 'No state set'}.</b>{' '}
                    {place.region
                      ? 'No artist-consignment statute was found. Easelkeep’s agreement records that this is a true consignment.'
                      : 'Set the state so agreements cite the right law.'}
                  </>
                )}
              </div>
            </div>
          )}
          {venue && (
            <div className="card">
              <div className="card-head">
                <h3>Sales here</h3>
                {unpaid.length > 0 && (
                  <span className="pill sold">
                    {money(
                      unpaid.reduce((s, x) => s + owed(x), 0),
                      cur,
                    )}{' '}
                    owed
                  </span>
                )}
              </div>
              {sales.length === 0 ? (
                <Empty title="No sales yet" />
              ) : (
                <div className="list">
                  {sales.slice(0, 8).map((s) => (
                    <a key={s.id} className="list-item" href={href(`/work/${s.workId}`)}>
                      <div className="grow">
                        <div className="list-title truncate">{s.title}</div>
                        <div className="list-sub">{fmtDate(s.saleDate)}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div className="num" style={{ fontWeight: 600 }}>
                          {money(s.salePrice, cur)}
                        </div>
                        {owed(s) > 0 ? (
                          <StatusPill status="sold" label="Unpaid" />
                        ) : (
                          <span className="pill good">Paid</span>
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
          {place.notes && (
            <div className="card pad">
              <h3>Notes</h3>
              <p style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{place.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
