// Builds a quiz or exam session from the question bank and stores it as the session in progress.
import { questions } from '../data/questions';
import { buildExam, DOMAIN_IDS } from '../engines/exam';
import type { DomainId } from '../types';
import { saveReview, saveSession, type ExamSession } from './session';

export interface StartOptions {
  mode: 'quiz' | 'exam';
  full: boolean;
  domains: DomainId[];
  count: number;
  minutes: number | null;
  instantFeedback: boolean;
  /** Restrict the pool to these question ids (missed-question review). */
  onlyIds?: string[];
}

export function startExam(o: StartOptions): ExamSession {
  const pool = o.onlyIds ? questions.filter((q) => o.onlyIds?.includes(q.id)) : questions;
  const domains = o.domains.length ? o.domains : DOMAIN_IDS;
  const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  const items = buildExam(pool, { count: o.count, domains, seed });
  const session: ExamSession = {
    id: `a-${Date.now().toString(36)}-${seed.toString(36)}`,
    mode: o.mode,
    full: o.full,
    instantFeedback: o.instantFeedback,
    domains,
    items,
    answers: {},
    flagged: [],
    startedAt: Date.now(),
    minutes: o.minutes,
    current: 0,
  };
  saveReview(null);
  saveSession(session);
  return session;
}
