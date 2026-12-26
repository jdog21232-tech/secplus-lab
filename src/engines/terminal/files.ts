// File and text commands: ls, cat, grep, chmod, sed and the small filters used in pipelines.
import { abs, fail, gatherInput, ok, pad, readFile, splitLines, toRegExp, writeFile } from './common';
import { applyChmod, baseName, canRead, canWrite, children, descendants, modeString, octal, parentOf } from './fs';
import type { Command, Ctx, FileNode } from './types';

const STAMP = 'Mar 14 09:12';

function splitFlags(args: string[], known: string): { flags: Set<string>; rest: string[]; bad: string | null } {
  const flags = new Set<string>();
  const rest: string[] = [];
  let bad: string | null = null;
  let literal = false;
  for (const a of args) {
    if (literal || !/^-[A-Za-z]+$/.test(a)) {
      if (a === '--' && !literal) literal = true;
      else rest.push(a);
      continue;
    }
    for (const ch of a.slice(1)) {
      if (known.includes(ch)) flags.add(ch);
      else bad = bad ?? ch;
    }
  }
  return { flags, rest, bad };
}

const pwd: Command = (ctx) => ok(ctx.session.cwd);

const cd: Command = (ctx) => {
  const target = abs(ctx, ctx.args[0] ?? '~');
  const node = ctx.machine.fs[target];
  if (!node) return fail(`bash: cd: ${ctx.args[0]}: No such file or directory`);
  if (node.type !== 'dir') return fail(`bash: cd: ${ctx.args[0]}: Not a directory`);
  if (!ctx.root && !canRead(node, ctx.user, false)) return fail(`bash: cd: ${ctx.args[0]}: Permission denied`);
  ctx.session.cwd = target;
  return ok();
};

function longLine(node: FileNode, name: string): string {
  const size = node.type === 'dir' ? 4096 : (node.content ?? '').length;
  return `${modeString(node)} 1 ${pad(node.owner, 8)} ${pad(node.group, 8)} ${String(size).padStart(6)} ${STAMP} ${name}`;
}

const ls: Command = (ctx) => {
  const { flags, rest, bad } = splitFlags(ctx.args, 'lahd1');
  if (bad) return fail(`ls: invalid option -- '${bad}'`, 2);
  const targets = rest.length ? rest : ['.'];
  const blocks: string[] = [];
  const errors: string[] = [];
  for (const t of targets) {
    const full = abs(ctx, t);
    const node = ctx.machine.fs[full];
    if (!node) {
      errors.push(`ls: cannot access '${t}': No such file or directory`);
      continue;
    }
    if (node.type === 'file' || flags.has('d')) {
      blocks.push(flags.has('l') ? longLine(node, t) : t);
      continue;
    }
    if (!canRead(node, ctx.user, ctx.root)) {
      errors.push(`ls: cannot open directory '${t}': Permission denied`);
      continue;
    }
    const names = children(ctx.machine.fs, full).filter((p) => flags.has('a') || !baseName(p).startsWith('.'));
    const lines = names.map((p) => (flags.has('l') ? longLine(ctx.machine.fs[p], baseName(p)) : baseName(p)));
    const body = flags.has('l') ? lines.join('\n') : lines.join(flags.has('1') ? '\n' : '  ');
    blocks.push(targets.length > 1 ? `${t}:\n${body}` : body);
  }
  const out = [...errors, ...blocks].filter((b) => b !== '').join(targets.length > 1 ? '\n\n' : '\n');
  return { out, code: errors.length ? 2 : 0 };
};

const cat: Command = (ctx) => {
  const files = ctx.args.filter((a) => a !== '-n');
  const input = gatherInput(ctx, 'cat', files);
  if (!input) return fail('cat: missing file operand (this lab has no interactive stdin)');
  let text = input.text.replace(/\n$/, '');
  if (ctx.args.includes('-n')) text = splitLines(text).map((l, i) => `${String(i + 1).padStart(6)}\t${l}`).join('\n');
  return { out: [...input.errors, text].filter((x) => x !== '').join('\n'), code: input.errors.length ? 1 : 0 };
};

function headTail(name: 'head' | 'tail'): Command {
  return (ctx) => {
    let n = 10;
    const files: string[] = [];
    for (let i = 0; i < ctx.args.length; i++) {
      const a = ctx.args[i];
      if (a === '-n') n = Number(ctx.args[++i]);
      else if (/^-n\d+$/.test(a)) n = Number(a.slice(2));
      else if (/^-\d+$/.test(a)) n = Number(a.slice(1));
      else files.push(a);
    }
    if (!Number.isInteger(n) || n < 0) return fail(`${name}: invalid number of lines`);
    const input = gatherInput(ctx, name, files);
    if (!input) return fail(`${name}: missing file operand`);
    const lines = splitLines(input.text);
    const picked = name === 'head' ? lines.slice(0, n) : n === 0 ? [] : lines.slice(-n);
    return { out: [...input.errors, ...picked].join('\n'), code: input.errors.length ? 1 : 0 };
  };
}

const wc: Command = (ctx) => {
  const { flags, rest, bad } = splitFlags(ctx.args, 'lwc');
  if (bad) return fail(`wc: invalid option -- '${bad}'`);
  const input = gatherInput(ctx, 'wc', rest);
  if (!input) return fail('wc: missing file operand');
  const lines = splitLines(input.text).length;
  const words = input.text.split(/\s+/).filter(Boolean).length;
  const chars = input.text.length;
  const cols: number[] = [];
  if (flags.size === 0 || flags.has('l')) cols.push(lines);
  if (flags.size === 0 || flags.has('w')) cols.push(words);
  if (flags.size === 0 || flags.has('c')) cols.push(chars);
  const label = rest.length === 1 ? ` ${rest[0]}` : '';
  return { out: [...input.errors, cols.join(' ') + label].join('\n'), code: input.errors.length ? 1 : 0 };
};

const sort: Command = (ctx) => {
  let key: number | null = null;
  const plain: string[] = [];
  for (let i = 0; i < ctx.args.length; i++) {
    if (ctx.args[i] === '-k') key = Number(ctx.args[++i]);
    else if (/^-k\d+$/.test(ctx.args[i])) key = Number(ctx.args[i].slice(2));
    else plain.push(ctx.args[i]);
  }
  const { flags, rest, bad } = splitFlags(plain, 'nru');
  if (bad) return fail(`sort: invalid option -- '${bad}'`, 2);
  const input = gatherInput(ctx, 'sort', rest);
  if (!input) return fail('sort: missing file operand');
  const field = (l: string) => (key ? (l.trim().split(/\s+/)[key - 1] ?? '') : l);
  let lines = splitLines(input.text);
  lines.sort((a, b) => {
    if (flags.has('n')) {
      const d = (parseFloat(field(a)) || 0) - (parseFloat(field(b)) || 0);
      if (d !== 0) return d;
    }
    return field(a) < field(b) ? -1 : field(a) > field(b) ? 1 : 0;
  });
  if (flags.has('r')) lines.reverse();
  if (flags.has('u')) lines = lines.filter((l, i) => i === 0 || l !== lines[i - 1]);
  return ok(lines.join('\n'));
};

const uniq: Command = (ctx) => {
  const { flags, rest, bad } = splitFlags(ctx.args, 'cd');
  if (bad) return fail(`uniq: invalid option -- '${bad}'`);
  const input = gatherInput(ctx, 'uniq', rest);
  if (!input) return fail('uniq: missing file operand');
  const groups: { line: string; count: number }[] = [];
  for (const l of splitLines(input.text)) {
    const last = groups[groups.length - 1];
    if (last && last.line === l) last.count++;
    else groups.push({ line: l, count: 1 });
  }
  const shown = flags.has('d') ? groups.filter((g) => g.count > 1) : groups;
  return ok(shown.map((g) => (flags.has('c') ? `${String(g.count).padStart(7)} ${g.line}` : g.line)).join('\n'));
};

const cut: Command = (ctx) => {
  let delim = '\t';
  let fields: string | null = null;
  const files: string[] = [];
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-d') delim = ctx.args[++i] ?? '';
    else if (a.startsWith('-d') && a.length > 2) delim = a.slice(2);
    else if (a === '-f') fields = ctx.args[++i] ?? null;
    else if (a.startsWith('-f') && a.length > 2) fields = a.slice(2);
    else files.push(a);
  }
  if (!fields) return fail('cut: you must specify a list of fields with -f');
  if (delim.length !== 1) return fail('cut: the delimiter must be a single character');
  const wanted: [number, number][] = [];
  for (const part of fields.split(',')) {
    const m = /^(\d*)(-?)(\d*)$/.exec(part);
    if (!m || (m[1] === '' && m[3] === '')) return fail(`cut: invalid field value '${part}'`);
    const from = m[1] === '' ? 1 : Number(m[1]);
    const to = m[2] === '' ? from : m[3] === '' ? Infinity : Number(m[3]);
    wanted.push([from, to]);
  }
  const input = gatherInput(ctx, 'cut', files);
  if (!input) return fail('cut: missing file operand');
  const out = splitLines(input.text).map((l) => {
    if (!l.includes(delim)) return l;
    return l
      .split(delim)
      .filter((_, i) => wanted.some(([a, b]) => i + 1 >= a && i + 1 <= b))
      .join(delim);
  });
  return ok(out.join('\n'));
};

const awk: Command = (ctx) => {
  let sep: string | null = null;
  const rest: string[] = [];
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-F') sep = ctx.args[++i] ?? null;
    else if (a.startsWith('-F') && a.length > 2) sep = a.slice(2);
    else rest.push(a);
  }
  const program = rest.shift();
  const m = program ? /^\s*(?:\/(.+)\/)?\s*\{\s*print\s*(.*?)\s*;?\s*\}\s*$/.exec(program) : null;
  if (!m) return fail("awk: this lab supports programs of the form '{print $1, $3}' with an optional /regex/ filter, e.g. awk '/Failed/ {print $11}'", 2);
  const filter = m[1] ? toRegExp(m[1], { extended: true }) : null;
  if (m[1] && !filter) return fail('awk: invalid regular expression', 2);
  const items = m[2].trim() === '' ? ['$0'] : m[2].split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((s) => s.trim());
  for (const it of items) {
    if (!/^(?:\s*(?:\$NF|\$\d+|"[^"]*"))+\s*$/.test(it)) return fail(`awk: unsupported print expression: ${it}`, 2);
  }
  const input = gatherInput(ctx, 'awk', rest);
  if (!input) return fail('awk: missing file operand');
  const out: string[] = [];
  for (const line of splitLines(input.text)) {
    if (filter && !filter.test(line)) continue;
    const f = sep === null ? line.trim().split(/\s+/).filter(Boolean) : line.split(sep);
    out.push(
      items
        .map((it) =>
          (it.match(/\$NF|\$\d+|"[^"]*"/g) ?? [])
            .map((tok) => {
              if (tok.startsWith('"')) return tok.slice(1, -1);
              if (tok === '$NF') return f[f.length - 1] ?? '';
              const n = Number(tok.slice(1));
              return n === 0 ? line : (f[n - 1] ?? '');
            })
            .join(''),
        )
        .join(' '),
    );
  }
  return ok(out.join('\n'));
};

const grep: Command = (ctx) => {
  const f = { i: false, v: false, c: false, n: false, E: false, r: false, l: false, o: false, w: false, F: false, h: false };
  let pattern: string | null = null;
  const files: string[] = [];
  for (let k = 0; k < ctx.args.length; k++) {
    const a = ctx.args[k];
    if (a === '-e') {
      pattern = ctx.args[++k] ?? null;
    } else if (a === '--color' || a === '--color=auto' || a === '--color=never') {
      continue;
    } else if (/^-[A-Za-z]+$/.test(a)) {
      for (const ch of a.slice(1)) {
        const key = ch === 'R' ? 'r' : ch === 'P' ? 'E' : ch;
        if (key in f) (f as Record<string, boolean>)[key] = true;
        else return fail(`grep: invalid option -- '${ch}'\nUsage: grep [-i] [-v] [-c] [-n] [-E] [-r] [-l] [-o] [-w] [-F] PATTERN [FILE...]`, 2);
      }
    } else if (pattern === null) pattern = a;
    else files.push(a);
  }
  if (pattern === null) return fail('Usage: grep [OPTION]... PATTERNS [FILE]...', 2);
  const re = toRegExp(pattern, { extended: f.E, ignoreCase: f.i, fixed: f.F, word: f.w, global: true });
  if (!re) return fail(`grep: Invalid regular expression: ${pattern}`, 2);

  const sources: { name: string; text: string }[] = [];
  const errors: string[] = [];
  if (files.length === 0 && !f.r) {
    if (ctx.stdin === null) return fail('grep: no input: name a file or pipe text into grep', 2);
    sources.push({ name: '(standard input)', text: ctx.stdin });
  }
  for (const file of files.length ? files : f.r ? ['.'] : []) {
    const full = abs(ctx, file);
    const node = ctx.machine.fs[full];
    if (!node) {
      errors.push(`grep: ${file}: No such file or directory`);
    } else if (node.type === 'dir') {
      if (!f.r) {
        errors.push(`grep: ${file}: Is a directory`);
        continue;
      }
      for (const p of descendants(ctx.machine.fs, full)) {
        const child = ctx.machine.fs[p];
        if (child.type !== 'file') continue;
        const shown = file === '.' ? p.slice(full === '/' ? 1 : full.length + 1) : `${file.replace(/\/$/, '')}${p.slice(full.length)}`;
        if (canRead(child, ctx.user, ctx.root)) sources.push({ name: shown, text: child.content ?? '' });
        else errors.push(`grep: ${shown}: Permission denied`);
      }
    } else {
      const r = readFile(ctx, 'grep', file);
      if (r.ok) sources.push({ name: file, text: r.content });
      else errors.push(r.error);
    }
  }

  const showName = (sources.length > 1 || f.r) && !f.h;
  const out: string[] = [];
  let any = false;
  for (const s of sources) {
    let count = 0;
    splitLines(s.text).forEach((line, idx) => {
      re.lastIndex = 0;
      const hit = re.test(line);
      if (hit === f.v) return;
      count++;
      if (f.c || f.l) return;
      const prefix = (showName ? `${s.name}:` : '') + (f.n ? `${idx + 1}:` : '');
      if (f.o && !f.v) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) if (m[0] !== '') out.push(prefix + m[0]);
      } else out.push(prefix + line);
    });
    if (count > 0) any = true;
    if (f.c) out.push((showName ? `${s.name}:` : '') + count);
    else if (f.l && count > 0) out.push(s.name);
  }
  return { out: [...errors, ...out].join('\n'), code: errors.length ? 2 : any ? 0 : 1 };
};

const echo: Command = (ctx) => {
  const args = ctx.args[0] === '-n' || ctx.args[0] === '-e' ? ctx.args.slice(1) : ctx.args;
  return ok(args.join(' '));
};

const stat: Command = (ctx) => {
  if (ctx.args.length === 0) return fail('stat: missing operand');
  const out: string[] = [];
  let code = 0;
  for (const a of ctx.args) {
    const node = ctx.machine.fs[abs(ctx, a)];
    if (!node) {
      out.push(`stat: cannot statx '${a}': No such file or directory`);
      code = 1;
      continue;
    }
    out.push(
      `  File: ${a}\n  Size: ${node.type === 'dir' ? 4096 : (node.content ?? '').length}\t${node.type === 'dir' ? 'directory' : 'regular file'}\nAccess: (0${octal(node.mode)}/${modeString(node)})  Uid: (${node.owner})   Gid: (${node.group})`,
    );
  }
  return { out: out.join('\n'), code };
};

const chmod: Command = (ctx) => {
  const recursive = ctx.args.includes('-R');
  const args = ctx.args.filter((a) => a !== '-R' && a !== '-v');
  const [mode, ...files] = args;
  if (!mode || files.length === 0) return fail("chmod: missing operand\nUsage: chmod [-R] MODE FILE...   (MODE is octal like 600 or symbolic like u+x,go-rwx)");
  const errors: string[] = [];
  for (const f of files) {
    const full = abs(ctx, f);
    const node = ctx.machine.fs[full];
    if (!node) {
      errors.push(`chmod: cannot access '${f}': No such file or directory`);
      continue;
    }
    const targets = recursive && node.type === 'dir' ? [full, ...descendants(ctx.machine.fs, full)] : [full];
    for (const t of targets) {
      const n = ctx.machine.fs[t];
      if (!ctx.root && n.owner !== ctx.user) {
        errors.push(`chmod: changing permissions of '${t === full ? f : t}': Operation not permitted`);
        continue;
      }
      const next = applyChmod(n.mode, mode, n.type === 'dir');
      if (next === null) return fail(`chmod: invalid mode: '${mode}'`);
      n.mode = next;
    }
  }
  return { out: errors.join('\n'), code: errors.length ? 1 : 0 };
};

const chown: Command = (ctx) => {
  const args = ctx.args.filter((a) => a !== '-R');
  const [spec, ...files] = args;
  if (!spec || files.length === 0) return fail('chown: missing operand\nUsage: chown OWNER[:GROUP] FILE...');
  if (!ctx.root) return fail(`chown: changing ownership of '${files[0]}': Operation not permitted`);
  const [owner, group] = spec.split(':');
  for (const f of files) {
    const node = ctx.machine.fs[abs(ctx, f)];
    if (!node) return fail(`chown: cannot access '${f}': No such file or directory`);
    if (owner) node.owner = owner;
    if (group) node.group = group;
  }
  return ok();
};

function parseSubstitute(script: string): { find: string; replace: string; flags: string } | null {
  if (script[0] !== 's' || script.length < 4) return null;
  const d = script[1];
  const parts: string[] = [''];
  for (let i = 2; i < script.length; i++) {
    if (script[i] === '\\' && script[i + 1] === d) {
      parts[parts.length - 1] += d;
      i++;
    } else if (script[i] === d) parts.push('');
    else parts[parts.length - 1] += script[i];
  }
  if (parts.length !== 3) return null;
  return { find: parts[0], replace: parts[1], flags: parts[2] };
}

/** Converts a sed replacement (\\1, &) to JavaScript's replacement syntax ($1, $&). */
function jsReplacement(rep: string): string {
  let out = '';
  for (let i = 0; i < rep.length; i++) {
    const ch = rep[i];
    if (ch === '\\' && i + 1 < rep.length) {
      const n = rep[++i];
      if (/[1-9]/.test(n)) out += '$' + n;
      else if (n === 'n') out += '\n';
      else out += n === '$' ? '$$' : n;
    } else if (ch === '&') out += '$&';
    else if (ch === '$') out += '$$';
    else out += ch;
  }
  return out;
}

const sed: Command = (ctx) => {
  let inPlace = false;
  let extended = false;
  let quiet = false;
  const rest: string[] = [];
  for (let i = 0; i < ctx.args.length; i++) {
    const a = ctx.args[i];
    if (a === '-i' || a === '--in-place') inPlace = true;
    else if (a === '-E' || a === '-r') extended = true;
    else if (a === '-n') quiet = true;
    else if (a === '-e') rest.unshift(ctx.args[++i] ?? '');
    else rest.push(a);
  }
  const script = rest.shift();
  if (!script) return fail("Usage: sed [-i] [-E] 's/FIND/REPLACE/[g]' [FILE]   or   sed [-i] '/PATTERN/d' [FILE]");
  const sub = parseSubstitute(script);
  const del = /^\/(.+)\/([dp])$/.exec(script);
  if (!sub && !del) return fail(`sed: -e expression #1: unknown command. This lab supports s/find/replace/[g] and /pattern/d and /pattern/p`);
  const re = sub
    ? toRegExp(sub.find, { extended, ignoreCase: /[Ii]/.test(sub.flags), global: sub.flags.includes('g') })
    : toRegExp(del![1], { extended });
  if (!re) return fail('sed: -e expression #1: invalid regular expression');
  const replacement = sub ? jsReplacement(sub.replace) : '';

  const transform = (text: string): string => {
    const out: string[] = [];
    for (const line of splitLines(text)) {
      if (sub) out.push(line.replace(re, replacement));
      else if (del![2] === 'd') {
        if (!re.test(line)) out.push(line);
      } else if (re.test(line)) out.push(line, ...(quiet ? [] : [line]));
      else if (!quiet) out.push(line);
    }
    return out.join('\n');
  };

  if (inPlace) {
    if (rest.length === 0) return fail('sed: no input files');
    for (const f of rest) {
      const r = readFile(ctx, 'sed', f);
      if (!r.ok) return fail(r.error.replace('sed: ', "sed: can't read "));
      const next = transform(r.content);
      const err = writeFile(ctx, 'sed', f, next + (r.content.endsWith('\n') ? '\n' : ''));
      if (err) return fail(`sed: couldn't open temporary file: Permission denied (${f})`, 4);
    }
    return ok();
  }
  const input = gatherInput(ctx, 'sed', rest);
  if (!input) return fail('sed: no input files');
  return { out: [...input.errors, transform(input.text)].join('\n'), code: input.errors.length ? 2 : 0 };
};

const touch: Command = (ctx) => {
  if (ctx.args.length === 0) return fail('touch: missing file operand');
  for (const f of ctx.args) {
    if (ctx.machine.fs[abs(ctx, f)]) continue;
    const err = writeFile(ctx, 'touch', f, '');
    if (err) return fail(err.replace(`touch: ${f}`, `touch: cannot touch '${f}'`));
  }
  return ok();
};

const mkdir: Command = (ctx) => {
  const parents = ctx.args.includes('-p');
  const dirs = ctx.args.filter((a) => a !== '-p');
  if (dirs.length === 0) return fail('mkdir: missing operand');
  const make = (c: Ctx, full: string, shown: string): string | null => {
    const fs = c.machine.fs;
    if (fs[full]) return parents && fs[full].type === 'dir' ? null : `mkdir: cannot create directory '${shown}': File exists`;
    const parent = parentOf(full);
    if (!fs[parent]) {
      if (!parents) return `mkdir: cannot create directory '${shown}': No such file or directory`;
      const e = make(c, parent, shown);
      if (e) return e;
    }
    if (!canWrite(fs[parent], c.user, c.root)) return `mkdir: cannot create directory '${shown}': Permission denied`;
    const owner = c.root ? 'root' : c.user;
    fs[full] = { type: 'dir', mode: 0o755, owner, group: owner };
    return null;
  };
  for (const d of dirs) {
    const e = make(ctx, abs(ctx, d), d);
    if (e) return fail(e);
  }
  return ok();
};

const rm: Command = (ctx) => {
  const { flags, rest, bad } = splitFlags(ctx.args, 'rfR');
  if (bad) return fail(`rm: invalid option -- '${bad}'`);
  if (rest.length === 0) return fail('rm: missing operand');
  const fs = ctx.machine.fs;
  for (const f of rest) {
    const full = abs(ctx, f);
    const node = fs[full];
    if (!node) {
      if (flags.has('f')) continue;
      return fail(`rm: cannot remove '${f}': No such file or directory`);
    }
    if (full === '/' || parentOf(full) === '/') return fail(`rm: refusing to remove '${f}': protected in this lab`);
    if (node.type === 'dir' && !flags.has('r') && !flags.has('R')) return fail(`rm: cannot remove '${f}': Is a directory`);
    if (!canWrite(fs[parentOf(full)], ctx.user, ctx.root)) return fail(`rm: cannot remove '${f}': Permission denied`);
    for (const p of [full, ...descendants(fs, full)]) delete fs[p];
  }
  return ok();
};

const cp: Command = (ctx) => {
  const args = ctx.args.filter((a) => !a.startsWith('-'));
  if (args.length !== 2) return fail('cp: usage: cp SOURCE DEST');
  const r = readFile(ctx, 'cp', args[0]);
  if (!r.ok) return fail(r.error.replace(`cp: ${args[0]}`, `cp: cannot open '${args[0]}'`));
  let dest = args[1];
  const destNode = ctx.machine.fs[abs(ctx, dest)];
  if (destNode?.type === 'dir') dest = `${dest.replace(/\/$/, '')}/${baseName(abs(ctx, args[0]))}`;
  const err = writeFile(ctx, 'cp', dest, r.content);
  return err ? fail(err.replace(`cp: ${dest}`, `cp: cannot create regular file '${dest}'`)) : ok();
};

export const fileCommands: Record<string, Command> = {
  pwd,
  cd,
  ls,
  cat,
  head: headTail('head'),
  tail: headTail('tail'),
  wc,
  sort,
  uniq,
  cut,
  awk,
  grep,
  egrep: (ctx) => grep({ ...ctx, args: ['-E', ...ctx.args] }),
  echo,
  stat,
  chmod,
  chown,
  sed,
  touch,
  mkdir,
  rm,
  cp,
};
