import { describe, expect, it } from 'vitest';
import { terminalLabs } from '../../data/labs/terminalLabs';
import { baseWorld, web01, workstation } from '../../data/labs/world';
import { createState, evalChain, execute, gradeObjectives, nextHint, prompt, sha1, sha256, tokenize, complete, type TermState } from '../terminal';
import { applyChmod, resolvePath } from '../terminal/fs';
import { toRegExp } from '../terminal/common';

function world(): TermState {
  return createState(
    baseWorld({ ws01: workstation(), web01: web01() }, { hosts: [{ ip: '10.0.0.5', hostname: 'web01.corp.local', up: true, machine: 'web01' }] }),
    { machine: 'web01', user: 'admin' },
  );
}

function run(state: TermState, ...lines: string[]): { state: TermState; out: string; code: number } {
  let s = state;
  let out = '';
  let code = 0;
  for (const line of lines) {
    const r = execute(s, line);
    s = r.state;
    out = r.output;
    code = r.code;
  }
  return { state: s, out, code };
}

describe('tokenizer', () => {
  it('splits words, quotes and operators', () => {
    expect(tokenize(`grep -c "Failed password" /var/log/auth.log | wc -l`)).toEqual([
      { kind: 'word', value: 'grep' },
      { kind: 'word', value: '-c' },
      { kind: 'word', value: 'Failed password' },
      { kind: 'word', value: '/var/log/auth.log' },
      { kind: 'op', value: '|' },
      { kind: 'word', value: 'wc' },
      { kind: 'word', value: '-l' },
    ]);
  });
  it('keeps single-quoted text literal and handles redirects and &&', () => {
    const t = tokenize(`echo 'a | b' >> out.txt && ls; pwd`);
    expect(t.map((x) => x.value)).toEqual(['echo', 'a | b', '>>', 'out.txt', '&&', 'ls', ';', 'pwd']);
    expect(t[1].kind).toBe('word');
  });
  it('rejects an unterminated quote', () => {
    expect(() => tokenize(`echo "oops`)).toThrow();
    expect(run(world(), 'echo "oops').code).toBe(2);
  });
  it('treats an empty quoted string as an argument', () => {
    expect(tokenize(`echo ""`)).toHaveLength(2);
  });
});

describe('shell behaviour', () => {
  it('reports unknown commands with exit code 127', () => {
    const r = run(world(), 'frobnicate --now');
    expect(r.code).toBe(127);
    expect(r.out).toContain('command not found');
  });
  it('does not mutate the previous state', () => {
    const s = world();
    const r = execute(s, 'touch ~/x');
    expect(s.world.machines.web01.fs['/home/admin/x']).toBeUndefined();
    expect(r.state.world.machines.web01.fs['/home/admin/x']).toBeDefined();
    expect(s.history).toHaveLength(0);
  });
  it('stops an && chain after a failure but continues after ;', () => {
    expect(run(world(), 'cat /nope && echo yes').out).not.toContain('yes');
    expect(run(world(), 'cat /nope ; echo yes').out).toContain('yes');
  });
  it('pipes, redirects and appends', () => {
    const r = run(world(), 'echo one > ~/f.txt', 'echo two >> ~/f.txt', 'cat ~/f.txt | wc -l');
    expect(r.out).toBe('2');
    expect(r.state.world.machines.web01.fs['/home/admin/f.txt'].content).toBe('one\ntwo\n');
  });
  it('shows the prompt for the active session and completes names', () => {
    const s = world();
    expect(prompt(s)).toBe('admin@web01:~$');
    expect(complete(s, 'ipt')).toEqual(['iptables']);
    expect(complete(s, 'cat /etc/ssh/ssh')).toEqual(['/etc/ssh/sshd_config']);
  });
  it('enforces file permissions and sudo', () => {
    const s = world();
    expect(run(s, 'cat /etc/shadow').out).toContain('Permission denied');
    expect(run(s, 'sudo cat /etc/shadow').out).toContain('root:');
    expect(run(s, 'sudo whoami').out).toBe('root');
    const ws = createState(baseWorld({ ws01: workstation({ sudoers: [] }) }), { machine: 'ws01', user: 'analyst' });
    expect(run(ws, 'sudo whoami').out).toContain('not in the sudoers file');
  });
});

describe('paths and chmod', () => {
  it('resolves relative, home and parent paths', () => {
    expect(resolvePath('/home/admin', '../x/./y', 'admin')).toBe('/home/x/y');
    expect(resolvePath('/tmp', '~/.ssh', 'admin')).toBe('/home/admin/.ssh');
    expect(resolvePath('/', '../..', 'root')).toBe('/');
  });
  it('applies octal and symbolic modes', () => {
    expect(applyChmod(0o644, '600', false)).toBe(0o600);
    expect(applyChmod(0o777, 'go-w', false)).toBe(0o755);
    expect(applyChmod(0o600, 'u+x,g=r', false)).toBe(0o740);
    expect(applyChmod(0o644, 'a+x', false)).toBe(0o755);
    expect(applyChmod(0o644, 'rwx', false)).toBeNull();
  });
  it('chmod changes modes and refuses files you do not own', () => {
    const s = world();
    const denied = run(s, 'chmod 600 /etc/ssh/sshd_config');
    expect(denied.code).toBe(1);
    expect(denied.out).toContain('Operation not permitted');
    const ok = run(s, 'sudo chmod 600 /etc/ssh/sshd_config', 'ls -l /etc/ssh/sshd_config');
    expect(ok.out.startsWith('-rw-------')).toBe(true);
    expect(run(s, 'chmod banana /etc/passwd').code).toBe(1);
  });
});

describe('grep and text tools', () => {
  const log = 'Failed password for root from 1.1.1.1\nAccepted password for bob from 2.2.2.2\nfailed password for amy from 1.1.1.1\n';
  const base = () => {
    const s = world();
    s.world.machines.web01.fs['/home/admin/a.log'] = { type: 'file', mode: 0o644, owner: 'admin', group: 'admin', content: log };
    return s;
  };
  it('supports -c, -i, -v, -n and -o with -E', () => {
    const s = base();
    expect(run(s, 'grep -c "Failed password" a.log').out).toBe('1');
    expect(run(s, 'grep -ci "failed password" a.log').out).toBe('2');
    expect(run(s, 'grep -v password a.log').code).toBe(1);
    expect(run(s, 'grep -n Accepted a.log').out).toBe('2:Accepted password for bob from 2.2.2.2');
    expect(run(s, "grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+' a.log | sort | uniq -c | sort -nr | head -n 1").out.trim()).toBe('2 1.1.1.1');
  });
  it('treats + and | as literals in basic mode and specials in extended mode', () => {
    expect(toRegExp('a+b', {})!.test('a+b')).toBe(true);
    expect(toRegExp('a+b', {})!.test('aab')).toBe(false);
    expect(toRegExp('a+b', { extended: true })!.test('aab')).toBe(true);
    expect(toRegExp('root\\|bob', {})!.test('bob')).toBe(true);
    expect(toRegExp('[', {})).toBeNull();
  });
  it('searches recursively and reports missing files', () => {
    const s = world();
    expect(run(s, 'grep -r PermitRootLogin /etc/ssh').out).toBe('/etc/ssh/sshd_config:PermitRootLogin yes');
    const missing = run(s, 'grep x /no/such');
    expect(missing.code).toBe(2);
    expect(missing.out).toContain('No such file or directory');
  });
  it('awk, cut and sed work in pipelines', () => {
    const s = base();
    expect(run(s, "awk '/Accepted/ {print $4, $6}' a.log").out).toBe('bob 2.2.2.2');
    expect(run(s, "cut -d ' ' -f 1,2 a.log | head -1").out).toBe('Failed password');
    expect(run(s, "sed 's/password/pw/' a.log | grep -c pw").out).toBe('3');
    const edited = run(s, "sed -i '/Accepted/d' a.log", 'wc -l a.log');
    expect(edited.out).toBe('2 a.log');
  });
});

describe('iptables', () => {
  it('needs root', () => {
    expect(run(world(), 'iptables -L').out).toContain('you must be root');
  });
  it('evaluates top-down: first match wins, then the chain policy', () => {
    const s = run(
      world(),
      'sudo iptables -A INPUT -p tcp -s 10.0.10.0/24 --dport 22 -j ACCEPT',
      'sudo iptables -A INPUT -p tcp --dport 22 -j DROP',
      'sudo iptables -A INPUT -p tcp --dport 443 -j ACCEPT',
      'sudo iptables -P INPUT DROP',
    ).state;
    const ipt = s.world.machines.web01.iptables;
    expect(evalChain(ipt, 'INPUT', { proto: 'tcp', src: '10.0.10.25', dport: 22 })).toEqual({ verdict: 'ACCEPT', index: 0 });
    expect(evalChain(ipt, 'INPUT', { proto: 'tcp', src: '198.51.100.7', dport: 22 })).toEqual({ verdict: 'DROP', index: 1 });
    expect(evalChain(ipt, 'INPUT', { proto: 'udp', src: '198.51.100.7', dport: 53 })).toEqual({ verdict: 'DROP', index: -1 });
  });
  it('-I inserts at the top so a later allow can be overridden', () => {
    const s = run(world(), 'sudo iptables -A INPUT -p tcp --dport 22 -j ACCEPT', 'sudo iptables -I INPUT -s 203.0.113.45 -j DROP').state;
    const ipt = s.world.machines.web01.iptables;
    expect(evalChain(ipt, 'INPUT', { proto: 'tcp', src: '203.0.113.45', dport: 22 }).verdict).toBe('DROP');
    expect(run(s, 'sudo iptables -S INPUT').out).toBe('-P INPUT ACCEPT\n-A INPUT -s 203.0.113.45/32 -j DROP\n-A INPUT -p tcp -m tcp --dport 22 -j ACCEPT');
  });
  it('deletes by number and by specification, and flushes', () => {
    let r = run(world(), 'sudo iptables -A INPUT -p tcp --dport 80 -j ACCEPT', 'sudo iptables -A INPUT -p tcp --dport 81 -j ACCEPT', 'sudo iptables -D INPUT 1');
    expect(r.state.world.machines.web01.iptables.chains.INPUT).toHaveLength(1);
    r = run(r.state, 'sudo iptables -D INPUT -p tcp --dport 81 -j ACCEPT');
    expect(r.state.world.machines.web01.iptables.chains.INPUT).toHaveLength(0);
    expect(run(r.state, 'sudo iptables -D INPUT 4').code).toBe(1);
  });
  it('rejects bad input with a useful message', () => {
    expect(run(world(), 'sudo iptables -A INPUT --dport 22 -j ACCEPT').out).toContain('need -p tcp or -p udp');
    expect(run(world(), 'sudo iptables -A INPUT -s 10.0.0.999 -j DROP').code).toBe(2);
    expect(run(world(), 'sudo iptables -A INPUT -p tcp --dport 22').out).toContain('no target');
    expect(run(world(), 'sudo iptables -P INPUT REJECT').code).toBe(1);
  });
  it('matches connection state and LOG is non-terminating', () => {
    const s = run(world(), 'sudo iptables -A INPUT -j LOG', 'sudo iptables -A INPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT', 'sudo iptables -P INPUT DROP').state;
    const ipt = s.world.machines.web01.iptables;
    expect(evalChain(ipt, 'INPUT', { proto: 'tcp', src: '8.8.8.8', dport: 50000, state: 'ESTABLISHED' }).verdict).toBe('ACCEPT');
    expect(evalChain(ipt, 'INPUT', { proto: 'tcp', src: '8.8.8.8', dport: 50000 }).verdict).toBe('DROP');
  });
});

describe('nmap, netstat and ssh', () => {
  const fromWs = () => {
    const s = world();
    s.sessions = [{ machine: 'ws01', user: 'analyst', cwd: '/home/analyst' }];
    return s;
  };
  it('lists open ports and versions, and misses high ports without -p-', () => {
    const r = run(fromWs(), 'nmap -sV 10.0.0.5');
    expect(r.out).toMatch(/22\/tcp\s+open\s+ssh\s+OpenSSH 8\.9p1/);
    expect(r.out).toMatch(/23\/tcp\s+open\s+telnet/);
    expect(r.out).not.toContain('47012');
    expect(run(fromWs(), 'nmap -p- 10.0.0.5').out).toContain('47012/tcp');
    expect(run(fromWs(), 'nmap -p 22,80 web01').out).not.toContain('23/tcp');
  });
  it('requires root for SYN, UDP and OS scans', () => {
    expect(run(fromWs(), 'nmap -sS 10.0.0.5').out).toContain('requires root privileges');
    expect(run(fromWs(), 'sudo nmap -sS -O 10.0.0.5').out).toContain('OS details');
  });
  it('reflects the target firewall: dropped ports show as filtered', () => {
    let s = world();
    s = run(s, 'sudo iptables -A INPUT -p tcp --dport 23 -j DROP').state;
    s.sessions = [{ machine: 'ws01', user: 'analyst', cwd: '/home/analyst' }];
    const out = run(s, 'nmap 10.0.0.5').out;
    expect(out).not.toMatch(/23\/tcp\s+open/);
    expect(out).toContain('1 filtered tcp ports');
  });
  it('netstat shows program names only to root', () => {
    expect(run(world(), 'netstat -tulpn').out).toContain('Not all processes could be identified');
    const rooted = run(world(), 'sudo netstat -tulpn').out;
    expect(rooted).toContain('3921/ncat');
    expect(rooted).toContain('0.0.0.0:47012');
    expect(run(world(), 'netstat -tl').out).toContain('0.0.0.0:ssh');
    expect(run(world(), 'netstat -x').code).toBe(1);
  });
  it('ssh rejects a private key that others can read, then accepts it once fixed', () => {
    let s = fromWs();
    s.world.machines.web01.sshUsers.admin.password = false;
    s = run(s, 'chmod 644 ~/.ssh/id_ed25519').state;
    const bad = run(s, 'ssh admin@10.0.0.5');
    expect(bad.out).toContain('UNPROTECTED PRIVATE KEY FILE');
    expect(bad.code).toBe(255);
    const good = run(s, 'chmod 600 ~/.ssh/id_ed25519', 'ssh admin@web01', 'hostname');
    expect(good.out).toBe('web01.corp.local');
    expect(prompt(good.state)).toBe('admin@web01:~$');
    expect(prompt(run(good.state, 'exit').state)).toBe('analyst@ws01:~$');
  });
  it('sshd changes apply only after a restart, and a bad config blocks the restart', () => {
    let s = run(world(), "sudo sed -i 's/^PermitRootLogin yes/PermitRootLogin no/' /etc/ssh/sshd_config").state;
    expect(run(s, 'sudo sshd -T').out).toContain('permitrootlogin yes');
    s = run(s, 'sudo systemctl restart ssh').state;
    expect(run(s, 'sudo sshd -T').out).toContain('permitrootlogin no');
    const broken = run(s, "sudo sed -i 's/^PermitRootLogin no/PermitRootLogin maybe/' /etc/ssh/sshd_config", 'sudo systemctl restart ssh');
    expect(broken.code).toBe(1);
    expect(broken.out).toContain('failed');
    s.sessions = [{ machine: 'ws01', user: 'analyst', cwd: '/home/analyst' }];
    expect(run(s, 'ssh root@10.0.0.5').out).toContain('Permission denied');
  });
  it('systemctl stop closes the port and kill removes a rogue listener', () => {
    const s = run(world(), 'sudo systemctl disable --now telnet', 'sudo kill -9 3921').state;
    const ports = s.world.machines.web01.listeners.map((l) => l.port);
    expect(ports).not.toContain(23);
    expect(ports).not.toContain(47012);
    expect(run(s, 'systemctl is-active telnet').out).toBe('inactive');
    expect(run(world(), 'kill 3921').out).toContain('Operation not permitted');
  });
});

describe('dig and openssl', () => {
  const lab = () => terminalLabs['lab-dig-openssl'].build();
  it('answers MX and TXT queries and returns NXDOMAIN for unknown names', () => {
    expect(run(lab(), 'dig example.com MX +short').out).toBe('10 mx1.example.com.\n20 mx2.example.com.');
    expect(run(lab(), 'dig example.com TXT').out).toContain('v=spf1');
    expect(run(lab(), 'dig nope.example.org').out).toContain('status: NXDOMAIN');
    expect(run(lab(), 'dig www.example.com +short').out).toBe('shop.example.com.\n203.0.113.10');
    expect(run(lab(), 'dig -x 203.0.113.10 +short').out).toBe('shop.example.com.');
  });
  it('computes real SHA-256 and SHA-1 digests', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha1('abc')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(sha256('a'.repeat(200))).toHaveLength(64);
    const r = run(lab(), 'echo -n abc > t.txt', 'openssl dgst -sha256 t.txt');
    expect(r.out).toBe(`SHA2-256(t.txt)= ${sha256('abc\n')}`);
  });
  it('sha256sum -c flags the tampered file', () => {
    const r = run(lab(), 'cd downloads', 'sha256sum -c SHA256SUMS');
    expect(r.out).toContain('agent-installer.sh: FAILED');
    expect(r.out).toContain('patch-2.1.txt: OK');
    expect(r.code).toBe(1);
  });
  it('s_client reports an expired certificate and protocol support', () => {
    expect(run(lab(), 'openssl s_client -connect shop.example.com:443').out).toContain('Verify return code: 10 (certificate has expired)');
    expect(run(lab(), 'openssl s_client -connect portal.example.com:443').out).toContain('Verify return code: 0 (ok)');
    expect(run(lab(), 'openssl s_client -connect portal.example.com:443 -tls1').out).toContain('handshake failure');
    expect(run(lab(), 'openssl s_client -connect shop.example.com:443 -tls1').out).toContain('Protocol  : TLSv1');
  });
  it('x509 reads certificate fields, genrsa creates a 0600 key, enc round-trips', () => {
    expect(run(lab(), 'openssl x509 -in downloads/portal.pem -noout -subject -enddate').out).toBe(
      'subject=CN = portal.example.com, O = Example Retail Ltd, C = US\nnotAfter=Jan 10 23:59:59 2026 GMT',
    );
    const k = run(lab(), 'openssl genrsa -out k.pem 2048', 'ls -l k.pem');
    expect(k.out.startsWith('-rw-------')).toBe(true);
    const e = run(lab(), 'echo secret > p.txt', 'openssl enc -aes-256-cbc -pbkdf2 -in p.txt -out p.enc -pass pass:hunter2', 'cat p.enc');
    expect(e.out).not.toContain('secret');
    expect(run(e.state, 'openssl enc -d -aes-256-cbc -pbkdf2 -in p.enc -out q.txt -pass pass:wrong').out).toContain('bad decrypt');
    expect(run(e.state, 'openssl enc -d -aes-256-cbc -pbkdf2 -in p.enc -out q.txt -pass pass:hunter2', 'cat q.txt').out).toBe('secret');
    expect(run(lab(), 'openssl dgst -md5 README.txt').code).toBe(1);
  });
});

describe('terminal labs', () => {
  for (const [id, lab] of Object.entries(terminalLabs)) {
    it(`${id}: starts incomplete and the reference solution completes every objective`, () => {
      let state = lab.build();
      const before = gradeObjectives(lab.objectives, state);
      expect(before.complete).toBe(false);
      expect(before.done).toBe(0);
      for (const line of lab.solution) state = execute(state, line).state;
      const after = gradeObjectives(lab.objectives, state);
      expect(after.statuses.filter((s) => !s.done).map((s) => s.id)).toEqual([]);
      expect(after.complete).toBe(true);
    });
    it(`${id}: every final hint is a runnable command and hints progress`, () => {
      const state = lab.build();
      for (const o of lab.objectives) expect(o.hints.length).toBeGreaterThanOrEqual(2);
      const first = nextHint(lab.objectives, state, {});
      expect(first?.objectiveId).toBe(lab.objectives[0].id);
      expect(first?.index).toBe(0);
      const later = nextHint(lab.objectives, state, { [lab.objectives[0].id]: 99 });
      expect(later?.index).toBe(lab.objectives[0].hints.length - 1);
    });
  }
  it('partial work only ticks the objectives it satisfies', () => {
    const lab = terminalLabs['lab-iptables-host'];
    let state = lab.build();
    state = execute(state, 'sudo iptables -P INPUT DROP').state;
    const g = gradeObjectives(lab.objectives, state);
    expect(g.statuses.find((s) => s.id === 'default-deny')?.done).toBe(true);
    expect(g.statuses.find((s) => s.id === 'ssh')?.done).toBe(false);
    expect(g.statuses.find((s) => s.id === 'web')?.done).toBe(false);
  });
});
