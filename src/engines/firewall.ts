// Firewall / ACL evaluator: ordered rules, first match wins, implicit deny at the end.
import { cidrContains, ipInCidr, isValidCidr, parsePorts, portInSpec, portsContain } from './net';

export type FwAction = 'allow' | 'deny';
export type FwProto = 'tcp' | 'udp' | 'icmp' | 'any';

export interface FwRule {
  id: string;
  action: FwAction;
  proto: FwProto;
  /** "any", an address, or CIDR. */
  src: string;
  dst: string;
  /** "any", a port, a range "8000-8100" or a list "80,443". Ignored for ICMP. */
  port: string;
  note?: string;
}

export interface Packet {
  proto: 'tcp' | 'udp' | 'icmp';
  src: string;
  dst: string;
  port?: number;
}

export interface Verdict {
  action: FwAction;
  /** Index of the matching rule, or -1 when nothing matched and the implicit deny applied. */
  matchedIndex: number;
  matchedRuleId: string | null;
  implicit: boolean;
}

export interface FwTest {
  id: string;
  label: string;
  packet: Packet;
  expect: FwAction;
  why: string;
}

export function ruleMatches(rule: FwRule, packet: Packet): boolean {
  if (rule.proto !== 'any' && rule.proto !== packet.proto) return false;
  if (!ipInCidr(packet.src, rule.src)) return false;
  if (!ipInCidr(packet.dst, rule.dst)) return false;
  if (packet.proto === 'icmp') {
    // ICMP has no ports: a rule that names a specific port cannot match it.
    return isAnyPort(rule.port);
  }
  if (packet.port === undefined) return isAnyPort(rule.port);
  return portInSpec(packet.port, rule.port);
}

function isAnyPort(spec: string): boolean {
  const r = parsePorts(spec);
  return !!r && r.length === 1 && r[0].from === 0 && r[0].to === 65535;
}

export function evaluatePacket(rules: FwRule[], packet: Packet): Verdict {
  for (let i = 0; i < rules.length; i++) {
    if (ruleMatches(rules[i], packet)) {
      return { action: rules[i].action, matchedIndex: i, matchedRuleId: rules[i].id, implicit: false };
    }
  }
  return { action: 'deny', matchedIndex: -1, matchedRuleId: null, implicit: true };
}

export function validateRule(rule: FwRule): string[] {
  const errors: string[] = [];
  if (!isValidCidr(rule.src)) errors.push(`Source "${rule.src}" is not "any", an IPv4 address or CIDR.`);
  if (!isValidCidr(rule.dst)) errors.push(`Destination "${rule.dst}" is not "any", an IPv4 address or CIDR.`);
  if (parsePorts(rule.port) === null) errors.push(`Port "${rule.port}" is not "any", a port, a range or a comma list.`);
  if (rule.proto === 'icmp' && !isAnyPort(rule.port)) errors.push('ICMP has no ports: set the port to "any".');
  return errors;
}

export interface FwTestResult {
  test: FwTest;
  verdict: Verdict;
  pass: boolean;
}

export interface FwGrade {
  results: FwTestResult[];
  passed: number;
  total: number;
  allPassed: boolean;
  invalid: { ruleId: string; errors: string[] }[];
}

export function gradeFirewall(rules: FwRule[], tests: FwTest[]): FwGrade {
  const invalid = rules
    .map((r) => ({ ruleId: r.id, errors: validateRule(r) }))
    .filter((x) => x.errors.length > 0);
  const results = tests.map((test) => {
    const verdict = evaluatePacket(rules, test.packet);
    return { test, verdict, pass: verdict.action === test.expect };
  });
  const passed = results.filter((r) => r.pass).length;
  return { results, passed, total: tests.length, allPassed: passed === tests.length && invalid.length === 0, invalid };
}

function protoCovers(outer: FwProto, inner: FwProto): boolean {
  return outer === 'any' || outer === inner;
}

/** True when `earlier` matches every packet that `later` could match. */
export function ruleCovers(earlier: FwRule, later: FwRule): boolean {
  if (!protoCovers(earlier.proto, later.proto)) return false;
  if (!cidrContains(earlier.src, later.src) || !cidrContains(earlier.dst, later.dst)) return false;
  if (later.proto === 'icmp') return isAnyPort(earlier.port);
  if (later.proto === 'any' && !isAnyPort(earlier.port)) return false;
  return portsContain(earlier.port, later.port);
}

export interface Shadow {
  index: number;
  shadowedBy: number;
  /** True when the hidden rule has the opposite action, which usually means a real bug. */
  conflict: boolean;
}

/** Rules that can never fire because an earlier rule already matches everything they match. */
export function findShadowedRules(rules: FwRule[]): Shadow[] {
  const out: Shadow[] = [];
  for (let j = 1; j < rules.length; j++) {
    for (let i = 0; i < j; i++) {
      if (ruleCovers(rules[i], rules[j])) {
        out.push({ index: j, shadowedBy: i, conflict: rules[i].action !== rules[j].action });
        break;
      }
    }
  }
  return out;
}

export function moveRule<T>(rules: T[], from: number, to: number): T[] {
  if (from < 0 || from >= rules.length || to < 0 || to >= rules.length || from === to) return rules.slice();
  const next = rules.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function describePacket(p: Packet): string {
  const port = p.proto === 'icmp' || p.port === undefined ? '' : `:${p.port}`;
  return `${p.proto.toUpperCase()} ${p.src} → ${p.dst}${port}`;
}
