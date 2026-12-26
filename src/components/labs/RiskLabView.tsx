import { useRef, useState } from 'react';
import type { RiskLab } from '../../data/labs/types';
import { gradeRisk, type RiskDecision, type RiskInput, type RiskRowGrade } from '../../engines/risk';
import { Callout, Hints, ScenarioText } from '../ui';

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const blank: RiskInput = { sle: '', ale: '', value: '', decision: '' };

export default function RiskLabView({ lab, onComplete }: { lab: RiskLab; onComplete: (hintsUsed: number) => void }) {
  const [inputs, setInputs] = useState<Record<string, RiskInput>>({});
  const [graded, setGraded] = useState<Record<string, RiskRowGrade> | null>(null);
  const [allCorrect, setAllCorrect] = useState(false);
  const [hints, setHints] = useState(0);
  const reported = useRef(false);

  const set = (id: string, patch: Partial<RiskInput>) => {
    setGraded(null);
    setInputs((i) => ({ ...i, [id]: { ...(i[id] ?? blank), ...patch } }));
  };

  const check = () => {
    const g = gradeRisk(lab.rows, inputs);
    setGraded(Object.fromEntries(g.rows.map((r) => [r.id, r])));
    setAllCorrect(g.allCorrect);
    if (g.allCorrect && !reported.current) {
      reported.current = true;
      onComplete(hints);
    }
  };

  const cell = (ok: boolean | undefined) => (ok === undefined ? 'border-ink-600' : ok ? 'border-accent/70 bg-accent/5' : 'border-red-500/70 bg-red-950/20');

  return (
    <div className="space-y-5">
      <ScenarioText lines={lab.scenario} />
      <div className="card grid gap-3 p-4 font-mono text-sm sm:grid-cols-3">
        <p>
          <span className="text-accent">SLE</span> = asset value × EF
        </p>
        <p>
          <span className="text-accent">ALE</span> = SLE × ARO
        </p>
        <p>
          <span className="text-accent">Value</span> = ALE − ALE after − cost
        </p>
      </div>

      <div className="space-y-4">
        {lab.rows.map((row, i) => {
          const input = inputs[row.id] ?? blank;
          const g = graded?.[row.id];
          return (
            <section key={row.id} className="card p-4" aria-label={`Risk ${i + 1}: ${row.asset}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-white">
                  <span className="font-mono text-sm text-gray-400">{i + 1}. </span>
                  {row.asset} <span className="font-normal text-gray-400">· threat: {row.threat}</span>
                </h3>
                {g && <span className={`text-xs font-semibold ${g.correct ? 'text-accent-soft' : 'text-red-300'}`}>{g.correct ? 'Correct' : 'Check the red fields'}</span>}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                <div>
                  <dt className="label">Asset value</dt>
                  <dd className="font-mono text-gray-100">{money(row.assetValue)}</dd>
                </div>
                <div>
                  <dt className="label">Exposure factor</dt>
                  <dd className="font-mono text-gray-100">{Math.round(row.exposureFactor * 100)}%</dd>
                </div>
                <div>
                  <dt className="label">ARO</dt>
                  <dd className="font-mono text-gray-100">{row.aro} / year</dd>
                </div>
                <div>
                  <dt className="label">Control cost</dt>
                  <dd className="font-mono text-gray-100">{money(row.controlAnnualCost)} / year</dd>
                </div>
              </dl>
              <p className="mt-3 text-sm text-gray-300">
                Proposed control: <span className="text-white">{row.control}</span>. With it in place: EF {Math.round(row.exposureFactorAfter * 100)}%, ARO {row.aroAfter} / year.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-4">
                {(
                  [
                    ['sle', 'SLE ($)'],
                    ['ale', 'ALE ($)'],
                    ['value', 'Control value ($ / yr)'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="text-xs text-gray-400">
                    {label}
                    <input className={`field mt-1 font-mono ${cell(g?.[key])}`} inputMode="decimal" value={input[key]} onChange={(e) => set(row.id, { [key]: e.target.value })} placeholder="0" aria-invalid={g ? !g[key] : undefined} />
                  </label>
                ))}
                <label className="text-xs text-gray-400">
                  Recommendation
                  <select className={`field mt-1 ${cell(g?.decision)}`} value={input.decision} onChange={(e) => set(row.id, { decision: e.target.value as RiskDecision | '' })} aria-invalid={g ? !g.decision : undefined}>
                    <option value="">Choose…</option>
                    <option value="implement">Implement the control</option>
                    <option value="accept">Accept the risk</option>
                  </select>
                </label>
              </div>
              {g?.correct && (
                <p className="mt-3 font-mono text-xs text-gray-400">
                  {money(row.assetValue)} × {row.exposureFactor} = {money(g.solution.sle)} · × {row.aro} = {money(g.solution.ale)} · after: {money(g.solution.aleAfter)} · {money(g.solution.ale)} − {money(g.solution.aleAfter)} − {money(row.controlAnnualCost)} = {money(g.solution.value)}
                </p>
              )}
            </section>
          );
        })}
      </div>

      <button type="button" className="btn-primary" onClick={check}>
        Check my numbers
      </button>
      {graded && (
        <Callout tone={allCorrect ? 'success' : 'warn'} title={allCorrect ? 'Risk analysis complete' : 'Some figures are off'}>
          {allCorrect
            ? 'Three controls pay for themselves and two do not. A negative control value does not mean "ignore the risk": it means accept it, or look for a cheaper control or insurance (transfer).'
            : 'Fields outlined in red are wrong or empty. Answers are accepted within 50 cents; commas and dollar signs are fine.'}
        </Callout>
      )}
      <Hints hints={lab.hints} shown={hints} onReveal={() => setHints((h) => h + 1)} />
    </div>
  );
}
