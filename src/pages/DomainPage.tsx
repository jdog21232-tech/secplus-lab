import { ArrowLeft, Timer } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BriefCard, LabCard, PbqCard, ProjectCard } from '../components/cards';
import { Bar, Callout, PageHeader } from '../components/ui';
import { briefs } from '../data/briefs';
import { domainById } from '../data/domains';
import { labs } from '../data/labs';
import { pbqs } from '../data/pbqs';
import { projects } from '../data/projects';
import { questions } from '../data/questions';
import { startExam } from '../lib/startExam';
import { useStore } from '../lib/store';
import type { DomainId } from '../types';

export default function DomainPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { stats } = useStore();
  const domainId = Number(id) as DomainId;
  const domain = domainById.get(domainId);
  if (!domain) {
    return (
      <Callout tone="error" title="Domain not found">
        <Link to="/" className="underline">Back to the dashboard</Link>
      </Callout>
    );
  }
  const s = stats[domainId];
  const dLabs = labs.filter((l) => l.domain === domainId);
  const dPbqs = pbqs.filter((p) => p.domain === domainId);
  const dProjects = projects.filter((p) => p.domain === domainId || p.alsoCovers.includes(domainId));
  const bank = questions.filter((q) => q.domain === domainId).length;

  const quiz = () => {
    startExam({ mode: 'quiz', full: false, domains: [domainId], count: Math.min(10, bank), minutes: null, instantFeedback: true });
    navigate('/exam/run');
  };

  return (
    <>
      <Link to="/" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white">
        <ArrowLeft size={14} aria-hidden /> Dashboard
      </Link>
      <PageHeader
        eyebrow={<span className="font-mono text-xs text-accent">DOMAIN {domain.id} · {domain.weight}% OF THE EXAM</span>}
        title={domain.title}
        aside={
          <button type="button" className="btn-primary" onClick={quiz}>
            <Timer size={16} aria-hidden /> 10-question domain quiz
          </button>
        }
      >
        {domain.summary}
      </PageHeader>

      <div className="card mb-6 grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <div className="mb-1.5 flex justify-between text-sm">
            <span className="label">Domain mastery</span>
            <span className="font-mono text-white">{s.mastery}%</span>
          </div>
          <Bar value={s.mastery} />
          <p className="mt-2 text-xs text-gray-400">
            Labs {s.labsDone}/{s.labsTotal} · Projects {s.projectsDone}/{s.projectsTotal} · PBQ average {s.pbqTotal ? `${Math.round(s.pbqAverage)}%` : 'n/a'} · Quiz accuracy {s.accuracy === null ? 'no data yet' : `${Math.round(s.accuracy * 100)}% over ${s.answered} answers`}
          </p>
        </div>
        <ul className="flex flex-wrap content-start gap-1.5 sm:max-w-[340px]">
          {domain.topics.map((t) => (
            <li key={t} className="rounded bg-ink-800 px-2 py-1 text-xs text-gray-300">
              {t}
            </li>
          ))}
        </ul>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-white">Hands-on labs</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {dLabs.map((l) => (
          <LabCard key={l.id} lab={l} />
        ))}
      </div>

      {dPbqs.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold text-white">PBQs</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {dPbqs.map((p) => (
              <PbqCard key={p.id} pbq={p} />
            ))}
          </div>
        </>
      )}

      {dProjects.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold text-white">Portfolio projects</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {dProjects.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        </>
      )}

      <h2 className="mb-1 mt-8 text-lg font-semibold text-white">Concept briefs</h2>
      <p className="mb-3 text-sm text-gray-400">Two-minute reads. Open one when a lab uses a term you are unsure of.</p>
      <div className="space-y-2">
        {briefs.filter((b) => b.domain === domainId).map((b) => (
          <BriefCard key={b.id} brief={b} />
        ))}
      </div>
      <p className="mt-6 text-xs text-gray-500">{bank} practice questions in the bank for this domain.</p>
    </>
  );
}
