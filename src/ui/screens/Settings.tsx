import {
  Cloud,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Inbox,
  Palette,
  RefreshCw,
  Save,
  UploadCloud,
  DownloadCloud,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { fullJson, inventoryCsv, salesCsv } from '../../domain/exporting';
import { fmtDate, fileSize } from '../../domain/format';
import { recordDocument } from '../../domain/documents';
import { saveSettings, type Settings as S } from '../../domain/settings';
import { today } from '../../domain/util';
import { STATE_NAMES } from '../../law/states';
import { useApp } from '../context';
import { useSync } from '../sync-context';
import { applyTheme, type Theme } from '../theme';
import { Field, NumberInput, PageHead, Segmented } from '../components/ui';

const SYNC_TEXT: Record<string, string> = {
  empty: 'Nothing has been copied to this folder yet.',
  in_sync: 'Up to date.',
  local_ahead: 'This computer has changes to copy to the folder.',
  remote_ahead: 'The folder has newer changes from another computer.',
  conflict: 'Both this computer and the folder changed since the last sync.',
};

export function SettingsScreen() {
  const app = useApp();
  const sync = useSync();
  const { platform, info } = app;
  const [form, setForm] = useState<S>(app.settings);
  const [device, setDevice] = useState(info.deviceName);
  const [theme, setTheme] = useState<Theme>(
    (localStorage.getItem('easelkeep.theme') as Theme) || 'system',
  );
  useEffect(() => setForm(app.settings), [app.settings]);
  const dirty = JSON.stringify(form) !== JSON.stringify(app.settings);
  const set = (patch: Partial<S>) => setForm((f) => ({ ...f, ...patch }));

  const save = () =>
    app.attempt(async () => {
      await saveSettings(app.db, form);
      await app.reloadSettings();
    }, 'Settings saved');

  async function exportFile(kind: 'inventory' | 'sales' | 'json') {
    await app.attempt(async () => {
      const stamp = today();
      const text =
        kind === 'inventory'
          ? await inventoryCsv(app.db)
          : kind === 'sales'
            ? await salesCsv(app.db)
            : await fullJson(app.db, { app: 'Easelkeep', appVersion: info.version });
      const name = kind === 'json' ? `easelkeep-${stamp}.json` : `${kind}-${stamp}.csv`;
      const path = `exports/${name}`;
      await platform.writeFile(
        path,
        new TextEncoder().encode(kind === 'json' ? text : `\uFEFF${text}`),
      );
      await recordDocument(app.db, { kind: 'export', title: name, path });
      if (platform.kind === 'desktop') await platform.revealInFolder(path);
      else await platform.openFile(path);
    }, 'Exported to your library’s exports folder');
  }

  const textField = (key: keyof S, label: string, span: 1 | 2 | 3 | 4 | 6 = 3, type = 'text') => (
    <Field label={label} span={span}>
      <input
        type={type}
        value={String(form[key] ?? '')}
        onChange={(e) => set({ [key]: e.target.value } as Partial<S>)}
      />
    </Field>
  );

  return (
    <div className="page" style={{ maxWidth: 940 }}>
      <PageHead
        title="Settings"
        actions={
          <button className="btn primary" disabled={!dirty} onClick={save}>
            <Save /> Save changes
          </button>
        }
      />
      <div className="stack loose">
        <section className="card pad stack">
          <div>
            <h2>You</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Printed on your agreements, receipts, certificates and reminder emails.
            </p>
          </div>
          <div className="form">
            {textField('artistName', 'Name, as you sign your work')}
            {textField('studioName', 'Studio name')}
            {textField('email', 'Email', 3, 'email')}
            {textField('phone', 'Phone')}
            {textField('website', 'Website', 6)}
            {textField('address', 'Street address', 3)}
            {textField('city', 'City', 2)}
            <Field label="State" span={1}>
              <select value={form.region} onChange={(e) => set({ region: e.target.value })}>
                <option value="">—</option>
                {Object.keys(STATE_NAMES).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        <section className="card pad stack">
          <div>
            <h2>Defaults</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Used for new places and consignments; each gallery can override them.
            </p>
          </div>
          <div className="form">
            <Field label="Commission" span={2}>
              <NumberInput
                value={form.defaultCommission}
                onChange={(v) => set({ defaultCommission: v ?? 0 })}
                suffix="%"
                min={0}
                max={100}
              />
            </Field>
            <Field label="Galleries pay within" span={2}>
              <NumberInput
                value={form.defaultPaymentDays}
                onChange={(v) => set({ defaultPaymentDays: v ?? 30 })}
                suffix="days"
                min={0}
              />
            </Field>
            <Field label="Consignment term" span={2} hint="0 for open-ended">
              <NumberInput
                value={form.defaultTermDays}
                onChange={(v) => set({ defaultTermDays: v ?? 0 })}
                suffix="days"
                min={0}
              />
            </Field>
            <Field label="Currency" span={2}>
              <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
                {['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'NZD'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Measure in" span={2}>
              <select
                value={form.unit}
                onChange={(e) => set({ unit: e.target.value as S['unit'] })}
              >
                <option value="in">Inches</option>
                <option value="cm">Centimetres</option>
              </select>
            </Field>
            <Field
              label="Inventory number prefix"
              span={2}
              hint={`Next: ${form.inventoryPrefix || 'EK'}-${new Date().getFullYear()}-001…`}
            >
              <input
                value={form.inventoryPrefix}
                maxLength={6}
                onChange={(e) => set({ inventoryPrefix: e.target.value.toUpperCase() })}
              />
            </Field>
          </div>
        </section>

        <section className="card pad stack">
          <div className="row between">
            <h2>Appearance</h2>
            <Segmented
              value={theme}
              onChange={(t) => {
                setTheme(t);
                applyTheme(t);
              }}
              options={[
                { value: 'system', label: 'Match system' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
        </section>

        <section className="card pad stack">
          <div className="row">
            <HardDrive size={20} className="muted" />
            <h2>Your library</h2>
          </div>
          {platform.kind === 'desktop' ? (
            <>
              <p className="muted" style={{ margin: 0 }}>
                Everything Easelkeep knows lives in this folder: an SQLite database, your photos and
                every PDF it prints. Back it up like any other folder.
              </p>
              <div className="code-path">{info.libraryPath}</div>
              <div className="btn-row">
                <button
                  className="btn"
                  onClick={() => app.attempt(() => platform.revealInFolder())}
                >
                  <FolderOpen /> Open folder
                </button>
                <button
                  className="btn ghost"
                  onClick={() =>
                    app.attempt(async () => {
                      const next = await platform.library?.choose();
                      if (next) window.location.reload();
                    })
                  }
                >
                  Open another library…
                </button>
              </div>
              <div className="callout">
                <Inbox />
                <div>
                  <b>Photo inbox.</b> Save photos into the <span className="kbd">inbox</span> folder
                  inside your library — straight from your phone through iCloud Drive, Dropbox or
                  AirDrop — and each one becomes a new record the next time Easelkeep looks (every
                  minute while it’s open).
                </div>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                A copy of the database is kept in <span className="kbd">backups</span> each day you
                open Easelkeep (the last 14 days).
              </p>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              This is the browser demo: everything lives in this tab’s memory and resets when you
              reload. The desktop app keeps your library as plain files in a folder you choose.
            </p>
          )}
        </section>

        <section className="card pad stack">
          <div className="row">
            <Cloud size={20} className="muted" />
            <h2>Sync through your own cloud folder</h2>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Pick a folder you already sync — Dropbox, iCloud Drive, OneDrive, Google Drive,
            Syncthing. Easelkeep copies a safe snapshot of your library there and picks up changes
            made on your other computers. Nothing goes to Easelkeep’s servers; there aren’t any.
          </p>
          {sync?.available ? (
            <>
              <div className="form">
                <Field label="Sync folder" span={6}>
                  <div className="row">
                    <input
                      readOnly
                      value={form.syncFolder}
                      placeholder="Not set"
                      className="grow"
                    />
                    <button
                      className="btn"
                      onClick={() =>
                        app.attempt(async () => {
                          const folder = await platform.sync!.chooseFolder();
                          if (folder) {
                            await saveSettings(app.db, { syncFolder: folder });
                            await app.reloadSettings();
                          }
                        })
                      }
                    >
                      Choose…
                    </button>
                    {form.syncFolder && (
                      <button
                        className="btn ghost"
                        onClick={() =>
                          app.attempt(async () => {
                            await saveSettings(app.db, { syncFolder: '' });
                            await app.reloadSettings();
                          })
                        }
                      >
                        Stop syncing
                      </button>
                    )}
                  </div>
                </Field>
              </div>
              {app.settings.syncFolder && (
                <div
                  className={`callout ${sync.status?.state === 'conflict' || sync.error ? 'warn' : ''}`}
                >
                  <RefreshCw />
                  <div className="grow stack tight">
                    <div>
                      <b>
                        {sync.error ?? (sync.status ? SYNC_TEXT[sync.status.state] : 'Checking…')}
                      </b>
                    </div>
                    {sync.status?.remote && (
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        Folder last written by {sync.status.remote.device} on{' '}
                        {fmtDate(sync.status.remote.updatedAt)} (Easelkeep{' '}
                        {sync.status.remote.appVersion}).
                        {sync.status.lastSyncAt
                          ? ` This computer last synced ${fmtDate(sync.status.lastSyncAt)}.`
                          : ''}
                      </div>
                    )}
                    {sync.lastReport && (
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        Last {sync.lastReport.direction}: {sync.lastReport.filesCopied} files,{' '}
                        {fileSize(sync.lastReport.bytesCopied)}.
                      </div>
                    )}
                    <div className="btn-row" style={{ marginTop: 6 }}>
                      {sync.status?.state === 'conflict' ? (
                        <>
                          <button
                            className="btn small"
                            disabled={sync.busy}
                            onClick={() => sync.push(true)}
                          >
                            <UploadCloud /> Keep this computer’s version
                          </button>
                          <button
                            className="btn small"
                            disabled={sync.busy}
                            onClick={() => sync.pull(true)}
                          >
                            <DownloadCloud /> Use the folder’s version
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="btn small"
                            disabled={sync.busy}
                            onClick={() => sync.push(false)}
                          >
                            <UploadCloud /> {sync.busy ? 'Syncing…' : 'Copy to folder'}
                          </button>
                          <button
                            className="btn small"
                            disabled={sync.busy || sync.status?.state === 'empty'}
                            onClick={() => sync.pull(sync.status?.state === 'remote_ahead')}
                          >
                            <DownloadCloud /> Get from folder
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={form.autoSync}
                  onChange={(e) =>
                    app.attempt(async () => {
                      set({ autoSync: e.target.checked });
                      await saveSettings(app.db, { autoSync: e.target.checked });
                      await app.reloadSettings();
                    })
                  }
                />
                Sync automatically (on start, and shortly after each change)
              </label>
              <div className="form">
                <Field
                  label="This computer’s name"
                  span={3}
                  hint="Shown to your other computers when they sync."
                >
                  <div className="row">
                    <input value={device} onChange={(e) => setDevice(e.target.value)} />
                    <button
                      className="btn"
                      disabled={device === info.deviceName}
                      onClick={() =>
                        app.attempt(
                          async () => app.setInfo(await platform.library!.setDeviceName(device)),
                          'Saved',
                        )
                      }
                    >
                      Save
                    </button>
                  </div>
                </Field>
              </div>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Available in the desktop app.
            </p>
          )}
        </section>

        <section className="card pad stack">
          <div className="row">
            <Download size={20} className="muted" />
            <h2>Export</h2>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Your data is never locked in. Export a spreadsheet any time, or a complete JSON copy of
            everything.
          </p>
          <div className="btn-row">
            <button className="btn" onClick={() => exportFile('inventory')}>
              Inventory (CSV)
            </button>
            <button className="btn" onClick={() => exportFile('sales')}>
              Sales (CSV)
            </button>
            <button className="btn" onClick={() => exportFile('json')}>
              Everything (JSON)
            </button>
          </div>
        </section>

        <section className="card pad stack">
          <div className="row">
            <Palette size={20} className="muted" />
            <h2>About Easelkeep</h2>
          </div>
          <div className="kv">
            <span>
              Version<b>{info.version}</b>
            </span>
            <span>
              Build<b>{info.build}</b>
            </span>
            <span>
              Commit<b className="num">{info.commit}</b>
            </span>
            <span>
              Platform<b>{info.platform}</b>
            </span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Free software under the GNU General Public License v3 or later. The consignment-law
            table cites statutes but is not legal advice — corrections are welcome.
          </p>
          <div className="btn-row">
            <button
              className="btn ghost small"
              onClick={() => app.attempt(() => openProject(app, ''))}
            >
              <ExternalLink /> Project page
            </button>
            <button
              className="btn ghost small"
              onClick={() => app.attempt(() => openProject(app, '/releases'))}
            >
              <ExternalLink /> Releases
            </button>
            <button
              className="btn ghost small"
              onClick={() => app.attempt(() => openProject(app, '/issues'))}
            >
              <ExternalLink /> Report a problem
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

async function openProject(app: ReturnType<typeof useApp>, path: string) {
  const url = `https://github.com/lobojoel2003/Easelkeep${path}`;
  if (app.platform.kind === 'desktop') await app.platform.openExternal(url);
  else window.open(url, '_blank', 'noopener');
}
