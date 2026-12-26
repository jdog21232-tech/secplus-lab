import { ProjectCard } from '../components/cards';
import { PageHeader } from '../components/ui';
import { projects } from '../data/projects';
import { useStore } from '../lib/store';

export default function ProjectsPage() {
  const { summary } = useStore();
  return (
    <>
      <PageHeader eyebrow="Portfolio mini-projects" title="Build something you can show" aside={<span className="font-mono text-sm text-gray-300">{summary.projectsDone}/{summary.projectsTotal} built</span>}>
        Five guided builds you carry out on your own machine or on paper. Each ends with an artefact for a portfolio or an interview. Tick the checklist as you go, then answer the verification questions to mark it built.
      </PageHeader>
      <div className="grid gap-3 md:grid-cols-2">
        {projects.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
    </>
  );
}
