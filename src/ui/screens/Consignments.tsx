import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  FileSignature,
  FileText,
  FolderOpen,
  RefreshCw,
  Scale,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { makeConsignmentPaperwork } from '../../app/paperwork';
import { getConsignment, listConsignments, markSigned, returnItems } from '../../domain/consign';
import { listDocuments } from '../../domain/documents';
import { daysLabel, dimensions, editionLabel, fmtDate, money, percent } from '../../domain/format';
import { daysBetween, plural, round2 } from '../../domain/util';
import { lawFor, lawSummary, stateName } from '../../law/states';
import { useApp, useLive } from '../context';
import { href, navigate } from '../router';
import { DaysOut, Empty, PageHead, Segmented, StatusPill, Thumb } from '../components/ui';
import { SaleDialog } from '../dialogs/SaleDialogs';

export function Consignments() {
  const { settings } = useApp();
  const [tab, setTab] = useState<'open' | 'all'>('open');
  const { data } = useLive((db) => listConsignments(db));
  const list = (data ?? []).filter((c) => tab === 'all' || c.status === 'open');
  return (
    <div className="page">
      <PageHead
        title="Consignments"
        subtitle="Every batch you’ve sent out, with its signed agreement and receipt. Start one by selecting works in your inventory."
        actions={
          <a className="btn primary" href={href('/inventory?filter=available')}>
            <FileSignature /> New consignment
          </a>
        }
      />
      <div className="toolbar">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            {
              value: 'open',
              label: 'Open',
              count: (data ?? []).filter((c) => c.status === 'open').length,
            },
            { value: 'all', label: 'All', count: data?.length ?? 0 },
          ]}
        />
      </div>
      <div className="card">
        {list.length === 0 ? (
          <Empty
            icon={<FileSignature />}
            title={tab === 'open' ? 'No open consignments' : 'No consignments yet'}
          >
            Select works in your inventory and press <b>Consign</b>. Easelkeep prints the agreement
            and receipt for you.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Place</th>
                  <th>Delivered</th>
                  <th>Out for</th>
                  <th className="right">Works out</th>
                  <th className="right">Sold</th>
                  <th className="right">Retail value</th>
                  <th>Agreement</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr
                    key={c.id}
                    className="clickable"
                    onClick={() => navigate(`/consignment/${c.id}`)}
                  >
                    <td className="num" style={{ fontWeight: 650 }}>
                      {c.number}
                    </td>
                    <td>{c.locationName}</td>
                    <td className="nowrap">{fmtDate(c.dateOut)}</td>
                    <td>
                      {c.status === 'open' ? (
                        <DaysOut since={c.dateOut} />
                      ) : (
                        <span className="muted">Closed</span>
                      )}
                    </td>
                    <td className="right num">
                      {c.outCount} <span className="muted">/ {c.lineCount}</span>
                    </td>
                    <td className="right num">{c.soldCount}</td>
                    <td className="right num">{money(c.retailValue, settings.currency)}</td>
                    <td>
                      {c.signedAt ? (
                        <span className="pill good">
                          <CheckCircle2 /> Signed
                        </span>
                      ) : (
                        <span className="pill warn">Unsigned</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function ConsignmentDetail({ id }: { id: string }) {
  const app = useApp();
  const { db, platform, settings } = app;
  const cur = settings.currency;
  const { data } = useLive(
    async (d) => {
      const c = await getConsignment(d, id);
      if (!c) return null;
      return { c, docs: await listDocuments(d, { consignmentId: id }) };
    },
    [id],
  );
  const [picked, setPicked] = useState<Set<string>>(new Set());

  if (data === undefined) return <div className="page" />;
  if (data === null)
    return (
      <div className="page">
        <Empty title="This consignment no longer exists" />
      </div>
    );
  const { c, docs } = data;
  const law = lawFor(c.region);
  const out = c.lines.filter((l) => !l.returnedAt && !l.saleId);
  const toggle = (itemId: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(itemId)) n.delete(itemId);
      else n.add(itemId);
      return n;
    });
  const agreement = docs.find((d) => d.kind === 'agreement');
  const receipt = docs.find((d) => d.kind === 'receipt');
  const regenerate = () =>
    app.attempt(
      () => makeConsignmentPaperwork({ db, platform, settings }, c.id),
      'Paperwork updated',
    );

  return (
    <div className="page">
      <a className="back" href={href('/consignments')}>
        <ArrowLeft size={15} /> Consignments
      </a>
      <PageHead
        eyebrow={`Consignment ${c.number}`}
        title={
          <a href={href(`/place/${c.locationId}`)} style={{ textDecoration: 'none' }}>
            {c.location.name}
          </a>
        }
        subtitle={`Delivered ${fmtDate(c.dateOut, true)}${c.status === 'open' ? ` · out ${daysLabel(daysBetween(c.dateOut))}` : ' · closed'}${c.termEnd ? ` · term ends ${fmtDate(c.termEnd, true)}` : ''}`}
        actions={
          <>
            <button
              className="btn"
              onClick={() => app.attempt(() => markSigned(db, c.id, c.signedAt ? null : undefined))}
            >
              <CheckCircle2 /> {c.signedAt ? `Signed ${fmtDate(c.signedAt)}` : 'Mark as signed'}
            </button>
          </>
        }
      />

      <div className="stats" style={{ marginBottom: 22 }}>
        <div className="card stat">
          <span className="stat-label">Works out</span>
          <span className="stat-value">
            {c.totals.out}
            <span className="muted" style={{ fontSize: 18 }}>
              {' '}
              / {c.lines.length}
            </span>
          </span>
          <span className="stat-note">
            {c.totals.sold} sold · {c.totals.returned} returned
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Retail value</span>
          <span className="stat-value">{money(c.totals.retail, cur)}</span>
          <span className="stat-note">Your share {money(c.totals.artistNet, cur)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Commission</span>
          <span className="stat-value">{percent(c.commissionPct)}</span>
          <span className="stat-note">Paid within {c.paymentDays} days of sale</span>
        </div>
        <div className="card stat">
          <span className="stat-label">Paperwork</span>
          <div className="btn-row" style={{ marginTop: 8 }}>
            {agreement && (
              <button
                className="btn small"
                onClick={() => app.attempt(() => platform.openFile(agreement.path))}
              >
                <FileText /> Agreement
              </button>
            )}
            {receipt && (
              <button
                className="btn small"
                onClick={() => app.attempt(() => platform.openFile(receipt.path))}
              >
                <FileText /> Receipt
              </button>
            )}
            <button
              className="btn small ghost icon"
              title="Print again with current details"
              aria-label="Regenerate paperwork"
              onClick={regenerate}
            >
              <RefreshCw />
            </button>
            {platform.kind === 'desktop' && agreement && (
              <button
                className="btn small ghost icon"
                aria-label="Show in folder"
                onClick={() => app.attempt(() => platform.revealInFolder(agreement.path))}
              >
                <FolderOpen />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className={`callout ${law ? 'law' : 'warn'}`} style={{ marginBottom: 22 }}>
        <Scale />
        <div>
          {law ? (
            <>
              <b>{law.name}:</b> {lawSummary(law)} The agreement cites {law.citation}.
            </>
          ) : (
            <>
              <b>{stateName(c.region) || 'No state'}:</b> no artist-consignment statute found; the
              agreement records a true consignment.
            </>
          )}
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Schedule of works</h3>
          <div className="btn-row">
            {picked.size === 1 && (
              <button
                className="btn small"
                onClick={() =>
                  app.openDialog((close) => (
                    <SaleDialog
                      itemId={[...picked][0]!}
                      close={() => {
                        close();
                        setPicked(new Set());
                      }}
                    />
                  ))
                }
              >
                <Banknote /> Mark sold
              </button>
            )}
            <button
              className="btn small"
              disabled={picked.size === 0}
              onClick={async () => {
                await app.attempt(
                  () => returnItems(db, c.id, [...picked]),
                  `${plural(picked.size, 'work')} marked as returned`,
                );
                setPicked(new Set());
              }}
            >
              <Undo2 /> Mark returned
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Select all out"
                    checked={out.length > 0 && picked.size === out.length}
                    onChange={(e) =>
                      setPicked(e.target.checked ? new Set(out.map((l) => l.itemId)) : new Set())
                    }
                  />
                </th>
                <th>Work</th>
                <th>Edition</th>
                <th className="right">Retail</th>
                <th className="right">Your share</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {c.lines.map((l) => {
                const isOut = !l.returnedAt && !l.saleId;
                return (
                  <tr key={l.id}>
                    <td>
                      {isOut && (
                        <input
                          type="checkbox"
                          checked={picked.has(l.itemId)}
                          onChange={() => toggle(l.itemId)}
                          aria-label={`Select ${l.title}`}
                        />
                      )}
                    </td>
                    <td>
                      <a
                        className="row"
                        href={href(`/work/${l.workId}`)}
                        style={{ textDecoration: 'none' }}
                      >
                        <Thumb src={l.imageThumb} size={42} />
                        <div>
                          <div style={{ fontWeight: 600 }}>{l.title}</div>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {[l.inventoryNo, l.medium, dimensions(l)].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </a>
                    </td>
                    <td>
                      {editionLabel(l.editionNo, l.isAp, l.editionSize, l.apCount) || 'Unique'}
                    </td>
                    <td className="right num">{money(l.retailPrice, cur)}</td>
                    <td className="right num">
                      {money(
                        l.retailPrice === null
                          ? null
                          : round2(l.retailPrice * (1 - c.commissionPct / 100)),
                        cur,
                      )}
                    </td>
                    <td>
                      {l.saleId ? (
                        <StatusPill status="sold" />
                      ) : l.returnedAt ? (
                        <span className="pill">Returned {fmtDate(l.returnedAt)}</span>
                      ) : (
                        <StatusPill status="consigned" label="Out" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {c.notes && (
        <div className="card pad section">
          <h3>Additional terms</h3>
          <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{c.notes}</p>
        </div>
      )}
    </div>
  );
}
