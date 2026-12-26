// Scenario data for the firewall and IAM builder labs.
import type { FwRule } from '../../engines/firewall';
import type { IamPolicy, Statement } from '../../engines/iam';
import type { FirewallLab, IamLab } from './types';

// ---------------------------------------------------------------------------
// Firewall 1: first match wins
// ---------------------------------------------------------------------------

const fm: Record<string, FwRule> = {
  web: { id: 'r-web', action: 'allow', proto: 'tcp', src: 'any', dst: '172.16.10.10', port: '80,443', note: 'Public website' },
  internalOut: { id: 'r-internal-out', action: 'allow', proto: 'any', src: '10.1.0.0/16', dst: 'any', port: 'any', note: 'Internal hosts outbound' },
  usersDb: { id: 'r-users-db', action: 'deny', proto: 'tcp', src: '10.1.20.0/24', dst: '10.1.50.20', port: '3306', note: 'Users must not reach the database directly' },
  cleanup: { id: 'r-cleanup', action: 'deny', proto: 'any', src: 'any', dst: 'any', port: 'any', note: 'Explicit deny-all (logged)' },
  webDb: { id: 'r-web-db', action: 'allow', proto: 'tcp', src: '172.16.10.10', dst: '10.1.50.20', port: '3306', note: 'Web server to database' },
  guestIso: { id: 'r-guest-iso', action: 'deny', proto: 'any', src: '192.168.50.0/24', dst: '10.1.0.0/16', port: 'any', note: 'Guest Wi-Fi isolation' },
  guestOut: { id: 'r-guest-out', action: 'allow', proto: 'any', src: '192.168.50.0/24', dst: 'any', port: '53,80,443', note: 'Guest Wi-Fi internet access' },
};

export const firewallFirstMatch: FirewallLab = {
  scenario: [
    'The help desk has three tickets: the website cannot reach its database, guest Wi-Fi has no internet, and an audit found that staff PCs can connect straight to the production database.',
    'Every rule you need already exists. The previous admin just added them in the wrong order.',
    'A firewall reads the list top-down and stops at the first rule that matches. Anything that matches nothing is dropped by the implicit deny at the bottom.',
  ],
  zones: [
    { name: 'Internet', cidr: 'any', hosts: ['198.51.100.7 (remote user)', '93.184.216.34 (external site)'] },
    { name: 'DMZ', cidr: '172.16.10.0/24', hosts: ['172.16.10.10 web server'] },
    { name: 'Internal', cidr: '10.1.0.0/16', hosts: ['10.1.20.0/24 staff PCs', '10.1.10.5 DBA workstation', '10.1.50.20 database'] },
    { name: 'Guest Wi-Fi', cidr: '192.168.50.0/24', hosts: ['192.168.50.23 visitor phone'] },
  ],
  requirements: [
    'Anyone may reach the website on 80 and 443, and nothing else in the DMZ.',
    'Staff PCs may browse the internet but must not connect to the database.',
    'The web server may reach the database on 3306 only.',
    'Guests get DNS and web access to the internet and nothing inside the company.',
  ],
  initialRules: [fm.web, fm.internalOut, fm.usersDb, fm.cleanup, fm.webDb, fm.guestIso, fm.guestOut],
  editable: false,
  tests: [
    { id: 't1', label: 'Remote user opens the website (HTTPS)', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.10', port: 443 }, expect: 'allow', why: 'The public website must be reachable on 443.' },
    { id: 't2', label: 'Remote user tries SSH to the web server', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.10', port: 22 }, expect: 'deny', why: 'Only 80 and 443 are published. SSH from the internet must fall through to a deny.' },
    { id: 't3', label: 'Staff PC browses an external site', packet: { proto: 'tcp', src: '10.1.20.14', dst: '93.184.216.34', port: 443 }, expect: 'allow', why: 'Internal hosts are allowed outbound.' },
    { id: 't4', label: 'Staff PC connects to the database', packet: { proto: 'tcp', src: '10.1.20.14', dst: '10.1.50.20', port: 3306 }, expect: 'deny', why: 'The specific deny must sit above the broad internal allow, or it is shadowed and never fires.' },
    { id: 't5', label: 'Web server queries the database', packet: { proto: 'tcp', src: '172.16.10.10', dst: '10.1.50.20', port: 3306 }, expect: 'allow', why: 'This allow sat below the deny-all, so it could never match.' },
    { id: 't6', label: 'Web server tries SSH to the database', packet: { proto: 'tcp', src: '172.16.10.10', dst: '10.1.50.20', port: 22 }, expect: 'deny', why: 'A compromised DMZ host must not get more than the one port it needs.' },
    { id: 't7', label: 'Guest phone browses the internet', packet: { proto: 'tcp', src: '192.168.50.23', dst: '93.184.216.34', port: 443 }, expect: 'allow', why: 'Guest internet access was also stuck below the deny-all.' },
    { id: 't8', label: 'Guest phone probes a staff PC file share', packet: { proto: 'tcp', src: '192.168.50.23', dst: '10.1.20.14', port: 445 }, expect: 'deny', why: 'Guest isolation must be evaluated before the guest internet allow.' },
    { id: 't9', label: 'Guest phone resolves DNS', packet: { proto: 'udp', src: '192.168.50.23', dst: '9.9.9.9', port: 53 }, expect: 'allow', why: 'Guests need DNS to use the internet.' },
    { id: 't10', label: 'Internet host connects to the database', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.1.50.20', port: 3306 }, expect: 'deny', why: 'No rule publishes the database, so the deny-all (or the implicit deny) drops it.' },
  ],
  hints: [
    'Find the rules that can never fire: anything below the deny-all, and any specific rule that sits under a broader rule with the opposite action.',
    'Order from most specific to most general: specific denies first, then allows, with the deny-all last.',
    'A working order: Public website, Users must not reach the database, Internal hosts outbound, Web server to database, Guest Wi-Fi isolation, Guest Wi-Fi internet access, Explicit deny-all.',
  ],
  solution: [fm.web, fm.usersDb, fm.internalOut, fm.webDb, fm.guestIso, fm.guestOut, fm.cleanup],
};

// ---------------------------------------------------------------------------
// Firewall 2: build a DMZ policy from an empty ruleset
// ---------------------------------------------------------------------------

export const firewallDmz: FirewallLab = {
  scenario: [
    'A new perimeter firewall has been racked with an empty ruleset. With no rules, the implicit deny drops everything.',
    'Write the smallest set of allow rules that implements the policy. You should not need a single deny rule: least privilege means allowing only what is required and letting the implicit deny handle the rest.',
  ],
  zones: [
    { name: 'Internet', cidr: 'any', hosts: ['198.51.100.7 (customer)', '93.184.216.34 (external site)'] },
    { name: 'DMZ', cidr: '172.16.10.0/24', hosts: ['172.16.10.10 web server', '172.16.10.25 mail relay'] },
    { name: 'Internal', cidr: '10.1.0.0/16', hosts: ['10.1.20.0/24 staff PCs', '10.1.50.20 PostgreSQL database', '10.1.1.53 internal DNS'] },
    { name: 'Management', cidr: '10.9.0.0/24', hosts: ['10.9.0.10 jump server', '10.9.0.77 admin laptop'] },
  ],
  requirements: [
    'Internet users reach the web server on 80 and 443, and the mail relay on 25.',
    'Only the jump server may SSH (22) to DMZ hosts and to the database, and it may ping DMZ hosts for monitoring.',
    'The web server may query the database on 5432. No other DMZ host may.',
    'DMZ hosts may use the internal DNS server (UDP 53).',
    'Internal hosts may browse the web (80 and 443) and nothing else outbound.',
  ],
  initialRules: [],
  editable: true,
  tests: [
    { id: 't1', label: 'Customer opens the website (HTTPS)', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.10', port: 443 }, expect: 'allow', why: 'Published service.' },
    { id: 't2', label: 'Customer opens the website (HTTP)', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.10', port: 80 }, expect: 'allow', why: 'Published service (usually redirected to HTTPS).' },
    { id: 't3', label: 'External mail server delivers mail', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.25', port: 25 }, expect: 'allow', why: 'Inbound SMTP terminates on the relay in the DMZ, never on an internal host.' },
    { id: 't4', label: 'Internet host tries SSH to the web server', packet: { proto: 'tcp', src: '198.51.100.7', dst: '172.16.10.10', port: 22 }, expect: 'deny', why: 'Administration is only allowed from the jump server.' },
    { id: 't5', label: 'Jump server SSH to the web server', packet: { proto: 'tcp', src: '10.9.0.10', dst: '172.16.10.10', port: 22 }, expect: 'allow', why: 'All admin sessions go through the jump server.' },
    { id: 't6', label: 'Jump server SSH to the database', packet: { proto: 'tcp', src: '10.9.0.10', dst: '10.1.50.20', port: 22 }, expect: 'allow', why: 'Same control point for internal servers.' },
    { id: 't7', label: 'Admin laptop SSH straight to the web server', packet: { proto: 'tcp', src: '10.9.0.77', dst: '172.16.10.10', port: 22 }, expect: 'deny', why: 'A rule for the whole management subnet is too broad: only the jump server is allowed.' },
    { id: 't8', label: 'Jump server pings the mail relay', packet: { proto: 'icmp', src: '10.9.0.10', dst: '172.16.10.25' }, expect: 'allow', why: 'Monitoring needs ICMP from the jump server.' },
    { id: 't9', label: 'Internet host pings the web server', packet: { proto: 'icmp', src: '198.51.100.7', dst: '172.16.10.10' }, expect: 'deny', why: 'ICMP from the internet is not in the policy.' },
    { id: 't10', label: 'Web server queries the database', packet: { proto: 'tcp', src: '172.16.10.10', dst: '10.1.50.20', port: 5432 }, expect: 'allow', why: 'The application needs its database.' },
    { id: 't11', label: 'Mail relay connects to the database', packet: { proto: 'tcp', src: '172.16.10.25', dst: '10.1.50.20', port: 5432 }, expect: 'deny', why: 'Allowing the whole DMZ subnet would let a compromised relay reach the data.' },
    { id: 't12', label: 'Web server resolves a name on internal DNS', packet: { proto: 'udp', src: '172.16.10.10', dst: '10.1.1.53', port: 53 }, expect: 'allow', why: 'DMZ hosts need name resolution.' },
    { id: 't13', label: 'Staff PC browses an external site', packet: { proto: 'tcp', src: '10.1.20.14', dst: '93.184.216.34', port: 443 }, expect: 'allow', why: 'Outbound web access for staff.' },
    { id: 't14', label: 'Staff PC opens telnet to the internet', packet: { proto: 'tcp', src: '10.1.20.14', dst: '93.184.216.34', port: 23 }, expect: 'deny', why: 'Egress filtering: only web ports are allowed out.' },
    { id: 't15', label: 'Internet host connects to the database', packet: { proto: 'tcp', src: '198.51.100.7', dst: '10.1.50.20', port: 5432 }, expect: 'deny', why: 'Internal servers are never exposed to the internet.' },
  ],
  hints: [
    'Write one allow rule per requirement line. Use single host addresses where the policy names a single host.',
    'ICMP has no port: choose protocol icmp and leave the port as "any". For DNS choose udp and port 53.',
    'Eight rules are enough: any→172.16.10.10 tcp 80,443; any→172.16.10.25 tcp 25; 10.9.0.10→172.16.10.0/24 tcp 22; 10.9.0.10→10.1.50.20 tcp 22; 10.9.0.10→172.16.10.0/24 icmp; 172.16.10.10→10.1.50.20 tcp 5432; 172.16.10.0/24→10.1.1.53 udp 53; 10.1.0.0/16→any tcp 80,443 (the last two can be in either order).',
  ],
  solution: [
    { id: 's1', action: 'allow', proto: 'tcp', src: 'any', dst: '172.16.10.10', port: '80,443' },
    { id: 's2', action: 'allow', proto: 'tcp', src: 'any', dst: '172.16.10.25', port: '25' },
    { id: 's3', action: 'allow', proto: 'tcp', src: '10.9.0.10', dst: '172.16.10.0/24', port: '22' },
    { id: 's4', action: 'allow', proto: 'tcp', src: '10.9.0.10', dst: '10.1.50.20', port: '22' },
    { id: 's5', action: 'allow', proto: 'icmp', src: '10.9.0.10', dst: '172.16.10.0/24', port: 'any' },
    { id: 's6', action: 'allow', proto: 'tcp', src: '172.16.10.10', dst: '10.1.50.20', port: '5432' },
    { id: 's7', action: 'allow', proto: 'udp', src: '172.16.10.0/24', dst: '10.1.1.53', port: '53' },
    { id: 's8', action: 'allow', proto: 'tcp', src: '10.1.0.0/16', dst: 'any', port: '80,443' },
  ],
};

// ---------------------------------------------------------------------------
// IAM 1: least-privilege policy clean-up
// ---------------------------------------------------------------------------

let seq = 0;
const st = (effect: Statement['effect'], action: string, resource: string): Statement => ({ id: `st${++seq}`, effect, action, resource });

const cloudPrincipals: IamPolicy['principals'] = [
  { id: 'maya', name: 'Maya', title: 'Marketing intern', roles: ['intern'] },
  { id: 'omar', name: 'Omar', title: 'Web developer', roles: ['developer'] },
  { id: 'priya', name: 'Priya', title: 'Data analyst', roles: ['analyst'] },
  { id: 'chen', name: 'Chen', title: 'Compliance auditor', roles: ['auditor'] },
];

export const iamLeastPrivilege: IamLab = {
  scenario: [
    'A cloud access review found that every role in this small company was granted far more than the job needs. The intern role is a full administrator.',
    'Rewrite the policy statements so each person can do exactly what the requirements list and nothing more.',
    'Evaluation works like real cloud IAM: an explicit deny always wins, an allow is needed for access, and everything else is implicitly denied.',
  ],
  requirements: [
    'Maya (intern) downloads files from the public-site bucket. Nothing else.',
    'Omar (developer) reads and uploads objects in the public-site bucket, and reads and writes the analytics database.',
    'Priya (analyst) reads the customers and analytics databases.',
    'Chen (auditor) reads the audit log. Nobody in these roles may delete audit logs or manage IAM users.',
  ],
  catalog: {
    actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject', 'db:Read', 'db:Write', 'db:DropTable', 'iam:CreateUser', 'iam:AttachPolicy', 'logs:Read', 'logs:Delete'],
    resources: ['bucket/public-site', 'bucket/payroll', 'bucket/backups', 'db/customers', 'db/analytics', 'iam/users', 'logs/audit'],
    applies: [
      ['s3:', 'bucket/'],
      ['db:', 'db/'],
      ['iam:', 'iam/'],
      ['logs:', 'logs/'],
    ],
  },
  initial: {
    principals: cloudPrincipals,
    roles: [
      { id: 'intern', name: 'Intern', statements: [st('allow', '*', '*')] },
      { id: 'developer', name: 'Developer', statements: [st('allow', 's3:*', 'bucket/*'), st('allow', 'db:*', 'db/*'), st('allow', 'iam:*', 'iam/users')] },
      { id: 'analyst', name: 'Analyst', statements: [st('allow', 'db:*', 'db/*')] },
      { id: 'auditor', name: 'Auditor', statements: [st('allow', 'logs:*', 'logs/audit'), st('allow', 's3:GetObject', 'bucket/*')] },
    ],
  },
  editAssignments: false,
  tests: [
    { id: 'a1', label: 'Maya downloads a logo from public-site', request: { principal: 'maya', action: 's3:GetObject', resource: 'bucket/public-site' }, expect: 'allow', why: 'The one thing the intern needs.' },
    { id: 'a2', label: 'Maya downloads payroll exports', request: { principal: 'maya', action: 's3:GetObject', resource: 'bucket/payroll' }, expect: 'deny', why: 'Confidentiality: payroll has nothing to do with marketing.' },
    { id: 'a3', label: 'Maya creates an IAM user', request: { principal: 'maya', action: 'iam:CreateUser', resource: 'iam/users' }, expect: 'deny', why: 'A "*" on "*" grant makes an intern a full administrator.' },
    { id: 'a4', label: 'Omar uploads a page to public-site', request: { principal: 'omar', action: 's3:PutObject', resource: 'bucket/public-site' }, expect: 'allow', why: 'Deploying the site is the developer\'s job.' },
    { id: 'a5', label: 'Omar reads public-site objects', request: { principal: 'omar', action: 's3:GetObject', resource: 'bucket/public-site' }, expect: 'allow', why: 'Needed to deploy and verify.' },
    { id: 'a6', label: 'Omar writes to the analytics database', request: { principal: 'omar', action: 'db:Write', resource: 'db/analytics' }, expect: 'allow', why: 'The site records page analytics.' },
    { id: 'a7', label: 'Omar reads the analytics database', request: { principal: 'omar', action: 'db:Read', resource: 'db/analytics' }, expect: 'allow', why: 'Needed alongside write access.' },
    { id: 'a8', label: 'Omar reads the customers database', request: { principal: 'omar', action: 'db:Read', resource: 'db/customers' }, expect: 'deny', why: 'A "db/*" resource wildcard exposes customer data the developer does not need.' },
    { id: 'a9', label: 'Omar drops a table in analytics', request: { principal: 'omar', action: 'db:DropTable', resource: 'db/analytics' }, expect: 'deny', why: 'A "db:*" action wildcard includes destructive actions.' },
    { id: 'a10', label: 'Omar attaches a policy to a user', request: { principal: 'omar', action: 'iam:AttachPolicy', resource: 'iam/users' }, expect: 'deny', why: 'Being able to attach policies is privilege escalation.' },
    { id: 'a11', label: 'Priya reads customers', request: { principal: 'priya', action: 'db:Read', resource: 'db/customers' }, expect: 'allow', why: 'Analysis needs read access.' },
    { id: 'a12', label: 'Priya reads analytics', request: { principal: 'priya', action: 'db:Read', resource: 'db/analytics' }, expect: 'allow', why: 'Analysis needs read access.' },
    { id: 'a13', label: 'Priya updates a customer record', request: { principal: 'priya', action: 'db:Write', resource: 'db/customers' }, expect: 'deny', why: 'Integrity: an analyst reads data, she does not change it.' },
    { id: 'a14', label: 'Chen reads the audit log', request: { principal: 'chen', action: 'logs:Read', resource: 'logs/audit' }, expect: 'allow', why: 'The auditor\'s core task.' },
    { id: 'a15', label: 'Chen deletes audit log entries', request: { principal: 'chen', action: 'logs:Delete', resource: 'logs/audit' }, expect: 'deny', why: 'Nobody who is audited or auditing should be able to erase the trail.' },
    { id: 'a16', label: 'Chen downloads database backups', request: { principal: 'chen', action: 's3:GetObject', resource: 'bucket/backups' }, expect: 'deny', why: 'Backups contain the full customer database.' },
  ],
  hints: [
    'Start with the bare "*" grants. Replace each wildcard with the specific action and the specific resource from the requirements.',
    'The check also counts "excess" permissions: anything a person can do that no requirement asks for. Use one statement per action and resource pair.',
    'Intern: s3:GetObject on bucket/public-site. Developer: s3:GetObject and s3:PutObject on bucket/public-site, db:Read and db:Write on db/analytics. Analyst: db:Read on db/customers and db/analytics. Auditor: logs:Read on logs/audit.',
  ],
  solution: {
    principals: cloudPrincipals,
    roles: [
      { id: 'intern', name: 'Intern', statements: [st('allow', 's3:GetObject', 'bucket/public-site')] },
      { id: 'developer', name: 'Developer', statements: [st('allow', 's3:GetObject', 'bucket/public-site'), st('allow', 's3:PutObject', 'bucket/public-site'), st('allow', 'db:Read', 'db/analytics'), st('allow', 'db:Write', 'db/analytics')] },
      { id: 'analyst', name: 'Analyst', statements: [st('allow', 'db:Read', 'db/customers'), st('allow', 'db:Read', 'db/analytics')] },
      { id: 'auditor', name: 'Auditor', statements: [st('allow', 'logs:Read', 'logs/audit')] },
    ],
  },
};

// ---------------------------------------------------------------------------
// IAM 2: RBAC, separation of duties and offboarding
// ---------------------------------------------------------------------------

const rbacRoles = (auditorExtra: Statement[], includeFinanceAdmin: boolean): IamPolicy['roles'] => [
  { id: 'clerk', name: 'AP Clerk', statements: [st('allow', 'invoice:Create', 'finance/ap'), st('allow', 'invoice:Read', 'finance/ap')] },
  { id: 'approver', name: 'AP Approver', statements: [st('allow', 'invoice:Approve', 'finance/ap'), st('allow', 'invoice:Read', 'finance/ap')] },
  { id: 'treasury', name: 'Treasury', statements: [st('allow', 'payment:Release', 'finance/ap'), st('allow', 'invoice:Read', 'finance/ap')] },
  { id: 'helpdesk', name: 'IT Help Desk', statements: [st('allow', 'user:Provision', 'system/accounts')] },
  { id: 'auditor', name: 'Internal Audit', statements: [st('allow', 'audit:Read', 'system/auditlog'), ...auditorExtra] },
  ...(includeFinanceAdmin ? [{ id: 'finance-admin', name: 'Finance Admin (legacy)', statements: [st('allow', '*', 'finance/*')] }] : []),
];

export const iamRbac: IamLab = {
  scenario: [
    'The accounts-payable system uses role-based access control. A quarterly access review (attestation) turned up several problems.',
    'Ana can both create and approve invoices. Dev moved from finance to the help desk a year ago and kept his old role. Eli\'s contract ended last month. Fay joined internal audit and has no access yet.',
    'Fix the role assignments and, where needed, the roles themselves.',
  ],
  requirements: [
    'Separation of duties: the person who creates an invoice must not be able to approve it, and approvers must not release payments.',
    'Ana creates invoices. Ben approves them. Cara releases payments.',
    'Dev only provisions user accounts now (remove the privilege creep).',
    'Eli has left: he must have no access at all (deprovisioning).',
    'Fay reads the audit log and reads AP invoices. Internal audit never creates, approves or pays.',
    'No role may keep a bare "*" grant.',
  ],
  catalog: {
    actions: ['invoice:Create', 'invoice:Read', 'invoice:Approve', 'payment:Release', 'user:Provision', 'audit:Read'],
    resources: ['finance/ap', 'finance/payroll', 'system/accounts', 'system/auditlog'],
    applies: [
      ['invoice:', 'finance/'],
      ['payment:', 'finance/'],
      ['user:', 'system/accounts'],
      ['audit:', 'system/auditlog'],
    ],
  },
  initial: {
    principals: [
      { id: 'ana', name: 'Ana', title: 'AP clerk', roles: ['clerk', 'approver'] },
      { id: 'ben', name: 'Ben', title: 'AP manager', roles: ['approver'] },
      { id: 'cara', name: 'Cara', title: 'Treasury analyst', roles: ['treasury'] },
      { id: 'dev', name: 'Dev', title: 'IT help desk (ex-finance)', roles: ['helpdesk', 'finance-admin'] },
      { id: 'eli', name: 'Eli', title: 'Contractor (contract ended)', roles: ['clerk'] },
      { id: 'fay', name: 'Fay', title: 'Internal auditor (new)', roles: [] },
    ],
    roles: rbacRoles([], true),
  },
  editAssignments: true,
  tests: [
    { id: 'b1', label: 'Ana creates an invoice', request: { principal: 'ana', action: 'invoice:Create', resource: 'finance/ap' }, expect: 'allow', why: 'Her job.' },
    { id: 'b2', label: 'Ana approves an invoice', request: { principal: 'ana', action: 'invoice:Approve', resource: 'finance/ap' }, expect: 'deny', why: 'Creating and approving the same invoice is the classic separation-of-duties violation that enables fraud.' },
    { id: 'b3', label: 'Ben approves an invoice', request: { principal: 'ben', action: 'invoice:Approve', resource: 'finance/ap' }, expect: 'allow', why: 'His job.' },
    { id: 'b4', label: 'Ben releases a payment', request: { principal: 'ben', action: 'payment:Release', resource: 'finance/ap' }, expect: 'deny', why: 'Approval and payment are separate duties.' },
    { id: 'b5', label: 'Cara releases a payment', request: { principal: 'cara', action: 'payment:Release', resource: 'finance/ap' }, expect: 'allow', why: 'Her job.' },
    { id: 'b6', label: 'Cara approves an invoice', request: { principal: 'cara', action: 'invoice:Approve', resource: 'finance/ap' }, expect: 'deny', why: 'Treasury pays only what someone else approved.' },
    { id: 'b7', label: 'Dev provisions a user account', request: { principal: 'dev', action: 'user:Provision', resource: 'system/accounts' }, expect: 'allow', why: 'His current job.' },
    { id: 'b8', label: 'Dev releases a payroll payment', request: { principal: 'dev', action: 'payment:Release', resource: 'finance/payroll' }, expect: 'deny', why: 'Privilege creep: access from a previous role was never removed.' },
    { id: 'b9', label: 'Dev reads AP invoices', request: { principal: 'dev', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'deny', why: 'No longer needed for his job.' },
    { id: 'b10', label: 'Eli creates an invoice', request: { principal: 'eli', action: 'invoice:Create', resource: 'finance/ap' }, expect: 'deny', why: 'Accounts of leavers must be deprovisioned promptly.' },
    { id: 'b11', label: 'Eli reads AP invoices', request: { principal: 'eli', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'deny', why: 'An orphaned account is an open door.' },
    { id: 'b12', label: 'Fay reads the audit log', request: { principal: 'fay', action: 'audit:Read', resource: 'system/auditlog' }, expect: 'allow', why: 'Core audit task.' },
    { id: 'b13', label: 'Fay reads AP invoices', request: { principal: 'fay', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'allow', why: 'Auditors need read-only evidence.' },
    { id: 'b15', label: 'Ana reads AP invoices', request: { principal: 'ana', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'allow', why: 'Clerks need to see the invoices they enter.' },
    { id: 'b16', label: 'Ben reads AP invoices', request: { principal: 'ben', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'allow', why: 'An approver has to read what he approves.' },
    { id: 'b17', label: 'Cara reads AP invoices', request: { principal: 'cara', action: 'invoice:Read', resource: 'finance/ap' }, expect: 'allow', why: 'Treasury checks the approved invoice before paying.' },
    { id: 'b14', label: 'Fay approves an invoice', request: { principal: 'fay', action: 'invoice:Approve', resource: 'finance/ap' }, expect: 'deny', why: 'Auditors must stay independent of the process they audit.' },
  ],
  hints: [
    'Use the role checkboxes under each person. Ana holds two roles that conflict, Dev holds one he no longer needs, Eli should hold none.',
    'Fay needs the Internal Audit role, and that role needs one more statement so she can read AP invoices.',
    'Ana: AP Clerk only. Dev: IT Help Desk only. Eli: no roles. Fay: Internal Audit. Add allow invoice:Read on finance/ap to Internal Audit. Delete the "*" statement in Finance Admin (legacy).',
  ],
  solution: {
    principals: [
      { id: 'ana', name: 'Ana', title: 'AP clerk', roles: ['clerk'] },
      { id: 'ben', name: 'Ben', title: 'AP manager', roles: ['approver'] },
      { id: 'cara', name: 'Cara', title: 'Treasury analyst', roles: ['treasury'] },
      { id: 'dev', name: 'Dev', title: 'IT help desk (ex-finance)', roles: ['helpdesk'] },
      { id: 'eli', name: 'Eli', title: 'Contractor (contract ended)', roles: [] },
      { id: 'fay', name: 'Fay', title: 'Internal auditor (new)', roles: ['auditor'] },
    ],
    roles: rbacRoles([st('allow', 'invoice:Read', 'finance/ap')], false),
  },
};
