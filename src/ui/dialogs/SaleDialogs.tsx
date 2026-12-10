import { Award, CheckCircle2, Copy, FileText, Mail, Scale } from 'lucide-react';
import { useState } from 'react';
import { makeSalePaperwork } from '../../app/paperwork';
import { openLineForItem } from '../../domain/consign';
import { editionLabel, fmtDate, money } from '../../domain/format';
import {
  composeReminder,
  mailtoUrl,
  suggestTone,
  TONE_LABEL,
  type Tone,
} from '../../domain/reminders';
import {
  markReminded,
  netAmount,
  owed,
  recordPayment,
  recordSale,
  type UnpaidGroup,
} from '../../domain/sales';
import type { SaleView } from '../../domain/types';
import { addDays, today } from '../../domain/util';
import { getItem, getWork } from '../../domain/works';
import { useApp, useLive } from '../context';
import { Field, Modal, MoneyInput, NumberInput, Segmented, Thumb } from '../components/ui';

export function SaleDialog({ itemId, close }: { itemId: string; close: () => void }) {
  const app = useApp();
  const { db, settings } = app;
  const data = useLive(
    async (d) => {
      const item = await getItem(d, itemId);
      const work = item ? await getWork(d, item.workId) : undefined;
      const line = await openLineForItem(d, itemId);
      const place = line
        ? await d.value<string>('SELECT name FROM locations WHERE id = ?', [line.locationId])
        : null;
      return { item, work, line, place };
    },
    [itemId],
  );
  const [price, setPrice] = useState<number | null>(null);
  const [commission, setCommission] = useState<number | null>(null);
  const [date, setDate] = useState(today());
  const [buyer, setBuyer] = useState({ name: '', email: '', address: '' });
  const [paid, setPaid] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ certificatePath: string; provenancePath: string } | null>(
    null,
  );

  const d = data.data;
  const viaVenue = Boolean(d?.line);
  const effPrice = price ?? d?.line?.retailPrice ?? d?.work?.price ?? null;
  const effCommission = commission ?? d?.line?.commissionPct ?? 0;
  const net = effPrice !== null ? netAmount(effPrice, effCommission) : null;
  const label =
    d?.item && d.work
      ? editionLabel(d.item.editionNo, d.item.isAp, d.work.editionSize, d.work.apCount)
      : '';

  async function submit() {
    if (effPrice === null) return;
    setBusy(true);
    const result = await app.attempt(async () => {
      const saleId = await recordSale(db, {
        itemId,
        saleDate: date,
        salePrice: effPrice,
        commissionPct: effCommission,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        buyerAddress: buyer.address,
        paidInFull: paid,
        currency: settings.currency,
      });
      return makeSalePaperwork({ db, platform: app.platform, settings }, saleId);
    });
    setBusy(false);
    if (result) setDone(result);
  }

  if (done) {
    return (
      <Modal
        title="Sold — congratulations!"
        subtitle={`${d?.work?.title}${label ? ` (${label})` : ''} has a new home.`}
        onClose={close}
        footer={
          <button className="btn primary" onClick={close}>
            Done
          </button>
        }
      >
        <div className="stack">
          <div className="callout">
            <CheckCircle2 style={{ color: 'var(--sap)' }} />
            <div>
              A certificate of authenticity and a provenance record are saved in your library.
              {viaVenue && net !== null && (
                <>
                  {' '}
                  {d?.place} owes you <b>{money(net, settings.currency, true)}</b> by{' '}
                  {fmtDate(addDays(date, d?.line?.paymentDays ?? 30))}; it is on your home screen
                  until it is paid.
                </>
              )}
            </div>
          </div>
          <div className="btn-row">
            <button
              className="btn"
              onClick={() => app.attempt(() => app.platform.openFile(done.certificatePath))}
            >
              <Award /> Open certificate
            </button>
            <button
              className="btn"
              onClick={() => app.attempt(() => app.platform.openFile(done.provenancePath))}
            >
              <FileText /> Open provenance record
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Record a sale"
      subtitle={
        d?.work
          ? `${d.work.title}${label ? ` · ${label}` : ''}${viaVenue ? ` · through ${d.place}` : ' · from the studio'}`
          : undefined
      }
      onClose={close}
      footer={
        <>
          <span className="left muted" style={{ fontSize: 12.5 }}>
            Also prints a certificate of authenticity and provenance record.
          </span>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button className="btn primary" disabled={effPrice === null || busy} onClick={submit}>
            <Award /> {busy ? 'Saving…' : 'Record sale'}
          </button>
        </>
      }
    >
      <div className="stack loose">
        <div className="row" style={{ gap: 14 }}>
          <Thumb src={d?.work?.imageThumb} size={64} />
          <div className="form grow">
            <Field label="Sale price" span={2}>
              <MoneyInput autoFocus value={effPrice} onChange={setPrice} />
            </Field>
            <Field label="Commission" span={2}>
              <NumberInput
                value={effCommission}
                onChange={setCommission}
                suffix="%"
                min={0}
                max={100}
              />
            </Field>
            <Field label="Date" span={2}>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
        </div>
        {net !== null && (
          <div className="callout">
            <Scale />
            <div>
              You receive <b>{money(net, settings.currency, true)}</b>
              {effCommission > 0 && (
                <>
                  {' '}
                  after a {effCommission}% commission of{' '}
                  {money(effPrice! - net, settings.currency, true)}
                </>
              )}
              .{viaVenue ? ` ${d?.place} should pay you within ${d?.line?.paymentDays} days.` : ''}
            </div>
          </div>
        )}
        <div className="form">
          <Field
            label="Buyer (for provenance)"
            span={3}
            hint="Optional — galleries don’t always share this."
          >
            <input
              value={buyer.name}
              onChange={(e) => setBuyer({ ...buyer, name: e.target.value })}
              placeholder="Name"
            />
          </Field>
          <Field label="Buyer email" span={3}>
            <input
              type="email"
              value={buyer.email}
              onChange={(e) => setBuyer({ ...buyer, email: e.target.value })}
            />
          </Field>
          <Field label="Buyer address">
            <input
              value={buyer.address}
              onChange={(e) => setBuyer({ ...buyer, address: e.target.value })}
            />
          </Field>
        </div>
        {!viaVenue && (
          <label className="check">
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
            I’ve been paid in full
          </label>
        )}
      </div>
    </Modal>
  );
}

export function PaymentDialog({ sale, close }: { sale: SaleView; close: () => void }) {
  const app = useApp();
  const [amount, setAmount] = useState<number | null>(owed(sale));
  const [date, setDate] = useState(today());
  return (
    <Modal
      title="Record a payment"
      subtitle={`${sale.title} · ${sale.locationName ?? sale.buyerName ?? 'Direct sale'}`}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={!amount}
            onClick={async () => {
              const ok = await app.attempt(
                () => recordPayment(app.db, sale.id, amount ?? 0, date, app.settings.currency),
                'Payment recorded',
              );
              if (ok !== undefined) close();
            }}
          >
            Save payment
          </button>
        </>
      }
    >
      <div className="form">
        <Field
          label="Amount received"
          span={3}
          hint={`Still owed: ${money(owed(sale), app.settings.currency, true)}`}
        >
          <MoneyInput autoFocus value={amount} onChange={setAmount} />
        </Field>
        <Field label="Date" span={3}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export function ReminderDialog({ group, close }: { group: UnpaidGroup; close: () => void }) {
  const app = useApp();
  const [tone, setTone] = useState<Tone>(suggestTone(group));
  const initial = composeReminder(group, app.settings, tone);
  const [to, setTo] = useState(initial.to);
  const [edited, setEdited] = useState<{ subject: string; body: string } | null>(null);
  const draft = edited ?? { subject: initial.subject, body: initial.body };

  const changeTone = (t: Tone) => {
    setTone(t);
    setEdited(null);
  };
  const markSent = async () => {
    await markReminded(
      app.db,
      group.sales.map((s) => s.id),
    );
  };

  return (
    <Modal
      wide
      title="Payment reminder"
      subtitle={`${group.locationName} · ${money(group.total, app.settings.currency, true)} outstanding`}
      onClose={close}
      footer={
        <>
          <button
            className="btn left"
            onClick={() =>
              app.attempt(async () => {
                await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`);
                await markSent();
              }, 'Copied — paste it into your email')
            }
          >
            <Copy /> Copy text
          </button>
          <button className="btn" onClick={close}>
            Cancel
          </button>
          <button
            className="btn primary"
            onClick={() =>
              app.attempt(async () => {
                await app.platform.openExternal(mailtoUrl({ to, ...draft }));
                await markSent();
                close();
              })
            }
          >
            <Mail /> Open in email
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="row between wrap">
          <Segmented
            value={tone}
            onChange={changeTone}
            label="Tone"
            options={(Object.keys(TONE_LABEL) as Tone[]).map((t) => ({
              value: t,
              label: TONE_LABEL[t],
            }))}
          />
          <span className="muted" style={{ fontSize: 12.5 }}>
            {group.sales.some((s) => s.reminderCount)
              ? `Reminded ${Math.max(...group.sales.map((s) => s.reminderCount))}× before`
              : 'First reminder'}
          </span>
        </div>
        <div className="form">
          <Field label="To" span={2}>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="gallery@example.com"
            />
          </Field>
          <Field label="Subject" span={4}>
            <input
              value={draft.subject}
              onChange={(e) => setEdited({ ...draft, subject: e.target.value })}
            />
          </Field>
          <Field label="Message">
            <textarea
              rows={14}
              value={draft.body}
              onChange={(e) => setEdited({ ...draft, body: e.target.value })}
              style={{ fontSize: 13, lineHeight: 1.55 }}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
