import { CheckCircle2, FileText, Landmark, MapPin, Plus, Scale, Store, Ticket } from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeConsignmentPaperwork } from '../../app/paperwork';
import { consign, defaultTermEnd, pickItems } from '../../domain/consign';
import { money } from '../../domain/format';
import { isVenue, listLocations, saveLocation } from '../../domain/places';
import { getWorkSummary } from '../../domain/works';
import { plural, today } from '../../domain/util';
import { lawFor, lawSummary, STATE_NAMES, stateName, verificationNote } from '../../law/states';
import { useApp, useLive } from '../context';
import { navigate } from '../router';
import { Field, Modal, NumberInput, Thumb } from '../components/ui';

const KIND_ICON = {
  gallery: Landmark,
  shop: Store,
  show: Ticket,
  other: MapPin,
  studio: MapPin,
  storage: MapPin,
};

/**
 * Consign in two taps: choose the place, press “Consign & print”. Terms come
 * from the place (or your defaults) and the paperwork prints itself.
 */
export function ConsignDialog({ workIds, close }: { workIds: string[]; close: () => void }) {
  const app = useApp();
  const { db, settings } = app;
  const data = useLive(
    async (d) => {
      const [places, picked] = await Promise.all([listLocations(d), pickItems(d, workIds)]);
      const works = await Promise.all(workIds.map((id) => getWorkSummary(d, id)));
      return {
        places: places.filter((p) => isVenue(p.kind)),
        picked,
        works: works.filter((w) => w !== undefined),
      };
    },
    [workIds.join(',')],
  );

  const [placeId, setPlaceId] = useState<string | null>(null);
  const [commission, setCommission] = useState<number | null>(null);
  const [paymentDays, setPaymentDays] = useState<number | null>(null);
  const [dateOut, setDateOut] = useState(today());
  const [termEnd, setTermEnd] = useState<string>(
    defaultTermEnd(today(), settings.defaultTermDays) ?? '',
  );
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    id: string;
    agreementPath: string;
    receiptPath: string;
    count: number;
    place: string;
  } | null>(null);
  const [adding, setAdding] = useState(false);
  const [newPlace, setNewPlace] = useState({ name: '', region: settings.region, email: '' });

  const place = data.data?.places.find((p) => p.id === placeId);
  const choose = (id: string) => {
    const p = data.data?.places.find((x) => x.id === id);
    setPlaceId(id);
    setCommission(p?.commissionPct ?? settings.defaultCommission);
    setPaymentDays(p?.paymentDays ?? settings.defaultPaymentDays);
  };
  const law = lawFor(place?.region);
  const available = useMemo(() => {
    const ids = new Set<string>();
    const picked = data.data?.picked;
    if (!picked) return [];
    return (data.data?.works ?? []).filter(
      (w) => !picked.unavailable.includes(w.id) && !ids.has(w.id) && ids.add(w.id),
    );
  }, [data.data]);
  const retail = available.reduce((s, w) => s + (w.price ?? 0), 0);

  async function submit() {
    if (!placeId || !data.data) return;
    setBusy(true);
    const result = await app.attempt(async () => {
      const id = await consign(db, {
        locationId: placeId,
        itemIds: data.data!.picked.itemIds,
        dateOut,
        termEnd: termEnd || null,
        commissionPct: commission ?? settings.defaultCommission,
        paymentDays: paymentDays ?? settings.defaultPaymentDays,
        notes: notes.trim() || null,
      });
      const count = data.data!.picked.itemIds.length;
      const paths = await makeConsignmentPaperwork({ db, platform: app.platform, settings }, id);
      return { id, ...paths, count, place: place?.name ?? 'the gallery' };
    });
    setBusy(false);
    if (result) setDone(result);
  }

  async function addPlace() {
    const id = await app.attempt(() =>
      saveLocation(db, {
        name: newPlace.name,
        kind: 'gallery',
        region: newPlace.region,
        email: newPlace.email,
        commissionPct: settings.defaultCommission,
        paymentDays: settings.defaultPaymentDays,
      }),
    );
    if (id) {
      setAdding(false);
      setNewPlace({ name: '', region: settings.region, email: '' });
      setPlaceId(id);
      setCommission(settings.defaultCommission);
      setPaymentDays(settings.defaultPaymentDays);
    }
  }

  if (done) {
    return (
      <Modal
        title="Consigned"
        subtitle={`${plural(done.count, 'work')} ${done.count === 1 ? 'is' : 'are'} on the way to ${done.place}.`}
        onClose={close}
        footer={
          <>
            <button
              className="btn"
              onClick={() => {
                close();
                navigate(`/consignment/${done.id}`);
              }}
            >
              View consignment
            </button>
            <button className="btn primary" onClick={close}>
              Done
            </button>
          </>
        }
      >
        <div className="stack">
          <div className="callout">
            <CheckCircle2 style={{ color: 'var(--sap)' }} />
            <div>
              The agreement and the receipt are saved in your library. Print both, sign the
              agreement together, and have {place?.contactName ?? 'the gallery'} sign the receipt
              when they take the work.
            </div>
          </div>
          <div className="btn-row">
            <button
              className="btn"
              onClick={() => app.attempt(() => app.platform.openFile(done.agreementPath))}
            >
              <FileText /> Open agreement
            </button>
            <button
              className="btn"
              onClick={() => app.attempt(() => app.platform.openFile(done.receiptPath))}
            >
              <FileText /> Open receipt
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      wide
      title={`Consign ${plural(available.length, 'work')}`}
      subtitle={available.length ? `${money(retail, settings.currency)} at retail` : undefined}
      onClose={close}
      footer={
        <>
          <span className="left muted" style={{ fontSize: 12.5 }}>
            Prints an agreement{law ? ` citing ${law.name} law` : ''} and a receipt for the gallery
            to sign.
          </span>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!placeId || busy || available.length === 0}
            onClick={submit}
          >
            <FileText /> {busy ? 'Preparing…' : 'Consign & print'}
          </button>
        </>
      }
    >
      <div className="stack loose">
        <div className="row wrap" style={{ gap: 8 }}>
          {(data.data?.works ?? []).map((w) => (
            <div
              key={w.id}
              className="row"
              style={{ gap: 8, opacity: data.data?.picked.unavailable.includes(w.id) ? 0.45 : 1 }}
            >
              <Thumb src={w.imageThumb} size={40} />
              <div style={{ fontSize: 12.5, lineHeight: 1.3 }}>
                <div style={{ fontWeight: 600 }} className="truncate">
                  {w.title}
                </div>
                <div className="muted">
                  {data.data?.picked.unavailable.includes(w.id)
                    ? 'Not in the studio'
                    : money(w.price, settings.currency)}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="stack tight">
          <div className="row between">
            <strong>Where is it going?</strong>
            {!adding && (
              <button className="btn ghost small" onClick={() => setAdding(true)}>
                <Plus /> New place
              </button>
            )}
          </div>
          {adding && (
            <div className="card flat pad" style={{ padding: 14 }}>
              <div className="form">
                <Field label="Gallery or shop" span={3}>
                  <input
                    autoFocus
                    value={newPlace.name}
                    onChange={(e) => setNewPlace({ ...newPlace, name: e.target.value })}
                  />
                </Field>
                <Field label="State" span={1}>
                  <select
                    value={newPlace.region}
                    onChange={(e) => setNewPlace({ ...newPlace, region: e.target.value })}
                  >
                    <option value="">—</option>
                    {Object.entries(STATE_NAMES).map(([code]) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Email" span={2}>
                  <input
                    type="email"
                    value={newPlace.email}
                    onChange={(e) => setNewPlace({ ...newPlace, email: e.target.value })}
                  />
                </Field>
              </div>
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button
                  className="btn primary small"
                  disabled={!newPlace.name.trim()}
                  onClick={addPlace}
                >
                  Add place
                </button>
                <button className="btn ghost small" onClick={() => setAdding(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {data.data && data.data.places.length === 0 && !adding && (
            <div className="callout">
              <MapPin />
              <div>No galleries or shops yet. Add the first one to consign to it.</div>
            </div>
          )}
          <div className="option-list">
            {data.data?.places.map((p) => {
              const Icon = KIND_ICON[p.kind] ?? MapPin;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`option ${p.id === placeId ? 'on' : ''}`}
                  onClick={() => choose(p.id)}
                >
                  <span className="ico">
                    <Icon />
                  </span>
                  <span className="grow">
                    <span style={{ fontWeight: 600, display: 'block' }} className="truncate">
                      {p.name}
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {[p.city, p.region].filter(Boolean).join(', ') || p.kind}
                      {p.consignedCount ? ` · ${p.consignedCount} there now` : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {place && (
          <>
            <div className="form">
              <Field label="Commission" span={1}>
                <NumberInput
                  value={commission}
                  onChange={setCommission}
                  suffix="%"
                  min={0}
                  max={100}
                />
              </Field>
              <Field label="Pay within" span={1}>
                <NumberInput value={paymentDays} onChange={setPaymentDays} suffix="days" min={0} />
              </Field>
              <Field label="Delivered" span={2}>
                <input type="date" value={dateOut} onChange={(e) => setDateOut(e.target.value)} />
              </Field>
              <Field label="Term ends" span={2} hint="Leave empty for an open-ended consignment">
                <input type="date" value={termEnd} onChange={(e) => setTermEnd(e.target.value)} />
              </Field>
              <Field label="Additional terms (optional)">
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Works will hang in the east room during the spring show."
                />
              </Field>
            </div>
            <div className={`callout ${law ? 'law' : 'warn'}`}>
              <Scale />
              <div>
                {law ? (
                  <>
                    <b>{law.name}:</b> {lawSummary(law)} The agreement cites <b>{law.citation}</b>.{' '}
                    {!law.verified && <b>{verificationNote(law)}</b>}
                    {law.agreementTerm && ` The agreement also says: “${law.agreementTerm}”`}
                    {law.written === 'required' &&
                      ' This state expects a written agreement, so be sure both of you sign it.'}
                    {law.paymentDays && paymentDays && paymentDays > law.paymentDays
                      ? ` By law payment is due within ${law.paymentDays} days unless you agree otherwise in writing — this agreement does that.`
                      : ''}
                  </>
                ) : (
                  <>
                    <b>{place.region ? stateName(place.region) : 'No state set'}:</b>{' '}
                    {place.region
                      ? 'no artist-consignment statute was found here, so the agreement spells out that this is a true consignment and the work stays yours until you are paid.'
                      : 'set the gallery’s state to cite the right consignment law.'}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
