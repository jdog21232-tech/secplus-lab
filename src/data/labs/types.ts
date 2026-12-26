import type { FwRule, FwTest } from '../../engines/firewall';
import type { Catalog, IamPolicy, IamTest } from '../../engines/iam';
import type { RiskRow } from '../../engines/risk';
import type { EmailVerdict, LogEvent } from '../../engines/triage';
import type { DomainId, VerificationQuestion } from '../../types';
import type { TerminalLabData } from './terminalLabs';

export interface Zone {
  name: string;
  cidr: string;
  hosts: string[];
}

export interface FirewallLab {
  scenario: string[];
  zones: Zone[];
  /** Plain-language policy the ruleset must implement. */
  requirements: string[];
  initialRules: FwRule[];
  /** When false the learner may only reorder: the fix is purely about first-match order. */
  editable: boolean;
  tests: FwTest[];
  hints: string[];
  /** A known-good ruleset, replayed by the test suite. */
  solution: FwRule[];
}

export interface IamLab {
  scenario: string[];
  requirements: string[];
  catalog: Catalog;
  initial: IamPolicy;
  tests: IamTest[];
  /** Whether role assignments can be changed (RBAC lab) or only the statements (policy lab). */
  editAssignments: boolean;
  hints: string[];
  solution: IamPolicy;
}

export interface SiemLab {
  scenario: string[];
  events: LogEvent[];
  malicious: string[];
  /** Why each notable event is or is not part of the incident, shown after grading. */
  notes: Record<string, string>;
  thresholds: { minRecall: number; maxFalsePositives: number };
  exampleQueries: string[];
  questions: VerificationQuestion[];
  hints: string[];
}

export interface PhishingEmail {
  id: string;
  headers: string;
  body: string;
  verdict: EmailVerdict;
  lesson: string;
}

export interface PhishingLab {
  scenario: string[];
  trustedDomains: string[];
  emails: PhishingEmail[];
  hints: string[];
}

export interface RiskLab {
  scenario: string[];
  rows: RiskRow[];
  hints: string[];
}

interface LabBase {
  id: string;
  title: string;
  domain: DomainId;
  objective: string;
  minutes: number;
  summary: string;
  skills: string[];
}

export type Lab = LabBase &
  (
    | { kind: 'terminal'; terminal: TerminalLabData }
    | { kind: 'firewall'; firewall: FirewallLab }
    | { kind: 'iam'; iam: IamLab }
    | { kind: 'siem'; siem: SiemLab }
    | { kind: 'phishing'; phishing: PhishingLab }
    | { kind: 'risk'; risk: RiskLab }
  );

export type LabKind = Lab['kind'];
