import { Clock, ImageIcon, X } from 'lucide-react';
import { useEffect, useId, type ReactNode } from 'react';
import { daysLabel, money } from '../../domain/format';
import { ITEM_STATUS_LABEL, type ItemStatus } from '../../domain/types';
import { daysBetween } from '../../domain/util';
import { useApp } from '../context';

export function PageHead(props: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="grow">
        {props.eyebrow && <div className="eyebrow">{props.eyebrow}</div>}
        <h1>{props.title}</h1>
        {props.subtitle && <p className="subtitle">{props.subtitle}</p>}
      </div>
      {props.actions && <div className="btn-row">{props.actions}</div>}
    </header>
  );
}

export function Thumb(props: {
  src: string | null | undefined;
  size?: number;
  alt?: string;
  palette?: string[];
  className?: string;
}) {
  const { platform } = useApp();
  const size = props.size ?? 44;
  const url = platform.imageUrl(props.src);
  if (!url) {
    const bg = props.palette?.length
      ? `linear-gradient(135deg, ${props.palette.join(', ')})`
      : undefined;
    return (
      <div
        className={`thumb placeholder ${props.className ?? ''}`}
        style={{ width: size, height: size, background: bg }}
      >
        {!bg && <ImageIcon size={Math.max(14, size / 3)} strokeWidth={1.5} />}
      </div>
    );
  }
  return (
    <div className={`thumb ${props.className ?? ''}`} style={{ width: size, height: size }}>
      <img src={url} alt={props.alt ?? ''} loading="lazy" draggable={false} />
    </div>
  );
}

export function StatusPill({ status, label }: { status: ItemStatus; label?: string }) {
  return <span className={`pill ${status}`}>{label ?? ITEM_STATUS_LABEL[status]}</span>;
}

export function Money({ value, cents }: { value: number | null | undefined; cents?: boolean }) {
  const { settings } = useApp();
  return <span className="num">{money(value, settings.currency, cents)}</span>;
}

export function DaysOut({ since, longAfter = 120 }: { since: string; longAfter?: number }) {
  const d = daysBetween(since);
  return (
    <span className={`days ${d >= longAfter ? 'long' : ''}`} title={`Out since ${since}`}>
      <Clock /> {daysLabel(d)}
    </span>
  );
}

export function Empty(props: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {props.icon}
      <h3>{props.title}</h3>
      {props.children && <div style={{ maxWidth: '46ch' }}>{props.children}</div>}
      {props.action && <div style={{ marginTop: 8 }}>{props.action}</div>}
    </div>
  );
}

export function Field(props: {
  label: string;
  hint?: ReactNode;
  span?: 1 | 2 | 3 | 4 | 6;
  children: ReactNode;
}) {
  return (
    <label className={`field ${props.span && props.span < 6 ? `s${props.span}` : ''}`}>
      <span>{props.label}</span>
      {props.children}
      {props.hint && <small>{props.hint}</small>}
    </label>
  );
}

export function MoneyInput(props: {
  value: number | null;
  onChange: (v: number | null) => void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const { settings } = useApp();
  const symbol =
    settings.currency === 'USD' || settings.currency === 'CAD' || settings.currency === 'AUD'
      ? '$'
      : settings.currency === 'EUR'
        ? '€'
        : settings.currency === 'GBP'
          ? '£'
          : '';
  return (
    <div className="input-affix">
      {symbol && <b className="pre">{symbol}</b>}
      <input
        className={`num ${symbol ? 'has-pre' : ''}`}
        inputMode="decimal"
        autoFocus={props.autoFocus}
        placeholder={props.placeholder ?? '0'}
        value={props.value ?? ''}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^0-9.]/g, '');
          props.onChange(raw === '' ? null : Number(raw));
        }}
      />
    </div>
  );
}

export function NumberInput(props: {
  value: number | null;
  onChange: (v: number | null) => void;
  suffix?: string;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <div className="input-affix">
      <input
        className={`num ${props.suffix ? 'has-post' : ''}`}
        type="number"
        min={props.min}
        max={props.max}
        step={props.step ?? 'any'}
        value={props.value ?? ''}
        onChange={(e) => props.onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
      {props.suffix && <b className="post">{props.suffix}</b>}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
  label?: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={props.value === o.value}
          className={props.value === o.value ? 'on' : ''}
          onClick={() => props.onChange(o.value)}
          type="button"
        >
          {o.label}
          {o.count !== undefined && <i>{o.count}</i>}
        </button>
      ))}
    </div>
  );
}

export function Modal(props: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div
        className={`modal ${props.wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{props.title}</h2>
            {props.subtitle && <p>{props.subtitle}</p>}
          </div>
          <button
            className="btn ghost icon small"
            onClick={props.onClose}
            aria-label="Close"
            type="button"
          >
            <X />
          </button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

export function Confirm(props: {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  close: () => void;
}) {
  return (
    <Modal
      title={props.title}
      onClose={props.close}
      footer={
        <>
          <button className="btn" onClick={props.close}>
            Cancel
          </button>
          <button
            className={`btn ${props.danger ? 'dark' : 'primary'}`}
            autoFocus
            onClick={async () => {
              await props.onConfirm();
              props.close();
            }}
          >
            {props.confirmLabel}
          </button>
        </>
      }
    >
      <div style={{ color: 'var(--ink-2)' }}>{props.body}</div>
    </Modal>
  );
}

export function Swatches({ colors }: { colors: string[] }) {
  if (!colors.length) return null;
  return (
    <div className="swatches" aria-label="Dominant colours">
      {colors.map((c) => (
        <span key={c} className="swatch" style={{ background: c }} title={c} />
      ))}
    </div>
  );
}
