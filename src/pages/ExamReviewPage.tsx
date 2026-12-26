import { RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import QuestionReview from '../components/QuestionReview';
import { Bar, Callout, DomainTag, PageHeader, Ring } from '../components/ui';
import { domains } from '../data/domains';
import { questionById } from '../data/questions';
import { formatClock, PASSING_SCALED } from '../engines/exam';
import { loadReview } from '../lib/session';

type Filter = 'all' | 'wrong' | 'flagged';

export default function ExamReviewPage() {
  const review = useMemo(() => loadReview(), []);
  const [filter, setFilter] = useState<Filter>('wrong');
  if (!review) return <Navigate to="/exam" replace />;
  const { session, result, finishedAt, timedOut } = review;
  const wrong = result.total - result.correct;
  const rows = result.perQuestion
    .map((r, i) => ({ ...r, number: i + 1, item: session.items[i] }))
    .filter((r) => (filter === 'all' ? true : filter === 'wrong' ? !r.correct : session.flagged.includes(r.questionId)));
  const shown = filter === 'wrong' && wrong === 0 ? 'all' : filter;

  return (
    <>
      <PageHeader eyebrow={session.full ? 'Full exam result' : session.mode === 'exam' ? 'Timed exam result' : 'Quiz result'} title={result.passed ? 'Above the pass mark' : 'Below the pass mark, this time'}>
        {timedOut ? 'Time ran out, so the session was submitted automatically. ' : ''}
        Time used: {formatClock(finishedAt - session.startedAt)}.
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
        <section className="card flex min-w-0 flex-wrap items-center gap-5 p-5" aria-label="Score">
          <Ring value={result.percent} size={128} label="Percent correct" sub="correct" />
          <div>
            <p className="label">Estimated scaled score</p>
            <p className={`font-mono text-4xl font-semibold ${result.passed ? 'text-accent' : 'text-white'}`}>{result.scaled}</p>
            <p className="text-xs text-gray-400">of 900 · pass mark {PASSING_SCALED}</p>
            <p className="mt-2 font-mono text-sm text-gray-200">
              {result.correct}/{result.total} correct · {result.total - result.answered} skipped
            </p>
          </div>
        </section>
        <section className="card min-w-0 p-5" aria-label="Score by domain">
          <p className="label mb-3">By domain</p>
          <ul className="space-y-3">
            {domains.map((d) => {
              const s = result.byDomain[d.id];
              if (s.total === 0) return null;
              const pct = Math.round((s.correct / s.total) * 100);
              return (
                <li key={d.id}>
                  <div className="mb-1 flex justify-between gap-2 text-sm">
                    <Link to={`/domains/${d.id}`} className="truncate text-gray-100 hover:underline">
                      <span className="font-mono text-accent">{d.id}</span> {d.title}
                    </Link>
                    <span className="shrink-0 font-mono text-gray-200">
                      {s.correct}/{s.total} · {pct}%
                    </span>
                  </div>
                  <Bar value={pct} tone={pct >= 75 ? 'accent' : 'muted'} />
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <p className="mt-3 text-xs text-gray-500">The scaled score is a straight-line estimate from percent correct. CompTIA does not publish how real exams are scaled.</p>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5" role="tablist" aria-label="Filter questions">
          {(
            [
              ['wrong', `Missed (${wrong})`],
              ['flagged', `Flagged (${session.flagged.length})`],
              ['all', `All (${result.total})`],
            ] as [Filter, string][]
          ).map(([f, label]) => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`min-h-[40px] rounded-lg border px-3 text-sm ${filter === f ? 'border-accent bg-accent/10 text-white' : 'border-ink-600 text-gray-300 hover:border-gray-400'}`}>
              {label}
            </button>
          ))}
        </div>
        <Link to="/exam" className="btn-primary">
          <RotateCcw size={16} aria-hidden /> New session
        </Link>
      </div>

      {shown === 'all' && filter === 'wrong' && (
        <div className="mt-4">
          <Callout tone="success" title="Nothing missed">A clean sheet. Choose "All" to reread the explanations anyway.</Callout>
        </div>
      )}
      {rows.length === 0 && filter === 'flagged' && <p className="mt-4 text-sm text-gray-400">You did not flag any questions.</p>}

      <ol className="mt-4 space-y-4">
        {rows.map((r) => {
          const q = questionById.get(r.questionId);
          if (!q) return null;
          return (
            <li key={r.questionId} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-gray-400">Q{r.number}</span>
                <DomainTag domain={q.domain} objective={q.objective} />
                <span className={`ml-auto text-xs font-semibold ${r.correct ? 'text-accent-soft' : 'text-red-300'}`}>{r.correct ? 'Correct' : r.chosen === null ? 'Skipped' : 'Incorrect'}</span>
              </div>
              <p className="mb-3 mt-2 text-[15px] leading-relaxed text-white">{q.stem}</p>
              <QuestionReview question={q} optionOrder={r.item.optionOrder} chosen={r.chosen} />
            </li>
          );
        })}
      </ol>
    </>
  );
}
