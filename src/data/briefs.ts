import type { Brief } from '../types';

export const briefs: Brief[] = [
  // Domain 1: General Security Concepts
  {
    id: 'brief-d1-1',
    domain: 1,
    objective: '1.2',
    title: 'CIA triad, AAA and non-repudiation',
    points: [
      'Confidentiality: only authorized parties can read data. Typical controls are encryption and access controls.',
      'Integrity: data is accurate and unaltered. Typical controls are hashing, digital signatures and certificates.',
      'Availability: systems and data are reachable when needed. Typical controls are redundancy, fault tolerance, backups and patching.',
      'Authentication proves who you are, authorization decides what you may do, accounting records what you did.',
      'Non-repudiation: a sender cannot credibly deny an action. Digital signatures provide it by combining proof of origin with integrity.',
      'Gap analysis compares the current security state with the desired state to find what is missing.',
    ],
    examTip:
      'A plain hash proves integrity only: when the question asks for proof of who sent something, the answer is a digital signature (non-repudiation).',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d1-2',
    domain: 1,
    objective: '1.2',
    title: 'Zero Trust: control plane vs data plane',
    points: [
      'Zero Trust: nothing is trusted because of network location. Every request is authenticated and authorized each time.',
      'Control plane makes the decisions: adaptive identity, threat scope reduction, policy-driven access control, Policy Engine and Policy Administrator.',
      'Policy Engine decides to grant or deny. Policy Administrator communicates that decision and issues or revokes session credentials.',
      'Data plane carries the traffic: the subject or system, the Policy Enforcement Point and implicit trust zones.',
      'Policy Enforcement Point (PEP) is the gatekeeper that sits in the path and allows or blocks the connection.',
      'Adaptive identity weighs context such as location, device health and behavior, not just a password.',
    ],
    examTip:
      'The Policy Enforcement Point enforces but does not decide: the decision comes from the Policy Engine in the control plane.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d1-3',
    domain: 1,
    objective: '1.4',
    title: 'Cryptography fundamentals',
    points: [
      'Symmetric: one shared key encrypts and decrypts (AES). Fast and suited to bulk data, but key distribution is the hard part.',
      'Asymmetric: a public and private key pair (RSA, ECC). Slower, used for key exchange and digital signatures.',
      'Hashing: a one-way, fixed-length digest (SHA-256) used for integrity. There is no key and it cannot be reversed.',
      'Digital signature: the sender signs a hash with their private key, and anyone verifies with the sender public key. Gives integrity, authentication and non-repudiation.',
      'PKI: a certificate authority signs certificates binding a public key to an identity. A CSR requests one, and CRL or OCSP checks revocation.',
      'Salting adds a random value to each password before hashing to defeat rainbow tables. Key stretching makes each guess slower.',
    ],
    examTip:
      'To keep a message secret, encrypt with the recipient public key. To sign it, use your own private key. Questions often swap the two.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d1-4',
    domain: 1,
    objective: '1.1',
    title: 'Control categories, control types and change management',
    points: [
      'Categories describe how a control is implemented: technical (systems), managerial (policy and risk decisions), operational (people and procedures), physical (locks, fences, guards).',
      'Types describe what a control does: preventive, deterrent, detective, corrective, compensating, directive.',
      'Compensating: an alternative used when the primary control is not feasible. Directive: tells people what to do, such as a policy or sign.',
      'One control can fit more than one type. A camera is detective and can also deter.',
      'Change management: approval process, ownership, stakeholders, impact analysis, test results, backout plan, maintenance window, standard operating procedure.',
      'After a change, update documentation and diagrams and use version control so the last known good state is recoverable.',
    ],
    examTip:
      'Read whether the question asks for the category (technical, managerial, operational, physical) or the type (preventive, detective and so on), because the same control has both.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },

  // Domain 2: Threats, Vulnerabilities, and Mitigations
  {
    id: 'brief-d2-1',
    domain: 2,
    objective: '2.1',
    title: 'Threat actors and motivations',
    points: [
      'Actors are compared by three attributes: internal or external, resources and funding, and level of sophistication.',
      'Nation-state: external, very well funded, highly sophisticated. Associated with advanced persistent threats, espionage and war.',
      'Organized crime: external, well funded, motivated by financial gain. Typical work is ransomware and fraud.',
      'Hacktivist: driven by philosophical or political beliefs. Typical work is defacement, leaks and denial of service.',
      'Unskilled attacker: low sophistication, relies on tools written by others. Insider threat: already has legitimate access, often motivated by revenge or money.',
      'Shadow IT: staff deploying systems without approval. Usually not malicious, but it bypasses security controls.',
    ],
    examTip:
      'Match the motivation to the actor: money points to organized crime, ideology to hacktivists, and long-term stealthy espionage to nation-states.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d2-2',
    domain: 2,
    objective: '2.2',
    title: 'Social engineering and threat vectors',
    points: [
      'Phishing uses email, vishing uses voice calls, smishing uses SMS or text messages.',
      'Business email compromise: impersonating or hijacking an executive or vendor mailbox to redirect payments. Often contains no malware at all.',
      'Pretexting is the invented story that makes a request believable. Impersonation and brand impersonation borrow trust from a known person or company.',
      'Watering hole: compromising a website the targets already visit. Typosquatting: registering a lookalike domain to catch typing mistakes.',
      'Other vectors: removable devices, files and images, default credentials, open service ports, unsupported systems, unsecure wireless.',
      'Supply chain vector: attacking through a managed service provider, vendor or supplier that the target already trusts.',
    ],
    examTip:
      'Identify the channel first: email is phishing, phone is vishing, text is smishing, and an infected site the victims normally use is a watering hole.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d2-3',
    domain: 2,
    objective: '2.4',
    title: 'Malware and attack indicators',
    points: [
      'Virus needs a user action to run and spread. Worm spreads by itself across the network with no user action.',
      'Trojan poses as legitimate software. Ransomware encrypts data for payment. Spyware and keyloggers steal information.',
      'Rootkit hides deep in the operating system to stay undetected. Logic bomb triggers on a time or event.',
      'Brute force tries many passwords against one account. Password spraying tries a few common passwords across many accounts to avoid lockouts.',
      'Indicators: account lockouts, concurrent session usage, impossible travel, blocked content, unusual resource consumption, resource inaccessibility.',
      'Log indicators: out-of-cycle logging and missing logs, which can mean an attacker is active or covering tracks.',
    ],
    examTip:
      'The worm versus virus distinction turns on one detail: a worm self-propagates with no user interaction, a virus needs someone to run it.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d2-4',
    domain: 2,
    objective: '2.3',
    title: 'Vulnerability types and mitigations',
    points: [
      'Buffer overflow: more data is written than the memory area holds, overwriting adjacent memory. Mitigate with input validation and patching.',
      'SQL injection targets the database through unvalidated input. Cross-site scripting (XSS) runs attacker script in another user browser.',
      'Race condition, including time-of-check to time-of-use (TOC/TOU): the state changes between the check and the action.',
      'Zero-day: a flaw with no patch available yet. Signatures will not catch it, so rely on segmentation, least privilege and behavior monitoring.',
      'Virtualization: VM escape breaks out to the hypervisor or other guests. Mobile: sideloading and jailbreaking bypass store and OS protections.',
      'End-of-life and legacy systems get no patches. Mitigate with isolation, compensating controls and a replacement plan.',
    ],
    examTip:
      'SQL injection attacks the server-side database while XSS attacks other users through their browsers: check who the victim is.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },

  // Domain 3: Security Architecture
  {
    id: 'brief-d3-1',
    domain: 3,
    objective: '3.1',
    title: 'Cloud, shared responsibility, IaC and serverless',
    points: [
      'Shared responsibility: the provider secures the cloud infrastructure, the customer secures what they put in it. The split depends on the service model.',
      'IaaS: customer manages the OS, applications and data. PaaS: customer manages applications and data. SaaS: customer manages data and user access.',
      'The customer is always responsible for their own data and for who can access it.',
      'Infrastructure as code (IaC): infrastructure defined in version-controlled files, giving repeatable and reviewable deployments.',
      'Serverless: code runs as functions on demand and the provider manages the servers. The customer still secures code, permissions and data.',
      'Containers share the host OS kernel and are lighter than VMs. Microservices split an application into small services that talk over APIs.',
    ],
    examTip:
      'Whatever the service model, a misconfigured storage bucket or weak user access is the customer responsibility, not the provider.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d3-2',
    domain: 3,
    objective: '3.2',
    title: 'Network segmentation, zones and device placement',
    points: [
      'Security zones group systems by trust level. Firewalls control traffic between zones, which reduces the attack surface and limits lateral movement.',
      'Screened subnet (DMZ): holds public-facing servers so a breach there does not expose the internal network.',
      'Inline devices sit in the traffic path and can block (IPS). Tap or monitor devices receive a copy and can only alert (IDS).',
      'Fail-open keeps traffic flowing when a device fails, favoring availability. Fail-closed blocks traffic, favoring security.',
      'Jump server: a hardened host that is the single controlled entry point for administering a protected zone.',
      'Layer 4 firewalls filter on addresses and ports. Layer 7 and next-generation firewalls understand applications. A WAF protects web applications specifically.',
    ],
    examTip:
      'If the device must stop an attack in real time it has to be inline: a sensor on a tap or mirror port can detect but cannot block.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d3-3',
    domain: 3,
    objective: '3.3',
    title: 'Data protection: states, classification and obfuscation',
    points: [
      'Data states: at rest (stored), in transit (moving across a network), in use (being processed in memory).',
      'Protect at rest with disk or database encryption and in transit with TLS or a VPN. Data in use is the hardest to protect.',
      'Classification labels set handling rules. Examples: public, private, sensitive, confidential, restricted, critical.',
      'Masking hides part of a value, such as showing only the last four digits of a card number.',
      'Tokenization swaps the value for a token with no mathematical link to the original. The mapping lives in a separate secured vault.',
      'Data sovereignty: data is subject to the laws of the country where it is stored. Geographic restrictions limit access by location.',
    ],
    examTip:
      'Tokenization is not encryption: a token cannot be decrypted with a key and can only be looked up in the token vault.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d3-4',
    domain: 3,
    objective: '3.4',
    title: 'Resilience and recovery',
    points: [
      'High availability: load balancing spreads traffic across servers, clustering lets nodes take over for a failed node.',
      'Hot site: fully equipped with current data, ready almost at once and the most expensive. Warm site: partly equipped, needs data and setup. Cold site: space and power only.',
      'RTO: the longest acceptable time to restore a service. RPO: the most data loss acceptable, measured as time back to the last good copy.',
      'Backups: keep an offsite copy, encrypt them and test restores. Snapshots are point-in-time, replication is near real-time, journaling records changes.',
      'Testing in rising order of realism: tabletop exercise, simulation, parallel processing, failover.',
      'Power: a UPS bridges short outages, a generator covers long ones. Platform diversity and geographic dispersion avoid a single point of failure.',
    ],
    examTip:
      'RPO is about how much data you can lose and drives backup frequency, while RTO is about how long you can be down and drives the site type.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },

  // Domain 4: Security Operations
  {
    id: 'brief-d4-1',
    domain: 4,
    objective: '4.4',
    title: 'Logs, SIEM and monitoring',
    points: [
      'A SIEM aggregates logs from many sources, normalizes and correlates them, raises alerts and supports reporting and archiving.',
      'Useful sources: firewall, endpoint, OS security, application, IDS/IPS and network logs. Accurate time sync makes correlation possible.',
      'Alert tuning cuts false positives so real alerts are not lost. Too many alerts leads to alert fatigue.',
      'False positive: an alert with no real problem. False negative: a real problem with no alert, which is the more dangerous one.',
      'NetFlow summarizes who talked to whom and how much, without packet contents. SNMP traps are alerts pushed from network devices.',
      'Agents give deeper data from each host. Agentless collection is easier to deploy but sees less.',
    ],
    examTip:
      'A SIEM correlates and alerts but does not block on its own: automated response belongs to SOAR or to the enforcing device.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d4-2',
    domain: 4,
    objective: '4.5',
    title: 'Firewalls, IDS/IPS and email security',
    points: [
      'Firewall rules are processed top down, and the first match wins. Traffic matching no rule is dropped by the implicit deny at the end.',
      'IDS detects and alerts. IPS sits inline and can block. Signature-based catches known patterns, anomaly-based flags deviation from a baseline.',
      'SPF: a DNS TXT record listing the servers allowed to send mail for a domain.',
      'DKIM: the sending server signs the message, and receivers verify with a public key published in DNS. Shows the message was not altered.',
      'DMARC: builds on SPF and DKIM, checks alignment with the visible From domain, and sets the policy for failures: none, quarantine or reject.',
      'Other enterprise controls: web and DNS filtering, DLP, NAC, file integrity monitoring, EDR and XDR.',
    ],
    examTip:
      'SPF checks the sending server, DKIM checks a signature, and only DMARC tells the receiver what to do when those checks fail.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d4-3',
    domain: 4,
    objective: '4.6',
    title: 'IAM: MFA, SSO, access control models and PAM',
    points: [
      'MFA combines different factor types: something you know, something you have, something you are, somewhere you are.',
      'SSO: authenticate once to reach many systems. Federation extends trust across organizations.',
      'SAML exchanges authentication assertions, commonly for web SSO. OAuth handles delegated authorization. LDAP queries directory services.',
      'Mandatory: labels and clearances set centrally. Discretionary: the owner decides. Role-based: by job role. Rule-based: system-wide rules. Attribute-based: user, resource and context attributes.',
      'Least privilege: grant only the access needed for the job, and remove it when it is no longer needed.',
      'PAM protects administrator access with password vaulting, just-in-time permissions and ephemeral credentials.',
    ],
    examTip:
      'A password plus a PIN is still single-factor, because both are something you know: MFA needs factors from different categories.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d4-4',
    domain: 4,
    objective: '4.8',
    title: 'Incident response and digital forensics',
    points: [
      'Process order: preparation, detection, analysis, containment, eradication, recovery, lessons learned.',
      'Containment limits the damage, eradication removes the cause, recovery restores normal operation. Lessons learned feeds back into preparation.',
      'Order of volatility: collect the most short-lived evidence first. CPU cache and memory, then temporary files and disk, then remote logs and archived backups.',
      'Chain of custody documents who held each piece of evidence and when, so its integrity can be shown.',
      'Legal hold requires relevant data to be preserved. E-discovery is the collection and production of electronic evidence.',
      'Hash an acquired image to prove the copy is identical to the original and was not changed. Root cause analysis finds why the incident happened.',
    ],
    examTip:
      'Do not power off a compromised machine first: memory is the most volatile evidence, so isolate the host from the network and capture RAM before anything else.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },

  // Domain 5: Security Program Management and Oversight
  {
    id: 'brief-d5-1',
    domain: 5,
    objective: '5.1',
    title: 'Governance: policies, standards, procedures and data roles',
    points: [
      'Policy: high-level, mandatory statement of management intent. Examples: acceptable use (AUP), information security, incident response.',
      'Standard: specific mandatory requirement that supports a policy, such as minimum password length or an approved encryption algorithm.',
      'Procedure: step-by-step instructions for a task, such as onboarding, offboarding or a playbook. Guideline: recommended, not mandatory.',
      'Data owner: senior person accountable for a data set, who decides its classification and who may access it.',
      'Data controller decides why and how personal data is processed. Data processor handles it on behalf of the controller.',
      'Data custodian or steward: looks after the data day to day, applying the controls, backups and labels the owner requires.',
    ],
    examTip:
      'The owner is accountable and makes the decisions, while the custodian carries them out: questions often describe the task and ask for the role.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d5-2',
    domain: 5,
    objective: '5.2',
    title: 'Risk management: analysis, SLE/ARO/ALE and treatment',
    points: [
      'Qualitative analysis ranks risk with scales such as low, medium, high. Quantitative analysis assigns money values.',
      'SLE = asset value x exposure factor. ARO = expected occurrences per year. ALE = SLE x ARO.',
      'Treatments: mitigate (add controls), transfer (insurance or contract), avoid (stop the activity), accept (with an exemption or exception where needed).',
      'Risk appetite: how much risk the organization is willing to pursue (expansionary, conservative, neutral). Risk tolerance: acceptable variation around it.',
      'Risk register: the list of risks with owners, key risk indicators and thresholds. Residual risk is what remains after controls.',
      'Business impact analysis terms: RTO, RPO, MTTR (mean time to repair) and MTBF (mean time between failures).',
    ],
    examTip:
      'An event expected once every five years has an ARO of 0.2, not 5: get the ARO as a per-year fraction before multiplying by the SLE.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d5-3',
    domain: 5,
    objective: '5.3',
    title: 'Third-party risk and agreement types',
    points: [
      'Vendor assessment: due diligence, questionnaires, evidence of internal audits, independent assessments, penetration testing and supply chain analysis.',
      'Right-to-audit clause: contract language that allows the customer to inspect the vendor controls.',
      'SLA: defines measurable service levels such as uptime and response time, usually with penalties for missing them.',
      'MOU: a statement of intent between parties, usually not legally binding. MOA: more detailed and can carry binding obligations.',
      'MSA: the overarching contract terms for an ongoing relationship. A work order or statement of work (SOW) defines each specific job under it.',
      'NDA protects confidential information. BPA sets out how business partners share responsibilities, profits and losses.',
    ],
    examTip:
      'When a question mentions guaranteed uptime or response times, the answer is the SLA: an MOU only records intent.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
  {
    id: 'brief-d5-4',
    domain: 5,
    objective: '5.5',
    title: 'Compliance, audits, penetration tests and awareness',
    points: [
      'Non-compliance consequences: fines, sanctions, reputational damage, loss of license and contractual impacts.',
      'Internal audits and self-assessments are run by the organization. External audits are regulatory or independent third-party. Attestation is a formal statement that controls are in place.',
      'Pen-test knowledge levels: known environment (full details), partially known environment, unknown environment (no prior details).',
      'Pen-test types: physical, offensive (red team), defensive (blue team), integrated (both working together).',
      'Passive reconnaissance gathers public information without touching the target. Active reconnaissance interacts with it, such as scanning.',
      'Awareness: phishing campaigns, recognizing and reporting suspicious messages, role-based training, and measuring results over time.',
    ],
    examTip:
      'A vulnerability scan only identifies possible weaknesses, while a penetration test actively exploits them and requires written authorization and rules of engagement.',
    refresher: {
      label: 'Professor Messer SY0-701 course (free videos)',
      url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
    },
  },
];
