import { ArrowLeft } from 'lucide-react';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import PbqView from '../components/PbqView';
import { Callout, DomainTag, DoneBadge, PageHeader } from '../components/ui';
import { pbqById } from '../data/pbqs';
import { useStore } from '../lib/store';

export default function PbqPage() {
  const { id = '' } = useParams();
  const pbq = pbqById.get(id);
  const { progress, savePbq } = useStore();
  const onGraded = useCallback((percent: number) => savePbq(id, percent), [id, savePbq]);
  if (!pbq) {
    return (
      <Callout tone="error" title="PBQ not found">
        <Link to="/pbqs" className="underline">Back to all PBQs</Link>
      </Callout>
    );
  }
  const rec = progress.pbqs[pbq.id];
  return (
    <>
      <Link to="/pbqs" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white">
        <ArrowLeft size={14} aria-hidden /> All PBQs
      </Link>
      <PageHeader eyebrow={<DomainTag domain={pbq.domain} objective={pbq.objective} />} title={pbq.title} aside={<DoneBadge done={(rec?.bestPercent ?? 0) >= 80} label="Passed" />}>
        {rec ? `Best score ${rec.bestPercent}% over ${rec.attempts} attempt${rec.attempts === 1 ? '' : 's'}.` : 'Not attempted yet.'}
      </PageHeader>
      <PbqView key={pbq.id} pbq={pbq} onGraded={onGraded} />
    </>
  );
}
