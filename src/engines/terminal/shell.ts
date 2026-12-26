// The shell: tokenizer, pipelines, redirects, sudo, and the command dispatcher.
import { writeFile } from './common';
import { fileCommands } from './files';
import { iptables } from './iptables';
import { networkCommands } from './network';
import { cryptoCommands } from './openssl';
import { systemCommands } from './system';
import type { CmdResult, Command, Ctx, RanCommand, TermState } from './types';

export const COMMANDS: Record<string, Command> = {
  ...fileCommands,
  ...networkCommands,
  ...cryptoCommands,
  ...systemCommands,
  iptables,
};

/** Commands that only make sense as root; used for the "did you forget sudo" style errors inside each command. */
export const COMMAND_NAMES = Object.keys(COMMANDS).concat('sudo').sort();

export type Token = { kind: 'word'; value: string } | { kind: 'op'; value: '|' | '&&' | ';' | '>' | '>>' };

/** Splits a command line into words and operators, honouring single quotes, double quotes and backslashes. */
export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let word = '';
  let hasWord = false;
  const flush = () => {
    if (hasWord) tokens.push({ kind: 'word', value: word });
    word = '';
    hasWord = false;
  };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'") {
      const end = line.indexOf("'", i + 1);
      if (end < 0) throw new Error('unexpected EOF while looking for matching `\'\'');
      word += line.slice(i + 1, end);
      hasWord = true;
      i = end;
    } else if (ch === '"') {
      let j = i + 1;
      let closed = false;
      for (; j < line.length; j++) {
        if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) {
          word += line[j + 1];
          j++;
        } else if (line[j] === '"') {
          closed = true;
          break;
        } else word += line[j];
      }
      if (!closed) throw new Error('unexpected EOF while looking for matching `"\'');
      hasWord = true;
      i = j;
    } else if (ch === '\\' && i + 1 < line.length) {
      word += line[i + 1];
      hasWord = true;
      i++;
    } else if (/\s/.test(ch)) {
      flush();
    } else if (ch === '|' && line[i + 1] !== '|') {
      flush();
      tokens.push({ kind: 'op', value: '|' });
    } else if (ch === '&' && line[i + 1] === '&') {
      flush();
      tokens.push({ kind: 'op', value: '&&' });
      i++;
    } else if (ch === ';') {
      flush();
      tokens.push({ kind: 'op', value: ';' });
    } else if (ch === '>') {
      flush();
      if (line[i + 1] === '>') {
        tokens.push({ kind: 'op', value: '>>' });
        i++;
      } else tokens.push({ kind: 'op', value: '>' });
    } else {
      word += ch;
      hasWord = true;
    }
  }
  flush();
  return tokens;
}

export interface ExecResult {
  state: TermState;
  output: string;
  code: number;
  clear: boolean;
}

function activeCtx(state: TermState, args: string[], stdin: string | null, sudo: boolean): Ctx {
  const session = state.sessions[state.sessions.length - 1];
  return { state, session, machine: state.world.machines[session.machine], args, stdin, root: sudo || session.user === 'root', user: session.user };
}

function runSimple(state: TermState, words: string[], stdin: string | null, ran: RanCommand[]): CmdResult {
  let sudo = false;
  let argv = words;
  const session = state.sessions[state.sessions.length - 1];
  const machine = state.world.machines[session.machine];
  if (argv[0] === 'sudo') {
    argv = argv.slice(1);
    if (argv.length === 0 || argv[0] === '-h') return { out: 'usage: sudo COMMAND', code: argv.length ? 0 : 1 };
    if (session.user !== 'root' && !machine.sudoers.includes(session.user)) {
      ran.push({ name: argv[0], args: argv.slice(1), sudo: true, code: 1, machine: session.machine, user: session.user });
      return { out: `${session.user} is not in the sudoers file.  This incident will be reported.`, code: 1 };
    }
    if (['-i', '-s', 'su', 'bash', 'sh'].includes(argv[0])) {
      return { out: 'sudo: interactive root shells are disabled in this lab. Prefix the single command you need with sudo instead.', code: 1 };
    }
    if (argv[0] === '-l') return { out: `User ${session.user} may run the following commands on ${machine.hostname}:\n    (ALL : ALL) ALL`, code: 0 };
    sudo = true;
  }
  const [name, ...args] = argv;
  const cmd = COMMANDS[name];
  if (!cmd) {
    ran.push({ name, args, sudo, code: 127, machine: session.machine, user: session.user });
    return { out: `${name}: command not found. Type "help" to list what this lab shell supports.`, code: 127 };
  }
  let result: CmdResult;
  if ((args.includes('--help') || (args.length === 1 && args[0] === '-h')) && !['nmap', 'iptables', 'dig', 'openssl', 'ls'].includes(name)) {
    result = COMMANDS.help(activeCtx(state, [name], null, false));
    if (result.code !== 0) result = { out: `${name}: see "help" for the commands this lab supports.`, code: 0 };
  } else {
    result = cmd(activeCtx(state, args, stdin, sudo));
  }
  ran.push({ name, args, sudo, code: result.code, machine: session.machine, user: session.user });
  return result;
}

function runPipeline(state: TermState, tokens: Token[], ran: RanCommand[]): CmdResult {
  // Peel off a trailing redirect.
  let redirect: { path: string; append: boolean } | null = null;
  const rIdx = tokens.findIndex((t) => t.kind === 'op' && (t.value === '>' || t.value === '>>'));
  let body = tokens;
  if (rIdx >= 0) {
    const target = tokens[rIdx + 1];
    if (!target || target.kind !== 'word' || tokens.length > rIdx + 2) return { out: 'bash: syntax error near unexpected token `newline\'', code: 2 };
    redirect = { path: target.value, append: (tokens[rIdx] as { value: string }).value === '>>' };
    body = tokens.slice(0, rIdx);
  }
  const stages: string[][] = [[]];
  for (const t of body) {
    if (t.kind === 'op') {
      if (t.value !== '|') return { out: `bash: syntax error near unexpected token \`${t.value}'`, code: 2 };
      stages.push([]);
    } else stages[stages.length - 1].push(t.value);
  }
  if (stages.some((s) => s.length === 0)) return { out: "bash: syntax error near unexpected token `|'", code: 2 };

  const stderr: string[] = [];
  let stdin: string | null = null;
  let last: CmdResult = { out: '', code: 0 };
  let clear = false;
  stages.forEach((words, i) => {
    last = runSimple(state, words, stdin, ran);
    clear = clear || !!last.clear;
    const isLast = i === stages.length - 1;
    if (!isLast) {
      // A failing stage prints its message to the terminal and feeds nothing down the pipe.
      if (last.code !== 0 && last.out !== '') {
        stderr.push(last.out);
        stdin = '';
      } else stdin = last.out === '' ? '' : last.out + '\n';
    }
  });
  let out = last.out;
  let code = last.code;
  if (redirect) {
    if (code === 0 || out !== '') {
      const payload = code === 0 ? (out === '' ? '' : out + '\n') : '';
      const err = writeFile(activeCtx(state, [], null, false), 'bash', redirect.path, payload, redirect.append);
      if (err) {
        out = err;
        code = 1;
      } else if (code === 0) out = '';
    }
  }
  return { out: [...stderr, out].filter((s) => s !== '').join('\n'), code, clear };
}

/** Runs one command line against a copy of the state and returns the new state plus what to print. */
export function execute(prev: TermState, line: string): ExecResult {
  const trimmed = line.trim();
  if (trimmed === '' || trimmed.startsWith('#')) return { state: prev, output: '', code: 0, clear: false };
  const state: TermState = structuredClone(prev);
  let tokens: Token[];
  try {
    tokens = tokenize(trimmed);
  } catch (e) {
    const output = `bash: ${(e as Error).message}`;
    state.history.push({ line: trimmed, commands: [], output, code: 2 });
    return { state, output, code: 2, clear: false };
  }
  // Split on ; and && into pipelines.
  const groups: { tokens: Token[]; onlyIfOk: boolean }[] = [{ tokens: [], onlyIfOk: false }];
  for (const t of tokens) {
    if (t.kind === 'op' && (t.value === ';' || t.value === '&&')) groups.push({ tokens: [], onlyIfOk: t.value === '&&' });
    else groups[groups.length - 1].tokens.push(t);
  }
  const ran: RanCommand[] = [];
  const outputs: string[] = [];
  let code = 0;
  let clear = false;
  for (const g of groups) {
    if (g.tokens.length === 0) continue;
    if (g.onlyIfOk && code !== 0) break;
    const r = runPipeline(state, g.tokens, ran);
    code = r.code;
    if (r.clear) {
      clear = true;
      outputs.length = 0;
    } else if (r.out !== '') outputs.push(r.out);
  }
  const output = outputs.join('\n');
  state.history.push({ line: trimmed, commands: ran, output, code });
  return { state, output, code, clear };
}

export function prompt(state: TermState): string {
  const s = state.sessions[state.sessions.length - 1];
  const host = state.world.machines[s.machine].hostname.split('.')[0];
  const home = s.user === 'root' ? '/root' : `/home/${s.user}`;
  const cwd = s.cwd === home ? '~' : s.cwd.startsWith(home + '/') ? '~' + s.cwd.slice(home.length) : s.cwd;
  return `${s.user}@${host}:${cwd}${s.user === 'root' ? '#' : '$'}`;
}

/** Tab completion candidates for the word being typed: command names first, then paths in the current directory. */
export function complete(state: TermState, line: string): string[] {
  const parts = line.split(/\s+/);
  const word = parts[parts.length - 1];
  const firstWord = parts.length === 1 || (parts.length === 2 && parts[0] === 'sudo');
  if (firstWord) return COMMAND_NAMES.filter((c) => c.startsWith(word));
  const s = state.sessions[state.sessions.length - 1];
  const fs = state.world.machines[s.machine].fs;
  const slash = word.lastIndexOf('/');
  const dirPart = slash >= 0 ? word.slice(0, slash + 1) : '';
  const base = slash >= 0 ? word.slice(slash + 1) : word;
  const home = s.user === 'root' ? '/root' : `/home/${s.user}`;
  let dir = dirPart === '' ? s.cwd : dirPart.startsWith('/') ? dirPart : dirPart.startsWith('~/') ? home + dirPart.slice(1) : `${s.cwd}/${dirPart}`;
  dir = dir.length > 1 ? dir.replace(/\/+$/, '') : dir;
  return Object.keys(fs)
    .filter((p) => p !== '/' && p.slice(0, p.lastIndexOf('/')) === (dir === '/' ? '' : dir) && p.slice(p.lastIndexOf('/') + 1).startsWith(base))
    .map((p) => dirPart + p.slice(p.lastIndexOf('/') + 1) + (fs[p].type === 'dir' ? '/' : ''))
    .sort();
}
