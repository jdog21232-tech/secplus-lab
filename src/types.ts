// Shared content and progress types. Engines keep their own scenario types next to their logic.

export type DomainId = 1 | 2 | 3 | 4 | 5;

export interface Domain {
  id: DomainId;
  title: string;
  short: string;
  /** Official SY0-701 blueprint weight, as a percentage. */
  weight: number;
  summary: string;
  topics: string[];
}

/** One multiple-choice exam question. Exactly four options, one correct. */
export interface Question {
  /** Unique, stable id such as "d1-q01". */
  id: string;
  domain: DomainId;
  /** SY0-701 objective number, e.g. "1.2". */
  objective: string;
  stem: string;
  options: [string, string, string, string];
  /** Index (0-3) of the correct option. */
  answer: 0 | 1 | 2 | 3;
  /**
   * One rationale per option, in the same order as `options`.
   * For the correct option: why it is right. For each distractor: why it is wrong.
   */
  rationales: [string, string, string, string];
}

/** Short concept brief: the 10% reading layer. */
export interface Brief {
  id: string;
  domain: DomainId;
  objective: string;
  title: string;
  /** Three to six tight bullets. */
  points: string[];
  /** One sentence on how the exam tends to test this. */
  examTip: string;
  /** Optional "Need a refresher?" link. */
  refresher?: { label: string; url: string };
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface ProjectStep {
  id: string;
  title: string;
  /** What to do and why, in plain sentences. */
  instructions: string[];
  /** Optional commands or artifacts to show in a code block. */
  example?: string;
  /** Things the learner ticks off as evidence that the step is done. */
  checklist: { id: string; text: string }[];
}

export interface Project {
  id: string;
  title: string;
  domain: DomainId;
  /** Other domains the project touches. */
  alsoCovers: DomainId[];
  summary: string;
  /** What ends up in the learner's portfolio. */
  deliverable: string;
  estimatedMinutes: number;
  /** Ids of labs in this app that practise the same skills. */
  relatedLabs: string[];
  steps: ProjectStep[];
  verification: VerificationQuestion[];
}
