import { ArrowRight, Flame, FlaskConical, Puzzle, Timer, Wrench } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, PageHeader, Ring } from '../components/ui';
import { domains } from '../data/domains';
import { labs } from '../data/labs';
import { pbqs } from '../data/pbqs';
import { projects } from '../data/projects';
import { PASSING_SCALED } from '../engines/exam';
import { heatmap, weakestDomains } from '../engines/progress';
import { loadSession } from '../lib/session';
import { useStore } from '../lib/store';

/** One accent hue, stepped by lightness, so the heatmap reads without relying on red/green. */
function heatClass(percent: number | null): string {
  if (percent === null) return 'bg-ink-800 text-gray-600';
  if (percent >= 85) return 'bg-emerald-500 text-ink-950';
  if (percent >= 70) return 'bg-emerald-700 text-white';
  if (percent >= 50) return 'bg-emerald-900 text-emerald-100';
  return 'bg-ink-700 text-gray-200 ring-1 ring-inset ring-gray-500';
}

function nextStep(progress: ReturnType<typeof useStore>['progress'], weakest: number | undefined) {
  if (loadSession()) return { to: '/exam/run', icon: Timer, label: 'Resume your exam in progress', detail: 'The clock kept running while you were away.' };
  const ordered = weakest ? [...labs.filter((l) => l.domain === weakest), ...labs] : labs;
  const lab = ordered.find((l) => !progress.labs[l.id]);
  if (lab) return { to: `/labs/${lab.id}`, icon: FlaskConical, label: `Next lab: ${lab.title}`, detail: `${lab.minutes} minutes · Domain ${lab.domain}${weakest === lab.domain ? ' (your weakest so far)' : ''}` };
  const pbq = pbqs.find((p) => (progress.pbqs[p.id]?.bestPercent ?? 0) < 80);
  if (pbq) return { to: `/pbqs/${pbq.id}`, icon: Puzzle, label: `Next PBQ: ${pbq.title}`, detail: 'Performance-based question with partial credit.' };
  const project = projects.find((p) => !progress.projects[p.id]?.completedAt);
  if (project) return { to: `/projects/${project.id}`, icon: Wrench, label: `Build: ${project.title}`, detail: `About ${project.estimatedMinutes} minutes, ends with a portfolio artefact.` };
  return { to: '/exam', icon: Timer, label: 'Sit a full 90-question exam', detail: 'Everything hands-on is done. Prove it under the clock.' };
}

export default function Dashboard() {
  const { progress, stats, summary, streak } = useStore();
  const weak = weakestDomains(stats);
  const step = nextStep(progress, weak[0]?.domain);
  const heat = heatmap(progress, 8);
  const recent = progress.attempts.slice(-5).reverse();

  return (
    <>
      <PageHeader eyebrow="CompTIA Security+ SY0-701" title="Learn it by doing it">
        Seventy percent of your time here is hands-on: a simulated terminal, firewall and IAM builders, log and phishing triage, and five portfolio projects. Quizzes and the exam simulator check what stuck.
      </PageHeader>

      <Link to={step.to} className="card group mb-5 flex items-center gap-4 border-accent/50 bg-gradient-to-r from-accent/10 to-transparent p-4 hover:border-accent">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent text-ink-950">
          <step.icon size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="label text-accent">Up next</span>
          <span className="block truncate text-base font-semibold text-white">{step.label}</span>
          <span className="block text-sm text-gray-300">{step.detail}</span>
        </span>
        <ArrowRight size={20} className="shrink-0 text-accent transition-transform group-hover:translate-x-1" aria-hidden />
      </Link>

      <div className="grid gap-4 2xl:grid-cols-[auto_minmax(0,1fr)]">
        <section className="card flex min-w-0 items-center gap-4 p-5" aria-label="Exam readiness">
          <Ring value={summary.readiness} size={120} label="Exam readiness" sub="ready" />
          <div className="max-w-md text-sm">
            <p className="label">Exam readiness</p>
            <p className="mt-1 leading-snug text-gray-300">
              {summary.bestExamScaled
                ? `Best recent simulated exam: ${summary.bestExamScaled} of 900 (pass mark ${PASSING_SCALED}).`
                : 'Built from your domain mastery, weighted the way the exam is. A timed exam of 30 or more questions refines it.'}
            </p>
          </div>
        </section>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Totals">
          {[
            { label: 'Labs completed', value: summary.labsDone, total: summary.labsTotal, to: '/labs' },
            { label: 'PBQs passed', value: summary.pbqsPassed, total: summary.pbqsTotal, to: '/pbqs' },
            { label: 'Projects built', value: summary.projectsDone, total: summary.projectsTotal, to: '/projects' },
          ].map((t) => (
            <Link key={t.label} to={t.to} className="card flex flex-col justify-between p-4 hover:border-accent/60">
              <span className="label">{t.label}</span>
              <span className="mt-2 font-mono text-3xl font-semibold text-white">
                {t.value}
                <span className="text-base text-gray-500">/{t.total}</span>
              </span>
              <Bar value={t.total ? (t.value / t.total) * 100 : 0} className="mt-3" />
            </Link>
          ))}
          <div className="card flex flex-col justify-between p-4">
            <span className="label">Study streak</span>
            <span className="mt-2 flex items-center gap-2 font-mono text-3xl font-semibold text-white">
              <Flame size={22} className={streak > 0 ? 'text-accent' : 'text-gray-600'} aria-hidden />
              {streak}
              <span className="text-base text-gray-500">day{streak === 1 ? '' : 's'}</span>
            </span>
            <span className="mt-3 text-xs text-gray-400">Longest: {progress.streak.longest}</span>
          </div>
        </section>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold text-white">Domains</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {domains.map((d) => {
          const s = stats[d.id];
          return (
            <Link key={d.id} to={`/domains/${d.id}`} className="card group flex flex-col p-4 hover:border-accent/60">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs text-accent">DOMAIN {d.id}</span>
                <span className="font-mono text-xs text-gray-400">{d.weight}% of exam</span>
              </div>
              <h3 className="mt-1 text-base font-semibold text-white">{d.title}</h3>
              <div className="mt-3 flex items-center gap-3">
                <Bar value={s.mastery} className="flex-1" />
                <span className="w-10 text-right font-mono text-sm text-white">{s.mastery}%</span>
              </div>
              <p className="mt-2 text-xs text-gray-400">
                Labs {s.labsDone}/{s.labsTotal} · Quiz accuracy {s.accuracy === null ? 'no data yet' : `${Math.round(s.accuracy * 100)}%`}
              </p>
            </Link>
          );
        })}
      </div>

      <section className="card mt-8 p-4" aria-label="Weak-domain heatmap">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-white">Weak-domain heatmap</h2>
          <p className="text-xs text-gray-400">Score per domain across your last {heat.attempts.length || 8} quiz and exam attempts, oldest on the left</p>
        </div>
        {heat.attempts.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed border-ink-600 p-6 text-center text-sm text-gray-400">
            No attempts yet. <Link to="/exam" className="text-accent underline">Take a 10-question quiz</Link> and your weak spots appear here.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="text-left text-xs font-normal text-gray-400">Domain</th>
                  {heat.attempts.map((a, i) => (
                    <th key={a.id} className="font-mono text-[10px] font-normal text-gray-400" title={new Date(a.at).toLocaleString()}>
                      #{progress.attempts.length - heat.attempts.length + i + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {domains.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className="whitespace-nowrap pr-2 text-left text-xs font-normal text-gray-200">
                      <span className="font-mono text-accent">{d.id}</span> {d.short}
                    </th>
                    {heat.rows[d.id].map((c) => (
                      <td key={c.attemptId} className={`h-9 min-w-[44px] rounded text-center font-mono text-xs ${heatClass(c.percent)}`} title={c.percent === null ? 'No questions from this domain' : `${c.correct} of ${c.total} correct`}>
                        {c.percent === null ? '·' : `${c.percent}`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-400">
              Legend (% correct):
              {[
                ['under 50', heatClass(10)],
                ['50 to 69', heatClass(60)],
                ['70 to 84', heatClass(75)],
                ['85 and up', heatClass(90)],
              ].map(([label, cls]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span className={`inline-block h-3 w-5 rounded-sm ${cls}`} /> {label}
                </span>
              ))}
            </p>
            {weak[0] && weak[0].accuracy !== null && weak[0].accuracy < 0.8 && (
              <p className="mt-3 text-sm text-gray-200">
                Weakest right now: <Link to={`/domains/${weak[0].domain}`} className="font-semibold text-accent underline">Domain {weak[0].domain}</Link> at {Math.round(weak[0].accuracy * 100)}%. Do a lab there before the next quiz.
              </p>
            )}
          </div>
        )}
      </section>

      {recent.length > 0 && (
        <section className="card mt-5 overflow-hidden" aria-label="Recent attempts">
          <h2 className="border-b border-ink-700 px-4 py-3 text-lg font-semibold text-white">Recent attempts</h2>
          <ul>
            {recent.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-ink-700 px-4 py-2.5 text-sm first:border-t-0">
                <span className="w-28 text-gray-400">{new Date(a.at).toLocaleDateString()}</span>
                <span className="flex-1 text-gray-100">{a.full ? 'Full exam' : a.mode === 'exam' ? 'Timed exam' : 'Quiz'} · {a.total} questions</span>
                <span className="font-mono text-gray-100">
                  {a.correct}/{a.total} ({Math.round((a.correct / a.total) * 100)}%)
                </span>
                <span className={`font-mono ${a.scaled >= PASSING_SCALED ? 'text-accent' : 'text-gray-300'}`}>{a.scaled}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
