import { LabCard } from '../components/cards';
import { PageHeader } from '../components/ui';
import { domains } from '../data/domains';
import { labs } from '../data/labs';
import { useStore } from '../lib/store';

export default function LabsPage() {
  const { summary } = useStore();
  return (
    <>
      <PageHeader eyebrow="70% of your study time" title="Hands-on labs" aside={<span className="font-mono text-sm text-gray-300">{summary.labsDone}/{summary.labsTotal} completed</span>}>
        Every lab is graded on the state you leave behind, not on typing one exact command. Hints are there when you are stuck and cost nothing.
      </PageHeader>
      {domains.map((d) => {
        const list = labs.filter((l) => l.domain === d.id);
        if (list.length === 0) return null;
        return (
          <section key={d.id} className="mb-8">
            <h2 className="mb-3 text-sm font-semibold text-gray-200">
              <span className="font-mono text-accent">Domain {d.id}</span> · {d.title}
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((l) => (
                <LabCard key={l.id} lab={l} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
