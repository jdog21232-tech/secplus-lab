// System commands: identity, services (systemctl), processes, sshd checks, help.
import { fail, ok, pad, parseSshdConfig, SSHD_DEFAULTS } from './common';
import type { Command, Ctx, Machine, Unit } from './types';

const whoami: Command = (ctx) => ok(ctx.root ? 'root' : ctx.user);

const id: Command = (ctx) => {
  const u = ctx.root ? 'root' : ctx.user;
  if (u === 'root') return ok('uid=0(root) gid=0(root) groups=0(root)');
  const sudo = ctx.machine.sudoers.includes(u) ? ',27(sudo)' : '';
  return ok(`uid=1000(${u}) gid=1000(${u}) groups=1000(${u})${sudo}`);
};

const hostname: Command = (ctx) => ok(ctx.args.includes('-I') ? ctx.machine.ip : ctx.machine.hostname);
const uname: Command = (ctx) => ok(ctx.args.includes('-a') ? `Linux ${ctx.machine.hostname} 5.15.0-105-generic #115-Ubuntu SMP x86_64 GNU/Linux` : 'Linux');
const date: Command = (ctx) => ok(new Date(ctx.state.world.now).toUTCString());

const history: Command = (ctx) => ok(ctx.state.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h.line}`).join('\n'));

const HELP_TEXT: Record<string, string> = {
  nmap: 'nmap [-sn|-sS|-sT|-sU] [-sV] [-sC] [-O] [-A] [-p ports|-p-] [-F] [-Pn] target   (nmap -h for details)',
  iptables: 'iptables -A|-I|-D|-L|-S|-F|-P ...   (iptables -h for details; needs sudo)',
  chmod: 'chmod [-R] MODE FILE...   MODE: octal (600, 644, 750) or symbolic (u+x, go-rwx, a=r)',
  ssh: 'ssh [-p port] [-i keyfile] user@host   then "exit" to return',
  grep: 'grep [-i] [-v] [-c] [-n] [-E] [-r] [-l] [-o] [-w] PATTERN [FILE...]',
  dig: 'dig [@server] name [A|MX|TXT|NS|CNAME|ANY] [+short]   dig -x address',
  netstat: 'netstat -tulpn   (-t TCP, -u UDP, -l listening, -p PID/program, -n numeric, -a all). ss takes the same flags.',
  openssl: 'openssl dgst|x509|s_client|genrsa|req|enc|rand|version   (openssl help for details)',
  systemctl: 'systemctl status|start|stop|restart|enable|disable|is-active|is-enabled UNIT   systemctl list-units   (changes need sudo)',
  sed: "sed [-i] [-E] 's/FIND/REPLACE/[g]' FILE   or   sed [-i] '/PATTERN/d' FILE",
  awk: "awk [-F sep] '[/regex/] {print $1, $3}' [FILE]",
  sudo: 'sudo COMMAND   run one command as root',
  sshd: 'sshd -t  (check config file syntax)   sshd -T  (print the effective running configuration; needs sudo)',
};

const OTHER = 'ls cat head tail wc sort uniq cut echo stat chown touch mkdir rm cp cd pwd ps kill sha256sum ping ip whoami id hostname history clear';

const help: Command = (ctx) => {
  const topic = ctx.args[0];
  if (topic) return HELP_TEXT[topic] ? ok(HELP_TEXT[topic]) : fail(`No help entry for "${topic}". Try the command with --help or -h.`);
  const lines = Object.entries(HELP_TEXT).map(([k, v]) => `  ${pad(k, 10)}${v}`);
  return ok(
    `Security tools and their usage:\n${lines.join('\n')}\n\nAlso available: ${OTHER}\nPipes (|), && and redirects (> and >>) work. Type "hint" for a nudge on the current objective.`,
  );
};

const clear: Command = () => ({ out: '', code: 0, clear: true });

// ---------- services ----------

function unitKey(machine: Machine, raw: string): string | null {
  const name = raw.replace(/\.service$/, '');
  if (machine.units[name]) return name;
  if (name === 'sshd' && machine.units.ssh) return 'ssh';
  if (name === 'ssh' && machine.units.sshd) return 'sshd';
  return null;
}

/** Problems in an sshd_config that would stop the daemon from starting. */
export function sshdConfigErrors(text: string): string[] {
  const errors: string[] = [];
  text.split('\n').forEach((line, i) => {
    const t = line.trim();
    if (t === '' || t.startsWith('#')) return;
    const m = /^(\S+)\s+(.+)$/.exec(t);
    if (!m) {
      errors.push(`/etc/ssh/sshd_config line ${i + 1}: missing argument.`);
      return;
    }
    const key = m[1].toLowerCase();
    const value = m[2].trim().toLowerCase();
    const yesNo = ['passwordauthentication', 'pubkeyauthentication', 'permitemptypasswords', 'x11forwarding', 'usepam', 'challengeresponseauthentication', 'kbdinteractiveauthentication'];
    if (yesNo.includes(key) && value !== 'yes' && value !== 'no') errors.push(`/etc/ssh/sshd_config line ${i + 1}: unsupported option "${m[2].trim()}".`);
    if (key === 'permitrootlogin' && !['yes', 'no', 'prohibit-password', 'without-password', 'forced-commands-only'].includes(value)) {
      errors.push(`/etc/ssh/sshd_config line ${i + 1}: Bad yes/prohibit-password/forced-commands-only/no argument: ${m[2].trim()}`);
    }
    if (key === 'port' && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535)) {
      errors.push(`/etc/ssh/sshd_config line ${i + 1}: Badly formatted port number.`);
    }
  });
  return errors;
}

function stopUnit(machine: Machine, key: string): void {
  const unit = machine.units[key];
  const pids = new Set([...unit.processes.map((p) => p.pid), ...unit.listeners.map((l) => l.pid)]);
  machine.listeners = machine.listeners.filter((l) => l.unit !== key && !pids.has(l.pid));
  machine.processes = machine.processes.filter((p) => !pids.has(p.pid));
  machine.connections = machine.connections.filter((c) => !pids.has(c.pid));
  unit.active = false;
}

function startUnit(machine: Machine, key: string): string | null {
  const unit = machine.units[key];
  if (key === 'ssh' || key === 'sshd') {
    const conf = machine.fs['/etc/ssh/sshd_config']?.content ?? '';
    const errors = sshdConfigErrors(conf);
    if (errors.length) return errors.join('\n');
    machine.sshdEffective = conf;
    const port = Number(parseSshdConfig(conf).port ?? SSHD_DEFAULTS.port);
    unit.listeners = unit.listeners.map((l) => ({ ...l, port }));
  }
  for (const l of unit.listeners) {
    if (!machine.listeners.some((x) => x.proto === l.proto && x.port === l.port && x.addr === l.addr)) machine.listeners.push({ ...l, unit: key });
  }
  for (const p of unit.processes) if (!machine.processes.some((x) => x.pid === p.pid)) machine.processes.push({ ...p });
  unit.active = true;
  return null;
}

function statusText(key: string, unit: Unit): string {
  return [
    `${unit.active ? '●' : '○'} ${key}.service - ${unit.description}`,
    `     Loaded: loaded (/lib/systemd/system/${key}.service; ${unit.enabled ? 'enabled' : 'disabled'}; vendor preset: enabled)`,
    `     Active: ${unit.active ? 'active (running)' : 'inactive (dead)'}`,
    ...(unit.active && unit.listeners.length ? [`   Main PID: ${unit.listeners[0].pid} (${unit.listeners[0].program})`] : []),
  ].join('\n');
}

const systemctl: Command = (ctx) => {
  const now = ctx.args.includes('--now');
  const args = ctx.args.filter((a) => !a.startsWith('--'));
  const [verb, ...names] = args;
  const machine = ctx.machine;
  if (!verb || verb === 'list-units' || verb === 'list-unit-files') {
    const rows = Object.entries(machine.units).map(([k, u]) => `  ${pad(k + '.service', 26)}loaded ${pad(u.active ? 'active   running' : 'inactive dead', 18)}${pad(u.enabled ? 'enabled' : 'disabled', 10)}${u.description}`);
    return ok(`  UNIT                      LOAD   ACTIVE   SUB       STATE     DESCRIPTION\n${rows.join('\n')}`);
  }
  const verbs = ['status', 'start', 'stop', 'restart', 'reload', 'enable', 'disable', 'is-active', 'is-enabled', 'mask'];
  if (!verbs.includes(verb)) return fail(`Unknown command verb ${verb}.`);
  if (names.length === 0) return fail('Too few arguments.');
  const out: string[] = [];
  let code = 0;
  for (const raw of names) {
    const key = unitKey(machine, raw);
    if (!key) {
      out.push(verb === 'status' ? `Unit ${raw.replace(/\.service$/, '')}.service could not be found.` : `Failed to ${verb} ${raw.replace(/\.service$/, '')}.service: Unit ${raw.replace(/\.service$/, '')}.service not found.`);
      code = verb === 'status' ? 4 : 5;
      continue;
    }
    const unit = machine.units[key];
    if (verb === 'status') {
      out.push(statusText(key, unit));
      if (!unit.active) code = 3;
      continue;
    }
    if (verb === 'is-active') {
      out.push(unit.active ? 'active' : 'inactive');
      if (!unit.active) code = 3;
      continue;
    }
    if (verb === 'is-enabled') {
      out.push(unit.enabled ? 'enabled' : 'disabled');
      if (!unit.enabled) code = 1;
      continue;
    }
    if (!ctx.root) {
      out.push(`Failed to ${verb} ${key}.service: Interactive authentication required.\nSee system logs and 'systemctl status ${key}.service' for details.`);
      code = 1;
      continue;
    }
    if (verb === 'stop') stopUnit(machine, key);
    if (verb === 'start' || verb === 'restart' || verb === 'reload') {
      if (verb !== 'start' || !unit.active) {
        const wasActive = unit.active;
        if (verb === 'reload' && !wasActive) {
          out.push(`${key}.service is not active, cannot reload.`);
          code = 1;
          continue;
        }
        stopUnit(machine, key);
        const err = startUnit(machine, key);
        if (err) {
          out.push(`Job for ${key}.service failed because the control process exited with error code.\n${err}`);
          code = 1;
        }
      }
    }
    if (verb === 'enable') {
      unit.enabled = true;
      out.push(`Created symlink /etc/systemd/system/multi-user.target.wants/${key}.service → /lib/systemd/system/${key}.service.`);
      if (now && !unit.active) startUnit(machine, key);
    }
    if (verb === 'disable' || verb === 'mask') {
      unit.enabled = false;
      out.push(`Removed /etc/systemd/system/multi-user.target.wants/${key}.service.`);
      if (now) stopUnit(machine, key);
    }
  }
  return { out: out.join('\n'), code };
};

const ps: Command = (ctx) => {
  const rows = [...ctx.machine.processes].sort((a, b) => a.pid - b.pid).map((p) => `${pad(p.user, 10)}${String(p.pid).padStart(6)}  0.0  0.1 ?        Ss   09:00   0:00 ${p.cmd}`);
  return ok(`USER         PID %CPU %MEM TTY      STAT START   TIME COMMAND\n${rows.join('\n')}`);
};

const kill: Command = (ctx) => {
  const pids = ctx.args.filter((a) => /^\d+$/.test(a)).map(Number);
  const badFlag = ctx.args.find((a) => a.startsWith('-') && !/^-(9|15|KILL|TERM|HUP|1|SIGKILL|SIGTERM)$/.test(a));
  if (badFlag) return fail(`bash: kill: ${badFlag.slice(1)}: invalid signal specification`);
  if (pids.length === 0) return fail('kill: usage: kill [-9] pid ...');
  const out: string[] = [];
  const machine = ctx.machine;
  for (const pid of pids) {
    const proc = machine.processes.find((p) => p.pid === pid);
    if (!proc) {
      out.push(`bash: kill: (${pid}) - No such process`);
      continue;
    }
    if (!ctx.root && proc.user !== ctx.user) {
      out.push(`bash: kill: (${pid}) - Operation not permitted`);
      continue;
    }
    machine.processes = machine.processes.filter((p) => p.pid !== pid);
    machine.listeners = machine.listeners.filter((l) => l.pid !== pid);
    machine.connections = machine.connections.filter((c) => c.pid !== pid);
    for (const unit of Object.values(machine.units)) {
      if (unit.listeners.some((l) => l.pid === pid) || unit.processes.some((p) => p.pid === pid)) unit.active = false;
    }
  }
  return { out: out.join('\n'), code: out.length ? 1 : 0 };
};

const sshd: Command = (ctx: Ctx) => {
  const conf = ctx.machine.fs['/etc/ssh/sshd_config'];
  if (!conf) return fail('sshd: no /etc/ssh/sshd_config on this host');
  if (!ctx.root) return fail('sshd: no hostkeys available -- exiting. (run it with sudo)');
  if (ctx.args.includes('-t')) {
    const errors = sshdConfigErrors(conf.content ?? '');
    return errors.length ? fail(errors.join('\n') + '\n/etc/ssh/sshd_config: terminating, bad configuration options', 255) : ok();
  }
  if (ctx.args.includes('-T')) {
    const running = { ...SSHD_DEFAULTS, ...parseSshdConfig(ctx.machine.sshdEffective) };
    return ok(Object.entries(running).map(([k, v]) => `${k} ${v}`).sort().join('\n'));
  }
  return fail('usage: sshd -t | sshd -T');
};

/** passwd -l / -u and usermod -L / -U: lock or unlock an account's password. */
function lockCommand(name: 'passwd' | 'usermod'): Command {
  return (ctx) => {
    const lock = ctx.args.includes(name === 'passwd' ? '-l' : '-L');
    const unlock = ctx.args.includes(name === 'passwd' ? '-u' : '-U');
    const user = ctx.args.find((a) => !a.startsWith('-'));
    if ((!lock && !unlock) || !user) {
      return fail(name === 'passwd' ? 'passwd: this lab supports passwd -l USER (lock) and passwd -u USER (unlock)' : 'usermod: this lab supports usermod -L USER (lock) and usermod -U USER (unlock)');
    }
    if (!ctx.root) return fail(`${name}: Permission denied.`);
    const shadow = ctx.machine.fs['/etc/shadow'];
    const lines = (shadow?.content ?? '').split('\n');
    const idx = lines.findIndex((l) => l.startsWith(`${user}:`));
    if (idx < 0) return fail(`${name}: user '${user}' does not exist`);
    const fields = lines[idx].split(':');
    fields[1] = lock ? (fields[1].startsWith('!') ? fields[1] : `!${fields[1]}`) : fields[1].replace(/^!+/, '');
    lines[idx] = fields.join(':');
    shadow!.content = lines.join('\n');
    if (ctx.machine.sshUsers[user]) ctx.machine.sshUsers[user].password = !lock;
    return ok(name === 'passwd' ? `passwd: password expiry information changed.` : '');
  };
}

export const systemCommands: Record<string, Command> = {
  passwd: lockCommand('passwd'),
  usermod: lockCommand('usermod'),
  whoami,
  id,
  hostname,
  uname,
  date,
  history,
  help,
  man: help,
  clear,
  systemctl,
  ps,
  kill,
  sshd,
};
