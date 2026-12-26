// Small shared UI pieces.
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { domainById } from '../data/domains';
import type { DomainId } from '../types';

export function Bar({ value, className = '', tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'muted' }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-ink-700 ${className}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${tone === 'accent' ? 'bg-accent' : 'bg-gray-400'}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Ring({ value, size = 96, label, sub }: { value: number; size?: number; label?: string; sub?: string }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Score'} ${Math.round(v)} percent`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#263041" strokeWidth="8" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#10B981" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-xl font-semibold text-white">{Math.round(v)}%</span>
        {sub && <span className="text-[10px] uppercase tracking-wider text-gray-400">{sub}</span>}
      </div>
    </div>
  );
}

export function DomainTag({ domain, objective }: { domain: DomainId; objective?: string }) {
  const d = domainById.get(domain);
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-ink-600 bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-gray-300">
      <span className="text-accent">D{domain}</span>
      {objective ? `obj ${objective}` : d?.short}
    </span>
  );
}

export function DoneBadge({ done, label = 'Completed' }: { done: boolean; label?: string }) {
  if (!done) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent-soft">
      <Check size={13} aria-hidden /> {label}
    </span>
  );
}

export function PageHeader({ eyebrow, title, children, aside }: { eyebrow?: ReactNode; title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && <div className="mb-2 flex flex-wrap items-center gap-2">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
        {children && <div className="mt-2 text-[15px] leading-relaxed text-gray-300">{children}</div>}
      </div>
      {aside}
    </header>
  );
}

export function Callout({ tone = 'info', title, children }: { tone?: 'info' | 'success' | 'warn' | 'error'; title?: string; children: ReactNode }) {
  const tones = {
    info: 'border-ink-600 bg-ink-800 text-gray-200',
    success: 'border-accent/50 bg-accent/10 text-emerald-100',
    warn: 'border-amber-500/40 bg-amber-950/30 text-amber-100',
    error: 'border-red-500/40 bg-red-950/30 text-red-100',
  } as const;
  return (
    <div className={`rounded-lg border px-4 py-3 text-sm leading-relaxed ${tones[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <p className="mb-1 font-semibold">{title}</p>}
      {children}
    </div>
  );
}

/** Progressive hints: each click reveals the next, more explicit hint. */
export function Hints({ hints, shown, onReveal }: { hints: string[]; shown: number; onReveal: () => void }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="label">Hints {shown > 0 ? `${Math.min(shown, hints.length)}/${hints.length}` : ''}</p>
        <button type="button" className="btn-ghost min-h-[32px] px-3 text-xs" onClick={onReveal} disabled={shown >= hints.length}>
          {shown === 0 ? 'I am stuck' : shown >= hints.length ? 'No more hints' : 'Next hint'}
        </button>
      </div>
      {shown > 0 && (
        <ol className="mt-3 space-y-2 text-sm text-gray-200">
          {hints.slice(0, shown).map((h, i) => (
            <li key={i} className="flex gap-2">
              <span className="font-mono text-accent">{i + 1}.</span>
              <span>{h}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function ScenarioText({ lines }: { lines: string[] }) {
  return (
    <div className="prose-tight max-w-3xl text-[15px] leading-relaxed text-gray-300">
      {lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  );
}
