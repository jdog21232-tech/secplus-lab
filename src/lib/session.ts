// The exam in progress (survives a refresh so the timer keeps running) and the last result for review.
import type { ExamItem, ExamResult } from '../engines/exam';
import type { DomainId } from '../types';

const SESSION_KEY = 'secplus-lab.exam-session.v1';
const REVIEW_KEY = 'secplus-lab.exam-review.v1';

export interface ExamSession {
  id: string;
  mode: 'quiz' | 'exam';
  full: boolean;
  /** Quiz mode can reveal the explanation right after each answer. */
  instantFeedback: boolean;
  domains: DomainId[];
  items: ExamItem[];
  answers: Record<string, number>;
  flagged: string[];
  startedAt: number;
  /** Null for an untimed quiz. */
  minutes: number | null;
  current: number;
}

export interface ExamReview {
  session: ExamSession;
  result: ExamResult;
  finishedAt: number;
  timedOut: boolean;
}

function read<T>(storage: Storage | undefined, key: string): T | null {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(storage: Storage | undefined, key: string, value: unknown): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the exam still runs in memory */
  }
}

const local = () => (typeof window === 'undefined' ? undefined : window.localStorage);
const session = () => (typeof window === 'undefined' ? undefined : window.sessionStorage);

export function loadSession(): ExamSession | null {
  const s = read<ExamSession>(local(), SESSION_KEY);
  return s && Array.isArray(s.items) && typeof s.startedAt === 'number' ? s : null;
}
export const saveSession = (s: ExamSession | null) => write(local(), SESSION_KEY, s);

export function loadReview(): ExamReview | null {
  const r = read<ExamReview>(session(), REVIEW_KEY);
  return r && r.result && r.session ? r : null;
}
export const saveReview = (r: ExamReview | null) => write(session(), REVIEW_KEY, r);
