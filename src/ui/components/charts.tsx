import { useState } from 'react';
import { fmtDate, money } from '../../domain/format';
import { useApp } from '../context';

function niceMax(v: number): number {
  if (v <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * pow;
}

function compact(v: number): string {
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  return v.toLocaleString('en-US');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Monthly sales, one hue, columns from a single baseline. */
export function SalesColumns({ data }: { data: { month: string; total: number }[] }) {
  const { settings } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 560;
  const H = 168;
  const pad = { l: 40, r: 6, t: 14, b: 22 };
  const max = niceMax(Math.max(...data.map((d) => d.total)));
  const band = (W - pad.l - pad.r) / data.length;
  const bw = Math.min(24, band * 0.56);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const peak = data.reduce((best, d, i) => (d.total > (data[best]?.total ?? 0) ? i : best), 0);
  const label = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1] ?? m;

  if (table) {
    return (
      <div>
        <table className="data">
          <thead>
            <tr>
              <th>Month</th>
              <th className="right">Sales</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month}>
                <td>
                  {label(d.month)} {d.month.slice(0, 4)}
                </td>
                <td className="right num">{money(d.total, settings.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn ghost small" onClick={() => setTable(false)}>
          Show chart
        </button>
      </div>
    );
  }

  return (
    <div className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sales by month for the last 12 months">
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--line)"
              strokeWidth={1}
            />
            <text className="chart-axis" x={pad.l - 8} y={y(t) + 3.5} textAnchor="end">
              {compact(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + band * i + band / 2;
          const top = y(d.total);
          const h = Math.max(0, H - pad.b - top);
          const r = Math.min(4, h);
          const x = cx - bw / 2;
          const base = H - pad.b;
          return (
            <g key={d.month} onMouseEnter={() => setHover(i)}>
              <rect
                x={pad.l + band * i}
                y={pad.t}
                width={band}
                height={H - pad.t - pad.b}
                fill="transparent"
              />
              {h > 0 && (
                <path
                  d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z`}
                  fill="var(--chart)"
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )}
              <text className="chart-axis" x={cx} y={H - 6} textAnchor="middle">
                {label(d.month)}
              </text>
              {i === peak && d.total > 0 && hover === null && (
                <text
                  x={cx}
                  y={top - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill="var(--ink)"
                  fontFamily="var(--sans)"
                >
                  {compact(d.total)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div
          className="tip"
          style={{
            left: `${((pad.l + band * hover + band / 2) / W) * 100}%`,
            top: `${(y(data[hover].total) / H) * 100}%`,
          }}
        >
          {label(data[hover].month)} {data[hover].month.slice(0, 4)} ·{' '}
          <b>{money(data[hover].total, settings.currency)}</b>
        </div>
      )}
      <button className="btn ghost small" style={{ marginTop: 4 }} onClick={() => setTable(true)}>
        Show as table
      </button>
    </div>
  );
}

/** Price over time: 2px line, a wash beneath, the latest price at the end. */
export function PriceLine({
  points,
}: {
  points: { price: number; effectiveAt: string; note: string | null }[];
}) {
  const { settings } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;
  const W = 300;
  const H = 70;
  const pad = { l: 4, r: 56, t: 10, b: 10 };
  const prices = points.map((p) => p.price);
  const lo = Math.min(...prices) * 0.9;
  const hi = Math.max(...prices) * 1.05;
  const x = (i: number) => pad.l + ((W - pad.l - pad.r) * i) / (points.length - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo || 1));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.price)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const last = points.length - 1;
  return (
    <div
      className="chart"
      onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const rel = ((e.clientX - rect.left) / rect.width) * W;
        const i = Math.round(((rel - pad.l) / (W - pad.l - pad.r)) * last);
        setHover(Math.max(0, Math.min(last, i)));
      }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Price history: ${points.map((p) => money(p.price, settings.currency)).join(', ')}`}
      >
        <path d={area} fill="var(--chart)" opacity={0.1} />
        <path
          d={line}
          fill="none"
          stroke="var(--chart)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={pad.t - 4}
            y2={H - pad.b}
            stroke="var(--line-strong)"
            strokeWidth={1}
          />
        )}
        <circle
          cx={x(hover ?? last)}
          cy={y(points[hover ?? last]!.price)}
          r={4.5}
          fill="var(--chart)"
          stroke="var(--surface)"
          strokeWidth={2}
        />
        <text
          x={x(last) + 9}
          y={y(points[last]!.price) + 4}
          fontSize={12}
          fontWeight={600}
          fill="var(--ink)"
          fontFamily="var(--sans)"
        >
          {money(points[last]!.price, settings.currency)}
        </text>
      </svg>
      {hover !== null && (
        <div
          className="tip"
          style={{
            left: `${(x(hover) / W) * 100}%`,
            top: `${(y(points[hover]!.price) / H) * 100}%`,
          }}
        >
          {fmtDate(points[hover]!.effectiveAt)} ·{' '}
          <b>{money(points[hover]!.price, settings.currency)}</b>
          {points[hover]!.note ? (
            <span style={{ opacity: 0.75 }}> · {points[hover]!.note}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
