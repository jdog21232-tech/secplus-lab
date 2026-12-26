import { History, Play, Timer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Callout, PageHeader } from '../components/ui';
import { domains } from '../data/domains';
import { questions } from '../data/questions';
import { allocateByWeight, countByDomain, DOMAIN_IDS, FULL_EXAM, PASSING_SCALED } from '../engines/exam';
import { missedQuestionIds } from '../engines/progress';
import { loadSession, saveSession } from '../lib/session';
import { startExam } from '../lib/startExam';
import { useStore } from '../lib/store';
import type { DomainId } from '../types';

const LENGTHS = [10, 20, 30, 45, 60, 90];

export default function ExamSetupPage() {
  const navigate = useNavigate();
  const { progress } = useStore();
  const [inProgress, setInProgress] = useState(() => loadSession());
  const [picked, setPicked] = useState<DomainId[]>(DOMAIN_IDS);
  const [count, setCount] = useState(20);
  const [timed, setTimed] = useState(false);
  const [instant, setInstant] = useState(true);

  const available = useMemo(() => countByDomain(questions), []);
  const pool = picked.reduce((n, d) => n + available[d], 0);
  const effective = Math.min(count, pool);
  const allocation = picked.length ? allocateByWeight(effective || 1, picked, available) : null;
  const fullAllocation = allocateByWeight(FULL_EXAM.count, DOMAIN_IDS, available);
  const missed = useMemo(() => missedQuestionIds(progress), [progress]);

  const go = (opts: Parameters<typeof startExam>[0]) => {
    startExam(opts);
    navigate('/exam/run');
  };
  const toggle = (d: DomainId) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()));

  return (
    <>
      <PageHeader eyebrow="20% of your study time" title="Quiz and exam simulator">
        {questions.length} original questions, drawn in the same proportions as the real blueprint. Every review explains why the right answer is right and why each of the other three is wrong.
      </PageHeader>

      {inProgress && (
        <div className="mb-5">
          <Callout tone="warn" title="You have a session in progress">
            <span className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="btn-primary" onClick={() => navigate('/exam/run')}>
                Resume ({Object.keys(inProgress.answers).length}/{inProgress.items.length} answered)
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  saveSession(null);
                  setInProgress(null);
                }}
              >
                Discard it
              </button>
            </span>
          </Callout>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card flex min-w-0 flex-col border-accent/40 p-5" aria-label="Full exam simulation">
          <p className="label text-accent">Full simulation</p>
          <h2 className="mt-1 text-xl font-semibold text-white">
            {FULL_EXAM.count} questions · {FULL_EXAM.minutes} minutes
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-300">Exam conditions: one sitting, a countdown that keeps running if you leave the page, no feedback until you submit, automatic submission at zero. No question repeats.</p>
          <ul className="mt-3 grid grid-cols-5 gap-1.5 text-center">
            {domains.map((d) => (
              <li key={d.id} className="rounded-lg bg-ink-800 px-1 py-2">
                <span className="block font-mono text-lg font-semibold text-white">{fullAllocation[d.id]}</span>
                <span className="block text-[10px] text-gray-400">
                  D{d.id} · {d.weight}%
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-gray-400">
            Scoring here is an estimate on the 100 to 900 scale with {PASSING_SCALED} as the pass mark. CompTIA does not publish its real scoring method, so treat the number as a guide, not a prediction.
          </p>
          <button type="button" className="btn-primary mt-4 self-start" onClick={() => go({ mode: 'exam', full: true, domains: DOMAIN_IDS, count: FULL_EXAM.count, minutes: FULL_EXAM.minutes, instantFeedback: false })}>
            <Timer size={16} aria-hidden /> Start the full exam
          </button>
        </section>

        <section className="card min-w-0 p-5" aria-label="Custom quiz">
          <p className="label">Custom session</p>
          <h2 className="mt-1 text-xl font-semibold text-white">Build your own</h2>

          <fieldset className="mt-4 min-w-0">
            <legend className="text-sm font-medium text-gray-200">Domains</legend>
            <div className="mt-2 grid grid-cols-1 gap-1.5">
              {domains.map((d) => (
                <label key={d.id} className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm ${picked.includes(d.id) ? 'border-accent/50 bg-accent/5 text-white' : 'border-ink-600 text-gray-400'}`}>
                  <input type="checkbox" className="h-4 w-4 accent-emerald-500" checked={picked.includes(d.id)} onChange={() => toggle(d.id)} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-mono text-accent">{d.id}</span> {d.title}
                  </span>
                  <span className="font-mono text-xs text-gray-400">{allocation && picked.includes(d.id) ? `${allocation[d.id]} of ${available[d.id]}` : available[d.id]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="mt-4 min-w-0">
            <legend className="text-sm font-medium text-gray-200">Length</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {LENGTHS.map((n) => (
                <button key={n} type="button" aria-pressed={count === n} disabled={n > pool && n !== LENGTHS[0]} onClick={() => setCount(n)} className={`min-h-[44px] min-w-[52px] rounded-lg border px-3 font-mono text-sm disabled:opacity-30 ${count === n ? 'border-accent bg-accent text-ink-950' : 'border-ink-600 text-gray-200 hover:border-gray-400'}`}>
                  {n}
                </button>
              ))}
            </div>
            {count > pool && pool > 0 && <p className="mt-2 text-xs text-amber-300">Only {pool} questions in the selected domains, so the session will have {pool}.</p>}
          </fieldset>

          <div className="mt-4 grid gap-2">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-ink-600 px-3 text-sm text-gray-200">
              <input
                type="checkbox"
                className="h-4 w-4 accent-emerald-500"
                checked={timed}
                onChange={(e) => {
                  setTimed(e.target.checked);
                  if (e.target.checked) setInstant(false);
                }}
              />
              Timed, one minute per question ({effective} min), no feedback until the end
            </label>
            <label className={`flex min-h-[44px] items-center gap-3 rounded-lg border border-ink-600 px-3 text-sm ${timed ? 'text-gray-500' : 'cursor-pointer text-gray-200'}`}>
              <input type="checkbox" className="h-4 w-4 accent-emerald-500" checked={instant && !timed} disabled={timed} onChange={(e) => setInstant(e.target.checked)} />
              Show the explanation right after each answer
            </label>
          </div>

          <button type="button" className="btn-primary mt-4" disabled={picked.length === 0 || pool === 0} onClick={() => go({ mode: timed ? 'exam' : 'quiz', full: false, domains: picked, count: effective, minutes: timed ? effective : null, instantFeedback: instant && !timed })}>
            <Play size={16} aria-hidden /> Start {effective} questions
          </button>
          {picked.length === 0 && <p className="mt-2 text-xs text-amber-300">Pick at least one domain.</p>}
        </section>
      </div>

      <section className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-4" aria-label="Review missed questions">
        <div className="flex items-start gap-3">
          <History size={20} className="mt-0.5 shrink-0 text-gray-400" aria-hidden />
          <div>
            <h2 className="text-base font-semibold text-white">Review what you keep missing</h2>
            <p className="text-sm text-gray-400">{missed.length === 0 ? 'Nothing here yet. Questions you get wrong more often than right will collect here.' : `${missed.length} question${missed.length === 1 ? '' : 's'} you have answered wrong at least half the time.`}</p>
          </div>
        </div>
        <button type="button" className="btn-ghost" disabled={missed.length === 0} onClick={() => go({ mode: 'quiz', full: false, domains: DOMAIN_IDS, count: Math.min(20, missed.length), minutes: null, instantFeedback: true, onlyIds: missed })}>
          Drill {Math.min(20, missed.length)} of them
        </button>
      </section>
    </>
  );
}
