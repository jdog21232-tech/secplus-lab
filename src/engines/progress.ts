// Pure progress reducers and the metrics shown in the sidebar and dashboard.
import type { DomainId, Project } from '../types';
import { BLUEPRINT, DOMAIN_IDS, type ExamResult } from './exam';
import { localDay, touchStreak, type AttemptRecord, type Progress } from './storage';

function touched(p: Progress, now: Date): Progress {
  return { ...p, updatedAt: now.toISOString(), streak: touchStreak(p.streak, localDay(now)) };
}

export function completeLab(p: Progress, labId: string, hintsUsed: number, now: Date): Progress {
  const existing = p.labs[labId];
  // Keep the first completion date and the best (lowest) hint count.
  const record = existing
    ? { completedAt: existing.completedAt, hintsUsed: Math.min(existing.hintsUsed, hintsUsed) }
    : { completedAt: now.toISOString(), hintsUsed };
  return touched({ ...p, labs: { ...p.labs, [labId]: record } }, now);
}

export function recordPbq(p: Progress, pbqId: string, percent: number, now: Date): Progress {
  const prev = p.pbqs[pbqId];
  return touched(
    {
      ...p,
      pbqs: {
        ...p.pbqs,
        [pbqId]: { bestPercent: Math.max(prev?.bestPercent ?? 0, percent), attempts: (prev?.attempts ?? 0) + 1, lastAt: now.toISOString() },
      },
    },
    now,
  );
}

export function recordAttempt(
  p: Progress,
  result: ExamResult,
  meta: { id: string; mode: 'quiz' | 'exam'; full: boolean; durationSeconds: number },
  now: Date,
): Progress {
  const attempt: AttemptRecord = {
    id: meta.id,
    at: now.toISOString(),
    mode: meta.mode,
    full: meta.full,
    total: result.total,
    correct: result.correct,
    scaled: result.scaled,
    durationSeconds: Math.max(0, Math.round(meta.durationSeconds)),
    byDomain: result.byDomain,
  };
  const questions = { ...p.questions };
  for (const q of result.perQuestion) {
    const prev = questions[q.questionId] ?? { seen: 0, correct: 0 };
    questions[q.questionId] = { seen: prev.seen + 1, correct: prev.correct + (q.correct ? 1 : 0) };
  }
  // Keep the newest 200 attempts so the stored document stays small.
  return touched({ ...p, attempts: [...p.attempts, attempt].slice(-200), questions }, now);
}

export function isProjectComplete(project: Project, record: { checked: string[]; answers: Record<string, number> } | undefined): boolean {
  if (!record) return false;
  const allChecked = project.steps.every((s) => s.checklist.every((c) => record.checked.includes(c.id)));
  const allCorrect = project.verification.every((v) => record.answers[v.id] === v.answer);
  return allChecked && allCorrect;
}

export function updateProject(
  p: Progress,
  project: Project,
  change: { toggle?: string; answer?: { questionId: string; choice: number } },
  now: Date,
): Progress {
  const prev = p.projects[project.id] ?? { checked: [], answers: {}, completedAt: null };
  let checked = prev.checked;
  if (change.toggle) checked = checked.includes(change.toggle) ? checked.filter((c) => c !== change.toggle) : [...checked, change.toggle];
  const answers = change.answer ? { ...prev.answers, [change.answer.questionId]: change.answer.choice } : prev.answers;
  const complete = isProjectComplete(project, { checked, answers });
  const completedAt = complete ? (prev.completedAt ?? now.toISOString()) : null;
  return touched({ ...p, projects: { ...p.projects, [project.id]: { checked, answers, completedAt } } }, now);
}

// ---------- metrics ----------

export interface CatalogRef {
  labs: { id: string; domain: DomainId }[];
  pbqs: { id: string; domain: DomainId }[];
  projects: { id: string; domain: DomainId }[];
}

export interface DomainStat {
  domain: DomainId;
  labsDone: number;
  labsTotal: number;
  pbqAverage: number;
  pbqTotal: number;
  projectsDone: number;
  projectsTotal: number;
  /** Quiz and exam answers in this domain over the most recent attempts. */
  answered: number;
  correct: number;
  accuracy: number | null;
  mastery: number;
}

/** How many recent attempts feed the quiz-accuracy part of mastery. */
export const RECENT_ATTEMPTS = 5;
export const MASTERY_WEIGHTS = { handsOn: 0.5, pbq: 0.2, quiz: 0.3 } as const;

export function domainStats(p: Progress, catalog: CatalogRef): Record<DomainId, DomainStat> {
  const out = {} as Record<DomainId, DomainStat>;
  for (const d of DOMAIN_IDS) {
    const labs = catalog.labs.filter((l) => l.domain === d);
    const pbqs = catalog.pbqs.filter((x) => x.domain === d);
    const projects = catalog.projects.filter((x) => x.domain === d);
    const labsDone = labs.filter((l) => p.labs[l.id]).length;
    const projectsDone = projects.filter((x) => p.projects[x.id]?.completedAt).length;
    const pbqAverage = pbqs.length ? pbqs.reduce((s, x) => s + (p.pbqs[x.id]?.bestPercent ?? 0), 0) / pbqs.length : 0;

    const recent = p.attempts.filter((a) => a.byDomain[d].total > 0).slice(-RECENT_ATTEMPTS);
    const answered = recent.reduce((s, a) => s + a.byDomain[d].total, 0);
    const correct = recent.reduce((s, a) => s + a.byDomain[d].correct, 0);
    const accuracy = answered === 0 ? null : (correct / answered) * 100;

    const handsOnTotal = labs.length + projects.length;
    const parts: { weight: number; value: number }[] = [];
    if (handsOnTotal > 0) parts.push({ weight: MASTERY_WEIGHTS.handsOn, value: ((labsDone + projectsDone) / handsOnTotal) * 100 });
    if (pbqs.length > 0) parts.push({ weight: MASTERY_WEIGHTS.pbq, value: pbqAverage });
    parts.push({ weight: MASTERY_WEIGHTS.quiz, value: accuracy ?? 0 });
    const weightSum = parts.reduce((s, x) => s + x.weight, 0);
    const mastery = parts.reduce((s, x) => s + x.weight * x.value, 0) / weightSum;

    out[d] = {
      domain: d,
      labsDone,
      labsTotal: labs.length,
      pbqAverage: Math.round(pbqAverage),
      pbqTotal: pbqs.length,
      projectsDone,
      projectsTotal: projects.length,
      answered,
      correct,
      accuracy: accuracy === null ? null : Math.round(accuracy),
      mastery: Math.round(mastery),
    };
  }
  return out;
}

export interface Summary {
  /** Blueprint-weighted average of the five domain mastery scores, 0-100. */
  overallMastery: number;
  labsDone: number;
  labsTotal: number;
  pbqsPassed: number;
  pbqsTotal: number;
  projectsDone: number;
  projectsTotal: number;
  /** 0-100. Weighted mastery, blended with the best recent exam-simulator result when there is one. */
  readiness: number;
  bestExamScaled: number | null;
  attempts: number;
}

export function summarize(p: Progress, catalog: CatalogRef, stats = domainStats(p, catalog)): Summary {
  const overallMastery = DOMAIN_IDS.reduce((s, d) => s + stats[d].mastery * BLUEPRINT[d], 0) / 100;
  // Only sizeable timed exams say something about readiness.
  const exams = p.attempts.filter((a) => a.mode === 'exam' && a.total >= 30).slice(-3);
  const bestExamScaled = exams.length ? Math.max(...exams.map((a) => a.scaled)) : null;
  const examPercent = bestExamScaled === null ? null : ((bestExamScaled - 100) / 800) * 100;
  const readiness = examPercent === null ? overallMastery : 0.6 * overallMastery + 0.4 * examPercent;
  return {
    overallMastery: Math.round(overallMastery),
    labsDone: catalog.labs.filter((l) => p.labs[l.id]).length,
    labsTotal: catalog.labs.length,
    pbqsPassed: catalog.pbqs.filter((x) => (p.pbqs[x.id]?.bestPercent ?? 0) >= 80).length,
    pbqsTotal: catalog.pbqs.length,
    projectsDone: catalog.projects.filter((x) => p.projects[x.id]?.completedAt).length,
    projectsTotal: catalog.projects.length,
    readiness: Math.round(readiness),
    bestExamScaled,
    attempts: p.attempts.length,
  };
}

export interface HeatCell {
  attemptId: string;
  at: string;
  percent: number | null;
  correct: number;
  total: number;
}

/** One row per domain, one cell per recent attempt (oldest first). Null means the attempt had no questions in that domain. */
export function heatmap(p: Progress, columns = 8): { attempts: AttemptRecord[]; rows: Record<DomainId, HeatCell[]> } {
  const attempts = p.attempts.slice(-columns);
  const rows = {} as Record<DomainId, HeatCell[]>;
  for (const d of DOMAIN_IDS) {
    rows[d] = attempts.map((a) => {
      const s = a.byDomain[d];
      return { attemptId: a.id, at: a.at, percent: s.total === 0 ? null : Math.round((s.correct / s.total) * 100), correct: s.correct, total: s.total };
    });
  }
  return { attempts, rows };
}

/** Domains with quiz data, weakest first. */
export function weakestDomains(stats: Record<DomainId, DomainStat>): DomainStat[] {
  return DOMAIN_IDS.map((d) => stats[d])
    .filter((s) => s.accuracy !== null)
    .sort((a, b) => (a.accuracy as number) - (b.accuracy as number) || BLUEPRINT[b.domain] - BLUEPRINT[a.domain]);
}

/** Questions the learner has answered wrong more often than right, for a targeted review quiz. */
export function missedQuestionIds(p: Progress): string[] {
  return Object.entries(p.questions)
    .filter(([, s]) => s.seen > 0 && s.correct / s.seen < 0.5)
    .map(([id]) => id);
}
