// Public surface of the terminal engine: scenario builders, objective helpers and the grader.
import { parseSshdConfig, SSHD_DEFAULTS } from './common';
import { buildFs, homeOf, type FileSpec } from './fs';
import { emptyIptables, evalChain, type IptPacket } from './iptables';
import type { Chain, Listener, Machine, Objective, Process, RanCommand, TermState, Unit, World } from './types';

export * from './types';
export { execute, prompt, complete, tokenize, COMMAND_NAMES } from './shell';
export { evalChain, formatRule, emptyIptables } from './iptables';
export { encodeCert, decodeCert } from './openssl';
export { sha256, sha1 } from './hash';
export { buildFs } from './fs';

export interface MachineSpec {
  hostname: string;
  ip: string;
  os?: string;
  files?: Record<string, FileSpec>;
  sudoers?: string[];
  listeners?: Listener[];
  processes?: Process[];
  connections?: Machine['connections'];
  units?: Record<string, Omit<Unit, 'listeners' | 'processes'> & { listeners?: Listener[]; processes?: Process[] }>;
  iptables?: Machine['iptables'];
  sshUsers?: Machine['sshUsers'];
}

export function buildMachine(spec: MachineSpec): Machine {
  const fs = buildFs({ '/etc': { dir: true }, '/tmp': { dir: true, mode: 0o777 }, '/var/log': { dir: true }, '/root': { dir: true, mode: 0o700 }, ...(spec.files ?? {}) });
  const units: Record<string, Unit> = {};
  const listeners = [...(spec.listeners ?? [])];
  const processes = [...(spec.processes ?? [])];
  for (const [key, u] of Object.entries(spec.units ?? {})) {
    const unit: Unit = { description: u.description, active: u.active, enabled: u.enabled, listeners: (u.listeners ?? []).map((l) => ({ ...l, unit: key })), processes: u.processes ?? [] };
    units[key] = unit;
    if (unit.active) {
      listeners.push(...unit.listeners);
      processes.push(...unit.processes);
      for (const l of unit.listeners) {
        if (!processes.some((p) => p.pid === l.pid)) processes.push({ pid: l.pid, user: 'root', cmd: `/usr/sbin/${l.program}` });
      }
    }
  }
  return {
    hostname: spec.hostname,
    ip: spec.ip,
    os: spec.os ?? 'Ubuntu 22.04.4 LTS',
    fs,
    sudoers: spec.sudoers ?? [],
    listeners,
    connections: spec.connections ?? [],
    processes,
    units,
    iptables: spec.iptables ?? emptyIptables(),
    sshUsers: spec.sshUsers ?? {},
    sshdEffective: fs['/etc/ssh/sshd_config']?.content ?? '',
  };
}

export function createState(world: World, start: { machine: string; user: string; cwd?: string }): TermState {
  return {
    world,
    sessions: [{ machine: start.machine, user: start.user, cwd: start.cwd ?? homeOf(start.user) }],
    history: [],
    events: [],
    entropy: 1,
  };
}

// ---------- helpers for writing objective checks ----------

/** Every command that exited 0, across the whole session. */
export function succeeded(state: TermState): RanCommand[] {
  return state.history.flatMap((h) => h.commands).filter((c) => c.code === 0);
}

/** True when a command with this name ran successfully and its arguments satisfy `pred`. */
export function ran(state: TermState, name: string, pred: (args: string[], cmd: RanCommand) => boolean = () => true): boolean {
  return succeeded(state).some((c) => c.name === name && pred(c.args, c));
}

export function fileOf(state: TermState, machine: string, path: string) {
  return state.world.machines[machine]?.fs[path];
}

export function modeOf(state: TermState, machine: string, path: string): number | null {
  const node = fileOf(state, machine, path);
  return node ? node.mode & 0o777 : null;
}

export function listening(state: TermState, machine: string, port: number, proto: 'tcp' | 'udp' = 'tcp'): boolean {
  return state.world.machines[machine].listeners.some((l) => l.port === port && l.proto === proto);
}

export function fwVerdict(state: TermState, machine: string, pkt: IptPacket, chain: Chain = 'INPUT') {
  return evalChain(state.world.machines[machine].iptables, chain, pkt).verdict;
}

/** The sshd settings the daemon is actually running with (config as of its last restart). */
export function runningSshd(state: TermState, machine: string): Record<string, string> {
  return { ...SSHD_DEFAULTS, ...parseSshdConfig(state.world.machines[machine].sshdEffective) };
}

export interface ObjectiveStatus {
  id: string;
  text: string;
  done: boolean;
}

export function gradeObjectives(objectives: Objective[], state: TermState): { statuses: ObjectiveStatus[]; done: number; total: number; complete: boolean } {
  const statuses = objectives.map((o) => {
    let done = false;
    try {
      done = o.check(state);
    } catch {
      done = false;
    }
    return { id: o.id, text: o.text, done };
  });
  const done = statuses.filter((s) => s.done).length;
  return { statuses, done, total: objectives.length, complete: done === objectives.length };
}

/** The next hint for the first unfinished objective. `used` counts hints already shown per objective id. */
export function nextHint(objectives: Objective[], state: TermState, used: Record<string, number>): { objectiveId: string; hint: string; index: number; total: number } | null {
  const pending = objectives.find((o) => {
    try {
      return !o.check(state);
    } catch {
      return true;
    }
  });
  if (!pending) return null;
  const index = Math.min(used[pending.id] ?? 0, pending.hints.length - 1);
  return { objectiveId: pending.id, hint: pending.hints[index], index, total: pending.hints.length };
}

export interface TerminalLab {
  intro: string[];
  /** Builds a fresh world for each attempt. */
  build: () => TermState;
  objectives: Objective[];
}
