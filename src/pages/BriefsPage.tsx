import { BriefCard } from '../components/cards';
import { PageHeader } from '../components/ui';
import { briefs } from '../data/briefs';
import { domains } from '../data/domains';

export default function BriefsPage() {
  return (
    <>
      <PageHeader eyebrow="10% of your study time" title="Concept briefs">
        Short notes to read before or after a lab, never instead of one. Each has an optional link out if you want a longer explanation.
      </PageHeader>
      {domains.map((d) => (
        <section key={d.id} className="mb-7">
          <h2 className="mb-3 text-sm font-semibold text-gray-200">
            <span className="font-mono text-accent">Domain {d.id}</span> · {d.title}
          </h2>
          <div className="space-y-2">
            {briefs.filter((b) => b.domain === d.id).map((b) => (
              <BriefCard key={b.id} brief={b} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
