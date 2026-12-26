import { Flag, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { SiemLab } from '../../data/labs/types';
import { filterEvents, gradeFlags, unknownFields, type FlagGrade, type Severity } from '../../engines/triage';
import { Callout, Hints, ScenarioText } from '../ui';

const SEVERITY_STYLE: Record<Severity, string> = {
  info: 'text-gray-400',
  low: 'text-gray-200',
  medium: 'text-amber-300',
  high: 'text-red-300',
};

export default function SiemLabView({ lab, onComplete }: { lab: SiemLab; onComplete: (hintsUsed: number) => void }) {
  const [query, setQuery] = useState('');
  const [flagged, setFlagged] = useState<string[]>([]);
  const [grade, setGrade] = useState<FlagGrade | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [hints, setHints] = useState(0);
  const reported = useRef(false);

  const visible = useMemo(() => filterEvents(lab.events, query), [lab.events, query]);
  const unknown = useMemo(() => unknownFields(query), [query]);
  const questionsRight = lab.questions.every((q) => answers[q.id] === q.answer);
  const allAnswered = lab.questions.every((q) => answers[q.id] !== undefined);

  const toggle = (id: string) => {
    setGrade(null);
    setFlagged((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  };

  const submit = () => {
    const g = gradeFlags(flagged, lab.malicious, lab.thresholds);
    setGrade(g);
    if (g.pass && questionsRight && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  };

  const answer = (qid: string, choice: number) => {
    const next = { ...answers, [qid]: choice };
    setAnswers(next);
    if (grade?.pass && lab.questions.every((q) => next[q.id] === q.answer) && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  };

  const done = !!grade?.pass && questionsRight;

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.scenario} />

      <section className="card overflow-hidden" aria-label="SIEM event search">
        <div className="border-b border-ink-700 p-4">
          <label htmlFor="siem-q" className="label">
            Search · field:value, "quoted phrase", -exclude · fields: ts source host severity user src dst action message
          </label>
          <div className="relative mt-2">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden />
            <input id="siem-q" className="field pl-9 font-mono" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. severity:high host:WS-114" spellCheck={false} autoCapitalize="off" />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {lab.exampleQueries.map((q) => (
              <button key={q} type="button" onClick={() => setQuery(q)} className="rounded border border-ink-600 bg-ink-800 px-2 py-1 font-mono text-xs text-gray-300 hover:border-accent hover:text-white">
                {q}
              </button>
            ))}
            {query && (
              <button type="button" onClick={() => setQuery('')} className="rounded px-2 py-1 text-xs text-gray-400 underline">
                clear
              </button>
            )}
          </div>
          {unknown.length > 0 && <p className="mt-2 text-xs text-amber-300">Unknown field: {unknown.join(', ')}. Nothing can match it.</p>}
          <p className="mt-2 text-xs text-gray-400">
            Showing {visible.length} of {lab.events.length} events · <span className="text-accent-soft">{flagged.length} flagged</span>
          </p>
        </div>
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[860px] text-left text-[13px]">
            <thead className="sticky top-0 z-10 bg-ink-800 font-mono text-[11px] uppercase tracking-wider text-gray-400">
              <tr>
                <th className="px-3 py-2">Flag</th>
                <th className="px-2 py-2">Time</th>
                <th className="px-2 py-2">Source</th>
                <th className="px-2 py-2">Host</th>
                <th className="px-2 py-2">Sev</th>
                <th className="px-2 py-2">User</th>
                <th className="px-2 py-2">Message</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => {
                const isFlagged = flagged.includes(e.id);
                const verdict = grade ? (grade.truePositives.includes(e.id) ? 'tp' : grade.falsePositives.includes(e.id) ? 'fp' : grade.missed.includes(e.id) && grade.pass ? 'missed' : null) : null;
                return (
                  <tr key={e.id} className={`border-t border-ink-700 align-top ${isFlagged ? 'bg-accent/[0.07]' : ''}`}>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => toggle(e.id)}
                        aria-pressed={isFlagged}
                        aria-label={`${isFlagged ? 'Unflag' : 'Flag'} event ${e.id}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-md border ${isFlagged ? 'border-accent bg-accent text-ink-950' : 'border-ink-600 text-gray-500 hover:border-gray-300 hover:text-white'}`}
                      >
                        <Flag size={14} />
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono text-xs text-gray-400">{e.ts.slice(11)}</td>
                    <td className="px-2 py-2 font-mono text-xs text-gray-300">{e.source}</td>
                    <td className="px-2 py-2 font-mono text-xs text-gray-300">{e.host}</td>
                    <td className={`px-2 py-2 font-mono text-xs font-semibold ${SEVERITY_STYLE[e.severity]}`}>{e.severity}</td>
                    <td className="px-2 py-2 font-mono text-xs text-gray-300">{e.user ?? '-'}</td>
                    <td className="px-2 py-2 text-gray-200">
                      <span className="break-words">{e.message}</span>
                      {verdict && (
                        <span className={`mt-1 block text-xs ${verdict === 'tp' ? 'text-accent-soft' : verdict === 'fp' ? 'text-amber-300' : 'text-red-300'}`}>
                          {verdict === 'tp' ? 'Correct: ' : verdict === 'fp' ? 'False positive: ' : 'Missed: '}
                          {lab.notes[e.id] ?? (verdict === 'fp' ? 'Routine activity with a normal explanation.' : '')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">
                    No events match this search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700 p-4">
          <p className="text-sm text-gray-300">Flag every event that is part of the intrusion, then submit.</p>
          <button type="button" className="btn-primary" onClick={submit} disabled={flagged.length === 0}>
            Submit triage ({flagged.length} flagged)
          </button>
        </div>
      </section>

      {grade && (
        <Callout tone={grade.pass ? 'success' : 'warn'} title={grade.pass ? 'Attack chain identified' : 'Not there yet'}>
          You found {grade.truePositives.length} of {lab.malicious.length} attack events (recall {Math.round(grade.recall * 100)}%) with {grade.falsePositives.length} false positive{grade.falsePositives.length === 1 ? '' : 's'} (precision {Math.round(grade.precision * 100)}%).{' '}
          {grade.pass
            ? 'Clear the search to read the note under each flagged event.'
            : `To pass you need at least ${Math.ceil(lab.thresholds.minRecall * lab.malicious.length)} of them with no more than ${lab.thresholds.maxFalsePositives} false positives. ${grade.falsePositives.length > lab.thresholds.maxFalsePositives ? 'Unflag the routine events (the notes under them explain why).' : 'Keep pivoting on the hosts, accounts and addresses you already flagged.'}`}
        </Callout>
      )}

      <section className="card p-4" aria-label="Triage questions">
        <p className="label mb-3">Triage questions</p>
        <ol className="space-y-5">
          {lab.questions.map((q, qi) => {
            const chosen = answers[q.id];
            return (
              <li key={q.id}>
                <p className="text-sm font-medium text-white">
                  {qi + 1}. {q.prompt}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {q.options.map((opt, oi) => {
                    const picked = chosen === oi;
                    const right = picked && oi === q.answer;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => answer(q.id, oi)}
                        aria-pressed={picked}
                        className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-sm ${picked ? (right ? 'border-accent bg-accent/10 text-emerald-100' : 'border-red-500/60 bg-red-950/30 text-red-100') : 'border-ink-600 bg-ink-950/40 text-gray-200 hover:border-gray-400'}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {chosen !== undefined && <p className={`mt-2 text-sm ${chosen === q.answer ? 'text-accent-soft' : 'text-amber-200'}`}>{chosen === q.answer ? q.explanation : 'Not quite. Look at the timeline again and try another answer.'}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      {done && (
        <Callout tone="success" title="Lab complete">
          You traced the intrusion end to end: phishing delivery, macro execution, persistence, command and control, credential dumping, lateral movement, collection, exfiltration and log clearing.
        </Callout>
      )}
      {!done && grade?.pass && allAnswered && !questionsRight && <Callout tone="warn">The flags pass. Fix the triage questions marked in red to finish the lab.</Callout>}
      {!done && !grade?.pass && questionsRight && <Callout tone="info">Questions answered correctly. Submit a passing set of flags to finish the lab.</Callout>}
      <Hints hints={lab.hints} shown={hints} onReveal={() => setHints((h) => h + 1)} />
    </div>
  );
}
