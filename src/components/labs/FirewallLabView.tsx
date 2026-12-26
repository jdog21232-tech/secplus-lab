import { ArrowDown, ArrowUp, Check, GripVertical, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FirewallLab } from '../../data/labs/types';
import { describePacket, findShadowedRules, gradeFirewall, moveRule, type FwAction, type FwProto, type FwRule } from '../../engines/firewall';
import { Callout, Hints, ScenarioText } from '../ui';

const cloneRules = (rules: FwRule[]) => rules.map((r) => ({ ...r }));

export default function FirewallLabView({ lab, onComplete }: { lab: FirewallLab; onComplete: (hintsUsed: number) => void }) {
  const [rules, setRules] = useState<FwRule[]>(() => cloneRules(lab.initialRules));
  const [hints, setHints] = useState(0);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const counter = useRef(1);
  const reported = useRef(false);

  const grade = useMemo(() => gradeFirewall(rules, lab.tests), [rules, lab.tests]);
  const shadows = useMemo(() => findShadowedRules(rules), [rules]);

  useEffect(() => {
    if (grade.allPassed && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  }, [grade.allPassed, hints, onComplete]);

  const update = (i: number, patch: Partial<FwRule>) => setRules((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const move = (from: number, to: number) => setRules((rs) => moveRule(rs, from, to));
  const add = () => setRules((rs) => [...rs, { id: `new-${counter.current++}`, action: 'allow', proto: 'tcp', src: 'any', dst: 'any', port: 'any' }]);
  const remove = (i: number) => setRules((rs) => rs.filter((_, idx) => idx !== i));

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.scenario} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <p className="label mb-2">Network zones</p>
          <ul className="space-y-2 text-sm">
            {lab.zones.map((z) => (
              <li key={z.name}>
                <span className="font-semibold text-white">{z.name}</span> <span className="font-mono text-xs text-accent-soft">{z.cidr}</span>
                <div className="font-mono text-xs text-gray-400">{z.hosts.join(' · ')}</div>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-4">
          <p className="label mb-2">Policy to implement</p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-200">
            {lab.requirements.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </div>

      <section className="card overflow-hidden" aria-label="Firewall ruleset">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700 px-4 py-3">
          <div>
            <p className="label">Ruleset · evaluated top to bottom, first match wins</p>
            {!lab.editable && <p className="mt-1 text-xs text-gray-400">This lab is about order only: drag a rule or use the arrows.</p>}
          </div>
          <div className="flex gap-2">
            {lab.editable && (
              <button type="button" className="btn-primary min-h-[34px] px-3 text-xs" onClick={add}>
                <Plus size={14} aria-hidden /> Add rule
              </button>
            )}
            <button type="button" className="btn-ghost min-h-[34px] px-3 text-xs" onClick={() => setRules(cloneRules(lab.initialRules))}>
              <RotateCcw size={14} aria-hidden /> Reset
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-ink-800 text-left font-mono text-[11px] uppercase tracking-wider text-gray-400">
              <tr>
                <th className="w-20 px-3 py-2">#</th>
                <th className="px-2 py-2">Action</th>
                <th className="px-2 py-2">Proto</th>
                <th className="px-2 py-2">Source</th>
                <th className="px-2 py-2">Destination</th>
                <th className="px-2 py-2">Port</th>
                <th className="px-2 py-2">{lab.editable ? '' : 'Purpose'}</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r, i) => {
                return (
                  <tr
                    key={r.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(i);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(i));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOverIndex(i);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setOverIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex !== null) move(dragIndex, i);
                      setDragIndex(null);
                      setOverIndex(null);
                    }}
                    className={`border-t border-ink-700 align-top ${overIndex === i && dragIndex !== null && dragIndex !== i ? 'bg-accent/10' : ''} ${dragIndex === i ? 'opacity-40' : ''}`}
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <GripVertical size={15} className="cursor-grab text-gray-500" aria-hidden />
                        <span className="w-5 font-mono text-xs text-gray-300">{i + 1}</span>
                        <button type="button" className="rounded p-1 text-gray-300 hover:bg-ink-700 disabled:opacity-30" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move rule ${i + 1} up`}>
                          <ArrowUp size={14} />
                        </button>
                        <button type="button" className="rounded p-1 text-gray-300 hover:bg-ink-700 disabled:opacity-30" onClick={() => move(i, i + 1)} disabled={i === rules.length - 1} aria-label={`Move rule ${i + 1} down`}>
                          <ArrowDown size={14} />
                        </button>
                      </div>
                    </td>
                    {lab.editable ? (
                      <>
                        <td className="px-2 py-2">
                          <select className="field w-24" value={r.action} onChange={(e) => update(i, { action: e.target.value as FwAction })} aria-label={`Rule ${i + 1} action`}>
                            <option value="allow">allow</option>
                            <option value="deny">deny</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <select className="field w-24" value={r.proto} onChange={(e) => update(i, { proto: e.target.value as FwProto })} aria-label={`Rule ${i + 1} protocol`}>
                            {['tcp', 'udp', 'icmp', 'any'].map((p) => (
                              <option key={p}>{p}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input className="field font-mono" value={r.src} onChange={(e) => update(i, { src: e.target.value })} aria-label={`Rule ${i + 1} source`} placeholder="any or CIDR" />
                        </td>
                        <td className="px-2 py-2">
                          <input className="field font-mono" value={r.dst} onChange={(e) => update(i, { dst: e.target.value })} aria-label={`Rule ${i + 1} destination`} placeholder="any or CIDR" />
                        </td>
                        <td className="px-2 py-2">
                          <input className="field w-28 font-mono" value={r.port} onChange={(e) => update(i, { port: e.target.value })} aria-label={`Rule ${i + 1} port`} placeholder="any, 443, 80,443" />
                        </td>
                        <td className="px-2 py-2">
                          <button type="button" className="rounded p-2 text-gray-400 hover:bg-red-950/50 hover:text-red-300" onClick={() => remove(i)} aria-label={`Delete rule ${i + 1}`}>
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-2.5">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${r.action === 'allow' ? 'bg-accent/15 text-accent-soft' : 'bg-red-950/60 text-red-300'}`}>{r.action}</span>
                        </td>
                        <td className="px-2 py-2.5 font-mono text-xs">{r.proto}</td>
                        <td className="px-2 py-2.5 font-mono text-xs">{r.src}</td>
                        <td className="px-2 py-2.5 font-mono text-xs">{r.dst}</td>
                        <td className="px-2 py-2.5 font-mono text-xs">{r.port}</td>
                        <td className="px-2 py-2.5 text-xs text-gray-300">{r.note}</td>
                      </>
                    )}
                  </tr>
                );
              })}
              <tr className="border-t border-dashed border-ink-600 bg-ink-950/60">
                <td className="px-3 py-2.5 font-mono text-xs text-gray-500">end</td>
                <td className="px-2 py-2.5">
                  <span className="rounded bg-red-950/60 px-1.5 py-0.5 font-mono text-xs font-semibold text-red-300">deny</span>
                </td>
                <td className="px-2 py-2.5 font-mono text-xs text-gray-400">any</td>
                <td className="px-2 py-2.5 font-mono text-xs text-gray-400">any</td>
                <td className="px-2 py-2.5 font-mono text-xs text-gray-400">any</td>
                <td className="px-2 py-2.5 font-mono text-xs text-gray-400">any</td>
                <td className="px-2 py-2.5 text-xs text-gray-400">Implicit deny: always there, cannot be removed</td>
              </tr>
            </tbody>
          </table>
        </div>
        {(shadows.length > 0 || grade.invalid.length > 0) && (
          <div className="space-y-1 border-t border-ink-700 px-4 py-3 text-xs">
            {grade.invalid.map((inv) => (
              <p key={inv.ruleId} className="text-red-300">
                Rule {rules.findIndex((r) => r.id === inv.ruleId) + 1}: {inv.errors.join(' ')}
              </p>
            ))}
            {shadows.map((s) => (
              <p key={s.index} className={s.conflict ? 'text-amber-300' : 'text-gray-400'}>
                Rule {s.index + 1} can never match: rule {s.shadowedBy + 1} above it already catches the same traffic{s.conflict ? ' with the opposite action.' : '.'}
              </p>
            ))}
          </div>
        )}
      </section>

      <section className="card overflow-hidden" aria-label="Test packets">
        <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
          <p className="label">Test packets · results update as you edit</p>
          <span className={`font-mono text-sm font-semibold ${grade.allPassed ? 'text-accent' : 'text-gray-200'}`}>
            {grade.passed}/{grade.total} correct
          </span>
        </div>
        <ul>
          {grade.results.map(({ test, verdict, pass }) => (
            <li key={test.id} className="flex gap-3 border-t border-ink-700 px-4 py-2.5 first:border-t-0">
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${pass ? 'bg-accent text-ink-950' : 'bg-red-500/90 text-white'}`} aria-label={pass ? 'Pass' : 'Fail'}>
                {pass ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-gray-100">{test.label}</span>
                  <span className="font-mono text-xs text-gray-400">{describePacket(test.packet)}</span>
                </div>
                <p className="mt-0.5 text-xs text-gray-400">
                  Expected <b className="text-gray-200">{test.expect}</b>, got <b className={pass ? 'text-accent-soft' : 'text-red-300'}>{verdict.action}</b> from {verdict.implicit ? 'the implicit deny (no rule matched)' : `rule ${verdict.matchedIndex + 1}`}.
                  {!pass && <span className="text-amber-200"> {test.why}</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {grade.allPassed && (
        <Callout tone="success" title="Policy implemented">
          Every test packet gets the right verdict. Notice what did the work: specific rules above general ones, and the implicit deny catching everything you did not explicitly allow.
        </Callout>
      )}
      <Hints hints={lab.hints} shown={hints} onReveal={() => setHints((h) => h + 1)} />
    </div>
  );
}
