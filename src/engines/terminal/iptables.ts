// iptables: rule parsing, listing, and the packet evaluator used by nmap, ssh and lab objectives.
import { formatCidr, ipInCidr, isValidCidr, parsePorts, portInSpec } from '../net';
import { fail, ok, pad } from './common';
import type { Chain, Command, Iptables, IptRule, Target } from './types';

const CHAINS: Chain[] = ['INPUT', 'FORWARD', 'OUTPUT'];
const isChain = (s: string | undefined): s is Chain => !!s && (CHAINS as string[]).includes(s);
const VERSION = 'iptables v1.8.7 (nf_tables)';

export function emptyIptables(): Iptables {
  return { policy: { INPUT: 'ACCEPT', FORWARD: 'ACCEPT', OUTPUT: 'ACCEPT' }, chains: { INPUT: [], FORWARD: [], OUTPUT: [] } };
}

export interface IptPacket {
  proto: 'tcp' | 'udp' | 'icmp';
  src: string;
  dst?: string;
  dport?: number;
  sport?: number;
  /** Connection tracking state. New connections by default. */
  state?: 'NEW' | 'ESTABLISHED' | 'RELATED' | 'INVALID';
  iface?: string;
}

export function ruleMatchesPacket(rule: IptRule, pkt: IptPacket): boolean {
  if (rule.proto && rule.proto !== 'all' && rule.proto !== pkt.proto) return false;
  if (rule.src && ipInCidr(pkt.src, rule.src) === !!rule.srcNeg) return false;
  if (rule.dst) {
    if (pkt.dst === undefined) return false;
    if (ipInCidr(pkt.dst, rule.dst) === !!rule.dstNeg) return false;
  }
  if (rule.dport && (pkt.dport === undefined || !portInSpec(pkt.dport, rule.dport))) return false;
  if (rule.sport && (pkt.sport === undefined || !portInSpec(pkt.sport, rule.sport))) return false;
  if (rule.inIface && rule.inIface !== (pkt.iface ?? 'eth0')) return false;
  if (rule.state && !rule.state.includes(pkt.state ?? 'NEW')) return false;
  return true;
}

/** Walks a chain top-down. LOG is non-terminating; the chain policy applies when nothing matches. */
export function evalChain(ipt: Iptables, chain: Chain, pkt: IptPacket): { verdict: 'ACCEPT' | 'DROP' | 'REJECT'; index: number } {
  const rules = ipt.chains[chain];
  for (let i = 0; i < rules.length; i++) {
    if (rules[i].target === 'LOG') continue;
    if (ruleMatchesPacket(rules[i], pkt)) return { verdict: rules[i].target as 'ACCEPT' | 'DROP' | 'REJECT', index: i };
  }
  return { verdict: ipt.policy[chain], index: -1 };
}

export function formatRule(chain: Chain, r: IptRule): string {
  const parts = [`-A ${chain}`];
  if (r.src) parts.push(`${r.srcNeg ? '! ' : ''}-s ${formatCidr(r.src)}`);
  if (r.dst) parts.push(`${r.dstNeg ? '! ' : ''}-d ${formatCidr(r.dst)}`);
  if (r.inIface) parts.push(`-i ${r.inIface}`);
  if (r.outIface) parts.push(`-o ${r.outIface}`);
  if (r.proto && r.proto !== 'all') parts.push(`-p ${r.proto}`);
  if (r.sport || r.dport) {
    const multi = (r.dport ?? '').includes(',') || (r.sport ?? '').includes(',');
    parts.push(`-m ${multi ? 'multiport' : r.proto}`);
    if (r.sport) parts.push(`${multi ? '--sports' : '--sport'} ${r.sport}`);
    if (r.dport) parts.push(`${multi ? '--dports' : '--dport'} ${r.dport}`);
  }
  if (r.state) {
    parts.push(r.stateModule === 'state' ? `-m state --state ${r.state.join(',')}` : `-m conntrack --ctstate ${r.state.join(',')}`);
  }
  if (r.comment) parts.push(`-m comment --comment "${r.comment}"`);
  parts.push(`-j ${r.target}`);
  return parts.join(' ');
}

function listChain(ipt: Iptables, chain: Chain, lineNumbers: boolean): string {
  const head = `Chain ${chain} (policy ${ipt.policy[chain]})`;
  const cols = `${lineNumbers ? 'num  ' : ''}target     prot opt source               destination`;
  const rows = ipt.chains[chain].map((r, i) => {
    const extra: string[] = [];
    if (r.inIface) extra.push(`in:${r.inIface}`);
    if (r.proto && (r.sport || r.dport)) {
      if (r.sport) extra.push(`${r.proto} spt:${r.sport}`);
      if (r.dport) extra.push(`${r.proto} ${r.dport.includes(',') ? 'dpts' : 'dpt'}:${r.dport}`);
    }
    if (r.state) extra.push(`${r.stateModule === 'state' ? 'state' : 'ctstate'} ${r.state.join(',')}`);
    if (r.comment) extra.push(`/* ${r.comment} */`);
    const src = (r.srcNeg ? '!' : '') + (r.src ? formatCidr(r.src) : '0.0.0.0/0');
    const dst = (r.dstNeg ? '!' : '') + (r.dst ? formatCidr(r.dst) : '0.0.0.0/0');
    return `${lineNumbers ? pad(String(i + 1), 5) : ''}${pad(r.target, 11)}${pad(r.proto ?? 'all', 5)}--  ${pad(src, 21)}${pad(dst, 21)}${extra.join(' ')}`.trimEnd();
  });
  return [head, cols, ...rows].join('\n');
}

type ParsedSpec = { rule: IptRule } | { error: string };

function parseRuleSpec(args: string[], needTarget: boolean): ParsedSpec {
  const rule: Partial<IptRule> = {};
  let negateNext = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const val = () => args[++i];
    if (a === '!') {
      negateNext = true;
      continue;
    }
    const neg = negateNext;
    negateNext = false;
    switch (a) {
      case '-p':
      case '--protocol': {
        const p = (val() ?? '').toLowerCase();
        if (!['tcp', 'udp', 'icmp', 'all'].includes(p)) return { error: `${VERSION}: unknown protocol "${p}" specified` };
        rule.proto = p as IptRule['proto'];
        break;
      }
      case '-s':
      case '--source':
      case '-d':
      case '--destination': {
        const addr = val() ?? '';
        if (!isValidCidr(addr) || addr === 'any') return { error: `${VERSION}: host/network \`${addr}' not found` };
        if (a === '-s' || a === '--source') {
          rule.src = addr;
          rule.srcNeg = neg || undefined;
        } else {
          rule.dst = addr;
          rule.dstNeg = neg || undefined;
        }
        break;
      }
      case '--dport':
      case '--destination-port':
      case '--sport':
      case '--source-port':
      case '--dports':
      case '--sports': {
        const spec = val() ?? '';
        if (rule.proto !== 'tcp' && rule.proto !== 'udp') return { error: `${VERSION}: unknown option "${a}"\n(port matches need -p tcp or -p udp first)` };
        if (parsePorts(spec) === null || spec === 'any') return { error: `${VERSION}: invalid port/service \`${spec}' specified` };
        if (a.startsWith('--d')) rule.dport = spec.replace('-', ':');
        else rule.sport = spec.replace('-', ':');
        break;
      }
      case '-i':
      case '--in-interface':
        rule.inIface = val();
        break;
      case '-o':
      case '--out-interface':
        rule.outIface = val();
        break;
      case '-m':
      case '--match': {
        const mod = val() ?? '';
        if (!['state', 'conntrack', 'multiport', 'tcp', 'udp', 'comment', 'icmp'].includes(mod)) {
          return { error: `${VERSION}: Couldn't load match \`${mod}': not available in this lab` };
        }
        break;
      }
      case '--state':
      case '--ctstate': {
        const states = (val() ?? '').toUpperCase().split(',');
        if (states.some((s) => !['NEW', 'ESTABLISHED', 'RELATED', 'INVALID'].includes(s))) {
          return { error: `${VERSION}: Bad ${a === '--state' ? 'state' : 'ctstate'} "${states.join(',')}"` };
        }
        rule.state = states;
        rule.stateModule = a === '--state' ? 'state' : 'conntrack';
        break;
      }
      case '--comment':
        rule.comment = val();
        break;
      case '-j':
      case '--jump': {
        const t = (val() ?? '').toUpperCase();
        if (!['ACCEPT', 'DROP', 'REJECT', 'LOG'].includes(t)) return { error: `${VERSION}: Couldn't load target \`${t}': No such file or directory` };
        rule.target = t as Target;
        break;
      }
      case '--log-prefix':
      case '--reject-with':
      case '--icmp-type':
        val();
        break;
      case '-n':
      case '-v':
      case '--line-numbers':
      case '-w':
        break;
      default:
        return { error: `${VERSION}: unknown option "${a}"\nTry \`iptables -h' for more information.` };
    }
  }
  if (!rule.target) {
    if (needTarget) return { error: `${VERSION}: no target given: add -j ACCEPT, -j DROP, -j REJECT or -j LOG` };
    rule.target = 'ACCEPT';
  }
  return { rule: rule as IptRule };
}

const USAGE = `Usage: iptables -[AI] chain rule-specification
       iptables -D chain rulenum | rule-specification
       iptables -[LS] [chain] [-n] [-v] [--line-numbers]
       iptables -F [chain]
       iptables -P chain ACCEPT|DROP
Rule options: -p tcp|udp|icmp  -s addr[/mask]  -d addr[/mask]  --dport port[:port]  --sport port
              -i iface  -m conntrack --ctstate NEW,ESTABLISHED,RELATED  -m multiport --dports a,b
              -j ACCEPT|DROP|REJECT|LOG
Rules are checked top-down; the first match wins, then the chain policy applies.`;

export const iptables: Command = (ctx) => {
  const args = ctx.args.slice();
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') return ok(USAGE);
  if (args[0] === '-V' || args[0] === '--version') return ok(VERSION);
  if (!ctx.root) return fail(`${VERSION}: Could not fetch rule set generation id: Permission denied (you must be root)`, 4);
  if (args[0] === '-t') {
    if (args[1] !== 'filter') return fail(`${VERSION}: table \`${args[1] ?? ''}' is not available in this lab (only "filter")`, 3);
    args.splice(0, 2);
  }
  const ipt = ctx.machine.iptables;
  const cmd = args[0];
  const rest = args.slice(1);

  if (cmd === '-L' || cmd === '--list' || cmd === '-S' || cmd === '--list-rules') {
    const chainArg = rest.find((a) => !a.startsWith('-'));
    if (chainArg && !isChain(chainArg)) return fail(`${VERSION}: No chain/target/match by that name.`);
    const chains = chainArg ? [chainArg as Chain] : CHAINS;
    if (cmd === '-S' || cmd === '--list-rules') {
      const lines = [...chains.map((c) => `-P ${c} ${ipt.policy[c]}`), ...chains.flatMap((c) => ipt.chains[c].map((r) => formatRule(c, r)))];
      return ok(lines.join('\n'));
    }
    const numbered = rest.includes('--line-numbers');
    return ok(chains.map((c) => listChain(ipt, c, numbered)).join('\n\n'));
  }

  if (cmd === '-F' || cmd === '--flush') {
    if (rest[0] && !isChain(rest[0])) return fail(`${VERSION}: No chain/target/match by that name.`);
    for (const c of rest[0] ? [rest[0] as Chain] : CHAINS) ipt.chains[c] = [];
    return ok();
  }

  if (cmd === '-P' || cmd === '--policy') {
    const [chain, target] = rest;
    if (!isChain(chain)) return fail(`${VERSION}: Bad built-in chain name: ${chain ?? ''}`);
    const t = (target ?? '').toUpperCase();
    if (t !== 'ACCEPT' && t !== 'DROP') return fail(`${VERSION}: Bad policy name. Policies are ACCEPT or DROP.`);
    ipt.policy[chain] = t;
    return ok();
  }

  if (cmd === '-A' || cmd === '--append' || cmd === '-I' || cmd === '--insert' || cmd === '-C' || cmd === '--check') {
    const chain = rest[0];
    if (!isChain(chain)) return fail(`${VERSION}: No chain/target/match by that name.`);
    let specArgs = rest.slice(1);
    let position = 1;
    if ((cmd === '-I' || cmd === '--insert') && /^\d+$/.test(specArgs[0] ?? '')) {
      position = Number(specArgs[0]);
      specArgs = specArgs.slice(1);
    }
    const parsed = parseRuleSpec(specArgs, true);
    if ('error' in parsed) return fail(parsed.error, 2);
    const rules = ipt.chains[chain];
    if (cmd === '-C' || cmd === '--check') {
      const wanted = formatRule(chain, parsed.rule);
      return rules.some((r) => formatRule(chain, r) === wanted) ? ok() : fail('iptables: Bad rule (does a matching rule exist in that chain?).');
    }
    if (cmd === '-A' || cmd === '--append') rules.push(parsed.rule);
    else {
      if (position < 1 || position > rules.length + 1) return fail('iptables: Index of insertion too big.');
      rules.splice(position - 1, 0, parsed.rule);
    }
    return ok();
  }

  if (cmd === '-D' || cmd === '--delete') {
    const chain = rest[0];
    if (!isChain(chain)) return fail(`${VERSION}: No chain/target/match by that name.`);
    const rules = ipt.chains[chain];
    if (/^\d+$/.test(rest[1] ?? '')) {
      const n = Number(rest[1]);
      if (n < 1 || n > rules.length) return fail('iptables: Index of deletion too big.');
      rules.splice(n - 1, 1);
      return ok();
    }
    const parsed = parseRuleSpec(rest.slice(1), true);
    if ('error' in parsed) return fail(parsed.error, 2);
    const wanted = formatRule(chain, parsed.rule);
    const idx = rules.findIndex((r) => formatRule(chain, r) === wanted);
    if (idx < 0) return fail('iptables: Bad rule (does a matching rule exist in that chain?).');
    rules.splice(idx, 1);
    return ok();
  }

  return fail(`${VERSION}: unknown option "${cmd}"\nTry \`iptables -h' for more information.`, 2);
};
