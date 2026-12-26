// Shared building blocks for the terminal lab scenarios: the analyst workstation and the web01 server.
import { buildMachine, emptyIptables, type Listener, type Machine, type MachineSpec, type World } from '../../engines/terminal';

export const NOW = '2025-03-14T09:30:00Z';
export const ADMIN_KEY = 'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZWQyNTUxOQ';

export function privateKeyFile(keyId: string): string {
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${keyId}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

export const SSHD_WEAK = `# /etc/ssh/sshd_config
Port 22
PermitRootLogin yes
#PasswordAuthentication yes
PubkeyAuthentication yes
X11Forwarding yes
MaxAuthTries 6
`;

const SHADOW = `root:$6$kq1x$9c2f0e7a1b:19790:0:99999:7:::
admin:$6$Zp8w$4d1a77c0e2:19790:0:99999:7:::
backup:$6$Lm3r$a81b22f9d4:19790:0:99999:7:::
www-data:*:19790:0:99999:7:::
`;

export function workstation(extra: Partial<MachineSpec> = {}): Machine {
  return buildMachine({
    hostname: 'ws01.corp.local',
    ip: '10.0.10.25',
    os: 'Ubuntu 24.04 LTS',
    sudoers: ['analyst'],
    ...extra,
    files: {
      '/home/analyst': { dir: true, owner: 'analyst', mode: 0o750 },
      '/home/analyst/.ssh': { dir: true, owner: 'analyst', mode: 0o700 },
      '/home/analyst/.ssh/id_ed25519': { owner: 'analyst', mode: 0o600, content: privateKeyFile(ADMIN_KEY) },
      '/home/analyst/README.txt': { owner: 'analyst', content: 'Authorised lab network only: 10.0.0.0/24 (servers) and 10.0.10.0/24 (management).\n' },
      ...(extra.files ?? {}),
    },
  });
}

const l = (proto: 'tcp' | 'udp', addr: string, port: number, pid: number, program: string, service: string, version?: string): Listener => ({ proto, addr, port, pid, program, service, version });

export interface Web01Options {
  telnet?: boolean;
  rogue?: boolean;
  files?: MachineSpec['files'];
  sshdConfig?: string;
}

export function web01(opts: Web01Options = {}): Machine {
  const telnet = opts.telnet ?? true;
  const rogue = opts.rogue ?? true;
  return buildMachine({
    hostname: 'web01.corp.local',
    ip: '10.0.0.5',
    os: 'Ubuntu 22.04.4 LTS',
    sudoers: ['admin'],
    iptables: emptyIptables(),
    sshUsers: {
      admin: { keys: [ADMIN_KEY], password: true },
      root: { keys: [], password: true },
      backup: { keys: [], password: true },
    },
    units: {
      ssh: { description: 'OpenBSD Secure Shell server', active: true, enabled: true, listeners: [l('tcp', '0.0.0.0', 22, 812, 'sshd', 'ssh', 'OpenSSH 8.9p1 Ubuntu 3ubuntu0.6 (Ubuntu Linux; protocol 2.0)')] },
      nginx: {
        description: 'A high performance web server and a reverse proxy server',
        active: true,
        enabled: true,
        listeners: [l('tcp', '0.0.0.0', 80, 1044, 'nginx', 'http', 'nginx 1.18.0 (Ubuntu)'), l('tcp', '0.0.0.0', 443, 1044, 'nginx', 'https', 'nginx 1.18.0 (Ubuntu)')],
      },
      mysql: { description: 'MySQL Community Server', active: true, enabled: true, listeners: [l('tcp', '0.0.0.0', 3306, 1290, 'mysqld', 'mysql', 'MySQL 5.7.42-0ubuntu0.18.04.1')], processes: [{ pid: 1290, user: 'mysql', cmd: '/usr/sbin/mysqld' }] },
      telnet: { description: 'Telnet remote login server (cleartext)', active: telnet, enabled: telnet, listeners: [l('tcp', '0.0.0.0', 23, 977, 'in.telnetd', 'telnet', 'Linux telnetd')] },
    },
    listeners: rogue ? [l('tcp', '0.0.0.0', 47012, 3921, 'ncat', 'unknown', 'Ncat bind shell (unauthenticated)')] : [],
    processes: [
      { pid: 1, user: 'root', cmd: '/sbin/init' },
      ...(rogue ? [{ pid: 3921, user: 'www-data', cmd: 'ncat -lvkp 47012 -e /bin/bash' }] : []),
    ],
    connections: rogue ? [{ proto: 'tcp', local: '10.0.0.5:47012', remote: '203.0.113.45:51844', state: 'ESTABLISHED', pid: 3921, program: 'ncat' }] : [],
    files: {
      '/etc/ssh/sshd_config': { content: opts.sshdConfig ?? SSHD_WEAK, mode: 0o644 },
      '/etc/shadow': { content: SHADOW, mode: 0o640, group: 'shadow' },
      '/etc/passwd': { content: 'root:x:0:0:root:/root:/bin/bash\nadmin:x:1000:1000::/home/admin:/bin/bash\nbackup:x:1001:1001::/home/backup:/bin/bash\nwww-data:x:33:33::/var/www:/usr/sbin/nologin\n' },
      '/home/admin': { dir: true, owner: 'admin', mode: 0o750 },
      '/var/www/html/index.html': { owner: 'www-data', content: '<h1>web01</h1>\n' },
      ...(opts.files ?? {}),
    },
  });
}

export function baseWorld(machines: Record<string, Machine>, extra: Partial<World> = {}): World {
  return {
    now: NOW,
    resolver: '10.0.0.1',
    machines,
    hosts: [],
    dns: [],
    ...extra,
  };
}
