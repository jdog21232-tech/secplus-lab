// Helpers shared by the command implementations.
import { canRead, canWrite, parentOf, resolvePath } from './fs';
import type { CmdResult, Ctx, Machine, NetHost, World } from './types';
import { isValidIp } from '../net';

export const ok = (out = ''): CmdResult => ({ out, code: 0 });
export const fail = (out: string, code = 1): CmdResult => ({ out, code });

export function abs(ctx: Ctx, path: string): string {
  return resolvePath(ctx.session.cwd, path, ctx.session.user);
}

export type ReadResult = { ok: true; content: string } | { ok: false; error: string };

export function readFile(ctx: Ctx, cmd: string, path: string): ReadResult {
  const node = ctx.machine.fs[abs(ctx, path)];
  if (!node) return { ok: false, error: `${cmd}: ${path}: No such file or directory` };
  if (node.type === 'dir') return { ok: false, error: `${cmd}: ${path}: Is a directory` };
  if (!canRead(node, ctx.user, ctx.root)) return { ok: false, error: `${cmd}: ${path}: Permission denied` };
  return { ok: true, content: node.content ?? '' };
}

/** Creates or overwrites a file. Returns an error message, or null on success. */
export function writeFile(ctx: Ctx, cmd: string, path: string, content: string, append = false, mode = 0o644): string | null {
  const full = abs(ctx, path);
  const fs = ctx.machine.fs;
  const node = fs[full];
  if (node) {
    if (node.type === 'dir') return `${cmd}: ${path}: Is a directory`;
    if (!canWrite(node, ctx.user, ctx.root)) return `${cmd}: ${path}: Permission denied`;
    node.content = append ? (node.content ?? '') + content : content;
    return null;
  }
  const parent = fs[parentOf(full)];
  if (!parent || parent.type !== 'dir') return `${cmd}: ${path}: No such file or directory`;
  if (!canWrite(parent, ctx.user, ctx.root)) return `${cmd}: ${path}: Permission denied`;
  const owner = ctx.root ? 'root' : ctx.user;
  fs[full] = { type: 'file', mode, owner, group: owner, content };
  return null;
}

export function splitLines(text: string): string[] {
  if (text === '') return [];
  return text.replace(/\n$/, '').split('\n');
}

/** Text for filter commands: the named files, or stdin when no file is given. */
export function gatherInput(ctx: Ctx, cmd: string, files: string[]): { text: string; errors: string[] } | null {
  if (files.length === 0) {
    if (ctx.stdin === null) return null;
    return { text: ctx.stdin, errors: [] };
  }
  const parts: string[] = [];
  const errors: string[] = [];
  for (const f of files) {
    const r = readFile(ctx, cmd, f);
    if (r.ok) parts.push(r.content.endsWith('\n') || r.content === '' ? r.content : r.content + '\n');
    else errors.push(r.error);
  }
  return { text: parts.join(''), errors };
}

const POSIX_CLASSES: Record<string, string> = {
  '[:digit:]': '0-9',
  '[:alpha:]': 'a-zA-Z',
  '[:alnum:]': 'a-zA-Z0-9',
  '[:space:]': '\\s',
  '[:upper:]': 'A-Z',
  '[:lower:]': 'a-z',
  '[:punct:]': '!-\\/:-@\\[-`{-~',
};

/**
 * Converts a grep/sed pattern to a JavaScript RegExp.
 * Basic mode follows POSIX BRE: + ? | ( ) { } are literal unless backslash-escaped.
 */
export function toRegExp(pattern: string, opts: { extended?: boolean; ignoreCase?: boolean; fixed?: boolean; word?: boolean; global?: boolean }): RegExp | null {
  let src = '';
  if (opts.fixed) {
    src = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  } else {
    let p = pattern;
    for (const [cls, rep] of Object.entries(POSIX_CLASSES)) p = p.split(cls).join(rep);
    if (opts.extended) {
      src = p;
    } else {
      for (let i = 0; i < p.length; i++) {
        const ch = p[i];
        if (ch === '\\' && i + 1 < p.length) {
          const next = p[i + 1];
          src += '|(){}+?'.includes(next) ? next : ch + next;
          i++;
        } else if ('|(){}+?'.includes(ch)) {
          src += '\\' + ch;
        } else {
          src += ch;
        }
      }
    }
  }
  if (opts.word) src = `\\b(?:${src})\\b`;
  try {
    return new RegExp(src, (opts.ignoreCase ? 'i' : '') + (opts.global ? 'g' : ''));
  } catch {
    return null;
  }
}

export function pad(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

// ---------- network lookups ----------

export function resolveName(world: World, name: string): string | null {
  const n = name.toLowerCase().replace(/\.$/, '');
  if (isValidIp(n)) return n;
  const cname = world.dns.find((r) => r.type === 'CNAME' && r.name === n);
  if (cname) return resolveName(world, cname.value);
  const a = world.dns.find((r) => r.type === 'A' && r.name === n);
  if (a) return a.value;
  const host = world.hosts.find((h) => h.hostname && (h.hostname.toLowerCase() === n || h.hostname.toLowerCase().split('.')[0] === n));
  return host ? host.ip : null;
}

export function hostByIp(world: World, ip: string): NetHost | undefined {
  return world.hosts.find((h) => h.ip === ip);
}

export function machineOf(world: World, host: NetHost | undefined): Machine | undefined {
  return host?.machine ? world.machines[host.machine] : undefined;
}

export const SERVICE_NAMES: Record<number, string> = {
  21: 'ftp',
  22: 'ssh',
  23: 'telnet',
  25: 'smtp',
  53: 'domain',
  80: 'http',
  110: 'pop3',
  123: 'ntp',
  143: 'imap',
  161: 'snmp',
  389: 'ldap',
  443: 'https',
  445: 'microsoft-ds',
  514: 'syslog',
  636: 'ldaps',
  993: 'imaps',
  3306: 'mysql',
  3389: 'ms-wbt-server',
  5432: 'postgresql',
  8080: 'http-alt',
};

export function parseSshdConfig(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (t === '' || t.startsWith('#')) continue;
    const m = /^(\S+)\s+(.+)$/.exec(t);
    if (!m) continue;
    const key = m[1].toLowerCase();
    // sshd uses the first value it finds for each keyword.
    if (!(key in out)) out[key] = m[2].trim();
  }
  return out;
}

export const SSHD_DEFAULTS: Record<string, string> = {
  port: '22',
  permitrootlogin: 'prohibit-password',
  passwordauthentication: 'yes',
  pubkeyauthentication: 'yes',
  permitemptypasswords: 'no',
  x11forwarding: 'no',
  maxauthtries: '6',
};

export function effectiveSshd(machine: Machine): Record<string, string> {
  return { ...SSHD_DEFAULTS, ...parseSshdConfig(machine.sshdEffective) };
}
