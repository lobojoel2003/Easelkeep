import { useState } from 'react';
import { createWork, updateWork, type WorkInput } from '../../domain/works';
import { CATEGORIES, type Work } from '../../domain/types';
import { useApp } from '../context';
import { navigate } from '../router';
import { Field, Modal, MoneyInput, NumberInput } from '../components/ui';

type Form = Required<Pick<WorkInput, 'title' | 'category'>> & {
  medium: string;
  height: number | null;
  width: number | null;
  depth: number | null;
  unit: 'in' | 'cm';
  year: number | null;
  edition: boolean;
  editionSize: number | null;
  apCount: number | null;
  price: number | null;
  framed: boolean;
  description: string;
  notes: string;
  inventoryNo: string;
};

/** Create a work by hand, or edit any work's details. */
export function WorkDialog({ work, close }: { work?: Work; close: () => void }) {
  const app = useApp();
  const { settings } = app;
  const [form, setForm] = useState<Form>({
    title: work?.title ?? '',
    category: work?.category ?? 'painting',
    medium: work?.medium ?? '',
    height: work?.height ?? null,
    width: work?.width ?? null,
    depth: work?.depth ?? null,
    unit: work?.unit ?? settings.unit,
    year: work?.year ?? new Date().getFullYear(),
    edition: Boolean(work?.editionSize),
    editionSize: work?.editionSize ?? null,
    apCount: work?.apCount ?? 0,
    price: work?.price ?? null,
    framed: Boolean(work?.framed),
    description: work?.description ?? '',
    notes: work?.notes ?? '',
    inventoryNo: work?.inventoryNo ?? '',
  });
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    const common = {
      title: form.title.trim() || 'Untitled',
      category: form.category,
      medium: form.medium.trim() || null,
      height: form.height,
      width: form.width,
      depth: form.depth,
      unit: form.unit,
      year: form.year,
      price: form.price,
      description: form.description.trim() || null,
      notes: form.notes.trim() || null,
    };
    const editionSize = form.edition ? form.editionSize || null : null;
    const apCount = form.edition ? (form.apCount ?? 0) : 0;
    if (work) {
      const ok = await app.attempt(
        () =>
          updateWork(
            app.db,
            work.id,
            {
              ...common,
              framed: form.framed ? 1 : 0,
              editionSize,
              apCount,
              inventoryNo: form.inventoryNo.trim() || work.inventoryNo,
              needsReview: 0,
            },
            { currency: settings.currency },
          ),
        'Saved',
      );
      if (ok !== undefined) close();
    } else {
      const id = await app.attempt(() =>
        createWork(
          app.db,
          { ...common, framed: form.framed, editionSize, apCount },
          { prefix: settings.inventoryPrefix },
        ),
      );
      if (id) {
        close();
        navigate(`/work/${id}`);
      }
    }
  }

  return (
    <Modal
      wide
      title={work ? 'Edit details' : 'Add a work'}
      subtitle={
        work
          ? work.inventoryNo
          : 'Tip: dropping a photo onto the window creates the record for you.'
      }
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            {work ? 'Save' : 'Add work'}
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Title" span={4}>
          <input
            autoFocus
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Untitled"
          />
        </Field>
        <Field label="Year" span={2}>
          <NumberInput
            value={form.year}
            onChange={(v) => set({ year: v })}
            min={1800}
            max={2200}
            step={1}
          />
        </Field>
        <Field label="Category" span={2}>
          <select
            value={form.category}
            onChange={(e) => set({ category: e.target.value as Form['category'] })}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Medium" span={4}>
          <input
            value={form.medium}
            onChange={(e) => set({ medium: e.target.value })}
            placeholder="Oil on linen"
          />
        </Field>
        <Field label="Height" span={1}>
          <NumberInput value={form.height} onChange={(v) => set({ height: v })} min={0} />
        </Field>
        <Field label="Width" span={1}>
          <NumberInput value={form.width} onChange={(v) => set({ width: v })} min={0} />
        </Field>
        <Field label="Depth" span={1}>
          <NumberInput value={form.depth} onChange={(v) => set({ depth: v })} min={0} />
        </Field>
        <Field label="Unit" span={1}>
          <select value={form.unit} onChange={(e) => set({ unit: e.target.value as 'in' | 'cm' })}>
            <option value="in">in</option>
            <option value="cm">cm</option>
          </select>
        </Field>
        <Field
          label="Retail price"
          span={2}
          hint={work?.price ? 'Changes are kept in the price history.' : undefined}
        >
          <MoneyInput value={form.price} onChange={(v) => set({ price: v })} />
        </Field>
        <div className="field" style={{ gridColumn: 'span 6' }}>
          <div className="row wrap" style={{ gap: 22 }}>
            <label className="check">
              <input
                type="checkbox"
                checked={form.edition}
                onChange={(e) =>
                  set({
                    edition: e.target.checked,
                    editionSize: e.target.checked ? (form.editionSize ?? 10) : null,
                  })
                }
              />
              Editioned (prints, casts, photographs)
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.framed}
                onChange={(e) => set({ framed: e.target.checked })}
              />
              Framed
            </label>
          </div>
        </div>
        {form.edition && (
          <>
            <Field label="Edition size" span={2}>
              <NumberInput
                value={form.editionSize}
                onChange={(v) => set({ editionSize: v })}
                min={1}
                max={999}
                step={1}
              />
            </Field>
            <Field label="Artist’s proofs" span={2}>
              <NumberInput
                value={form.apCount}
                onChange={(v) => set({ apCount: v })}
                min={0}
                max={99}
                step={1}
              />
            </Field>
            <div className="field s2" />
          </>
        )}
        {work && (
          <Field label="Inventory number" span={2}>
            <input
              value={form.inventoryNo}
              onChange={(e) => set({ inventoryNo: e.target.value })}
            />
          </Field>
        )}
        <Field label="Description" span={work ? 4 : 6}>
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="For certificates, labels and your records"
          />
        </Field>
        <Field label="Private notes">
          <textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
