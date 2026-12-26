// List cards for labs, PBQs, projects and briefs, reused on several pages.
import { ArrowRight, Clock, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Lab } from '../data/labs';
import type { Pbq } from '../engines/pbq';
import { useStore } from '../lib/store';
import type { Brief, Project } from '../types';
import { Bar, DomainTag, DoneBadge } from './ui';

const KIND_LABEL: Record<Lab['kind'], string> = {
  terminal: 'Terminal',
  firewall: 'Firewall builder',
  iam: 'IAM editor',
  siem: 'SIEM triage',
  phishing: 'Header triage',
  risk: 'Risk calculator',
};

const cardLink = 'card group flex h-full flex-col p-4 transition-colors hover:border-accent/60';

export function LabCard({ lab }: { lab: Lab }) {
  const { progress } = useStore();
  const done = !!progress.labs[lab.id];
  return (
    <Link to={`/labs/${lab.id}`} className={`${cardLink} ${done ? 'border-accent/40' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <DomainTag domain={lab.domain} objective={lab.objective} />
        <span className="font-mono text-[11px] uppercase tracking-wider text-gray-400">{KIND_LABEL[lab.kind]}</span>
        <span className="ml-auto">
          <DoneBadge done={done} />
        </span>
      </div>
      <h3 className="mt-2.5 text-base font-semibold text-white">{lab.title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-gray-300">{lab.summary}</p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {lab.skills.map((s) => (
          <span key={s} className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[11px] text-gray-300">
            {s}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1 text-xs text-gray-400">
          <Clock size={12} aria-hidden /> {lab.minutes} min
        </span>
      </div>
    </Link>
  );
}

export function PbqCard({ pbq }: { pbq: Pbq }) {
  const { progress } = useStore();
  const rec = progress.pbqs[pbq.id];
  const passed = (rec?.bestPercent ?? 0) >= 80;
  const kind = pbq.kind === 'match' ? 'Drag and drop' : pbq.kind === 'order' ? 'Ordering' : 'Config debugging';
  return (
    <Link to={`/pbqs/${pbq.id}`} className={`${cardLink} ${passed ? 'border-accent/40' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <DomainTag domain={pbq.domain} objective={pbq.objective} />
        <span className="font-mono text-[11px] uppercase tracking-wider text-gray-400">{kind}</span>
        <span className="ml-auto">
          <DoneBadge done={passed} label="Passed" />
        </span>
      </div>
      <h3 className="mt-2.5 text-base font-semibold text-white">{pbq.title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-gray-300">{pbq.scenario}</p>
      <p className="mt-3 text-xs text-gray-400">{rec ? `Best ${rec.bestPercent}% · ${rec.attempts} attempt${rec.attempts === 1 ? '' : 's'}` : 'Not attempted'}</p>
    </Link>
  );
}

export function projectProgress(project: Project, record: { checked: string[]; answers: Record<string, number> } | undefined) {
  const items = project.steps.flatMap((s) => s.checklist.map((c) => c.id));
  const checked = items.filter((id) => record?.checked.includes(id)).length;
  const correct = project.verification.filter((v) => record?.answers[v.id] === v.answer).length;
  const total = items.length + project.verification.length;
  return { checked, items: items.length, correct, questions: project.verification.length, percent: total === 0 ? 0 : Math.round(((checked + correct) / total) * 100) };
}

export function ProjectCard({ project }: { project: Project }) {
  const { progress } = useStore();
  const rec = progress.projects[project.id];
  const p = projectProgress(project, rec);
  return (
    <Link to={`/projects/${project.id}`} className={`${cardLink} ${rec?.completedAt ? 'border-accent/40' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <DomainTag domain={project.domain} />
        <span className="flex items-center gap-1 text-xs text-gray-400">
          <Clock size={12} aria-hidden /> about {project.estimatedMinutes} min
        </span>
        <span className="ml-auto">
          <DoneBadge done={!!rec?.completedAt} label="Built" />
        </span>
      </div>
      <h3 className="mt-2.5 text-base font-semibold text-white">{project.title}</h3>
      <p className="mt-1 flex-1 text-sm leading-relaxed text-gray-300">{project.summary}</p>
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-gray-400">
          <span>
            {p.checked}/{p.items} checklist · {p.correct}/{p.questions} verification
          </span>
          <span className="font-mono text-gray-200">{p.percent}%</span>
        </div>
        <Bar value={p.percent} />
      </div>
    </Link>
  );
}

export function BriefCard({ brief }: { brief: Brief }) {
  return (
    <details className="card group p-4 open:border-ink-600">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-white">
        <ArrowRight size={15} className="shrink-0 text-accent transition-transform group-open:rotate-90" aria-hidden />
        <span className="min-w-0 flex-1">{brief.title}</span>
        <span className="font-mono text-[11px] font-normal text-gray-400">obj {brief.objective}</span>
      </summary>
      <ul className="mt-3 list-disc space-y-1.5 pl-9 text-sm leading-relaxed text-gray-200">
        {brief.points.map((pt) => (
          <li key={pt}>{pt}</li>
        ))}
      </ul>
      <p className="ml-5 mt-3 rounded-md border-l-2 border-accent bg-ink-800 px-3 py-2 text-sm text-gray-100">
        <span className="label mr-2 text-accent">Exam tip</span>
        {brief.examTip}
      </p>
      {brief.refresher && (
        <p className="ml-5 mt-2 text-xs text-gray-400">
          Need a refresher?{' '}
          <a href={brief.refresher.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gray-300 underline decoration-ink-600 underline-offset-2 hover:text-white">
            {brief.refresher.label} <ExternalLink size={11} aria-hidden />
          </a>
        </p>
      )}
    </details>
  );
}
