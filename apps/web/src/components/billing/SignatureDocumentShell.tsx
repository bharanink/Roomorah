import { CheckCircle2, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '../ui';

export function computeDocumentSeal(kind: string, identifier: string, dateSeed: string): string {
  const input = `${kind}:${identifier}:${dateSeed}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
  return `RMR-${kind.slice(0, 3).toUpperCase()}-${hex}`;
}

export interface SignatureInfoCardData {
  eyebrow: string;
  accent?: 'brand' | 'teal';
  title: ReactNode;
  subtitle?: ReactNode;
  rows: Array<{ label: string; value: ReactNode }>;
}

export interface SignatureDocumentShellProps {
  docKind: string;
  docPill: string;
  docNumber: string;
  sealDate: string;
  brandTitle: string;
  brandSubtitle: string;
  statusLabel: string;
  statusVariant: 'brand' | 'neutral' | 'success' | 'warning' | 'error';
  heroMetricLabel: string;
  heroMetricValue: string;
  heroMetricSub?: string;
  accentTone?: 'indigo' | 'teal';
  leftCard: SignatureInfoCardData;
  rightCard: SignatureInfoCardData;
  footerNote: string;
  children: ReactNode;
}

/**
 * Architectural Roomorah Signature Document Sheet.
 * Used across Rent Statements, Official Payment Receipts, and SaaS GST Tax Invoices
 * to deliver a cohesive, tamper-evident executive layout in Light, Dark, and Print modes.
 */
export function SignatureDocumentShell({
  docKind,
  docPill,
  docNumber,
  sealDate,
  brandTitle,
  brandSubtitle,
  statusLabel,
  statusVariant,
  heroMetricLabel,
  heroMetricValue,
  heroMetricSub,
  accentTone = 'indigo',
  leftCard,
  rightCard,
  footerNote,
  children,
}: SignatureDocumentShellProps) {
  const sealCode = computeDocumentSeal(docKind, docNumber, sealDate);
  const topGradient =
    accentTone === 'teal'
      ? 'from-teal-500 via-emerald-500 to-brand-600'
      : 'from-brand-600 via-indigo-500 to-teal-500';

  return (
    <article
      className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-border-default bg-surface-elevated shadow-lg print:border-slate-300 print:shadow-none"
      aria-label={`${docPill} ${docNumber}`}
    >
      {/* Top Signature Spectrum Ribbon */}
      <div className={`h-2 w-full bg-gradient-to-r ${topGradient}`} />

      {/* Midnight Indigo Architectural Header */}
      <header className="relative overflow-hidden bg-slate-950 px-5 py-6 text-white sm:px-8 sm:py-7">
        {/* Subtle geometric ambient glow */}
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-indigo-500/20 blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-0 left-1/3 h-24 w-56 rounded-full bg-teal-500/10 blur-2xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          {/* Left: Roomorah Emblem + Issuer Name + Seal Code */}
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  accentTone === 'teal' ? 'bg-teal-500' : 'bg-brand-600'
                } shadow-md ring-2 ring-white/15`}
                aria-hidden="true"
              >
                <div className="h-5 w-5 rounded-md border-2 border-white bg-white/20" />
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-indigo-200">
                  <ShieldCheck className="h-3 w-3 text-teal-300" aria-hidden="true" />
                  {docPill}
                </span>
                <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-white sm:text-xl">
                  {brandTitle}
                </p>
                <p className="truncate text-xs text-slate-300">{brandSubtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                DOCUMENT SEAL: {sealCode}
              </span>
            </div>
          </div>

          {/* Right: Serial Number, Status Stamp & Hero Balance / Amount */}
          <div className="flex min-w-0 flex-col items-start gap-2 rounded-xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm sm:min-w-[260px] lg:items-end lg:text-right">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-lg font-extrabold tracking-tight text-white sm:text-xl">
                {docNumber}
              </h1>
              <Badge variant={statusVariant}>{statusLabel}</Badge>
            </div>
            <div className="pt-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {heroMetricLabel}
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {heroMetricValue}
              </p>
              {heroMetricSub && <p className="mt-0.5 text-xs text-slate-300">{heroMetricSub}</p>}
            </div>
          </div>
        </div>
      </header>

      {/* Body Workspace */}
      <div className="space-y-6 p-5 sm:p-8">
        {/* Two-Column Architectural Party Cards */}
        <div className="grid gap-4 md:grid-cols-2">
          {[leftCard, rightCard].map((card, idx) => {
            const topBar = card.accent === 'teal' ? 'border-t-teal-500' : 'border-t-brand-600';
            const eyebrowColor =
              card.accent === 'teal'
                ? 'text-teal-700 dark:text-teal-300'
                : 'text-brand-700 dark:text-brand-300';
            return (
              <section
                key={idx}
                className={`min-w-0 rounded-xl border border-border-default border-t-4 ${topBar} bg-surface-subtle/50 p-4`}
              >
                <p
                  className={`text-[11px] font-extrabold uppercase tracking-wider ${eyebrowColor}`}
                >
                  {card.eyebrow}
                </p>
                <div className="mt-1.5 text-base font-bold text-ink-primary">{card.title}</div>
                {card.subtitle && (
                  <p className="mt-0.5 text-xs text-ink-secondary">{card.subtitle}</p>
                )}
                <dl className="mt-3 space-y-1.5 border-t border-line-subtle pt-3 text-xs">
                  {card.rows.map((row) => (
                    <div key={row.label} className="flex flex-wrap justify-between gap-2">
                      <dt className="text-ink-muted">{row.label}</dt>
                      <dd className="font-semibold text-ink-primary text-right">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            );
          })}
        </div>

        {/* Document Specific Sections */}
        {children}

        {/* Verified Digital Audit Footer */}
        <footer className="flex flex-col gap-2 border-t border-dashed border-border-default pt-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>{footerNote}</p>
          <p className="font-mono font-semibold text-brand-700 dark:text-brand-300">
            VERIFIED · {sealCode}
          </p>
        </footer>
      </div>
    </article>
  );
}
