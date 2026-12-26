import { describe, expect, it } from 'vitest';
import { questions } from '../../data/questions';
import { projects } from '../../data/projects';
import { BLUEPRINT, DOMAIN_IDS, FULL_EXAM, allocateByWeight, buildExam, countByDomain, formatClock, isExpired, mulberry32, remainingMs, scaledScore, scoreExam, shuffle } from '../exam';
import { gradePbq, initialAnswer, type PbqAnswer } from '../pbq';
import { pbqs } from '../../data/pbqs';
import { completeLab, domainStats, heatmap, isProjectComplete, missedQuestionIds, recordAttempt, recordPbq, summarize, updateProject, weakestDomains, type CatalogRef } from '../progress';
import { STORAGE_KEY, activeStreak, emptyProgress, exportProgress, importProgress, loadProgress, localDay, memoryStore, saveProgress, touchStreak, validateProgress, type Progress } from '../storage';
import type { DomainId, Question } from '../../types';

const bank = questions;

describe('exam builder', () => {
  it('blueprint weights sum to 100', () => {
    expect(DOMAIN_IDS.reduce((s, d) => s + BLUEPRINT[d], 0)).toBe(100);
  });
  it('allocates a 90-question exam to the official weights', () => {
    const a = allocateByWeight(90, DOMAIN_IDS, countByDomain(bank));
    expect(a).toEqual({ 1: 11, 2: 20, 3: 16, 4: 25, 5: 18 });
  });
  it('allocations always sum to the requested count', () => {
    const avail = countByDomain(bank);
    for (const n of [1, 5, 10, 17, 33, 60, 90, bank.length]) {
      const a = allocateByWeight(n, DOMAIN_IDS, avail);
      expect(DOMAIN_IDS.reduce((s, d) => s + a[d], 0)).toBe(n);
      for (const d of DOMAIN_IDS) expect(a[d]).toBeLessThanOrEqual(avail[d]);
    }
  });
  it('redistributes when a domain runs out and rejects impossible sizes', () => {
    const tight = { 1: 2, 2: 50, 3: 50, 4: 50, 5: 50 } as Record<DomainId, number>;
    const a = allocateByWeight(50, DOMAIN_IDS, tight);
    expect(a[1]).toBe(2);
    expect(DOMAIN_IDS.reduce((s, d) => s + a[d], 0)).toBe(50);
    expect(() => allocateByWeight(bank.length + 1, DOMAIN_IDS, countByDomain(bank))).toThrow(/only/);
    expect(allocateByWeight(10, [2, 4], countByDomain(bank))).toMatchObject({ 1: 0, 3: 0, 5: 0 });
  });
  it('builds the full exam with no duplicate questions', () => {
    for (const seed of [1, 2, 3, 42, 20261226]) {
      const exam = buildExam(bank, { count: FULL_EXAM.count, domains: DOMAIN_IDS, seed });
      expect(exam).toHaveLength(90);
      expect(new Set(exam.map((i) => i.questionId)).size).toBe(90);
      for (const item of exam) expect([...item.optionOrder].sort()).toEqual([0, 1, 2, 3]);
    }
  });
  it('is deterministic per seed and different across seeds', () => {
    const a = buildExam(bank, { count: 20, domains: DOMAIN_IDS, seed: 7 });
    const b = buildExam(bank, { count: 20, domains: DOMAIN_IDS, seed: 7 });
    const c = buildExam(bank, { count: 20, domains: DOMAIN_IDS, seed: 8 });
    expect(a).toEqual(b);
    expect(a.map((x) => x.questionId)).not.toEqual(c.map((x) => x.questionId));
  });
  it('restricts a custom quiz to the selected domains', () => {
    const exam = buildExam(bank, { count: 12, domains: [3], seed: 5 });
    const byId = new Map(bank.map((q) => [q.id, q]));
    expect(exam.every((i) => byId.get(i.questionId)!.domain === 3)).toBe(true);
    expect(() => buildExam(bank, { count: 0, domains: [3], seed: 1 })).toThrow();
    expect(() => buildExam(bank, { count: 5, domains: [], seed: 1 })).toThrow();
  });
  it('shuffle keeps every element', () => {
    const s = shuffle([1, 2, 3, 4, 5, 6], mulberry32(9));
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('exam scorer', () => {
  const exam = buildExam(bank, { count: 90, domains: DOMAIN_IDS, seed: 11 });
  const byId = new Map(bank.map((q) => [q.id, q]));
  const rightAnswer = (i: (typeof exam)[number]) => i.optionOrder.indexOf(byId.get(i.questionId)!.answer);

  it('maps displayed choices back through the option shuffle', () => {
    const answers = Object.fromEntries(exam.map((i) => [i.questionId, rightAnswer(i)]));
    const r = scoreExam(exam, bank, answers);
    expect(r).toMatchObject({ total: 90, correct: 90, answered: 90, percent: 100, scaled: 900, passed: true });
    expect(r.byDomain[4]).toEqual({ correct: 25, total: 25 });
  });
  it('counts unanswered questions as wrong and breaks the score down by domain', () => {
    const answers: Record<string, number> = {};
    exam.forEach((item, idx) => {
      if (idx % 2 === 0) answers[item.questionId] = rightAnswer(item);
      else if (idx % 4 === 1) answers[item.questionId] = (rightAnswer(item) + 1) % 4;
    });
    const r = scoreExam(exam, bank, answers);
    expect(r.correct).toBe(45);
    expect(r.answered).toBe(68);
    expect(r.percent).toBe(50);
    expect(r.scaled).toBe(500);
    expect(r.passed).toBe(false);
    expect(DOMAIN_IDS.reduce((s, d) => s + r.byDomain[d].total, 0)).toBe(90);
    expect(DOMAIN_IDS.reduce((s, d) => s + r.byDomain[d].correct, 0)).toBe(45);
    expect(r.perQuestion.filter((q) => q.chosen === null)).toHaveLength(22);
  });
  it('scales to 100-900 with 750 as the pass mark', () => {
    expect(scaledScore(0, 90)).toBe(100);
    expect(scaledScore(90, 90)).toBe(900);
    expect(scaledScore(73, 90)).toBeLessThan(750);
    expect(scaledScore(74, 90)).toBeGreaterThanOrEqual(750);
    expect(scaledScore(0, 0)).toBe(100);
  });
  it('rejects unknown question ids', () => {
    expect(() => scoreExam([{ questionId: 'nope', optionOrder: [0, 1, 2, 3] }], bank, {})).toThrow();
  });
});

describe('exam timer', () => {
  const start = 1_000_000;
  it('counts down and expires exactly at the limit', () => {
    expect(remainingMs(start, 90, start)).toBe(90 * 60_000);
    expect(remainingMs(start, 90, start + 89 * 60_000)).toBe(60_000);
    expect(isExpired(start, 90, start + 90 * 60_000 - 1)).toBe(false);
    expect(isExpired(start, 90, start + 90 * 60_000)).toBe(true);
    expect(remainingMs(start, 90, start + 999 * 60_000)).toBe(0);
  });
  it('formats the clock', () => {
    expect(formatClock(90 * 60_000)).toBe('1:30:00');
    expect(formatClock(59_001)).toBe('01:00');
    expect(formatClock(5_000)).toBe('00:05');
    expect(formatClock(0)).toBe('00:00');
  });
});

describe('PBQ grading', () => {
  it('gives partial credit per item and passes at 80%', () => {
    const match = pbqs.find((p) => p.id === 'pbq-zone-placement')!;
    if (match.kind !== 'match') throw new Error('expected a match PBQ');
    const placement = Object.fromEntries(match.items.map((i) => [i.id, i.bucket]));
    expect(gradePbq(match, { kind: 'match', placement })).toMatchObject({ score: 10, max: 10, percent: 100, passed: true });
    placement.i1 = 'user';
    placement.i2 = 'user';
    expect(gradePbq(match, { kind: 'match', placement })).toMatchObject({ score: 8, percent: 80, passed: true });
    placement.i3 = 'user';
    expect(gradePbq(match, { kind: 'match', placement }).passed).toBe(false);
    expect(gradePbq(match, { kind: 'match', placement: {} }).score).toBe(0);
  });
  it('grades ordering by position and config by chosen value', () => {
    const order = pbqs.find((p) => p.kind === 'order')!;
    const config = pbqs.find((p) => p.kind === 'config')!;
    if (order.kind !== 'order' || config.kind !== 'config') throw new Error('unexpected kinds');
    expect(gradePbq(order, { kind: 'order', order: order.items.map((i) => i.id) }).percent).toBe(100);
    const swapped = order.items.map((i) => i.id);
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(gradePbq(order, { kind: 'order', order: swapped }).score).toBe(order.items.length - 2);
    expect(gradePbq(config, { kind: 'config', choices: Object.fromEntries(config.lines.map((l) => [l.id, l.answer])) }).passed).toBe(true);
    expect(() => gradePbq(config, { kind: 'order', order: [] } as PbqAnswer)).toThrow();
  });
  it('no PBQ starts already solved', () => {
    for (const p of pbqs) {
      const g = gradePbq(p, initialAnswer(p));
      expect(g.passed, p.id).toBe(false);
      if (p.kind === 'order') expect(g.score, p.id).toBeLessThan(g.max);
    }
  });
});

describe('localStorage persistence and JSON backup', () => {
  const now = new Date(2026, 11, 26, 10, 0, 0);
  const sample = (): Progress => {
    let p = emptyProgress(now);
    p = completeLab(p, 'lab-nmap-recon', 2, now);
    p = recordPbq(p, 'pbq-ir-order', 86, now);
    const exam = buildExam(bank, { count: 10, domains: DOMAIN_IDS, seed: 3 });
    p = recordAttempt(p, scoreExam(exam, bank, {}), { id: 'a1', mode: 'quiz', full: false, durationSeconds: 61.4 }, now);
    p = updateProject(p, projects[0], { toggle: projects[0].steps[0].checklist[0].id }, now);
    return p;
  };

  it('round-trips through export and import unchanged', () => {
    const p = sample();
    const result = importProgress(exportProgress(p));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual(p);
  });
  it('saves to and loads from a store', () => {
    const store = memoryStore();
    const p = sample();
    expect(saveProgress(store, p)).toBe(true);
    expect(Object.keys(store.data)).toEqual([STORAGE_KEY]);
    expect(loadProgress(store)).toEqual({ progress: p, recovered: false });
  });
  it('starts fresh on first run and recovers from corrupt data without throwing', () => {
    expect(loadProgress(memoryStore()).recovered).toBe(false);
    expect(loadProgress(memoryStore()).progress.attempts).toEqual([]);
    const corrupt = loadProgress(memoryStore({ [STORAGE_KEY]: '{not json' }));
    expect(corrupt.recovered).toBe(true);
    expect(corrupt.progress.labs).toEqual({});
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
    expect(loadProgress(throwing).recovered).toBe(true);
    expect(saveProgress(throwing, sample())).toBe(false);
  });
  it('rejects invalid JSON and foreign files with clear errors', () => {
    const bad = importProgress('nope');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]).toMatch(/Not valid JSON/);
    const foreign = importProgress(JSON.stringify({ hello: 'world' }));
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.errors.join(' ')).toMatch(/does not look like a SecPlus Lab backup/);
    expect(importProgress('[]').ok).toBe(false);
    expect(importProgress('null').ok).toBe(false);
  });
  it('validates every section of the schema', () => {
    const base = JSON.parse(exportProgress(sample()));
    const broken = (mutate: (o: Record<string, any>) => void) => {
      const copy = JSON.parse(JSON.stringify(base));
      mutate(copy);
      return validateProgress(copy);
    };
    expect(broken((o) => (o.version = 99)).ok).toBe(false);
    expect(broken((o) => (o.labs['lab-nmap-recon'].completedAt = 'yesterday-ish')).ok).toBe(false);
    expect(broken((o) => (o.pbqs['pbq-ir-order'].bestPercent = 140)).ok).toBe(false);
    expect(broken((o) => (o.attempts[0].correct = 999)).ok).toBe(false);
    expect(broken((o) => delete o.attempts[0].byDomain['3']).ok).toBe(false);
    expect(broken((o) => (o.attempts = 'none')).ok).toBe(false);
    expect(broken((o) => (o.questions = { q: { seen: 1, correct: 2 } })).ok).toBe(false);
    expect(broken((o) => (o.projects[projects[0].id].checked = [1, 2])).ok).toBe(false);
    expect(broken((o) => (o.streak = { current: 5, longest: 2, lastActive: null })).ok).toBe(false);
    expect(broken((o) => (o.streak.lastActive = '26/12/2026')).ok).toBe(false);
    const result = broken((o) => {
      o.version = 2;
      o.labs = [];
    });
    if (!result.ok) expect(result.errors.length).toBeGreaterThanOrEqual(2);
  });
  it('drops unknown fields instead of storing them', () => {
    const base = JSON.parse(exportProgress(sample()));
    base.injected = '<script>alert(1)</script>';
    base.labs['lab-nmap-recon'].extra = true;
    const result = validateProgress(base);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('injected' in result.data).toBe(false);
      expect(result.data.labs['lab-nmap-recon']).toEqual({ completedAt: now.toISOString(), hintsUsed: 2 });
    }
  });
});

describe('daily streak', () => {
  it('extends on consecutive days, holds on the same day and resets after a gap', () => {
    let s = touchStreak({ current: 0, longest: 0, lastActive: null }, '2026-12-24');
    expect(s).toEqual({ current: 1, longest: 1, lastActive: '2026-12-24' });
    s = touchStreak(s, '2026-12-24');
    expect(s.current).toBe(1);
    s = touchStreak(s, '2026-12-25');
    s = touchStreak(s, '2026-12-26');
    expect(s).toEqual({ current: 3, longest: 3, lastActive: '2026-12-26' });
    s = touchStreak(s, '2026-12-29');
    expect(s).toEqual({ current: 1, longest: 3, lastActive: '2026-12-29' });
  });
  it('crosses month and year boundaries', () => {
    const s = touchStreak({ current: 4, longest: 4, lastActive: '2026-12-31' }, '2027-01-01');
    expect(s.current).toBe(5);
    expect(touchStreak({ current: 2, longest: 2, lastActive: '2028-02-28' }, '2028-02-29').current).toBe(3);
  });
  it('shows zero once a full day has been missed', () => {
    const s = { current: 6, longest: 6, lastActive: '2026-12-24' };
    expect(activeStreak(s, '2026-12-24')).toBe(6);
    expect(activeStreak(s, '2026-12-25')).toBe(6);
    expect(activeStreak(s, '2026-12-26')).toBe(0);
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('progress metrics', () => {
  const catalog: CatalogRef = {
    labs: [{ id: 'l1', domain: 1 }, { id: 'l2', domain: 1 }, { id: 'l4', domain: 4 }],
    pbqs: [{ id: 'p1', domain: 1 }],
    projects: [{ id: projects[0].id, domain: projects[0].domain }],
  };
  const now = new Date(2026, 11, 26, 9, 0, 0);
  const fakeResult = (correctByDomain: Partial<Record<DomainId, [number, number]>>) => {
    const byDomain = Object.fromEntries(DOMAIN_IDS.map((d) => [d, { correct: correctByDomain[d]?.[0] ?? 0, total: correctByDomain[d]?.[1] ?? 0 }])) as Record<DomainId, { correct: number; total: number }>;
    const total = DOMAIN_IDS.reduce((s, d) => s + byDomain[d].total, 0);
    const correct = DOMAIN_IDS.reduce((s, d) => s + byDomain[d].correct, 0);
    return { total, correct, answered: total, percent: (correct / total) * 100, scaled: scaledScore(correct, total), passed: false, byDomain, perQuestion: [{ questionId: 'd1-q01', chosen: 1, correct: false }] };
  };

  it('starts at zero', () => {
    const p = emptyProgress(now);
    const stats = domainStats(p, catalog);
    expect(stats[1]).toMatchObject({ mastery: 0, labsDone: 0, labsTotal: 2, accuracy: null });
    expect(summarize(p, catalog)).toMatchObject({ overallMastery: 0, readiness: 0, labsDone: 0, labsTotal: 3, bestExamScaled: null });
  });
  it('mastery blends hands-on work, PBQ score and quiz accuracy', () => {
    let p = emptyProgress(now);
    p = completeLab(p, 'l1', 0, now);
    p = recordPbq(p, 'p1', 80, now);
    p = recordAttempt(p, fakeResult({ 1: [3, 4], 4: [1, 4] }), { id: 'a', mode: 'quiz', full: false, durationSeconds: 30 }, now);
    const stats = domainStats(p, catalog);
    // Domain 1: hands-on 1/2 = 50 (x0.5), PBQ 80 (x0.2), quiz 75 (x0.3) = 63.5
    expect(stats[1]).toMatchObject({ labsDone: 1, pbqAverage: 80, accuracy: 75, mastery: 64 });
    // Domain 4 has no PBQ here, so weights renormalise: (0.5*0 + 0.3*25) / 0.8
    expect(stats[4].mastery).toBe(9);
    expect(weakestDomains(stats).map((s) => s.domain)).toEqual([4, 1]);
    expect(missedQuestionIds(p)).toEqual(['d1-q01']);
  });
  it('readiness blends in the best recent sizeable exam', () => {
    let p = emptyProgress(now);
    p = recordAttempt(p, fakeResult({ 1: [10, 10], 2: [10, 10], 3: [10, 10], 4: [10, 10], 5: [10, 10] }), { id: 'e', mode: 'exam', full: false, durationSeconds: 900 }, now);
    const s = summarize(p, catalog);
    expect(s.bestExamScaled).toBe(900);
    expect(s.readiness).toBeGreaterThan(s.overallMastery);
    expect(s.attempts).toBe(1);
  });
  it('keeps the first completion date and the lowest hint count', () => {
    let p = completeLab(emptyProgress(now), 'l1', 3, now);
    const later = new Date(2026, 11, 27, 9, 0, 0);
    p = completeLab(p, 'l1', 1, later);
    expect(p.labs.l1).toEqual({ completedAt: now.toISOString(), hintsUsed: 1 });
    expect(p.streak.current).toBe(2);
    p = recordPbq(p, 'p1', 60, later);
    p = recordPbq(p, 'p1', 40, later);
    expect(p.pbqs.p1).toMatchObject({ bestPercent: 60, attempts: 2 });
  });
  it('a project completes only with every box ticked and every answer right', () => {
    const project = projects[0];
    let p = emptyProgress(now);
    for (const step of project.steps) for (const c of step.checklist) p = updateProject(p, project, { toggle: c.id }, now);
    expect(p.projects[project.id].completedAt).toBeNull();
    for (const v of project.verification) p = updateProject(p, project, { answer: { questionId: v.id, choice: (v.answer + 1) % v.options.length } }, now);
    expect(isProjectComplete(project, p.projects[project.id])).toBe(false);
    for (const v of project.verification) p = updateProject(p, project, { answer: { questionId: v.id, choice: v.answer } }, now);
    expect(p.projects[project.id].completedAt).toBe(now.toISOString());
    p = updateProject(p, project, { toggle: project.steps[0].checklist[0].id }, now);
    expect(p.projects[project.id].completedAt).toBeNull();
  });
  it('builds a heatmap with one column per recent attempt', () => {
    let p = emptyProgress(now);
    for (let i = 0; i < 10; i++) p = recordAttempt(p, fakeResult({ 2: [i % 5, 4 + (i % 2)] }), { id: `a${i}`, mode: 'quiz', full: false, durationSeconds: 10 }, now);
    const h = heatmap(p, 8);
    expect(h.attempts).toHaveLength(8);
    expect(h.attempts[0].id).toBe('a2');
    expect(h.rows[2][0]).toMatchObject({ percent: 50, correct: 2, total: 4 });
    expect(h.rows[1].every((c) => c.percent === null)).toBe(true);
  });
});

describe('question bank sanity for the simulator', () => {
  it('has enough questions per domain for a full exam', () => {
    const need = allocateByWeight(90, DOMAIN_IDS, countByDomain(bank));
    const have = countByDomain(bank);
    for (const d of DOMAIN_IDS) expect(have[d]).toBeGreaterThanOrEqual(need[d]);
    expect(bank.length).toBeGreaterThanOrEqual(90);
    const q: Question = bank[0];
    expect(q.options).toHaveLength(4);
  });
});
