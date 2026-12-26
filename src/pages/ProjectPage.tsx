import { ArrowLeft, Check, Clock, FileCheck2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { projectProgress } from '../components/cards';
import { Bar, Callout, DomainTag, DoneBadge, PageHeader } from '../components/ui';
import { labById } from '../data/labs';
import { projects } from '../data/projects';
import { useStore } from '../lib/store';

export default function ProjectPage() {
  const { id = '' } = useParams();
  const project = projects.find((p) => p.id === id);
  const { progress, changeProject } = useStore();
  if (!project) {
    return (
      <Callout tone="error" title="Project not found">
        <Link to="/projects" className="underline">Back to all projects</Link>
      </Callout>
    );
  }
  const rec = progress.projects[project.id] ?? { checked: [], answers: {}, completedAt: null };
  const p = projectProgress(project, rec);

  return (
    <>
      <Link to="/projects" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white">
        <ArrowLeft size={14} aria-hidden /> All projects
      </Link>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <DomainTag domain={project.domain} />
            {project.alsoCovers.map((d) => (
              <DomainTag key={d} domain={d} />
            ))}
            <span className="flex items-center gap-1 text-xs text-gray-400">
              <Clock size={12} aria-hidden /> about {project.estimatedMinutes} min
            </span>
          </span>
        }
        title={project.title}
        aside={<DoneBadge done={!!rec.completedAt} label="Built" />}
      >
        {project.summary}
      </PageHeader>

      <div className="card sticky top-14 z-10 mb-5 p-3 lg:top-0">
        <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs text-gray-300">
          <span>
            Checklist {p.checked}/{p.items} · Verification {p.correct}/{p.questions}
          </span>
          <span className="font-mono text-white">{p.percent}%</span>
        </div>
        <Bar value={p.percent} />
      </div>

      <div className="card mb-5 flex gap-3 p-4">
        <FileCheck2 size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div>
          <p className="label">What you will have at the end</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-100">{project.deliverable}</p>
          {project.relatedLabs.length > 0 && (
            <p className="mt-2 text-xs text-gray-400">
              Warm up with:{' '}
              {project.relatedLabs.map((lid, i) => (
                <span key={lid}>
                  {i > 0 && ', '}
                  <Link to={`/labs/${lid}`} className="text-gray-200 underline hover:text-white">
                    {labById.get(lid)?.title ?? lid}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>

      <ol className="space-y-4">
        {project.steps.map((step, i) => {
          const done = step.checklist.every((c) => rec.checked.includes(c.id));
          return (
            <li key={step.id} className={`card p-4 ${done ? 'border-accent/40' : ''}`}>
              <h2 className="flex items-center gap-2.5 text-base font-semibold text-white">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs ${done ? 'bg-accent text-ink-950' : 'bg-ink-700 text-gray-200'}`}>{done ? <Check size={14} strokeWidth={3} aria-label="Step done" /> : i + 1}</span>
                {step.title}
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-9 text-sm leading-relaxed text-gray-200">
                {step.instructions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {step.example && (
                <pre className="ml-4 mt-3 overflow-x-auto rounded-lg border border-ink-700 bg-ink-950 p-3 font-mono text-[12.5px] leading-relaxed text-gray-200">
                  <code>{step.example}</code>
                </pre>
              )}
              <ul className="ml-4 mt-3 space-y-1.5">
                {step.checklist.map((c) => {
                  const checked = rec.checked.includes(c.id);
                  return (
                    <li key={c.id}>
                      <label className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${checked ? 'border-accent/50 bg-accent/5 text-emerald-50' : 'border-ink-600 text-gray-200 hover:border-gray-400'}`}>
                        <input type="checkbox" className="h-4 w-4 shrink-0 accent-emerald-500" checked={checked} onChange={() => changeProject(project, { toggle: c.id })} />
                        {c.text}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>

      <section className="card mt-5 p-4" aria-label="Verification questions">
        <h2 className="text-base font-semibold text-white">Verification questions</h2>
        <p className="mt-1 text-sm text-gray-400">Answer all of them correctly to prove you understood what you built, not just that you ticked boxes.</p>
        <ol className="mt-4 space-y-5">
          {project.verification.map((q, qi) => {
            const chosen = rec.answers[q.id];
            return (
              <li key={q.id}>
                <p className="text-sm font-medium text-white">
                  {qi + 1}. {q.prompt}
                </p>
                <div className="mt-2 grid gap-2">
                  {q.options.map((opt, oi) => {
                    const picked = chosen === oi;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={picked}
                        onClick={() => changeProject(project, { answer: { questionId: q.id, choice: oi } })}
                        className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-sm ${picked ? (oi === q.answer ? 'border-accent bg-accent/10 text-emerald-50' : 'border-red-500/60 bg-red-950/30 text-red-50') : 'border-ink-600 bg-ink-950/40 text-gray-200 hover:border-gray-400'}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {chosen !== undefined && <p className={`mt-2 text-sm ${chosen === q.answer ? 'text-accent-soft' : 'text-amber-200'}`}>{chosen === q.answer ? q.explanation : 'Not quite. Reread the related step and try again.'}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      {rec.completedAt && (
        <div className="mt-5">
          <Callout tone="success" title="Project built">
            Completed {new Date(rec.completedAt).toLocaleDateString()}. Keep the artefact: it is a concrete answer to "tell me about a time you..." in an interview.
          </Callout>
        </div>
      )}
    </>
  );
}
