import { PbqCard } from '../components/cards';
import { PageHeader } from '../components/ui';
import { pbqs } from '../data/pbqs';
import { useStore } from '../lib/store';

export default function PbqsPage() {
  const { summary } = useStore();
  return (
    <>
      <PageHeader eyebrow="Performance-based questions" title="PBQs" aside={<span className="font-mono text-sm text-gray-300">{summary.pbqsPassed}/{summary.pbqsTotal} passed</span>}>
        The exam opens with a handful of these: drag-and-drop matching, putting steps in order and fixing a broken configuration. Each item is scored separately and 80% passes.
      </PageHeader>
      <div className="grid gap-3 md:grid-cols-2">
        {pbqs.map((p) => (
          <PbqCard key={p.id} pbq={p} />
        ))}
      </div>
    </>
  );
}
