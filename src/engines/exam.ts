// Exam builder, scorer and timer maths. No DOM, no clock of its own: callers pass `now`.
import type { DomainId, Question } from '../types';

export const DOMAIN_IDS: DomainId[] = [1, 2, 3, 4, 5];

/** Official SY0-701 blueprint weights (percent). */
export const BLUEPRINT: Record<DomainId, number> = { 1: 12, 2: 22, 3: 18, 4: 28, 5: 20 };

export const FULL_EXAM = { count: 90, minutes: 90 } as const;
/** CompTIA reports Security+ on a 100-900 scale with 750 to pass. */
export const PASSING_SCALED = 750;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Splits `total` questions across `domains` in proportion to the blueprint (largest-remainder method),
 * never asking a domain for more questions than it has.
 */
export function allocateByWeight(
  total: number,
  domains: DomainId[],
  available: Record<DomainId, number>,
): Record<DomainId, number> {
  const out: Record<DomainId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const pool = [...new Set(domains)];
  const capacity = pool.reduce((s, d) => s + available[d], 0);
  if (total > capacity) {
    throw new Error(`Asked for ${total} questions but only ${capacity} are available in the selected domains.`);
  }
  let remaining = total;
  let open = pool.filter((d) => available[d] > 0);
  // Repeat because capping one domain pushes its share onto the others.
  while (remaining > 0 && open.length > 0) {
    const weightSum = open.reduce((s, d) => s + BLUEPRINT[d], 0);
    const shares = open.map((d) => {
      const exact = (remaining * BLUEPRINT[d]) / weightSum;
      return { d, base: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let leftover = remaining - shares.reduce((s, x) => s + x.base, 0);
    shares
      .slice()
      .sort((a, b) => b.frac - a.frac || BLUEPRINT[b.d] - BLUEPRINT[a.d])
      .forEach((x) => {
        if (leftover > 0) {
          x.base += 1;
          leftover -= 1;
        }
      });
    let given = 0;
    for (const s of shares) {
      const room = available[s.d] - out[s.d];
      const take = Math.min(room, s.base);
      out[s.d] += take;
      given += take;
    }
    remaining -= given;
    open = open.filter((d) => out[d] < available[d]);
    if (given === 0) break;
  }
  return out;
}

export interface ExamItem {
  questionId: string;
  /** optionOrder[displayIndex] = original option index. */
  optionOrder: number[];
}

export interface ExamConfig {
  count: number;
  domains: DomainId[];
  seed: number;
  shuffleOptions?: boolean;
}

export function countByDomain(bank: Question[]): Record<DomainId, number> {
  const out: Record<DomainId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const q of bank) out[q.domain] += 1;
  return out;
}

/** Picks a blueprint-weighted, duplicate-free set of questions in random order. */
export function buildExam(bank: Question[], config: ExamConfig): ExamItem[] {
  if (config.count < 1) throw new Error('An exam needs at least one question.');
  if (config.domains.length === 0) throw new Error('Select at least one domain.');
  const rng = mulberry32(config.seed);
  const allocation = allocateByWeight(config.count, config.domains, countByDomain(bank));
  const picked: Question[] = [];
  for (const d of DOMAIN_IDS) {
    if (allocation[d] === 0) continue;
    picked.push(...shuffle(bank.filter((q) => q.domain === d), rng).slice(0, allocation[d]));
  }
  return shuffle(picked, rng).map((q) => ({
    questionId: q.id,
    optionOrder: config.shuffleOptions === false ? [0, 1, 2, 3] : shuffle([0, 1, 2, 3], rng),
  }));
}

export interface DomainScore {
  correct: number;
  total: number;
}

export interface ExamResult {
  total: number;
  correct: number;
  answered: number;
  percent: number;
  scaled: number;
  passed: boolean;
  byDomain: Record<DomainId, DomainScore>;
  perQuestion: { questionId: string; chosen: number | null; correct: boolean }[];
}

/** Linear estimate on CompTIA's 100-900 scale. CompTIA does not publish its real conversion. */
export function scaledScore(correct: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round(100 + (800 * correct) / total);
}

/**
 * `answers` maps question id to the DISPLAYED option index the learner clicked.
 * Unanswered questions count as wrong, as they do on the real exam.
 */
export function scoreExam(items: ExamItem[], bank: Question[], answers: Record<string, number | undefined>): ExamResult {
  const byId = new Map(bank.map((q) => [q.id, q]));
  const byDomain: Record<DomainId, DomainScore> = {
    1: { correct: 0, total: 0 },
    2: { correct: 0, total: 0 },
    3: { correct: 0, total: 0 },
    4: { correct: 0, total: 0 },
    5: { correct: 0, total: 0 },
  };
  let correct = 0;
  let answered = 0;
  const perQuestion = items.map((item) => {
    const q = byId.get(item.questionId);
    if (!q) throw new Error(`Unknown question id ${item.questionId}`);
    const shown = answers[item.questionId];
    const chosen = shown === undefined || item.optionOrder[shown] === undefined ? null : item.optionOrder[shown];
    const ok = chosen === q.answer;
    byDomain[q.domain].total += 1;
    if (chosen !== null) answered += 1;
    if (ok) {
      correct += 1;
      byDomain[q.domain].correct += 1;
    }
    return { questionId: q.id, chosen, correct: ok };
  });
  const total = items.length;
  const scaled = scaledScore(correct, total);
  return {
    total,
    correct,
    answered,
    percent: total === 0 ? 0 : Math.round((correct / total) * 1000) / 10,
    scaled,
    passed: scaled >= PASSING_SCALED,
    byDomain,
    perQuestion,
  };
}

export function remainingMs(startedAt: number, durationMinutes: number, now: number): number {
  return Math.max(0, startedAt + durationMinutes * 60_000 - now);
}

export function isExpired(startedAt: number, durationMinutes: number, now: number): boolean {
  return remainingMs(startedAt, durationMinutes, now) === 0;
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
