import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

const PATHS: Record<string, string> = {
  dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  recipes: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11M9 8h6',
  planner: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4',
  lists: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  ingredients: 'M12 21c-5 0-8-4-8-9 5 0 8 3 8 9zM12 21c5 0 8-4 8-9-5 0-8 3-8 9zM12 14V3M12 7c2 0 3-1 4-3',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-10',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  print: 'M7 9V4h10v5M7 18H4v-8h16v8h-3M7 14h10v6H7z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4 4',
  pot: 'M5 11h14v5a4 4 0 01-4 4H9a4 4 0 01-4-4zM3 11h18M9 8c-1-1 1-2 0-4M14 8c-1-1 1-2 0-4',
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d={PATHS[name]} />
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: string };

export function Button({ variant = 'secondary', icon, children, className = '', ...rest }: ButtonProps) {
  const styles = {
    primary: 'bg-accent text-accent-ink border-transparent hover:brightness-110',
    secondary: 'bg-surface border-line hover:bg-soft',
    ghost: 'border-transparent text-muted hover:bg-soft hover:text-ink',
    danger: 'border-transparent text-danger hover:bg-soft',
  }[variant];
  return (
    <button type="button" className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 font-medium transition disabled:pointer-events-none disabled:opacity-40 ${styles} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={`rounded-lg p-1.5 text-muted transition hover:bg-soft hover:text-ink disabled:opacity-30 ${className}`} {...rest}>
      <Icon name={icon} size={16} />
    </button>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="no-print mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </header>
  );
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 rounded-full bg-accent-soft p-3 text-accent"><Icon name="pot" size={28} /></div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 flex flex-col items-center gap-3 text-muted">{children}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose(); }} className={`card rise m-auto max-h-[88vh] w-full p-6 text-ink shadow-2xl backdrop:bg-black/40 ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </div>
      {children}
    </dialog>
  );
}
