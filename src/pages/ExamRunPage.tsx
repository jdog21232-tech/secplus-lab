import { ArrowLeft, ArrowRight, Clock, Flag } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import QuestionReview from '../components/QuestionReview';
import { DomainTag } from '../components/ui';
import { questionById, questions } from '../data/questions';
import { formatClock, remainingMs, scoreExam } from '../engines/exam';
import { loadSession, saveReview, saveSession, type ExamSession } from '../lib/session';
import { useStore } from '../lib/store';

const LETTERS = ['A', 'B', 'C', 'D'];

export default function ExamRunPage() {
  const navigate = useNavigate();
  const { saveAttempt } = useStore();
  const [session, setSession] = useState<ExamSession | null>(() => {
    // A session saved by an older question bank may point at questions that no longer exist.
    const s = loadSession();
    return s && s.items.length > 0 && s.items.every((it) => questionById.has(it.questionId)) ? s : null;
  });
  const [now, setNow] = useState(() => Date.now());
  const [confirming, setConfirming] = useState(false);
  const finished = useRef(false);

  const update = useCallback((patch: Partial<ExamSession>) => {
    setSession((s) => {
      if (!s) return s;
      const next = { ...s, ...patch };
      saveSession(next);
      return next;
    });
  }, []);

  const finish = useCallback(
    (timedOut: boolean) => {
      if (!session || finished.current) return;
      finished.current = true;
      const result = scoreExam(session.items, questions, session.answers);
      const finishedAt = Date.now();
      saveAttempt(result, { id: session.id, mode: session.mode, full: session.full, durationSeconds: Math.round((finishedAt - session.startedAt) / 1000) });
      saveReview({ session, result, finishedAt, timedOut });
      saveSession(null);
      navigate('/exam/review', { replace: true });
    },
    [session, saveAttempt, navigate],
  );

  const timed = session?.minutes != null;
  useEffect(() => {
    if (!timed) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [timed]);

  const left = session && session.minutes != null ? remainingMs(session.startedAt, session.minutes, now) : null;
  useEffect(() => {
    if (left !== null && left <= 0) finish(true);
  }, [left, finish]);

  if (!session) return <Navigate to="/exam" replace />;

  const total = session.items.length;
  const index = Math.min(session.current, total - 1);
  const item = session.items[index];
  const q = questionById.get(item.questionId);
  if (!q) return <Navigate to="/exam" replace />;
  const chosen = session.answers[q.id];
  const locked = session.instantFeedback && chosen !== undefined;
  const answered = Object.keys(session.answers).length;
  const isFlagged = session.flagged.includes(q.id);
  const low = left !== null && left < 5 * 60 * 1000;

  const choose = (orig: number) => {
    if (locked) return;
    update({ answers: { ...session.answers, [q.id]: orig } });
  };
  const go = (i: number) => {
    setConfirming(false);
    update({ current: Math.max(0, Math.min(total - 1, i)) });
    window.scrollTo(0, 0);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="sticky top-14 z-10 -mx-4 mb-5 border-b border-ink-700 bg-ink-950/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-200">
            <span className="font-semibold text-white">{session.full ? 'Full exam' : session.mode === 'exam' ? 'Timed exam' : 'Quiz'}</span> · question <span className="font-mono">{index + 1}</span> of <span className="font-mono">{total}</span> · <span className="font-mono">{answered}</span> answered
          </p>
          <div className="flex items-center gap-3">
            {left !== null && (
              <span className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-sm ${low ? 'border-amber-400 text-amber-300' : 'border-ink-600 text-white'}`} role="timer" aria-label="Time remaining">
                <Clock size={14} aria-hidden /> {formatClock(left)}
              </span>
            )}
            <button type="button" className="btn-ghost min-h-[36px] px-3 text-sm" onClick={() => setConfirming(true)}>
              Submit
            </button>
          </div>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink-700">
          <div className="h-full bg-accent transition-[width]" style={{ width: `${(answered / total) * 100}%` }} />
        </div>
      </div>

      {confirming && (
        <div className="card mb-5 border-amber-500/50 p-4" role="alertdialog" aria-label="Submit for scoring">
          <p className="text-sm text-gray-100">
            Submit for scoring? {answered < total ? `${total - answered} question${total - answered === 1 ? ' is' : 's are'} unanswered and will count as wrong.` : 'All questions are answered.'}
            {session.flagged.length > 0 && ` ${session.flagged.length} flagged for review.`}
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-primary" onClick={() => finish(false)}>
              Submit and see results
            </button>
            <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>
              Keep working
            </button>
          </div>
        </div>
      )}

      <article className="card p-5">
        <div className="flex items-center justify-between gap-3">
          <DomainTag domain={q.domain} objective={q.objective} />
          <button
            type="button"
            aria-pressed={isFlagged}
            onClick={() => update({ flagged: isFlagged ? session.flagged.filter((f) => f !== q.id) : [...session.flagged, q.id] })}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs ${isFlagged ? 'border-amber-400 bg-amber-400/10 text-amber-200' : 'border-ink-600 text-gray-300 hover:border-gray-400'}`}
          >
            <Flag size={13} aria-hidden /> {isFlagged ? 'Flagged' : 'Flag for review'}
          </button>
        </div>
        <h1 className="mt-4 text-[17px] font-medium leading-relaxed text-white">{q.stem}</h1>

        {locked ? (
          <div className="mt-4">
            <p className={`mb-3 text-sm font-semibold ${chosen === q.answer ? 'text-accent-soft' : 'text-red-300'}`}>{chosen === q.answer ? 'Correct.' : 'Not this time.'}</p>
            <QuestionReview question={q} optionOrder={item.optionOrder} chosen={chosen ?? null} />
          </div>
        ) : (
          <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Answer options">
            {item.optionOrder.map((orig, pos) => {
              const picked = chosen === orig;
              return (
                <button key={orig} type="button" role="radio" aria-checked={picked} onClick={() => choose(orig)} className={`flex min-h-[48px] items-start gap-3 rounded-lg border px-3 py-3 text-left text-[15px] ${picked ? 'border-accent bg-accent/10 text-white' : 'border-ink-600 bg-ink-950/40 text-gray-100 hover:border-gray-400'}`}>
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs ${picked ? 'bg-accent text-ink-950' : 'bg-ink-700 text-gray-300'}`}>{LETTERS[pos]}</span>
                  <span>{q.options[orig]}</span>
                </button>
              );
            })}
          </div>
        )}
      </article>

      <div className="mt-4 flex items-center justify-between gap-3">
        <button type="button" className="btn-ghost" disabled={index === 0} onClick={() => go(index - 1)}>
          <ArrowLeft size={16} aria-hidden /> Previous
        </button>
        {index < total - 1 ? (
          <button type="button" className="btn-primary" onClick={() => go(index + 1)}>
            Next <ArrowRight size={16} aria-hidden />
          </button>
        ) : (
          <button type="button" className="btn-primary" onClick={() => setConfirming(true)}>
            Finish
          </button>
        )}
      </div>

      <nav className="card mt-5 p-4" aria-label="Question navigator">
        <p className="label mb-2">Jump to a question</p>
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1.5">
          {session.items.map((it, i) => {
            const a = session.answers[it.questionId] !== undefined;
            const f = session.flagged.includes(it.questionId);
            return (
              <li key={it.questionId}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={`Question ${i + 1}${a ? ', answered' : ', unanswered'}${f ? ', flagged' : ''}`}
                  className={`relative h-10 w-full rounded-md border font-mono text-xs ${i === index ? 'border-white text-white' : 'border-transparent'} ${a ? 'bg-accent/25 text-emerald-100' : 'bg-ink-800 text-gray-400'}`}
                >
                  {i + 1}
                  {f && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
