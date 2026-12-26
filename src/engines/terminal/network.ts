// Network commands: nmap, dig, netstat / ss, ssh, ping.
import { ipToInt, intToIp, isValidIp, parseCidr, parsePorts, type PortRange } from '../net';
import { abs, effectiveSshd, fail, hostByIp, machineOf, ok, pad, resolveName, SERVICE_NAMES } from './common';
import { homeOf } from './fs';
import { evalChain } from './iptables';
import type { Command, Ctx, Machine, NetHost, StaticPort } from './types';

// ---------- nmap ----------

const EXTRA_TOP = [1433, 1521, 1723, 2049, 2121, 3000, 3306, 3389, 5000, 5432, 5900, 5985, 6379, 8000, 8008, 8080, 8443, 8888, 9000, 9200, 10000, 27017];
const TOP_100 = [7, 9, 13, 21, 22, 23, 25, 26, 37, 53, 79, 80, 81, 88, 106, 110, 111, 113, 119, 135, 139, 143, 144, 179, 199, 389, 427, 443, 444, 445, 465, 513, 514, 515, 543, 544, 548, 554, 587, 631, 646, 873, 990, 993, 995, 1025, 1026, 1027, 1028, 1029, 1110, 1433, 1720, 1723, 1755, 1900, 2000, 2001, 2049, 2121, 2717, 3000, 3128, 3306, 3389, 3986, 4899, 5000, 5009, 5051, 5060, 5101, 5190, 5357, 5432, 5631, 5666, 5800, 5900, 6000, 6001, 6646, 7070, 8000, 8008, 8009, 8080, 8081, 8443, 8888, 9100, 9999, 10000, 32768, 49152, 49153, 49154, 49155, 49156, 49157];

function defaultPorts(): PortRange[] {
  return [{ from: 1, to: 1024 }, ...EXTRA_TOP.map((p) => ({ from: p, to: p }))];
}

function countPorts(ranges: PortRange[]): number {
  return ranges.reduce((s, r) => s + (r.to - r.from + 1), 0);
}

function inRanges(port: number, ranges: PortRange[]): boolean {
  return ranges.some((r) => port >= r.from && port <= r.to);
}

function expandTargets(ctx: Ctx, spec: string): { ips: string[]; error?: string } {
  const world = ctx.state.world;
  if (spec === 'localhost' || spec === '127.0.0.1') return { ips: ['127.0.0.1'] };
  if (spec.includes('/')) {
    const c = parseCidr(spec);
    if (!c) return { ips: [], error: `Failed to resolve "${spec}".` };
    if (c.size > 65536) return { ips: [], error: `Target range ${spec} is too large for this lab (use /16 or smaller).` };
    return { ips: world.hosts.map((h) => h.ip).filter((ip) => (ipToInt(ip) ?? -1) >= c.base && (ipToInt(ip) ?? -1) < c.base + c.size) };
  }
  const range = /^(\d+\.\d+\.\d+)\.(\d+)-(\d+)$/.exec(spec);
  if (range) {
    const ips: string[] = [];
    for (let i = Number(range[2]); i <= Math.min(255, Number(range[3])); i++) {
      const ip = `${range[1]}.${i}`;
      if (hostByIp(world, ip)) ips.push(ip);
    }
    return { ips };
  }
  const ip = resolveName(world, spec);
  if (!ip) return { ips: [], error: `Failed to resolve "${spec}".` };
  return { ips: [ip] };
}

interface PortLine {
  port: number;
  proto: 'tcp' | 'udp';
  state: 'open' | 'closed' | 'filtered';
  service: string;
  version?: string;
  scripts?: string[];
}

/** Ports of one host as the scanner would see them, plus counts of ports that are not listed. */
export function scanHost(
  ctx: Ctx,
  host: NetHost | null,
  proto: 'tcp' | 'udp',
  ranges: PortRange[],
): { lines: PortLine[]; closed: number; filtered: number } {
  const total = countPorts(ranges);
  const lines: PortLine[] = [];
  const local = host === null;
  const machine: Machine | undefined = local ? ctx.machine : machineOf(ctx.state.world, host);
  if (machine) {
    let filtered = 0;
    const selfScan = local || machine === ctx.machine;
    const listeners = machine.listeners.filter((l) => l.proto === proto && (selfScan || l.addr !== '127.0.0.1') && inRanges(l.port, ranges));
    const verdictFor = (port: number) =>
      selfScan ? 'ACCEPT' : evalChain(machine.iptables, 'INPUT', { proto, src: ctx.machine.ip, dst: machine.ip, dport: port, state: 'NEW' }).verdict;
    // Only walk every port when a firewall could be dropping some of them.
    const firewalled = !selfScan && (machine.iptables.policy.INPUT === 'DROP' || machine.iptables.chains.INPUT.some((r) => r.target === 'DROP'));
    if (firewalled) {
      for (const r of ranges) for (let p = r.from; p <= r.to; p++) if (verdictFor(p) === 'DROP') filtered++;
    }
    const seen = new Set<number>();
    for (const l of listeners) {
      if (seen.has(l.port)) continue;
      seen.add(l.port);
      const v = verdictFor(l.port);
      if (v === 'ACCEPT') lines.push({ port: l.port, proto, state: 'open', service: l.service, version: l.version });
    }
    lines.sort((a, b) => a.port - b.port);
    return { lines, closed: total - lines.length - filtered, filtered };
  }
  const ports: StaticPort[] = (host?.ports ?? []).filter((p) => p.proto === proto && inRanges(p.port, ranges));
  for (const p of ports) if (p.state !== 'closed') lines.push({ ...p });
  lines.sort((a, b) => a.port - b.port);
  return { lines, closed: total - lines.length, filtered: 0 };
}

const NMAP_USAGE = `Nmap 7.94 ( https://nmap.org )
Usage: nmap [Scan Type(s)] [Options] {target specification}
TARGETS: hostnames, IP addresses, CIDR networks (10.0.0.0/24) or ranges (10.0.0.1-20)
  -sn            Ping scan only: list hosts that are up, no port scan
  -sS            TCP SYN (stealth) scan, needs root
  -sT            TCP connect scan (default without root)
  -sU            UDP scan, needs root
  -sV            Probe open ports for service and version
  -sC            Run default scripts      --script <name>  Run a named script
  -O             OS detection, needs root
  -A             Aggressive: -sV, -sC and (with root) -O
  -p <ranges>    Ports to scan: -p 22,80,443  -p 1-1024  -p- (all 65535)
  -F             Fast: top 100 ports      --top-ports <n>
  -Pn            Skip host discovery      -T<0-5>  Timing template
  --open         Show only open ports     -oN <file>  Save normal output`;

const nmap: Command = (ctx) => {
  const o = { sn: false, sS: false, sT: false, sU: false, sV: false, sC: false, O: false, A: false, Pn: false, open: false };
  let ranges: PortRange[] | null = null;
  let outFile: string | null = null;
  const targets: string[] = [];
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-h' || a === '--help') return ok(NMAP_USAGE);
    if (a === '-V' || a === '--version') return ok('Nmap version 7.94 ( https://nmap.org )');
    if (a === '-p-') ranges = [{ from: 1, to: 65535 }];
    else if (a === '-p' || (a.startsWith('-p') && /^-p[\d,\-]+$/.test(a))) {
      const spec = a === '-p' ? (ctx.args[++i] ?? '') : a.slice(2);
      ranges = spec === '-' ? [{ from: 1, to: 65535 }] : parsePorts(spec);
      if (!ranges || spec === 'any') return fail(`Error #487: Your port specifications are illegal.  Example of proper form: "-100,200-1024,T:3000-4000,U:60000-"\nQUITTING!`);
    } else if (a === '-F') ranges = TOP_100.map((p) => ({ from: p, to: p }));
    else if (a === '--top-ports') {
      const n = Number(ctx.args[++i]);
      if (!Number.isInteger(n) || n < 1) return fail('--top-ports should be an integer 1 or greater\nQUITTING!');
      ranges = n <= 100 ? TOP_100.slice(0, n).map((p) => ({ from: p, to: p })) : defaultPorts();
    } else if (a === '--open') o.open = true;
    else if (a === '--script') {
      i++;
      o.sC = true;
    } else if (a.startsWith('--script=')) o.sC = true;
    else if (a === '-oN' || a === '-oA' || a === '-oG' || a === '-oX') outFile = ctx.args[++i] ?? null;
    else if (/^-T[0-5]$/.test(a) || a === '-v' || a === '-vv' || a === '-n' || a === '--reason') continue;
    else if (/^-s[nSTUVC]+$/.test(a)) {
      for (const ch of a.slice(2)) {
        if (ch === 'n') o.sn = true;
        if (ch === 'S') o.sS = true;
        if (ch === 'T') o.sT = true;
        if (ch === 'U') o.sU = true;
        if (ch === 'V') o.sV = true;
        if (ch === 'C') o.sC = true;
      }
    } else if (a === '-O') o.O = true;
    else if (a === '-A') o.A = true;
    else if (a === '-Pn') o.Pn = true;
    else if (a.startsWith('-')) return fail(`nmap: unrecognized option '${a}'\nSee the output of nmap -h for a summary of options.`, 255);
    else targets.push(a);
  }
  if (targets.length === 0) return fail('WARNING: No targets were specified, so 0 hosts scanned.\nNmap done: 0 IP addresses (0 hosts up) scanned in 0.04 seconds');
  if ((o.sS || o.sU || o.O) && !ctx.root) {
    return fail('You requested a scan type which requires root privileges.\nQUITTING!');
  }
  if (o.A) {
    o.sV = true;
    o.sC = true;
    if (ctx.root) o.O = true;
  }
  const ips: string[] = [];
  for (const t of targets) {
    const r = expandTargets(ctx, t);
    if (r.error) return fail(`${r.error}\nWARNING: No targets were specified, so 0 hosts scanned.`);
    ips.push(...r.ips);
  }
  const world = ctx.state.world;
  const out: string[] = [`Starting Nmap 7.94 ( https://nmap.org ) at ${world.now.slice(0, 16).replace('T', ' ')} UTC`];
  const proto: 'tcp' | 'udp' = o.sU ? 'udp' : 'tcp';
  const scanRanges = ranges ?? defaultPorts();
  let up = 0;
  let scanned = 0;
  const singleTargets = targets.filter((t) => !t.includes('/') && !/-\d+$/.test(t)).length;
  for (const ip of [...new Set(ips)]) {
    scanned++;
    const local = ip === '127.0.0.1' || ip === ctx.machine.ip;
    const host = local ? null : (hostByIp(world, ip) ?? null);
    const isUp = local || (!!host && host.up);
    if (!isUp) continue;
    up++;
    const name = local ? (ip === '127.0.0.1' ? 'localhost' : ctx.machine.hostname) : host?.hostname;
    out.push(`Nmap scan report for ${name ? `${name} (${ip})` : ip}`, 'Host is up (0.00042s latency).');
    if (o.sn) {
      ctx.state.events.push(`sweep:${ctx.session.machine}:${ip}`);
      continue;
    }
    const res = scanHost(ctx, host, proto, scanRanges);
    // Recorded so lab objectives can tell what a scan actually revealed.
    ctx.state.events.push(`nmap:${ctx.session.machine}:${ip}:${proto}:${o.sV ? 'sV' : 'plain'}:${res.lines.filter((l) => l.state === 'open').map((l) => l.port).join(',')}`);
    const hidden: string[] = [];
    if (res.closed > 0 && !(o.open && res.lines.length === 0)) hidden.push(`${res.closed} closed ${proto} ports (${proto === 'tcp' ? 'reset' : 'port-unreach'})`);
    if (res.filtered > 0) hidden.push(`${res.filtered} filtered ${proto} ports (no-response)`);
    if (hidden.length) out.push(`Not shown: ${hidden.join(', ')}`);
    if (res.lines.length === 0) {
      out.push(`All ${countPorts(scanRanges)} scanned ports on ${name ?? ip} are in ignored states.`);
    } else {
      out.push(`PORT      STATE    SERVICE${o.sV ? '       VERSION' : ''}`);
      for (const l of res.lines) {
        if (o.open && l.state !== 'open') continue;
        out.push(`${pad(`${l.port}/${l.proto}`, 10)}${pad(l.state, 9)}${o.sV ? pad(l.service, 14) + (l.version ?? '') : l.service}`.trimEnd());
        if (o.sC && l.scripts) for (const s of l.scripts) out.push(`| ${s}`);
      }
    }
    const os = local ? ctx.machine.os : (machineOf(world, host ?? undefined)?.os ?? host?.os);
    if (o.O && os) out.push(`OS details: ${os}`);
    out.push('');
  }
  if (up === 0 && singleTargets > 0 && !o.sn) out.push('Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn');
  if (o.sV) out.push('Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .');
  const total = Math.max(scanned, targets.some((t) => t.includes('/')) ? (parseCidr(targets.find((t) => t.includes('/'))!)?.size ?? scanned) : scanned);
  out.push(`Nmap done: ${total} IP address${total === 1 ? '' : 'es'} (${up} host${up === 1 ? '' : 's'} up) scanned in ${(1.2 + up * 2.31 + (o.sV ? 6.4 : 0)).toFixed(2)} seconds`);
  const text = out.join('\n');
  if (outFile) {
    const full = abs(ctx, outFile);
    const owner = ctx.root ? 'root' : ctx.user;
    ctx.machine.fs[full] = { type: 'file', mode: 0o644, owner, group: owner, content: text + '\n' };
  }
  return ok(text);
};

// ---------- dig ----------

const dig: Command = (ctx) => {
  const world = ctx.state.world;
  let server = world.resolver;
  let name: string | null = null;
  let type = 'A';
  let short = false;
  let answerOnly = false;
  const types = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'PTR', 'SOA', 'ANY'];
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-h') return ok('Usage: dig [@server] name [type] [+short] [+noall +answer]\n       dig -x address\nTypes: A AAAA MX TXT NS CNAME PTR SOA ANY');
    if (a.startsWith('@')) server = a.slice(1);
    else if (a === '+short') short = true;
    else if (a === '+answer') answerOnly = true;
    else if (a.startsWith('+')) continue;
    else if (a === '-x') {
      const ip = ctx.args[++i] ?? '';
      if (!isValidIp(ip)) return fail(`dig: '${ip}' is not a legal IPv4 address`);
      name = ip.split('.').reverse().join('.') + '.in-addr.arpa';
      type = 'PTR';
    } else if (a === '-t') type = (ctx.args[++i] ?? 'A').toUpperCase();
    else if (types.includes(a.toUpperCase()) && name !== null) type = a.toUpperCase();
    else if (types.includes(a.toUpperCase()) && ctx.args.length > i + 1 && name === null && !ctx.args[i + 1].startsWith('+')) type = a.toUpperCase();
    else name = a.toLowerCase().replace(/\.$/, '');
  }
  if (name === null) return fail('dig: no name given. Usage: dig [@server] name [type] [+short]');
  const all = world.dns.filter((r) => r.name === name);
  let answers = type === 'ANY' ? all : all.filter((r) => r.type === type);
  // A lookup that lands on a CNAME returns the CNAME and the target's records.
  if (answers.length === 0 && type !== 'CNAME') {
    const cname = all.find((r) => r.type === 'CNAME');
    if (cname) answers = [cname, ...world.dns.filter((r) => r.name === cname.value && r.type === type)];
  }
  const fmt = (v: string, t: string) => (t === 'TXT' ? `"${v}"` : ['MX', 'NS', 'CNAME', 'PTR'].includes(t) ? `${v}.` : v);
  if (short) return ok(answers.map((r) => fmt(r.value, r.type)).join('\n'));
  const answerLines = answers.map((r) => `${pad(r.name + '.', 28)}${pad(String(r.ttl), 8)}IN      ${pad(r.type, 8)}${fmt(r.value, r.type)}`);
  if (answerOnly) return ok(answerLines.join('\n'));
  const status = all.length > 0 ? 'NOERROR' : 'NXDOMAIN';
  const id = (name.length * 7919 + type.length * 104729) % 65536;
  const out = [
    '',
    `; <<>> DiG 9.18.24 <<>> ${ctx.args.join(' ')}`,
    ';; global options: +cmd',
    ';; Got answer:',
    `;; ->>HEADER<<- opcode: QUERY, status: ${status}, id: ${id}`,
    `;; flags: qr rd ra; QUERY: 1, ANSWER: ${answers.length}, AUTHORITY: 0, ADDITIONAL: 1`,
    '',
    ';; QUESTION SECTION:',
    `;${pad(name + '.', 27)}        IN      ${type}`,
    '',
  ];
  if (answers.length) out.push(';; ANSWER SECTION:', ...answerLines, '');
  out.push(';; Query time: 12 msec', `;; SERVER: ${server}#53(${server}) (UDP)`, `;; WHEN: ${world.now.replace('T', ' ').slice(0, 19)} UTC`, `;; MSG SIZE  rcvd: ${56 + answers.reduce((s, r) => s + r.value.length + 16, 0)}`);
  return ok(out.join('\n'));
};

// ---------- netstat / ss ----------

const netstat: Command = (ctx) => {
  const letters = ctx.args.filter((a) => /^-[a-z]+$/i.test(a)).join('').replace(/-/g, '');
  const bad = [...letters].find((ch) => !'tulnpa'.includes(ch));
  if (bad || ctx.args.some((a) => !a.startsWith('-'))) {
    return fail(`netstat: invalid option${bad ? ` -- '${bad}'` : ''}\nUsage: netstat [-t] [-u] [-l] [-n] [-p] [-a]\n  -t TCP  -u UDP  -l listening sockets  -a all sockets  -n numeric  -p PID/program (root to see every owner)`);
  }
  const has = (c: string) => letters.includes(c);
  const tcp = has('t') || !has('u');
  const udp = has('u') || !has('t');
  const showListen = has('l') || has('a');
  const showConn = !has('l');
  const port = (p: number) => (has('n') ? String(p) : (SERVICE_NAMES[p] ?? String(p)));
  const owner = (pid: number, program: string) => {
    const proc = ctx.machine.processes.find((x) => x.pid === pid);
    return ctx.root || proc?.user === ctx.user ? `${pid}/${program}` : '-';
  };
  const rows: string[] = [];
  if (showConn) {
    for (const c of ctx.machine.connections) {
      if ((c.proto === 'tcp' && !tcp) || (c.proto === 'udp' && !udp)) continue;
      rows.push(`${pad(c.proto, 6)}     0      0 ${pad(c.local, 24)}${pad(c.remote, 24)}${pad(c.state, 12)}${has('p') ? owner(c.pid, c.program) : ''}`.trimEnd());
    }
  }
  if (showListen) {
    for (const l of [...ctx.machine.listeners].sort((a, b) => a.proto.localeCompare(b.proto) || a.port - b.port)) {
      if ((l.proto === 'tcp' && !tcp) || (l.proto === 'udp' && !udp)) continue;
      rows.push(
        `${pad(l.proto, 6)}     0      0 ${pad(`${l.addr}:${port(l.port)}`, 24)}${pad('0.0.0.0:*', 24)}${pad(l.proto === 'tcp' ? 'LISTEN' : '', 12)}${has('p') ? owner(l.pid, l.program) : ''}`.trimEnd(),
      );
    }
  }
  const head = [
    `Active Internet connections (${has('a') ? 'servers and established' : has('l') ? 'only servers' : 'w/o servers'})`,
    `Proto Recv-Q Send-Q Local Address           Foreign Address         State       ${has('p') ? 'PID/Program name' : ''}`.trimEnd(),
  ];
  const note = has('p') && !ctx.root ? ['(Not all processes could be identified, non-owned process info', ' will not be shown, you would have to be root to see it all.)'] : [];
  return ok([...note, ...head, ...rows].join('\n'));
};

const ss: Command = (ctx) => {
  const letters = ctx.args.join('').replace(/-/g, '');
  if ([...letters].some((ch) => !'tulnpa'.includes(ch))) return fail('ss: invalid option\nUsage: ss [-t] [-u] [-l] [-n] [-p] [-a]');
  return netstat({ ...ctx, args: letters ? [`-${letters}`] : [] });
};

// ---------- ssh ----------

const SSH_USAGE = 'usage: ssh [-p port] [-i identity_file] [-l login_name] [user@]hostname';

const ssh: Command = (ctx) => {
  let port: number | null = null;
  let identity: string | null = null;
  let user: string | null = null;
  let target: string | null = null;
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-V') return ok('OpenSSH_9.6p1 Ubuntu-3ubuntu13, OpenSSL 3.0.13 30 Jan 2024');
    if (a === '-p') port = Number(ctx.args[++i]);
    else if (a === '-i') identity = ctx.args[++i] ?? null;
    else if (a === '-l') user = ctx.args[++i] ?? null;
    else if (a === '-o') i++;
    else if (a === '-v' || a === '-q' || a === '-4') continue;
    else if (a.startsWith('-')) return fail(`ssh: unknown option -- ${a.slice(1)}\n${SSH_USAGE}`, 255);
    else if (target === null) target = a;
    else return fail('ssh: running a remote command directly is not supported in this lab; log in first, then run it.', 255);
  }
  if (!target) return fail(SSH_USAGE, 255);
  if (target.includes('@')) {
    const at = target.lastIndexOf('@');
    user = target.slice(0, at);
    target = target.slice(at + 1);
  }
  user = user ?? ctx.session.user;
  const world = ctx.state.world;
  const ip = resolveName(world, target);
  if (!ip) return fail(`ssh: Could not resolve hostname ${target}: Name or service not known`, 255);
  const host = hostByIp(world, ip);
  if (!host || !host.up) return fail(`ssh: connect to host ${target} port ${port ?? 22}: No route to host`, 255);
  const remote = machineOf(world, host);
  if (!remote) {
    const p = (host.ports ?? []).find((x) => x.port === (port ?? 22) && x.proto === 'tcp' && x.state === 'open');
    return fail(
      p ? `${user}@${target}: Permission denied (publickey).` : `ssh: connect to host ${target} port ${port ?? 22}: Connection refused`,
      255,
    );
  }
  const wantPort = port ?? 22;
  const listener = remote.listeners.find((l) => l.program === 'sshd' && l.port === wantPort && l.addr !== '127.0.0.1');
  const verdict = evalChain(remote.iptables, 'INPUT', { proto: 'tcp', src: ctx.machine.ip, dst: remote.ip, dport: wantPort, state: 'NEW' }).verdict;
  if (verdict === 'DROP') return fail(`ssh: connect to host ${target} port ${wantPort}: Connection timed out`, 255);
  if (!listener || verdict === 'REJECT') return fail(`ssh: connect to host ${target} port ${wantPort}: Connection refused`, 255);

  const conf = effectiveSshd(remote);
  const account = remote.sshUsers[user];
  const methods = [conf.pubkeyauthentication !== 'no' ? 'publickey' : null, conf.passwordauthentication !== 'no' ? 'password' : null].filter(Boolean).join(',');
  const denied = (prefix = '') => fail(`${prefix}${user}@${target}: Permission denied (${methods || 'none'}).`, 255);
  if (!account) return denied();
  if (user === 'root' && conf.permitrootlogin === 'no') return denied();

  let warning = '';
  let authed = false;
  let how = '';
  if (conf.pubkeyauthentication !== 'no') {
    const candidates = identity ? [identity] : ['~/.ssh/id_ed25519', '~/.ssh/id_rsa'];
    for (const path of candidates) {
      const node = ctx.machine.fs[abs(ctx, path)];
      if (!node || node.type !== 'file') {
        if (identity) warning += `Warning: Identity file ${path} not accessible: No such file or directory.\n`;
        continue;
      }
      if ((node.mode & 0o077) !== 0) {
        warning +=
          '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@         WARNING: UNPROTECTED PRIVATE KEY FILE!          @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n' +
          `Permissions 0${(node.mode & 0o777).toString(8)} for '${path}' are too open.\nIt is required that your private key files are NOT accessible by others.\nThis private key will be ignored.\nLoad key "${path}": bad permissions\n`;
        continue;
      }
      const keyId = (node.content ?? '').split('\n').find((l) => l.trim() !== '' && !l.startsWith('-----'))?.trim();
      if (keyId && account.keys.includes(keyId)) {
        authed = true;
        how = 'publickey';
        break;
      }
    }
  }
  const rootPasswordBlocked = user === 'root' && conf.permitrootlogin !== 'yes';
  if (!authed && account.password && conf.passwordauthentication !== 'no' && !rootPasswordBlocked) {
    authed = true;
    how = 'password';
    warning += `${user}@${target}'s password: ******** (supplied by the lab's credential vault)\n`;
  }
  if (!authed) return denied(warning);

  const key = host.machine!;
  ctx.state.sessions.push({ machine: key, user, cwd: remote.fs[homeOf(user)] ? homeOf(user) : '/' });
  ctx.state.events.push(`ssh:${key}:${user}:${how}`);
  return ok(`${warning}Welcome to ${remote.os} (${remote.hostname})\nAuthenticated to ${target} ([${ip}]:${wantPort}) using "${how}".\nType "exit" to close this session.`);
};

const exit: Command = (ctx) => {
  if (ctx.state.sessions.length <= 1) return ok('logout: this is the lab workstation shell, there is nothing to exit to.');
  const closed = ctx.state.sessions.pop()!;
  return ok(`logout\nConnection to ${ctx.state.world.machines[closed.machine].hostname} closed.`);
};

const ping: Command = (ctx) => {
  const target = ctx.args.find((a, i) => !a.startsWith('-') && ctx.args[i - 1] !== '-c');
  if (!target) return fail('ping: usage error: Destination address required');
  const ip = resolveName(ctx.state.world, target);
  if (!ip) return fail(`ping: ${target}: Name or service not known`, 2);
  const host = hostByIp(ctx.state.world, ip);
  const remote = machineOf(ctx.state.world, host);
  const blocked = remote ? evalChain(remote.iptables, 'INPUT', { proto: 'icmp', src: ctx.machine.ip, dst: ip }).verdict !== 'ACCEPT' : false;
  const alive = ip === ctx.machine.ip || ip === '127.0.0.1' || (!!host && host.up && !blocked);
  const head = `PING ${target} (${ip}) 56(84) bytes of data.`;
  if (!alive) return fail(`${head}\n\n--- ${target} ping statistics ---\n3 packets transmitted, 0 received, 100% packet loss, time 2051ms`);
  const lines = [1, 2, 3].map((n) => `64 bytes from ${ip}: icmp_seq=${n} ttl=64 time=0.4${n} ms`);
  return ok(`${head}\n${lines.join('\n')}\n\n--- ${target} ping statistics ---\n3 packets transmitted, 3 received, 0% packet loss, time 2003ms`);
};

const ip: Command = (ctx) => {
  const sub = ctx.args[0] ?? '';
  if (!['a', 'addr', 'address'].includes(sub)) return fail('Usage: ip addr   (other ip subcommands are not part of this lab)');
  const base = ipToInt(ctx.machine.ip) ?? 0;
  const bcast = intToIp(Math.floor(base / 256) * 256 + 255);
  return ok(
    `1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536\n    inet 127.0.0.1/8 scope host lo\n2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500\n    inet ${ctx.machine.ip}/24 brd ${bcast} scope global eth0`,
  );
};

export const networkCommands: Record<string, Command> = { nmap, dig, netstat, ss, ssh, exit, logout: exit, ping, ip };
