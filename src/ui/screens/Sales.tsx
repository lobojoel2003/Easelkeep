import {
  AlertCircle,
  Award,
  Banknote,
  CheckCircle2,
  FileText,
  FolderOpen,
  Mail,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { makeSalePaperwork } from '../../app/paperwork';
import { listDocuments } from '../../domain/documents';
import { editionLabel, fmtDate, money } from '../../domain/format';
import {
  daysOverdue,
  deleteSale,
  isPaid,
  listSales,
  owed,
  unpaidByPayer,
} from '../../domain/sales';
import type { DocumentKind } from '../../domain/types';
import { plural } from '../../domain/util';
import { useApp, useLive } from '../context';
import { href, navigate, type Route } from '../router';
import { Confirm, Empty, PageHead, Segmented, Thumb } from '../components/ui';
import { PaymentDialog, ReminderDialog } from '../dialogs/SaleDialogs';

export function Sales({ route }: { route: Route }) {
  const app = useApp();
  const cur = app.settings.currency;
  const tab = route.query.get('tab') === 'all' ? 'all' : 'unpaid';
  const [year, setYear] = useState<string>('');
  const { data } = useLive(async (db) => ({
    groups: await unpaidByPayer(db),
    sales: await listSales(db),
  }));
  const groups = data?.groups ?? [];
  const sales = (data?.sales ?? []).filter((s) => !year || s.saleDate.startsWith(year));
  const years = [...new Set((data?.sales ?? []).map((s) => s.saleDate.slice(0, 4)))]
    .sort()
    .reverse();
  const totalOwed = groups.reduce((s, g) => s + g.total, 0);
  const gross = sales.reduce((s, x) => s + x.salePrice, 0);
  const net = sales.reduce((s, x) => s + x.netAmount, 0);

  return (
    <div className="page">
      <PageHead
        title="Sales"
        subtitle={
          groups.length
            ? `${money(totalOwed, cur)} is owed to you across ${plural(
                groups.reduce((n, g) => n + g.sales.length, 0),
                'sale',
              )}.`
            : 'Every sale is paid. Nice.'
        }
      />
      <div className="toolbar">
        <Segmented
          value={tab}
          onChange={(t) => navigate(t === 'all' ? '/sales?tab=all' : '/sales', { replace: true })}
          options={[
            {
              value: 'unpaid',
              label: 'Awaiting payment',
              count: groups.reduce((n, g) => n + g.sales.length, 0),
            },
            { value: 'all', label: 'All sales', count: data?.sales.length ?? 0 },
          ]}
        />
        {tab === 'all' && years.length > 1 && (
          <select
            className="select-inline"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-label="Year"
          >
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
      </div>

      {tab === 'unpaid' ? (
        groups.length === 0 ? (
          <div className="card">
            <Empty icon={<CheckCircle2 />} title="Nothing outstanding">
              When you record a sale through a gallery, it waits here until the gallery pays you.
            </Empty>
          </div>
        ) : (
          <div className="stack loose">
            {groups.map((g) => (
              <section key={g.locationId ?? g.sales[0]!.id} className="card">
                <div className="card-head">
                  <div>
                    <h3>
                      {g.locationId ? (
                        <a href={href(`/place/${g.locationId}`)} style={{ textDecoration: 'none' }}>
                          {g.locationName}
                        </a>
                      ) : (
                        g.locationName
                      )}
                    </h3>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {g.contact ? `${g.contact} · ` : ''}
                      {g.email ?? 'No email on file'}
                    </div>
                  </div>
                  <div className="row">
                    <div style={{ textAlign: 'right' }}>
                      <div className="amount">{money(g.total, cur, true)}</div>
                      {g.maxOverdue > 0 && (
                        <span className="pill bad">
                          <AlertCircle /> {g.maxOverdue} days overdue
                        </span>
                      )}
                    </div>
                    <button
                      className="btn primary"
                      onClick={() =>
                        app.openDialog((close) => <ReminderDialog group={g} close={close} />)
                      }
                    >
                      <Mail /> Send reminder
                    </button>
                  </div>
                </div>
                <div className="list">
                  {g.sales.map((s) => (
                    <div key={s.id} className="list-item">
                      <Thumb src={s.imageThumb} size={44} />
                      <a
                        className="grow"
                        href={href(`/work/${s.workId}`)}
                        style={{ textDecoration: 'none' }}
                      >
                        <div className="list-title">
                          {s.title}
                          {s.editionNo !== null && (
                            <span className="muted">
                              {' '}
                              · {editionLabel(s.editionNo, s.isAp, s.editionSize, s.apCount)}
                            </span>
                          )}
                        </div>
                        <div className="list-sub">
                          Sold {fmtDate(s.saleDate)} for {money(s.salePrice, cur)} · due{' '}
                          {fmtDate(s.dueDate)}
                          {s.reminderCount
                            ? ` · reminded ${s.reminderCount}× (last ${fmtDate(s.lastReminderAt)})`
                            : ''}
                        </div>
                      </a>
                      <div style={{ textAlign: 'right' }}>
                        <div className="num" style={{ fontWeight: 650 }}>
                          {money(owed(s), cur, true)}
                        </div>
                        {daysOverdue(s) > 0 ? (
                          <span className="pill bad">{daysOverdue(s)}d late</span>
                        ) : (
                          <span className="pill">Not yet due</span>
                        )}
                      </div>
                      <button
                        className="btn small"
                        onClick={() =>
                          app.openDialog((close) => <PaymentDialog sale={s} close={close} />)
                        }
                      >
                        <Banknote /> Paid
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        <>
          <div
            className="stats"
            style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: 18 }}
          >
            <div className="card stat">
              <span className="stat-label">Sales</span>
              <span className="stat-value">{sales.length}</span>
            </div>
            <div className="card stat">
              <span className="stat-label">Gross</span>
              <span className="stat-value">{money(gross, cur)}</span>
            </div>
            <div className="card stat">
              <span className="stat-label">Your share</span>
              <span className="stat-value">{money(net, cur)}</span>
            </div>
          </div>
          <div className="card">
            {sales.length === 0 ? (
              <Empty title="No sales yet" />
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Sale</th>
                      <th>Work</th>
                      <th>Through</th>
                      <th>Buyer</th>
                      <th className="right">Price</th>
                      <th className="right">Your share</th>
                      <th>Paid</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td className="nowrap">
                          <div className="num" style={{ fontWeight: 600 }}>
                            {s.number}
                          </div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {fmtDate(s.saleDate)}
                          </div>
                        </td>
                        <td>
                          <a
                            className="row"
                            href={href(`/work/${s.workId}`)}
                            style={{ textDecoration: 'none' }}
                          >
                            <Thumb src={s.imageThumb} size={36} />
                            <span>
                              {s.title}
                              {s.editionNo !== null && (
                                <span className="muted">
                                  {' '}
                                  · {editionLabel(s.editionNo, s.isAp, s.editionSize, s.apCount)}
                                </span>
                              )}
                            </span>
                          </a>
                        </td>
                        <td>{s.locationName ?? <span className="muted">Studio</span>}</td>
                        <td>{s.buyerName ?? <span className="muted">—</span>}</td>
                        <td className="right num">{money(s.salePrice, cur)}</td>
                        <td className="right num">{money(s.netAmount, cur, true)}</td>
                        <td>
                          {isPaid(s) ? (
                            <span className="pill good">{fmtDate(s.paidAt)}</span>
                          ) : (
                            <button
                              className="pill bad"
                              style={{ border: 0, cursor: 'pointer' }}
                              onClick={() =>
                                app.openDialog((close) => <PaymentDialog sale={s} close={close} />)
                              }
                            >
                              {money(owed(s), cur)} owed
                            </button>
                          )}
                        </td>
                        <td className="nowrap right">
                          <button
                            className="btn small ghost icon"
                            title="Certificate & provenance"
                            aria-label="Certificate and provenance"
                            onClick={() =>
                              app.attempt(async () => {
                                const p = await makeSalePaperwork(
                                  { db: app.db, platform: app.platform, settings: app.settings },
                                  s.id,
                                );
                                await app.platform.openFile(p.certificatePath).catch(() => {});
                              })
                            }
                          >
                            <Award />
                          </button>
                          <button
                            className="btn small ghost icon"
                            title="Undo this sale"
                            aria-label="Undo sale"
                            onClick={() =>
                              app.openDialog((close) => (
                                <Confirm
                                  danger
                                  title="Undo this sale?"
                                  body={`${s.title} goes back ${s.locationName ? `on consignment at ${s.locationName}` : 'to the studio'} and the sale is deleted.`}
                                  confirmLabel="Undo sale"
                                  onConfirm={() =>
                                    app.attempt(() => deleteSale(app.db, s.id), 'Sale removed')
                                  }
                                  close={close}
                                />
                              ))
                            }
                          >
                            <Undo2 />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const KIND_LABEL: Record<DocumentKind, string> = {
  agreement: 'Consignment agreements',
  receipt: 'Consignment receipts',
  certificate: 'Certificates of authenticity',
  provenance: 'Provenance records',
  export: 'Exports',
};

export function Documents() {
  const app = useApp();
  const { data } = useLive((db) => listDocuments(db));
  const docs = data ?? [];
  const kinds = (Object.keys(KIND_LABEL) as DocumentKind[]).filter((k) =>
    docs.some((d) => d.kind === k),
  );
  return (
    <div className="page">
      <PageHead
        title="Documents"
        subtitle="Every agreement, receipt, certificate and provenance record Easelkeep has printed. They are ordinary PDFs in your library folder."
        actions={
          app.platform.kind === 'desktop' ? (
            <button
              className="btn"
              onClick={() => app.attempt(() => app.platform.revealInFolder('documents'))}
            >
              <FolderOpen /> Open folder
            </button>
          ) : undefined
        }
      />
      {docs.length === 0 ? (
        <div className="card">
          <Empty icon={<FileText />} title="No documents yet">
            Consign work or record a sale and the paperwork appears here.
          </Empty>
        </div>
      ) : (
        <div className="stack loose">
          {kinds.map((k) => (
            <section key={k} className="card">
              <div className="card-head">
                <h3>{KIND_LABEL[k]}</h3>
                <span className="muted">{docs.filter((d) => d.kind === k).length}</span>
              </div>
              <div className="list">
                {docs
                  .filter((d) => d.kind === k)
                  .map((d) => (
                    <div
                      key={d.id}
                      className="list-item clickable"
                      onClick={() => app.attempt(() => app.platform.openFile(d.path))}
                    >
                      <FileText size={18} className="muted" />
                      <div className="grow">
                        <div className="list-title truncate">{d.path.split('/').pop()}</div>
                        <div className="list-sub">{d.title}</div>
                      </div>
                      <span className="muted nowrap" style={{ fontSize: 12 }}>
                        {fmtDate(d.createdAt)}
                      </span>
                      {app.platform.kind === 'desktop' && (
                        <button
                          className="btn small ghost icon"
                          aria-label="Show in folder"
                          onClick={(e) => {
                            e.stopPropagation();
                            void app.attempt(() => app.platform.revealInFolder(d.path));
                          }}
                        >
                          <FolderOpen />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
