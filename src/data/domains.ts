import type { Domain } from '../types';

/** The five SY0-701 domains with their official exam weights. */
export const domains: Domain[] = [
  {
    id: 1,
    title: 'General Security Concepts',
    short: 'Concepts',
    weight: 12,
    summary: 'The vocabulary everything else builds on: control types, the CIA triad, AAA, Zero Trust, change management and cryptography.',
    topics: ['Control categories and types', 'CIA triad and non-repudiation', 'AAA and Zero Trust', 'Change management', 'PKI, hashing and encryption'],
  },
  {
    id: 2,
    title: 'Threats, Vulnerabilities, and Mitigations',
    short: 'Threats',
    weight: 22,
    summary: 'Who attacks, how they get in, what the evidence looks like and which mitigation fits which weakness.',
    topics: ['Threat actors and motivations', 'Social engineering and threat vectors', 'Vulnerability types', 'Indicators of malicious activity', 'Mitigation techniques'],
  },
  {
    id: 3,
    title: 'Security Architecture',
    short: 'Architecture',
    weight: 18,
    summary: 'Designing systems that fail safely: cloud and on-premises models, segmentation, data protection and resilience.',
    topics: ['Cloud, hybrid and on-premises models', 'Network zones and device placement', 'Data states and classification', 'Resilience and recovery'],
  },
  {
    id: 4,
    title: 'Security Operations',
    short: 'Operations',
    weight: 28,
    summary: 'The largest domain: hardening, monitoring, identity and access management, incident response and forensics.',
    topics: ['Hardening and secure baselines', 'Vulnerability management', 'SIEM, logs and alerting', 'Firewalls, IDS/IPS and email security', 'IAM and privileged access', 'Incident response and forensics'],
  },
  {
    id: 5,
    title: 'Security Program Management and Oversight',
    short: 'Governance',
    weight: 20,
    summary: 'Running security as a programme: governance, risk management, vendors, compliance, audits and awareness.',
    topics: ['Policies, standards and procedures', 'Risk assessment and treatment', 'Third-party and vendor risk', 'Compliance and privacy', 'Audits and penetration tests', 'Security awareness'],
  },
];

export const domainById = new Map(domains.map((d) => [d.id, d]));
