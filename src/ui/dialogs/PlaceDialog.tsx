import { Scale } from 'lucide-react';
import { useState } from 'react';
import { saveLocation, type LocationInput } from '../../domain/places';
import { LOCATION_KINDS, type Location } from '../../domain/types';
import { lawFor, lawSummary, STATE_NAMES } from '../../law/states';
import { useApp } from '../context';
import { Field, Modal, NumberInput } from '../components/ui';

export function PlaceDialog({
  place,
  close,
  onSaved,
}: {
  place?: Location;
  close: () => void;
  onSaved?: (id: string) => void;
}) {
  const app = useApp();
  const [form, setForm] = useState<LocationInput>({
    name: place?.name ?? '',
    kind: place?.kind ?? 'gallery',
    contactName: place?.contactName ?? '',
    email: place?.email ?? '',
    phone: place?.phone ?? '',
    address: place?.address ?? '',
    city: place?.city ?? '',
    region: place?.region ?? app.settings.region,
    commissionPct: place?.commissionPct ?? app.settings.defaultCommission,
    paymentDays: place?.paymentDays ?? app.settings.defaultPaymentDays,
    notes: place?.notes ?? '',
  });
  const set = (patch: Partial<LocationInput>) => setForm((f) => ({ ...f, ...patch }));
  const venue = form.kind !== 'studio' && form.kind !== 'storage';
  const law = lawFor(form.region);

  return (
    <Modal
      wide
      title={place ? `Edit ${place.name}` : 'Add a place'}
      subtitle="Galleries, shops and shows you consign to, and your own studio or storage."
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!form.name.trim()}
            onClick={async () => {
              const id = await app.attempt(
                () => saveLocation(app.db, form, place?.id),
                place ? 'Saved' : 'Place added',
              );
              if (id) {
                close();
                onSaved?.(id);
              }
            }}
          >
            {place ? 'Save' : 'Add place'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form">
          <Field label="Name" span={4}>
            <input
              autoFocus
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Harbor Light Gallery"
            />
          </Field>
          <Field label="Type" span={2}>
            <select
              value={form.kind}
              onChange={(e) => set({ kind: e.target.value as LocationInput['kind'] })}
            >
              {LOCATION_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </Field>
          {venue && (
            <>
              <Field label="Contact person" span={2}>
                <input
                  value={form.contactName ?? ''}
                  onChange={(e) => set({ contactName: e.target.value })}
                />
              </Field>
              <Field label="Email" span={2}>
                <input
                  type="email"
                  value={form.email ?? ''}
                  onChange={(e) => set({ email: e.target.value })}
                />
              </Field>
              <Field label="Phone" span={2}>
                <input value={form.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} />
              </Field>
            </>
          )}
          <Field label="Street address" span={3}>
            <input value={form.address ?? ''} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <Field label="City" span={2}>
            <input value={form.city ?? ''} onChange={(e) => set({ city: e.target.value })} />
          </Field>
          <Field label="State" span={1}>
            <select value={form.region ?? ''} onChange={(e) => set({ region: e.target.value })}>
              <option value="">—</option>
              {Object.entries(STATE_NAMES).map(([code, name]) => (
                <option key={code} value={code} title={name}>
                  {code}
                </option>
              ))}
            </select>
          </Field>
          {venue && (
            <>
              <Field label="Usual commission" span={2}>
                <NumberInput
                  value={form.commissionPct ?? null}
                  onChange={(v) => set({ commissionPct: v })}
                  suffix="%"
                  min={0}
                  max={100}
                />
              </Field>
              <Field label="Pays within" span={2}>
                <NumberInput
                  value={form.paymentDays ?? null}
                  onChange={(v) => set({ paymentDays: v })}
                  suffix="days"
                  min={0}
                />
              </Field>
            </>
          )}
          <Field label="Notes">
            <textarea
              rows={2}
              value={form.notes ?? ''}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </Field>
        </div>
        {venue && form.region && (
          <div className={`callout ${law ? 'law' : 'warn'}`}>
            <Scale />
            <div>
              {law ? (
                <>
                  <b>{law.name}:</b> {lawSummary(law)}{' '}
                  <span className="muted">({law.citation})</span>
                </>
              ) : (
                <>
                  No artist-consignment statute was found for{' '}
                  {STATE_NAMES[form.region] ?? form.region}. Easelkeep’s agreement still records
                  that the work stays yours until you’re paid.
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
