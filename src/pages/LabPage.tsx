import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import FirewallLabView from '../components/labs/FirewallLabView';
import IamLabView from '../components/labs/IamLabView';
import PhishingLabView from '../components/labs/PhishingLabView';
import RiskLabView from '../components/labs/RiskLabView';
import SiemLabView from '../components/labs/SiemLabView';
import TerminalLabView from '../components/labs/TerminalLabView';
import { Callout, DomainTag, DoneBadge, PageHeader } from '../components/ui';
import { labById, labs, type Lab } from '../data/labs';
import { useStore } from '../lib/store';

function LabBody({ lab, onComplete }: { lab: Lab; onComplete: (hints: number) => void }) {
  switch (lab.kind) {
    case 'terminal':
      return <TerminalLabView lab={lab.terminal} onComplete={onComplete} />;
    case 'firewall':
      return <FirewallLabView lab={lab.firewall} onComplete={onComplete} />;
    case 'iam':
      return <IamLabView lab={lab.iam} onComplete={onComplete} />;
    case 'siem':
      return <SiemLabView lab={lab.siem} onComplete={onComplete} />;
    case 'phishing':
      return <PhishingLabView lab={lab.phishing} onComplete={onComplete} />;
    case 'risk':
      return <RiskLabView lab={lab.risk} onComplete={onComplete} />;
  }
}

export default function LabPage() {
  const { id = '' } = useParams();
  const lab = labById.get(id);
  const { progress, markLabComplete } = useStore();
  const onComplete = useCallback((hints: number) => markLabComplete(id, hints), [id, markLabComplete]);

  if (!lab) {
    return (
      <Callout tone="error" title="Lab not found">
        <Link to="/labs" className="underline">Back to all labs</Link>
      </Callout>
    );
  }
  const record = progress.labs[lab.id];
  const next = labs[(labs.findIndex((l) => l.id === lab.id) + 1) % labs.length];

  return (
    <>
      <Link to="/labs" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-white">
        <ArrowLeft size={14} aria-hidden /> All labs
      </Link>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <DomainTag domain={lab.domain} objective={lab.objective} />
            <span className="flex items-center gap-1 text-xs text-gray-400">
              <Clock size={12} aria-hidden /> {lab.minutes} min
            </span>
          </span>
        }
        title={lab.title}
        aside={<DoneBadge done={!!record} />}
      >
        {lab.summary}
      </PageHeader>
      {/* key: a fresh lab instance per route so no state leaks between labs */}
      <LabBody key={lab.id} lab={lab} onComplete={onComplete} />
      {record && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/40 bg-accent/5 p-4">
          <p className="text-sm text-emerald-100">
            Completed {new Date(record.completedAt).toLocaleDateString()} with {record.hintsUsed} hint{record.hintsUsed === 1 ? '' : 's'}. You can keep practising here; it stays completed.
          </p>
          <Link to={`/labs/${next.id}`} className="btn-primary">
            Next lab: {next.title} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}
    </>
  );
}
