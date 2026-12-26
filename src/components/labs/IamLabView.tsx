import { Check, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { IamLab } from '../../data/labs/types';
import { gradeIam, patternChoices, type Effect, type IamPolicy, type Statement } from '../../engines/iam';
import { Callout, Hints, ScenarioText } from '../ui';

const clone = (p: IamPolicy): IamPolicy => JSON.parse(JSON.stringify(p));

export default function IamLabView({ lab, onComplete }: { lab: IamLab; onComplete: (hintsUsed: number) => void }) {
  const [policy, setPolicy] = useState<IamPolicy>(() => clone(lab.initial));
  const [hints, setHints] = useState(0);
  const counter = useRef(1);
  const reported = useRef(false);

  const grade = useMemo(() => gradeIam(policy, lab.catalog, lab.tests), [policy, lab]);
  const actionChoices = useMemo(() => patternChoices(lab.catalog.actions, ':'), [lab.catalog.actions]);
  const resourceChoices = useMemo(() => patternChoices(lab.catalog.resources, '/'), [lab.catalog.resources]);
  const nameOf = (id: string) => policy.principals.find((p) => p.id === id)?.name ?? id;

  useEffect(() => {
    if (grade.allPassed && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  }, [grade.allPassed, hints, onComplete]);

  const editStatement = (roleId: string, stId: string, patch: Partial<Statement>) =>
    setPolicy((p) => ({ ...p, roles: p.roles.map((r) => (r.id !== roleId ? r : { ...r, statements: r.statements.map((s) => (s.id === stId ? { ...s, ...patch } : s)) })) }));
  const removeStatement = (roleId: string, stId: string) =>
    setPolicy((p) => ({ ...p, roles: p.roles.map((r) => (r.id !== roleId ? r : { ...r, statements: r.statements.filter((s) => s.id !== stId) })) }));
  const addStatement = (roleId: string) =>
    setPolicy((p) => ({
      ...p,
      roles: p.roles.map((r) => (r.id !== roleId ? r : { ...r, statements: [...r.statements, { id: `new-${counter.current++}`, effect: 'allow', action: lab.catalog.actions[0], resource: lab.catalog.resources[0] }] })),
    }));
  const toggleRole = (principalId: string, roleId: string) =>
    setPolicy((p) => ({
      ...p,
      principals: p.principals.map((x) => (x.id !== principalId ? x : { ...x, roles: x.roles.includes(roleId) ? x.roles.filter((r) => r !== roleId) : [...x.roles, roleId] })),
    }));

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.scenario} />
      <div className="card p-4">
        <p className="label mb-2">Requirements</p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-200">
          {lab.requirements.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-4">
          <section className="card p-4" aria-label="People and role assignments">
            <div className="mb-3 flex items-center justify-between">
              <p className="label">People → roles</p>
              <button type="button" className="btn-ghost min-h-[32px] px-3 text-xs" onClick={() => setPolicy(clone(lab.initial))}>
                <RotateCcw size={14} aria-hidden /> Reset policy
              </button>
            </div>
            <ul className="space-y-3">
              {policy.principals.map((p) => (
                <li key={p.id} className="rounded-lg border border-ink-700 bg-ink-950/50 p-3">
                  <p className="text-sm font-semibold text-white">
                    {p.name} <span className="font-normal text-gray-400">· {p.title}</span>
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {policy.roles.map((r) => {
                      const has = p.roles.includes(r.id);
                      if (!lab.editAssignments) {
                        return has ? (
                          <span key={r.id} className="rounded border border-ink-600 bg-ink-800 px-2 py-0.5 font-mono text-xs text-gray-200">
                            {r.name}
                          </span>
                        ) : null;
                      }
                      return (
                        <label key={r.id} className={`flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded border px-2 text-xs ${has ? 'border-accent/60 bg-accent/10 text-emerald-100' : 'border-ink-600 text-gray-400'}`}>
                          <input type="checkbox" className="accent-emerald-500" checked={has} onChange={() => toggleRole(p.id, r.id)} />
                          {r.name}
                        </label>
                      );
                    })}
                    {p.roles.length === 0 && !lab.editAssignments && <span className="text-xs text-gray-500">no roles</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3" aria-label="Role policies">
            {policy.roles.map((role) => (
              <div key={role.id} className="card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">
                    Role: {role.name}
                    <span className="ml-2 font-normal text-gray-400">
                      held by {policy.principals.filter((p) => p.roles.includes(role.id)).map((p) => p.name).join(', ') || 'nobody'}
                    </span>
                  </p>
                  <button type="button" className="btn-ghost min-h-[30px] px-2.5 text-xs" onClick={() => addStatement(role.id)}>
                    <Plus size={13} aria-hidden /> Statement
                  </button>
                </div>
                {role.statements.length === 0 && <p className="text-xs text-gray-500">No statements: this role grants nothing.</p>}
                <ul className="space-y-2">
                  {role.statements.map((s) => {
                    const wild = grade.wildcards.some((w) => w.statementId === s.id);
                    return (
                      <li key={s.id} className={`grid grid-cols-[84px_minmax(0,1fr)_minmax(0,1fr)_36px] items-center gap-2 rounded-md border p-1.5 ${wild ? 'border-amber-500/60 bg-amber-950/20' : 'border-ink-700'}`}>
                        <select className="field" value={s.effect} onChange={(e) => editStatement(role.id, s.id, { effect: e.target.value as Effect })} aria-label="Effect">
                          <option value="allow">allow</option>
                          <option value="deny">deny</option>
                        </select>
                        <select className="field font-mono" value={s.action} onChange={(e) => editStatement(role.id, s.id, { action: e.target.value })} aria-label="Action">
                          {actionChoices.map((a) => (
                            <option key={a}>{a}</option>
                          ))}
                        </select>
                        <select className="field font-mono" value={s.resource} onChange={(e) => editStatement(role.id, s.id, { resource: e.target.value })} aria-label="Resource">
                          {resourceChoices.map((r) => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                        <button type="button" className="rounded p-2 text-gray-400 hover:bg-red-950/50 hover:text-red-300" onClick={() => removeStatement(role.id, s.id)} aria-label="Delete statement">
                          <Trash2 size={15} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>

        <div className="space-y-4">
          <section className="card overflow-hidden" aria-label="Access tests">
            <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
              <p className="label">Access scenarios</p>
              <span className={`font-mono text-sm font-semibold ${grade.passed === grade.total ? 'text-accent' : 'text-gray-200'}`}>
                {grade.passed}/{grade.total}
              </span>
            </div>
            <ul>
              {grade.results.map(({ test, decision, pass }) => (
                <li key={test.id} className="flex gap-3 border-t border-ink-700 px-4 py-2 first:border-t-0">
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${pass ? 'bg-accent text-ink-950' : 'bg-red-500/90 text-white'}`} aria-label={pass ? 'Pass' : 'Fail'}>
                    {pass ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
                  </span>
                  <div className="min-w-0 text-sm">
                    <p className="text-gray-100">{test.label}</p>
                    <p className="text-xs text-gray-400">
                      Should be <b className="text-gray-200">{test.expect === 'allow' ? 'allowed' : 'denied'}</b>, currently{' '}
                      <b className={pass ? 'text-accent-soft' : 'text-red-300'}>{decision.allowed ? 'allowed' : decision.reason === 'explicit-deny' ? 'denied (explicit deny)' : 'denied (implicit deny)'}</b>.
                      {!pass && <span className="text-amber-200"> {test.why}</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card p-4" aria-label="Least privilege check">
            <p className="label mb-2">Least-privilege check</p>
            {grade.wildcards.length > 0 && <p className="mb-2 text-sm text-amber-200">{grade.wildcards.length} allow statement{grade.wildcards.length === 1 ? ' uses' : 's use'} a bare "*" (highlighted). Replace wildcards with specific actions and resources.</p>}
            {grade.excess.length === 0 ? (
              <p className="text-sm text-accent-soft">No excess permissions: nobody can do anything beyond the requirements.</p>
            ) : (
              <>
                <p className="text-sm text-gray-200">
                  {grade.excess.length} permission{grade.excess.length === 1 ? '' : 's'} granted that no requirement asks for:
                </p>
                <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto font-mono text-xs text-amber-200">
                  {grade.excess.slice(0, 60).map((e) => (
                    <li key={`${e.principal}|${e.action}|${e.resource}`}>
                      {nameOf(e.principal)}: {e.action} on {e.resource}
                    </li>
                  ))}
                  {grade.excess.length > 60 && <li className="text-gray-400">and {grade.excess.length - 60} more</li>}
                </ul>
              </>
            )}
          </section>

          {grade.allPassed && (
            <Callout tone="success" title="Least privilege achieved">
              Every scenario passes and nothing extra is granted. You relied on implicit deny: you never had to write a deny statement, you just stopped allowing too much.
            </Callout>
          )}
          <Hints hints={lab.hints} shown={hints} onReveal={() => setHints((h) => h + 1)} />
        </div>
      </div>
    </div>
  );
}
