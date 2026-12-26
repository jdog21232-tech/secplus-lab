import { ArrowDown, ArrowUp, Check, GripVertical, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { gradePbq, initialAnswer, PBQ_PASS_PERCENT, type Pbq, type PbqAnswer, type PbqGrade } from '../engines/pbq';
import { moveRule } from '../engines/firewall';
import { Callout } from './ui';

export default function PbqView({ pbq, onGraded }: { pbq: Pbq; onGraded: (percent: number) => void }) {
  const [answer, setAnswer] = useState<PbqAnswer>(() => initialAnswer(pbq));
  const [grade, setGrade] = useState<PbqGrade | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overTarget, setOverTarget] = useState<string | null>(null);

  const change = (next: PbqAnswer) => {
    setGrade(null);
    setAnswer(next);
  };
  const submit = () => {
    const g = gradePbq(pbq, answer);
    setGrade(g);
    onGraded(g.percent);
  };
  const retry = () => {
    setGrade(null);
    setSelected(null);
    setAnswer(initialAnswer(pbq));
  };
  const detail = (id: string) => grade?.details.find((d) => d.id === id);

  let body: JSX.Element;
  let ready = true;

  if (pbq.kind === 'match' && answer.kind === 'match') {
    const placement = answer.placement;
    const place = (itemId: string, bucket: string | null) => {
      const next = { ...placement };
      if (bucket === null) delete next[itemId];
      else next[itemId] = bucket;
      change({ kind: 'match', placement: next });
      setSelected(null);
    };
    const unplaced = pbq.items.filter((i) => !placement[i.id]);
    ready = unplaced.length === 0;
    const chip = (item: (typeof pbq.items)[number]) => {
      const d = detail(item.id);
      return (
        <button
          key={item.id}
          type="button"
          draggable
          onDragStart={(e) => {
            setDragId(item.id);
            e.dataTransfer.setData('text/plain', item.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragEnd={() => {
            setDragId(null);
            setOverTarget(null);
          }}
          onClick={() => setSelected(selected === item.id ? null : item.id)}
          aria-pressed={selected === item.id}
          className={`flex min-h-[40px] w-full cursor-grab items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-sm ${
            d ? (d.correct ? 'border-accent/60 bg-accent/10 text-emerald-50' : 'border-red-500/60 bg-red-950/30 text-red-50') : selected === item.id ? 'border-accent bg-accent/15 text-white' : 'border-ink-600 bg-ink-800 text-gray-100 hover:border-gray-400'
          } ${dragId === item.id ? 'opacity-40' : ''}`}
        >
          <GripVertical size={14} className="mt-0.5 shrink-0 text-gray-500" aria-hidden />
          <span className="min-w-0">
            <span className="break-words">{item.label}</span>
            {d && <span className={`mt-1 block text-xs ${d.correct ? 'text-emerald-200/80' : 'text-red-200'}`}>{d.why}</span>}
          </span>
        </button>
      );
    };
    const dropProps = (target: string, bucket: string | null) => ({
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        setOverTarget(target);
      },
      onDragLeave: () => setOverTarget((t) => (t === target ? null : t)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const id = e.dataTransfer.getData('text/plain') || dragId;
        if (id) place(id, bucket);
        setDragId(null);
        setOverTarget(null);
      },
    });
    body = (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div {...dropProps('pool', null)} className={`card h-fit p-3 ${overTarget === 'pool' ? 'border-accent' : ''}`}>
          <p className="label mb-2">To place ({unplaced.length})</p>
          <div className="space-y-2">
            {unplaced.map(chip)}
            {unplaced.length === 0 && <p className="py-4 text-center text-xs text-gray-500">Everything is placed. Drag an item back here to remove it.</p>}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-400">Drag an item onto a box, or tap an item and then tap the box.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {pbq.buckets.map((b) => (
            <div
              key={b.id}
              {...dropProps(b.id, b.id)}
              role="button"
              tabIndex={0}
              aria-label={`${b.label}${selected ? ': place the selected item here' : ''}`}
              onClick={() => selected && place(selected, b.id)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && selected) {
                  e.preventDefault();
                  place(selected, b.id);
                }
              }}
              className={`min-h-[120px] rounded-xl border-2 border-dashed p-3 transition-colors ${overTarget === b.id || selected ? 'border-accent/70 bg-accent/5' : 'border-ink-600 bg-ink-900'}`}
            >
              <p className="text-sm font-semibold text-white">{b.label}</p>
              {b.hint && <p className="text-xs text-gray-400">{b.hint}</p>}
              <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
                {pbq.items.filter((i) => placement[i.id] === b.id).map(chip)}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (pbq.kind === 'order' && answer.kind === 'order') {
    const order = answer.order;
    const move = (from: number, to: number) => change({ kind: 'order', order: moveRule(order, from, to) });
    body = (
      <ol className="space-y-2">
        {order.map((id, i) => {
          const item = pbq.items.find((x) => x.id === id);
          if (!item) return null;
          const d = grade?.details[i];
          const here = grade ? d?.id === id && d.correct : undefined;
          return (
            <li
              key={id}
              draggable
              onDragStart={(e) => {
                setDragId(id);
                e.dataTransfer.setData('text/plain', id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOverTarget(id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const from = order.indexOf(e.dataTransfer.getData('text/plain') || dragId || '');
                if (from >= 0) move(from, i);
                setDragId(null);
                setOverTarget(null);
              }}
              className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${
                here === undefined ? (overTarget === id && dragId && dragId !== id ? 'border-accent bg-accent/10' : 'border-ink-600 bg-ink-900') : here ? 'border-accent/60 bg-accent/10' : 'border-red-500/60 bg-red-950/30'
              } ${dragId === id ? 'opacity-40' : ''}`}
            >
              <span className="mt-0.5 w-6 shrink-0 font-mono text-sm text-gray-400">{i + 1}</span>
              <GripVertical size={16} className="mt-0.5 shrink-0 cursor-grab text-gray-500" aria-hidden />
              <div className="min-w-0 flex-1 text-sm text-gray-100">
                {item.label}
                {grade && <span className={`mt-1 block text-xs ${here ? 'text-emerald-200/80' : 'text-red-200'}`}>{here ? item.why : `Not step ${i + 1}. ${item.why}`}</span>}
              </div>
              <div className="flex shrink-0 gap-1">
                <button type="button" className="rounded p-2 text-gray-300 hover:bg-ink-700 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move step ${i + 1} up`}>
                  <ArrowUp size={15} />
                </button>
                <button type="button" className="rounded p-2 text-gray-300 hover:bg-ink-700 disabled:opacity-30" disabled={i === order.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move step ${i + 1} down`}>
                  <ArrowDown size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    );
  } else if (pbq.kind === 'config' && answer.kind === 'config') {
    const choices = answer.choices;
    body = (
      <div className="card overflow-hidden">
        <div className="border-b border-ink-700 bg-ink-800 px-4 py-2 font-mono text-xs text-gray-300">{pbq.fileName}</div>
        <ul>
          {pbq.lines.map((line, i) => {
            const d = detail(line.id);
            return (
              <li key={line.id} className="grid gap-2 border-t border-ink-700 px-4 py-3 first:border-t-0 sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                <span className="hidden font-mono text-xs text-gray-500 sm:block">{String(i + 1).padStart(2, '0')}</span>
                <label htmlFor={`cfg-${line.id}`} className="font-mono text-sm text-gray-100">
                  {line.label}
                </label>
                <div>
                  <select
                    id={`cfg-${line.id}`}
                    className={`field font-mono ${d ? (d.correct ? 'border-accent/70' : 'border-red-500/70') : ''}`}
                    value={choices[line.id] ?? line.initial}
                    onChange={(e) => change({ kind: 'config', choices: { ...choices, [line.id]: Number(e.target.value) } })}
                  >
                    {line.options.map((o, oi) => (
                      <option key={o} value={oi}>
                        {o}
                      </option>
                    ))}
                  </select>
                  {d && <p className={`mt-1 text-xs ${d.correct ? 'text-emerald-200/80' : 'text-red-200'}`}>{d.why}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  } else {
    body = <Callout tone="error">This question could not be loaded.</Callout>;
  }

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <p className="label mb-1">Scenario</p>
        <p className="text-[15px] leading-relaxed text-gray-200">{pbq.scenario}</p>
        <p className="mt-2 text-sm font-medium text-white">{pbq.instructions}</p>
      </div>
      {body}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" onClick={submit} disabled={!ready}>
          {ready ? 'Submit answer' : 'Place every item to submit'}
        </button>
        <button type="button" className="btn-ghost" onClick={retry}>
          <RotateCcw size={15} aria-hidden /> Start over
        </button>
      </div>
      {grade && (
        <Callout tone={grade.passed ? 'success' : 'warn'} title={`${grade.score}/${grade.max} correct · ${grade.percent}%`}>
          <span className="inline-flex items-center gap-1.5">
            {grade.passed ? <Check size={15} aria-hidden /> : <X size={15} aria-hidden />}
            {grade.passed
              ? `Passed (the bar is ${PBQ_PASS_PERCENT}%). PBQs on the real exam award partial credit the same way, item by item.`
              : `The bar is ${PBQ_PASS_PERCENT}%. Read the notes on the red items, fix them and submit again. Your best score is what counts.`}
          </span>
        </Callout>
      )}
    </div>
  );
}
