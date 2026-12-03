import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Info, Loader2, X } from 'lucide-react';

export function Card({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'article';
}) {
  return <Tag className={`glass-card ${className}`}>{children}</Tag>;
}

export function SectionHeader({
  title,
  action,
  subtitle,
}: {
  title: string;
  action?: ReactNode;
  subtitle?: string;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="section-title">{title}</h2>
        {subtitle ? <p className="muted mt-1 text-xs leading-relaxed">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'teal' | 'warning' | 'danger';
  className?: string;
}) {
  const toneClass =
    tone === 'accent'
      ? 'chip-accent'
      : tone === 'teal'
        ? 'chip-teal'
        : tone === 'warning'
          ? 'chip-warning'
          : tone === 'danger'
            ? 'chip-danger'
            : '';
  return <span className={`chip ${toneClass} ${className}`}>{children}</span>;
}

export function Button({
  children,
  variant = 'primary',
  loading,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
}) {
  const cls = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
  }[variant];
  return (
    <button className={`${cls} ${className}`} {...props} disabled={props.disabled || loading}>
      {loading ? <Loader2 size={17} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  full = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  full?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const timer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    }, 80);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener('keydown', handleKey);
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button
        className="absolute inset-0 h-full w-full cursor-default bg-midnight-950/70 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close dialog"
        tabIndex={-1}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`glass-card relative z-10 flex w-full max-w-[520px] flex-col overflow-hidden rounded-b-none sm:rounded-b-3xl ${
          full ? 'h-[92dvh] sm:h-auto sm:max-h-[88vh]' : 'max-h-[92dvh]'
        } animate-fade-up`}
      >
        <div className="flex items-center justify-between gap-3 border-b px-5 py-4 hairline">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="icon-button !h-9 !w-9" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="border-t px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] hairline">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-5" role="presentation">
      <button className="absolute inset-0 bg-midnight-950/75 backdrop-blur-sm" onClick={onCancel} aria-label="Close" tabIndex={-1} />
      <div role="alertdialog" aria-modal="true" aria-label={title} className="glass-card relative z-10 w-full max-w-sm p-5 animate-fade-up">
        <div className={`mb-3 flex h-11 w-11 items-center justify-center rounded-2xl ${danger ? 'bg-rose-500/15 text-rose-400' : 'bg-electric-500/15 text-electric-400'}`}>
          <AlertTriangle size={21} />
        </div>
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="muted mt-2 text-sm leading-relaxed">{body}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-[52px] items-center justify-between gap-4 py-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description ? <span className="muted mt-0.5 block text-xs leading-relaxed">{description}</span> : null}
      </span>
      <span className="relative shrink-0">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          disabled={disabled}
        />
        <span className="block h-7 w-12 rounded-full border border-[color:var(--border)] bg-slate-500/25 transition peer-checked:border-electric-400/50 peer-checked:bg-electric-500/80 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-electric-400" />
        <span className="pointer-events-none absolute start-1 top-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5" />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div>
      {label ? <span className="label">{label}</span> : null}
      <div className="flex flex-wrap gap-1 rounded-2xl border p-1 hairline" style={{ background: 'color-mix(in srgb, var(--surface-solid) 72%, transparent)' }}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`min-h-[38px] flex-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
              value === option.value
                ? 'bg-electric-500 text-white shadow'
                : 'muted hover:text-[color:var(--text)]'
            }`}
            aria-pressed={value === option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-3xl border hairline bg-[color:var(--surface-solid)]/60 text-[color:var(--accent)]">
        {icon ?? <Info size={24} />}
      </div>
      <h3 className="text-base font-bold">{title}</h3>
      {body ? <p className="muted mt-1.5 max-w-xs text-sm leading-relaxed">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function Stat({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border p-3 hairline" style={{ background: 'color-mix(in srgb, var(--surface-solid) 70%, transparent)' }}>
      <div className="muted text-[11px] font-semibold uppercase tracking-wide">{label}</div>
      <div className={`mt-1 text-xl font-extrabold tabular-nums ${accent ? 'text-[color:var(--accent)]' : ''}`}>{value}</div>
      {sub ? <div className="muted mt-0.5 text-[11px]">{sub}</div> : null}
    </div>
  );
}

export function InfoCallout({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warning' | 'success' | 'danger';
}) {
  const styles = {
    info: 'border-electric-400/20 bg-electric-500/8 text-[color:var(--text)]',
    warning: 'border-amber-400/25 bg-amber-400/8',
    success: 'border-emerald-400/25 bg-emerald-400/8',
    danger: 'border-rose-400/25 bg-rose-400/8',
  }[tone];
  return <div className={`rounded-2xl border px-3.5 py-3 text-xs leading-relaxed ${styles}`}>{children}</div>;
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="mt-1 text-xs font-medium text-rose-400">{children}</p>;
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3 pt-[calc(20px+env(safe-area-inset-top))]">
      <div>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{title}</h1>
        {subtitle ? <p className="muted mt-1 max-w-xs text-xs leading-relaxed">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

type ToastType = 'success' | 'error' | 'info';
interface ToastMessage {
  id: number;
  message: string;
  type: ToastType;
}
let toastCounter = 0;
const toastListeners = new Set<(toast: ToastMessage) => void>();

export function toast(message: string, type: ToastType = 'success'): void {
  const item = { id: ++toastCounter, message, type };
  for (const listener of toastListeners) listener(item);
}

export function ToastHost() {
  const [messages, setMessages] = useState<ToastMessage[]>([]);
  useEffect(() => {
    const listener = (item: ToastMessage) => {
      setMessages((current) => [...current.slice(-2), item]);
      window.setTimeout(() => {
        setMessages((current) => current.filter((message) => message.id !== item.id));
      }, 3200);
    };
    toastListeners.add(listener);
    return () => {
      toastListeners.delete(listener);
    };
  }, []);
  if (!messages.length) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(68px+env(safe-area-inset-top))] z-[120] flex flex-col items-center gap-2 px-4">
      {messages.map((message) => (
        <div
          key={message.id}
          role="status"
          className="glass-card flex max-w-sm items-center gap-2.5 px-4 py-3 text-sm font-medium shadow-xl animate-fade-up"
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full ${
              message.type === 'success'
                ? 'bg-emerald-500/15 text-emerald-400'
                : message.type === 'error'
                  ? 'bg-rose-500/15 text-rose-400'
                  : 'bg-electric-500/15 text-electric-400'
            }`}
          >
            {message.type === 'success' ? <Check size={14} /> : message.type === 'error' ? <AlertTriangle size={14} /> : <Info size={14} />}
          </span>
          {message.message}
        </div>
      ))}
    </div>,
    document.body,
  );
}
