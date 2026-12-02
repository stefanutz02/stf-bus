import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import clsx from '../lib/clsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'signal';

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode }) {
  const variants: Record<Variant, string> = {
    primary: 'bg-granit text-white hover:bg-granit-2 shadow-[inset_0_-2px_0_rgb(0_0_0/0.25)]',
    secondary: 'bg-hartie text-granit border border-linie hover:border-piatra-2',
    ghost: 'text-granit hover:bg-ceata-2',
    danger: 'bg-hartie text-caramida border border-caramida/40 hover:bg-caramida hover:text-white',
    signal: 'bg-santier text-granit hover:brightness-95 shadow-[inset_0_-2px_0_rgb(0_0_0/0.15)]',
  };
  const sizes = { sm: 'h-8 px-2.5 text-sm gap-1.5', md: 'h-10 px-3.5 text-[0.95rem] gap-2', lg: 'h-12 px-5 text-base gap-2' };
  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center rounded-lg font-semibold transition-[background,border,color,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="mb-1.5 block text-sm font-semibold text-granit-2">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-piatra">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-semibold text-caramida">{error}</span>}
    </label>
  );
}

const inputCls =
  'h-10 w-full rounded-lg border border-linie bg-hartie px-3 text-[0.95rem] text-granit placeholder:text-piatra-2 transition-colors focus:border-granit focus:outline-none';

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={clsx(inputCls, className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={clsx(inputCls, 'appearance-auto pr-2', className)} {...rest}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-lg py-1.5 text-left"
    >
      <span>
        <span className="block text-[0.95rem] font-semibold">{label}</span>
        {description && <span className="block text-xs text-piatra">{description}</span>}
      </span>
      <span className={clsx('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-brad' : 'bg-linie')}>
        <span className={clsx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
      </span>
    </button>
  );
}

export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('rounded-xl border border-linie bg-hartie', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-linie px-4 py-3">
          <h2 className="text-[0.95rem] font-bold">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-linie p-5">
      {icon && <div className="text-piatra">{icon}</div>}
      <p className="font-bold">{title}</p>
      {children && <div className="text-sm text-piatra">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={clsx(
        'm-auto w-[calc(100%-2rem)] rounded-2xl bg-hartie p-0 text-granit shadow-float backdrop:bg-granit/45 backdrop:backdrop-blur-[2px]',
        wide ? 'max-w-3xl' : 'max-w-lg',
      )}
    >
      {open && (
        <div className="rise-in">
          <header className="flex items-center justify-between border-b border-linie px-5 py-4">
            <h2 className="text-lg font-bold">{title}</h2>
            <button onClick={onClose} className="rounded-md p-1 text-piatra hover:bg-ceata" aria-label="Închide">
              <X size={20} />
            </button>
          </header>
          <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-linie px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

/* Notificări scurte */
type Toast = { id: number; kind: 'ok' | 'error' | 'info'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="rise-in pointer-events-auto flex items-start gap-2.5 rounded-xl bg-granit px-4 py-3 text-sm text-white shadow-float">
            {t.kind === 'ok' && <CheckCircle2 size={18} className="mt-px shrink-0 text-brad-viu" />}
            {t.kind === 'error' && <AlertTriangle size={18} className="mt-px shrink-0 text-santier" />}
            {t.kind === 'info' && <Info size={18} className="mt-px shrink-0 text-white/70" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Rulează o acțiune async și afișează eroarea ca notificare */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        if (okText) toast('ok', okText);
        return r;
      } catch (e) {
        toast('error', (e as Error).message);
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}
