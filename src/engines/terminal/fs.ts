// Simulated filesystem helpers: path resolution, permissions, and a compact builder for lab scenarios.
import type { FileNode, Fs } from './types';

export function homeOf(user: string): string {
  return user === 'root' ? '/root' : `/home/${user}`;
}

export function resolvePath(cwd: string, path: string, user: string): string {
  let p = path;
  if (p === '~' || p.startsWith('~/')) p = homeOf(user) + p.slice(1);
  if (!p.startsWith('/')) p = `${cwd}/${p}`;
  const out: string[] = [];
  for (const part of p.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return '/' + out.join('/');
}

export function parentOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

export function baseName(path: string): string {
  return path === '/' ? '/' : path.slice(path.lastIndexOf('/') + 1);
}

export function children(fs: Fs, dir: string): string[] {
  return Object.keys(fs)
    .filter((p) => p !== '/' && parentOf(p) === dir)
    .sort();
}

export function descendants(fs: Fs, dir: string): string[] {
  const prefix = dir === '/' ? '/' : dir + '/';
  return Object.keys(fs)
    .filter((p) => p.startsWith(prefix))
    .sort();
}

function bits(node: FileNode, user: string): number {
  if (node.owner === user) return (node.mode >> 6) & 7;
  if (node.group === user) return (node.mode >> 3) & 7;
  return node.mode & 7;
}

export function canRead(node: FileNode, user: string, root: boolean): boolean {
  return root || (bits(node, user) & 4) !== 0;
}

export function canWrite(node: FileNode, user: string, root: boolean): boolean {
  return root || (bits(node, user) & 2) !== 0;
}

export function modeString(node: FileNode): string {
  const rwx = (n: number) => `${n & 4 ? 'r' : '-'}${n & 2 ? 'w' : '-'}${n & 1 ? 'x' : '-'}`;
  return (node.type === 'dir' ? 'd' : '-') + rwx(node.mode >> 6) + rwx(node.mode >> 3) + rwx(node.mode);
}

export function octal(mode: number): string {
  return (mode & 0o7777).toString(8).padStart(3, '0');
}

export interface FileSpec {
  content?: string;
  mode?: number;
  owner?: string;
  group?: string;
  dir?: boolean;
}

/** Builds a filesystem from a flat spec, creating parent directories (root-owned, 755) as needed. */
export function buildFs(spec: Record<string, FileSpec>): Fs {
  const fs: Fs = { '/': { type: 'dir', mode: 0o755, owner: 'root', group: 'root' } };
  const ensureDir = (path: string, owner: string) => {
    if (path === '/' || fs[path]) return;
    ensureDir(parentOf(path), owner);
    fs[path] = { type: 'dir', mode: 0o755, owner, group: owner };
  };
  for (const [path, s] of Object.entries(spec)) {
    const owner = s.owner ?? 'root';
    const homeMatch = /^\/home\/([^/]+)/.exec(path);
    const dirOwner = homeMatch ? homeMatch[1] : 'root';
    if (homeMatch) {
      ensureDir('/home', 'root');
      ensureDir(`/home/${homeMatch[1]}`, dirOwner);
    }
    ensureDir(parentOf(path), dirOwner);
    fs[path] = s.dir
      ? { type: 'dir', mode: s.mode ?? 0o755, owner, group: s.group ?? owner }
      : { type: 'file', mode: s.mode ?? 0o644, owner, group: s.group ?? owner, content: s.content ?? '' };
  }
  return fs;
}

/**
 * Applies a chmod mode string to existing bits. Accepts octal ("600", "0755")
 * and symbolic clauses ("u+x", "go-rwx", "a=r", "+x"). Returns null when the mode is invalid.
 */
export function applyChmod(current: number, spec: string, isDir: boolean): number | null {
  if (/^[0-7]{3,4}$/.test(spec)) return parseInt(spec, 8);
  let mode = current;
  for (const clause of spec.split(',')) {
    const m = /^([ugoa]*)([+\-=])([rwxX]*)$/.exec(clause);
    if (!m) return null;
    const who = m[1] === '' || m[1].includes('a') ? 'ugo' : m[1];
    let perm = 0;
    if (m[3].includes('r')) perm |= 4;
    if (m[3].includes('w')) perm |= 2;
    if (m[3].includes('x')) perm |= 1;
    if (m[3].includes('X') && (isDir || (current & 0o111) !== 0)) perm |= 1;
    for (const w of who) {
      const shift = w === 'u' ? 6 : w === 'g' ? 3 : 0;
      const mask = 7 << shift;
      if (m[2] === '+') mode |= perm << shift;
      else if (m[2] === '-') mode &= ~(perm << shift);
      else mode = (mode & ~mask) | (perm << shift);
    }
  }
  return mode & 0o7777;
}
