// Performance-based question types and partial-credit grading.
import type { DomainId } from '../types';

interface PbqBase {
  id: string;
  title: string;
  domain: DomainId;
  objective: string;
  scenario: string;
  instructions: string;
}

/** Drag each item into the right bucket (zone matching, control mapping). */
export interface MatchPbq extends PbqBase {
  kind: 'match';
  buckets: { id: string; label: string; hint?: string }[];
  items: { id: string; label: string; bucket: string; why: string }[];
}

/** Put the steps in order. `items` is stored in the correct order. */
export interface OrderPbq extends PbqBase {
  kind: 'order';
  items: { id: string; label: string; why: string }[];
}

/** Fix a configuration: choose the right value for each line. */
export interface ConfigPbq extends PbqBase {
  kind: 'config';
  fileName: string;
  lines: { id: string; label: string; options: string[]; initial: number; answer: number; why: string }[];
}

export type Pbq = MatchPbq | OrderPbq | ConfigPbq;

export type PbqAnswer =
  | { kind: 'match'; placement: Record<string, string> }
  | { kind: 'order'; order: string[] }
  | { kind: 'config'; choices: Record<string, number> };

export interface PbqGrade {
  score: number;
  max: number;
  percent: number;
  passed: boolean;
  details: { id: string; label: string; correct: boolean; why: string }[];
}

export const PBQ_PASS_PERCENT = 80;

export function gradePbq(pbq: Pbq, answer: PbqAnswer): PbqGrade {
  if (pbq.kind !== answer.kind) throw new Error(`Answer kind "${answer.kind}" does not fit a "${pbq.kind}" PBQ.`);
  let details: PbqGrade['details'];
  if (pbq.kind === 'match' && answer.kind === 'match') {
    details = pbq.items.map((it) => ({
      id: it.id,
      label: it.label,
      correct: answer.placement[it.id] === it.bucket,
      why: it.why,
    }));
  } else if (pbq.kind === 'order' && answer.kind === 'order') {
    details = pbq.items.map((it, i) => ({ id: it.id, label: it.label, correct: answer.order[i] === it.id, why: it.why }));
  } else if (pbq.kind === 'config' && answer.kind === 'config') {
    details = pbq.lines.map((l) => ({
      id: l.id,
      label: l.label,
      correct: (answer.choices[l.id] ?? l.initial) === l.answer,
      why: l.why,
    }));
  } else {
    details = [];
  }
  const score = details.filter((d) => d.correct).length;
  const max = details.length;
  const percent = max === 0 ? 0 : Math.round((score / max) * 100);
  return { score, max, percent, passed: percent >= PBQ_PASS_PERCENT, details };
}

/** Starting answer for a PBQ: nothing placed, a deterministic scramble, or the broken config. */
export function initialAnswer(pbq: Pbq): PbqAnswer {
  if (pbq.kind === 'match') return { kind: 'match', placement: {} };
  if (pbq.kind === 'config') {
    return { kind: 'config', choices: Object.fromEntries(pbq.lines.map((l) => [l.id, l.initial])) };
  }
  // Rotate and interleave so the starting order is never the solution.
  const ids = pbq.items.map((i) => i.id);
  const half = Math.ceil(ids.length / 2);
  const scrambled: string[] = [];
  for (let i = 0; i < half; i++) {
    if (ids[half + i] !== undefined) scrambled.push(ids[half + i]);
    scrambled.push(ids[i]);
  }
  return { kind: 'order', order: scrambled };
}
