// Quantitative risk maths (SLE, ALE, control value) and the grader for the risk lab.

/** Single Loss Expectancy = Asset Value x Exposure Factor (EF as a fraction, 0-1). */
export function sle(assetValue: number, exposureFactor: number): number {
  return assetValue * exposureFactor;
}

/** Annualized Loss Expectancy = SLE x Annualized Rate of Occurrence. */
export function ale(singleLoss: number, aro: number): number {
  return singleLoss * aro;
}

/** Yearly value of a control = ALE before - ALE after - annual cost of the control. */
export function controlValue(aleBefore: number, aleAfter: number, annualCost: number): number {
  return aleBefore - aleAfter - annualCost;
}

export interface RiskRow {
  id: string;
  asset: string;
  threat: string;
  assetValue: number;
  /** Fraction of the asset lost per event, 0-1. */
  exposureFactor: number;
  /** Events per year, e.g. 0.5 = once every two years. */
  aro: number;
  control: string;
  controlAnnualCost: number;
  /** ARO once the control is in place. */
  aroAfter: number;
  /** Exposure factor once the control is in place. */
  exposureFactorAfter: number;
}

export type RiskDecision = 'implement' | 'accept';

export interface RiskSolution {
  sle: number;
  ale: number;
  aleAfter: number;
  value: number;
  decision: RiskDecision;
}

export function solveRow(row: RiskRow): RiskSolution {
  const s = sle(row.assetValue, row.exposureFactor);
  const a = ale(s, row.aro);
  const after = ale(sle(row.assetValue, row.exposureFactorAfter), row.aroAfter);
  const value = controlValue(a, after, row.controlAnnualCost);
  // A control that costs more than the loss it prevents is not worth buying on the numbers alone.
  return { sle: s, ale: a, aleAfter: after, value, decision: value > 0 ? 'implement' : 'accept' };
}

export interface RiskInput {
  sle: string;
  ale: string;
  value: string;
  decision: RiskDecision | '';
}

export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, '');
  if (cleaned === '' || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

function close(input: string, expected: number): boolean {
  const n = parseMoney(input);
  return n !== null && Math.abs(n - expected) <= 0.5;
}

export interface RiskRowGrade {
  id: string;
  sle: boolean;
  ale: boolean;
  value: boolean;
  decision: boolean;
  correct: boolean;
  solution: RiskSolution;
}

export function gradeRisk(rows: RiskRow[], inputs: Record<string, RiskInput | undefined>): { rows: RiskRowGrade[]; allCorrect: boolean } {
  const graded = rows.map((row) => {
    const solution = solveRow(row);
    const input = inputs[row.id] ?? { sle: '', ale: '', value: '', decision: '' };
    const g = {
      id: row.id,
      sle: close(input.sle, solution.sle),
      ale: close(input.ale, solution.ale),
      value: close(input.value, solution.value),
      decision: input.decision === solution.decision,
      solution,
    };
    return { ...g, correct: g.sle && g.ale && g.value && g.decision };
  });
  return { rows: graded, allCorrect: graded.every((g) => g.correct) };
}
