import { useState } from 'react';
import { ensureHome } from '../../domain/places';
import { saveSettings } from '../../domain/settings';
import { STATE_NAMES } from '../../law/states';
import { useApp } from '../context';
import { Field, Modal } from '../components/ui';

const iconUrl = `${import.meta.env.BASE_URL}icon-256.png`;

/** First run: just enough to put the artist's name on their paperwork. */
export function WelcomeDialog({ close }: { close: () => void }) {
  const app = useApp();
  const [form, setForm] = useState({
    artistName: app.settings.artistName,
    studioName: app.settings.studioName,
    email: app.settings.email,
    region: app.settings.region,
    currency: app.settings.currency,
    unit: app.settings.unit,
  });
  const finish = async () => {
    await app.attempt(async () => {
      await saveSettings(app.db, { ...form, onboarded: true });
      await ensureHome(app.db, form.studioName.trim() || 'Studio');
      await app.reloadSettings();
    });
    close();
  };
  return (
    <Modal
      title="Welcome to Easelkeep"
      subtitle="Your inventory, consignments and paperwork, kept on this computer as plain files."
      onClose={finish}
      footer={
        <button className="btn primary" onClick={finish} disabled={!form.artistName.trim()}>
          Start
        </button>
      }
    >
      <div className="stack">
        <div className="welcome-art">
          <img src={iconUrl} alt="" />
        </div>
        <p className="muted" style={{ margin: 0 }}>
          This goes on your consignment agreements, receipts and certificates. You can change it any
          time in Settings.
        </p>
        <div className="form">
          <Field label="Your name, as you sign your work" span={3}>
            <input
              autoFocus
              value={form.artistName}
              onChange={(e) => setForm({ ...form, artistName: e.target.value })}
            />
          </Field>
          <Field label="Studio name (optional)" span={3}>
            <input
              value={form.studioName}
              onChange={(e) => setForm({ ...form, studioName: e.target.value })}
            />
          </Field>
          <Field label="Email" span={3}>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label="Your state" span={3} hint="Used when a gallery has no state set.">
            <select
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
            >
              <option value="">—</option>
              {Object.entries(STATE_NAMES).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Currency" span={3}>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
            >
              {['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Measure in" span={3}>
            <select
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value as 'in' | 'cm' })}
            >
              <option value="in">Inches</option>
              <option value="cm">Centimetres</option>
            </select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}
