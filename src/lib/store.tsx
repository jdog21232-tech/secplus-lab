// Progress store: one React context backed by localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ExamResult } from '../engines/exam';
import { completeLab, domainStats, recordAttempt, recordPbq, summarize, updateProject, type DomainStat, type Summary } from '../engines/progress';
import { activeStreak, emptyProgress, loadProgress, localDay, memoryStore, saveProgress, type KeyValueStore, type Progress } from '../engines/storage';
import type { DomainId, Project } from '../types';
import { catalog } from './catalog';

function pickStore(): KeyValueStore {
  try {
    const ls = window.localStorage;
    ls.setItem('secplus-lab.probe', '1');
    ls.removeItem('secplus-lab.probe');
    return ls;
  } catch {
    // Private mode or blocked storage: keep progress in memory for this visit.
    return memoryStore();
  }
}

interface Store {
  progress: Progress;
  stats: Record<DomainId, DomainStat>;
  summary: Summary;
  streak: number;
  /** False when the browser refused to persist (storage blocked or full). */
  persisted: boolean;
  /** True when saved data was unreadable at start-up and a fresh profile was created. */
  recovered: boolean;
  markLabComplete: (labId: string, hintsUsed: number) => void;
  savePbq: (pbqId: string, percent: number) => void;
  saveAttempt: (result: ExamResult, meta: { id: string; mode: 'quiz' | 'exam'; full: boolean; durationSeconds: number }) => void;
  changeProject: (project: Project, change: { toggle?: string; answer?: { questionId: string; choice: number } }) => void;
  replaceProgress: (next: Progress) => void;
  resetProgress: () => void;
}

const StoreContext = createContext<Store | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef<KeyValueStore | null>(null);
  if (!storeRef.current) storeRef.current = pickStore();
  const [initial] = useState(() => loadProgress(storeRef.current as KeyValueStore));
  const [progress, setProgress] = useState<Progress>(initial.progress);
  const [persisted, setPersisted] = useState(true);

  useEffect(() => {
    const ok = saveProgress(storeRef.current as KeyValueStore, progress);
    setPersisted(ok && storeRef.current === window.localStorage);
  }, [progress]);

  const markLabComplete = useCallback((labId: string, hintsUsed: number) => setProgress((p) => completeLab(p, labId, hintsUsed, new Date())), []);
  const savePbq = useCallback((pbqId: string, percent: number) => setProgress((p) => recordPbq(p, pbqId, percent, new Date())), []);
  const saveAttempt = useCallback<Store['saveAttempt']>((result, meta) => setProgress((p) => recordAttempt(p, result, meta, new Date())), []);
  const changeProject = useCallback<Store['changeProject']>((project, change) => setProgress((p) => updateProject(p, project, change, new Date())), []);
  const replaceProgress = useCallback((next: Progress) => setProgress(next), []);
  const resetProgress = useCallback(() => setProgress(emptyProgress()), []);

  const value = useMemo<Store>(() => {
    const stats = domainStats(progress, catalog);
    return {
      progress,
      stats,
      summary: summarize(progress, catalog, stats),
      streak: activeStreak(progress.streak, localDay(new Date())),
      persisted,
      recovered: initial.recovered,
      markLabComplete,
      savePbq,
      saveAttempt,
      changeProject,
      replaceProgress,
      resetProgress,
    };
  }, [progress, persisted, initial.recovered, markLabComplete, savePbq, saveAttempt, changeProject, replaceProgress, resetProgress]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <ProgressProvider>');
  return s;
}
