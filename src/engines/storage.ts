// Progress persistence: one JSON document in localStorage, with validated export / import.
import type { DomainId } from '../types';

export const STORAGE_KEY = 'secplus-lab.progress.v1';
export const SCHEMA_VERSION = 1;
export const APP_ID = 'secplus-lab';

export interface LabRecord {
  completedAt: string;
  hintsUsed: number;
}

export interface PbqRecord {
  bestPercent: number;
  attempts: number;
  lastAt: string;
}

export interface AttemptRecord {
  id: string;
  at: string;
  mode: 'quiz' | 'exam';
  /** True for the full 90-question / 90-minute simulation. */
  full: boolean;
  total: number;
  correct: number;
  scaled: number;
  durationSeconds: number;
  byDomain: Record<DomainId, { correct: number; total: number }>;
}

export interface ProjectRecord {
  checked: string[];
  answers: Record<string, number>;
  completedAt: string | null;
}

export interface Streak {
  current: number;
  longest: number;
  /** Local calendar day "YYYY-MM-DD" of the last study activity. */
  lastActive: string | null;
}

export interface Progress {
  app: typeof APP_ID;
  version: typeof SCHEMA_VERSION;
  updatedAt: string;
  labs: Record<string, LabRecord>;
  pbqs: Record<string, PbqRecord>;
  attempts: AttemptRecord[];
  /** Per-question history, used for the weak-area review. */
  questions: Record<string, { seen: number; correct: number }>;
  projects: Record<string, ProjectRecord>;
  streak: Streak;
}

export function emptyProgress(now: Date = new Date()): Progress {
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    updatedAt: now.toISOString(),
    labs: {},
    pbqs: {},
    attempts: [],
    questions: {},
    projects: {},
    streak: { current: 0, longest: 0, lastActive: null },
  };
}

// ---------- validation ----------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isIsoDate = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const isDay = (v: unknown): v is string => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

export type ValidationResult = { ok: true; data: Progress } | { ok: false; errors: string[] };

/** Checks an unknown value against the progress schema and returns a clean copy with only known fields. */
export function validateProgress(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isObj(input)) return { ok: false, errors: ['Backup must be a JSON object.'] };
  if (input.app !== APP_ID) errors.push(`"app" must be "${APP_ID}". This does not look like a SecPlus Lab backup.`);
  if (input.version !== SCHEMA_VERSION) errors.push(`Unsupported backup version ${String(input.version)} (expected ${SCHEMA_VERSION}).`);
  if (!isIsoDate(input.updatedAt)) errors.push('"updatedAt" must be an ISO date string.');

  const labs: Progress['labs'] = {};
  if (!isObj(input.labs)) errors.push('"labs" must be an object.');
  else
    for (const [id, v] of Object.entries(input.labs)) {
      if (!isObj(v) || !isIsoDate(v.completedAt) || !isCount(v.hintsUsed)) errors.push(`labs.${id} is malformed.`);
      else labs[id] = { completedAt: v.completedAt, hintsUsed: v.hintsUsed };
    }

  const pbqs: Progress['pbqs'] = {};
  if (!isObj(input.pbqs)) errors.push('"pbqs" must be an object.');
  else
    for (const [id, v] of Object.entries(input.pbqs)) {
      if (!isObj(v) || !isCount(v.bestPercent) || v.bestPercent > 100 || !isCount(v.attempts) || !isIsoDate(v.lastAt))
        errors.push(`pbqs.${id} is malformed.`);
      else pbqs[id] = { bestPercent: v.bestPercent, attempts: v.attempts, lastAt: v.lastAt };
    }

  const attempts: AttemptRecord[] = [];
  if (!Array.isArray(input.attempts)) errors.push('"attempts" must be an array.');
  else
    input.attempts.forEach((v: unknown, i: number) => {
      const bad = () => errors.push(`attempts[${i}] is malformed.`);
      if (!isObj(v) || !isStr(v.id) || !isIsoDate(v.at) || (v.mode !== 'quiz' && v.mode !== 'exam')) return bad();
      if (typeof v.full !== 'boolean' || !isCount(v.total) || !isCount(v.correct) || !isCount(v.scaled) || !isCount(v.durationSeconds)) return bad();
      if (v.correct > v.total || !isObj(v.byDomain)) return bad();
      const byDomain = {} as AttemptRecord['byDomain'];
      for (const d of [1, 2, 3, 4, 5] as DomainId[]) {
        const s = v.byDomain[String(d)];
        if (!isObj(s) || !isCount(s.correct) || !isCount(s.total) || s.correct > s.total) return bad();
        byDomain[d] = { correct: s.correct, total: s.total };
      }
      attempts.push({
        id: v.id,
        at: v.at,
        mode: v.mode,
        full: v.full,
        total: v.total,
        correct: v.correct,
        scaled: v.scaled,
        durationSeconds: v.durationSeconds,
        byDomain,
      });
    });

  const questions: Progress['questions'] = {};
  if (!isObj(input.questions)) errors.push('"questions" must be an object.');
  else
    for (const [id, v] of Object.entries(input.questions)) {
      if (!isObj(v) || !isCount(v.seen) || !isCount(v.correct) || v.correct > v.seen) errors.push(`questions.${id} is malformed.`);
      else questions[id] = { seen: v.seen, correct: v.correct };
    }

  const projects: Progress['projects'] = {};
  if (!isObj(input.projects)) errors.push('"projects" must be an object.');
  else
    for (const [id, v] of Object.entries(input.projects)) {
      const okAnswers = isObj(v) && isObj(v.answers) && Object.values(v.answers).every(isCount);
      if (!isObj(v) || !Array.isArray(v.checked) || !v.checked.every(isStr) || !okAnswers || !(v.completedAt === null || isIsoDate(v.completedAt)))
        errors.push(`projects.${id} is malformed.`);
      else
        projects[id] = {
          checked: [...new Set(v.checked as string[])],
          answers: { ...(v.answers as Record<string, number>) },
          completedAt: v.completedAt as string | null,
        };
    }

  let streak: Streak = { current: 0, longest: 0, lastActive: null };
  const s = input.streak;
  if (!isObj(s) || !isCount(s.current) || !isCount(s.longest) || !(s.lastActive === null || isDay(s.lastActive)) || s.current > s.longest)
    errors.push('"streak" is malformed.');
  else streak = { current: s.current, longest: s.longest, lastActive: s.lastActive as string | null };

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: { app: APP_ID, version: SCHEMA_VERSION, updatedAt: input.updatedAt as string, labs, pbqs, attempts, questions, projects, streak },
  };
}

export function exportProgress(progress: Progress): string {
  return JSON.stringify(progress, null, 2);
}

export function importProgress(json: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  return validateProgress(parsed);
}

// ---------- storage ----------

/** The subset of the Web Storage API this module needs, so tests can pass an in-memory fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

/** Loads saved progress. Corrupt or foreign data is ignored (never thrown), so the app always starts. */
export function loadProgress(store: KeyValueStore): { progress: Progress; recovered: boolean } {
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return { progress: emptyProgress(), recovered: true };
  }
  if (raw === null) return { progress: emptyProgress(), recovered: false };
  const result = importProgress(raw);
  if (result.ok) return { progress: result.data, recovered: false };
  return { progress: emptyProgress(), recovered: true };
}

export function saveProgress(store: KeyValueStore, progress: Progress): boolean {
  try {
    store.setItem(STORAGE_KEY, exportProgress(progress));
    return true;
  } catch {
    return false;
  }
}

// ---------- streak ----------

export function localDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Records study activity on `today`: same day keeps the streak, next day extends it, a gap restarts it. */
export function touchStreak(streak: Streak, today: string): Streak {
  if (streak.lastActive === today) return streak;
  const gap = streak.lastActive === null ? Infinity : dayNumber(today) - dayNumber(streak.lastActive);
  const current = gap === 1 ? streak.current + 1 : 1;
  return { current, longest: Math.max(streak.longest, current), lastActive: today };
}

/** The streak to display: it is broken once a full day has been missed. */
export function activeStreak(streak: Streak, today: string): number {
  if (streak.lastActive === null) return 0;
  return dayNumber(today) - dayNumber(streak.lastActive) <= 1 ? streak.current : 0;
}
