import { Check, MailWarning, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { PhishingLab } from '../../data/labs/types';
import { INDICATORS, analyzeEmail, gradePhishingLab, type EmailVerdict, type IndicatorId, type PhishingLabGrade } from '../../engines/triage';
import { Callout, Hints, ScenarioText } from '../ui';

type Pick = { indicators: IndicatorId[]; verdict: EmailVerdict | null };

export default function PhishingLabView({ lab, onComplete }: { lab: PhishingLab; onComplete: (hintsUsed: number) => void }) {
  const [active, setActive] = useState(lab.emails[0].id);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [grade, setGrade] = useState<PhishingLabGrade | null>(null);
  const [hints, setHints] = useState(0);
  const reported = useRef(false);

  const email = lab.emails.find((e) => e.id === active) ?? lab.emails[0];
  const analysis = useMemo(() => analyzeEmail(email.headers, lab.trustedDomains), [email, lab.trustedDomains]);
  const pick = picks[email.id] ?? { indicators: [], verdict: null };
  const decided = lab.emails.filter((e) => picks[e.id]?.verdict).length;
  const result = grade?.perEmail[email.id];

  const setPick = (patch: Partial<Pick>) => {
    setGrade(null);
    setPicks((p) => ({ ...p, [email.id]: { ...pick, ...patch } }));
  };
  const toggleIndicator = (id: IndicatorId) => setPick({ indicators: pick.indicators.includes(id) ? pick.indicators.filter((x) => x !== id) : [...pick.indicators, id] });

  const check = () => {
    const g = gradePhishingLab(lab.emails, lab.trustedDomains, picks);
    setGrade(g);
    if (g.pass && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  };

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.scenario} />
      <p className="flex flex-wrap items-center gap-y-1.5 text-sm text-gray-400">
        <span className="mr-2">Domains you really deal with:</span> {lab.trustedDomains.map((d) => (
          <code key={d} className="mr-2 rounded bg-ink-800 px-1.5 py-0.5 font-mono text-xs text-accent-soft">
            {d}
          </code>
        ))}
      </p>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Reported emails">
        {lab.emails.map((e, i) => {
          const g = grade?.perEmail[e.id];
          const subject = analyzeEmail(e.headers, lab.trustedDomains).subject;
          return (
            <button
              key={e.id}
              type="button"
              role="tab"
              aria-selected={e.id === active}
              onClick={() => setActive(e.id)}
              className={`flex min-h-[44px] max-w-[260px] items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${e.id === active ? 'border-accent bg-accent/10 text-white' : 'border-ink-600 bg-ink-900 text-gray-300 hover:border-gray-400'}`}
            >
              <span className="font-mono text-xs text-gray-400">{i + 1}</span>
              <span className="truncate">{subject}</span>
              {g ? (
                g.pass ? <Check size={15} className="shrink-0 text-accent" aria-label="Correct" /> : <X size={15} className="shrink-0 text-red-400" aria-label="Needs work" />
              ) : picks[e.id]?.verdict ? (
                <span className="h-2 w-2 shrink-0 rounded-full bg-gray-400" aria-label="Decided" />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card overflow-hidden" aria-label="Email headers">
          <div className="flex items-center gap-2 border-b border-ink-700 px-4 py-3">
            <MailWarning size={16} className="text-gray-400" aria-hidden />
            <p className="label">Raw headers</p>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words px-4 py-3 font-mono text-[12.5px] leading-relaxed text-gray-200">
            {email.headers.split('\n').map((line, i) => {
              const idx = line.indexOf(':');
              return (
                <span key={i} className="block">
                  <span className="text-accent-soft">{line.slice(0, idx + 1)}</span>
                  {line.slice(idx + 1)}
                </span>
              );
            })}
          </pre>
          <div className="border-t border-ink-700 px-4 py-3">
            <p className="label mb-1">Message preview</p>
            <p className="text-sm text-gray-300">{email.body}</p>
          </div>
          {result && (
            <div className="border-t border-ink-700 px-4 py-3">
              <p className="label mb-2">What the headers say</p>
              <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-xs">
                <dt className="text-gray-400">SPF / DKIM / DMARC</dt>
                <dd className="text-gray-100">
                  {analysis.spf} / {analysis.dkim}
                  {analysis.dkimDomain ? ` (d=${analysis.dkimDomain})` : ''} / {analysis.dmarc}
                </dd>
                <dt className="text-gray-400">From domain</dt>
                <dd className="text-gray-100">{analysis.from.domain}</dd>
                <dt className="text-gray-400">Reply-To domain</dt>
                <dd className="text-gray-100">{analysis.replyTo?.domain ?? '(not set)'}</dd>
                <dt className="text-gray-400">Return-Path domain</dt>
                <dd className="text-gray-100">{analysis.returnPath?.domain ?? '(not set)'}</dd>
                <dt className="text-gray-400">Origin server</dt>
                <dd className="text-gray-100">
                  {analysis.hops[0]?.from ?? '?'} [{analysis.originIp ?? '?'}]
                </dd>
              </dl>
              <p className="mt-3 text-sm leading-relaxed text-gray-200">{email.lesson}</p>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <div className="card p-4">
            <p className="label mb-2">Indicators present in this email</p>
            <ul className="space-y-1.5">
              {INDICATORS.map((ind) => {
                const checked = pick.indicators.includes(ind.id);
                const missed = result?.missedIndicators.includes(ind.id);
                const wrong = result?.wrongIndicators.includes(ind.id);
                return (
                  <li key={ind.id}>
                    <label className={`flex min-h-[40px] cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2 text-sm ${missed ? 'border-red-500/60' : wrong ? 'border-amber-500/60' : checked ? 'border-accent/50 bg-accent/5' : 'border-ink-700'}`}>
                      <input type="checkbox" className="mt-1 accent-emerald-500" checked={checked} onChange={() => toggleIndicator(ind.id)} />
                      <span>
                        <span className="text-gray-100">{ind.label}</span>
                        {(missed || wrong) && <span className={`block text-xs ${missed ? 'text-red-300' : 'text-amber-300'}`}>{missed ? `Missed. ${ind.meaning}` : 'Not present in these headers.'}</span>}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="card p-4">
            <p className="label mb-2">Verdict</p>
            <div className="grid grid-cols-2 gap-2">
              {(['phishing', 'legitimate'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={pick.verdict === v}
                  onClick={() => setPick({ verdict: v })}
                  className={`min-h-[44px] rounded-lg border text-sm font-semibold capitalize ${pick.verdict === v ? 'border-accent bg-accent text-ink-950' : 'border-ink-600 bg-ink-950/40 text-gray-200 hover:border-gray-400'}`}
                >
                  {v}
                </button>
              ))}
            </div>
            {result && <p className={`mt-2 text-sm ${result.verdictCorrect ? 'text-accent-soft' : 'text-red-300'}`}>{result.verdictCorrect ? 'Verdict correct.' : `Wrong verdict: this one is ${email.verdict}.`}</p>}
          </div>
          <button type="button" className="btn-primary w-full" onClick={check} disabled={decided < lab.emails.length}>
            {decided < lab.emails.length ? `Decide all emails first (${decided}/${lab.emails.length})` : 'Check my triage'}
          </button>
        </aside>
      </div>

      {grade && (
        <Callout tone={grade.pass ? 'success' : 'warn'} title={grade.pass ? 'Inbox cleared' : 'Review the marked emails'}>
          {grade.verdictsCorrect}/{grade.total} verdicts correct, {grade.indicatorMistakes} indicator slip{grade.indicatorMistakes === 1 ? '' : 's'}.{' '}
          {grade.pass ? 'Open each email again to read the breakdown under its headers.' : 'Passing needs every verdict right and at most two indicator slips. Each email now shows what its headers really say.'}
        </Callout>
      )}
      <Hints hints={lab.hints} shown={hints} onReveal={() => setHints((h) => h + 1)} />
    </div>
  );
}
