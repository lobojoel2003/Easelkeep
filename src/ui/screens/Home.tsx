import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Camera,
  Clock,
  Home as HomeIcon,
  Mail,
  MapPin,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { homeStats, outByPlace, recentActivity, salesByMonth } from '../../domain/dashboard';
import { daysLabel, fmtDate, money } from '../../domain/format';
import { owed, unpaidByPayer, daysOverdue } from '../../domain/sales';
import { daysBetween, plural } from '../../domain/util';
import { listWorks } from '../../domain/works';
import { useApp, useLive } from '../context';
import { href } from '../router';
import { SalesColumns } from '../components/charts';
import { Empty, Thumb } from '../components/ui';
import { PaymentDialog, ReminderDialog } from '../dialogs/SaleDialogs';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function Home({ onAddPhotos }: { onAddPhotos: () => void }) {
  const app = useApp();
  const { settings } = app;
  const { data } = useLive(async (db) => {
    const [stats, places, unpaid, activity, months, review] = await Promise.all([
      homeStats(db),
      outByPlace(db),
      unpaidByPayer(db),
      recentActivity(db, 7),
      salesByMonth(db, 12),
      listWorks(db).then((w) => w.filter((x) => x.needsReview)),
    ]);
    return { stats, places, unpaid, activity, months, review };
  });
  if (!data) return <div className="page" />;
  const { stats, places, unpaid, activity, months, review } = data;
  const first = settings.artistName.split(' ')[0];
  const cur = settings.currency;

  const summary: string[] = [];
  if (stats.out)
    summary.push(
      `${plural(stats.out, 'piece')} ${stats.out === 1 ? 'is' : 'are'} out at ${plural(places.length, 'place')}.`,
    );
  if (unpaid.length) {
    summary.push(
      `${unpaid.length === 1 ? unpaid[0]!.locationName : `${unpaid.length} payers`} ${unpaid.length === 1 ? 'owes' : 'owe'} you ${money(stats.owed, cur)}.`,
    );
  }
  if (!summary.length)
    summary.push(
      stats.works
        ? 'Everything is in the studio and every sale is paid.'
        : 'Let’s add your first piece.',
    );

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{fmtDate(new Date().toISOString().slice(0, 10), true)}</div>
          <h1>
            {greeting()}
            {first ? `, ${first}` : ''}
          </h1>
          <p className="subtitle">{summary.join(' ')}</p>
        </div>
        <div className="btn-row">
          <button className="btn primary" onClick={onAddPhotos}>
            <Camera /> Add from photos
          </button>
        </div>
      </header>

      <div className="stats">
        <a className="card stat" href={href('/inventory?filter=available')}>
          <span className="stat-label">
            <HomeIcon /> In the studio
          </span>
          <span className="stat-value">{stats.inStudio}</span>
          <span className="stat-note">of {plural(stats.pieces, 'piece')} you’ve made</span>
        </a>
        <a className="card stat" href={href('/places')}>
          <span className="stat-label">
            <MapPin /> Out on consignment
          </span>
          <span className="stat-value">{stats.out}</span>
          <span className="stat-note">{money(stats.outValue, cur)} at retail</span>
        </a>
        <a className="card stat" href={href('/sales')}>
          <span className="stat-label">
            <Banknote /> Owed to you
          </span>
          <span className="stat-value">{money(stats.owed, cur)}</span>
          <span className={`stat-note ${stats.overdue ? 'alert' : ''}`}>
            {stats.overdue
              ? `${money(stats.overdue, cur)} overdue`
              : stats.owed
                ? 'Nothing overdue'
                : 'All paid up'}
          </span>
        </a>
        <a className="card stat" href={href('/sales?tab=all')}>
          <span className="stat-label">
            <TrendingUp /> Sold this year
          </span>
          <span className="stat-value">{money(stats.soldThisYear, cur)}</span>
          <span className="stat-note">{plural(stats.soldCountThisYear, 'sale')}</span>
        </a>
      </div>

      {review.length > 0 && (
        <section className="section">
          <div className="card pad" style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div className="thumb-stack">
              {review.slice(0, 5).map((w) => (
                <Thumb key={w.id} src={w.imageThumb} size={52} />
              ))}
            </div>
            <div className="grow">
              <div style={{ fontWeight: 650 }}>
                <Sparkles size={15} style={{ verticalAlign: -2, color: 'var(--accent)' }} />{' '}
                {plural(review.length, 'new record')} from your photos
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                Easelkeep filled in what it could from the file names and cameras. Give them a quick
                look.
              </div>
            </div>
            <a className="btn" href={href('/inventory?filter=review')}>
              Review <ArrowRight />
            </a>
          </div>
        </section>
      )}

      <div className="grid-2 section">
        <section>
          <div className="section-head">
            <h2>Out in the world</h2>
            <a className="btn ghost small" href={href('/places')}>
              All places <ArrowRight />
            </a>
          </div>
          {places.length === 0 ? (
            <div className="card">
              <Empty icon={<MapPin />} title="Nothing is out right now">
                Select works in your inventory and press <b>Consign</b> to send them to a gallery
                with an agreement and receipt.
              </Empty>
            </div>
          ) : (
            <div
              className="place-grid"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}
            >
              {places.map((p) => {
                const days = daysBetween(p.oldestOut);
                return (
                  <a
                    key={p.locationId}
                    className="card place-card"
                    href={href(`/place/${p.locationId}`)}
                  >
                    <div className="row between top">
                      <div className="grow">
                        <div className="name">{p.name}</div>
                        <div className="where">
                          {[p.city, p.region].filter(Boolean).join(', ') || p.kind}
                        </div>
                      </div>
                      {p.owed > 0 && <span className="pill sold">{money(p.owed, cur)} owed</span>}
                    </div>
                    <div className="thumb-stack">
                      {p.thumbs.slice(0, 6).map((t) => (
                        <Thumb key={t.workId} src={t.thumb} size={46} alt={t.title} />
                      ))}
                      {p.thumbs.length > 6 && (
                        <div
                          className="thumb placeholder"
                          style={{ width: 46, height: 46, fontSize: 12, fontWeight: 650 }}
                        >
                          +{p.thumbs.length - 6}
                        </div>
                      )}
                    </div>
                    <div className="row between">
                      <span className="kv">
                        <span>
                          <b>{p.count}</b> {p.count === 1 ? 'piece' : 'pieces'}
                        </span>
                        <span>
                          <b>{money(p.value, cur)}</b> retail
                        </span>
                      </span>
                      <span
                        className={`days ${days >= 120 ? 'long' : ''}`}
                        title={`Since ${fmtDate(p.oldestOut)}`}
                      >
                        <Clock /> {daysLabel(days)}
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <div className="section-head">
            <h2>Awaiting payment</h2>
            <a className="btn ghost small" href={href('/sales')}>
              Sales <ArrowRight />
            </a>
          </div>
          <div className="card">
            {unpaid.length === 0 ? (
              <Empty icon={<Banknote />} title="Every sale is paid">
                When a gallery sells something, it shows up here until the money arrives.
              </Empty>
            ) : (
              <div className="list">
                {unpaid.map((g) => (
                  <div
                    key={g.locationId ?? g.sales[0]!.id}
                    className="list-item"
                    style={{ alignItems: 'flex-start' }}
                  >
                    <div className="thumb-stack" style={{ paddingTop: 2 }}>
                      {g.sales.slice(0, 3).map((s) => (
                        <Thumb key={s.id} src={s.imageThumb} size={38} />
                      ))}
                    </div>
                    <div className="grow">
                      <div className="list-title truncate">{g.locationName}</div>
                      <div className="list-sub">
                        {g.sales.length === 1 ? g.sales[0]!.title : plural(g.sales.length, 'sale')}{' '}
                        · sold {daysLabel(g.oldestDays)} ago
                      </div>
                      <div className="row" style={{ marginTop: 8, gap: 6 }}>
                        <button
                          className="btn small"
                          onClick={() =>
                            app.openDialog((close) => <ReminderDialog group={g} close={close} />)
                          }
                        >
                          <Mail /> Remind
                        </button>
                        {g.sales.length === 1 && (
                          <button
                            className="btn small ghost"
                            onClick={() =>
                              app.openDialog((close) => (
                                <PaymentDialog sale={g.sales[0]!} close={close} />
                              ))
                            }
                          >
                            Paid
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="amount">{money(g.total, cur)}</div>
                      {g.maxOverdue > 0 ? (
                        <span className="pill bad">
                          <AlertCircle /> {g.maxOverdue}d overdue
                        </span>
                      ) : (
                        <span className="pill">
                          due {fmtDate(g.sales.map((s) => s.dueDate ?? '').sort()[0] ?? null)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {unpaid.length > 0 && (
            <p className="muted" style={{ fontSize: 12.5, margin: '10px 2px 0' }}>
              {money(
                unpaid.reduce(
                  (s, g) =>
                    s + g.sales.filter((x) => daysOverdue(x) > 0).reduce((a, x) => a + owed(x), 0),
                  0,
                ),
                cur,
              )}{' '}
              is past the payment date in its agreement.
            </p>
          )}
        </section>
      </div>

      <div className="grid-2 section">
        <section className="card">
          <div className="card-head">
            <h3>Sales by month</h3>
            <span className="muted" style={{ fontSize: 12.5 }}>
              Last 12 months · {cur}
            </span>
          </div>
          <div className="card-body">
            <SalesColumns data={months} />
          </div>
        </section>
        <section className="card">
          <div className="card-head">
            <h3>Recent activity</h3>
          </div>
          <div className="card-body">
            {activity.length === 0 ? (
              <Empty title="Nothing yet" />
            ) : (
              <ul className="timeline">
                {activity.map((a) => (
                  <li key={a.id}>
                    <span className="when">{fmtDate(a.date)}</span>
                    <span className={`node ${a.kind}`} />
                    <a href={href(`/work/${a.workId}`)} style={{ textDecoration: 'none' }}>
                      <div className="what">{a.title}</div>
                      <div className="detail">
                        {a.workTitle}
                        {a.detail ? ` · ${a.detail}` : ''}
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
