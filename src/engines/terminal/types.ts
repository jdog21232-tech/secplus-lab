// Data model for the simulated terminal. Everything here is plain JSON so the state can be cloned per command.

export interface FileNode {
  type: 'file' | 'dir';
  /** Permission bits, e.g. 0o644. */
  mode: number;
  owner: string;
  group: string;
  content?: string;
}

export type Fs = Record<string, FileNode>;

export interface Listener {
  proto: 'tcp' | 'udp';
  /** Bind address: "0.0.0.0" for all interfaces or "127.0.0.1" for loopback only. */
  addr: string;
  port: number;
  pid: number;
  program: string;
  /** nmap service name, e.g. "ssh". */
  service: string;
  /** nmap -sV version string. */
  version?: string;
  /** systemd unit that owns this socket, if any. */
  unit?: string;
}

export interface Connection {
  proto: 'tcp' | 'udp';
  local: string;
  remote: string;
  state: string;
  pid: number;
  program: string;
}

export interface Process {
  pid: number;
  user: string;
  cmd: string;
}

export interface Unit {
  description: string;
  active: boolean;
  enabled: boolean;
  /** Sockets and processes to bring back on `systemctl start`. */
  listeners: Listener[];
  processes: Process[];
}

export type Chain = 'INPUT' | 'FORWARD' | 'OUTPUT';
export type Target = 'ACCEPT' | 'DROP' | 'REJECT' | 'LOG';

export interface IptRule {
  proto?: 'tcp' | 'udp' | 'icmp' | 'all';
  src?: string;
  srcNeg?: boolean;
  dst?: string;
  dstNeg?: boolean;
  dport?: string;
  sport?: string;
  inIface?: string;
  outIface?: string;
  /** Connection states, e.g. ["ESTABLISHED", "RELATED"]. */
  state?: string[];
  /** Which match module the states came from, only used to print the rule back. */
  stateModule?: 'state' | 'conntrack';
  comment?: string;
  target: Target;
}

export interface Iptables {
  policy: Record<Chain, 'ACCEPT' | 'DROP'>;
  chains: Record<Chain, IptRule[]>;
}

export interface SshUser {
  /** Key ids (the body line of the simulated private key file) accepted for this account. */
  keys: string[];
  /** Whether the account has a password the lab operator knows. */
  password: boolean;
}

export interface Machine {
  hostname: string;
  ip: string;
  os: string;
  fs: Fs;
  sudoers: string[];
  listeners: Listener[];
  connections: Connection[];
  processes: Process[];
  units: Record<string, Unit>;
  iptables: Iptables;
  sshUsers: Record<string, SshUser>;
  /** sshd_config content as of the last (re)start of the ssh service. */
  sshdEffective: string;
}

export interface StaticPort {
  port: number;
  proto: 'tcp' | 'udp';
  state: 'open' | 'closed' | 'filtered';
  service: string;
  version?: string;
  /** Lines printed under the port for -sC / --script / -A. */
  scripts?: string[];
}

export interface CertInfo {
  subject: string;
  issuer: string;
  notBefore: string;
  notAfter: string;
  sans: string[];
  keyBits: number;
  sigAlg: string;
  serial: string;
}

export interface TlsEndpoint {
  cert: CertInfo;
  /** e.g. ["TLSv1.2", "TLSv1.3"]. */
  protocols: string[];
  cipher: string;
}

export interface NetHost {
  ip: string;
  hostname?: string;
  up: boolean;
  os?: string;
  /** Key into world.machines when the host is a full simulated machine. */
  machine?: string;
  /** Ports for hosts that are not backed by a machine. */
  ports?: StaticPort[];
  tls?: Record<number, TlsEndpoint>;
}

export interface DnsRecord {
  name: string;
  type: 'A' | 'AAAA' | 'MX' | 'TXT' | 'NS' | 'CNAME' | 'PTR' | 'SOA';
  value: string;
  ttl: number;
}

export interface World {
  /** Simulated "current time", ISO string. Keeps certificate checks deterministic. */
  now: string;
  machines: Record<string, Machine>;
  hosts: NetHost[];
  dns: DnsRecord[];
  resolver: string;
}

export interface Session {
  machine: string;
  user: string;
  cwd: string;
}

export interface RanCommand {
  name: string;
  args: string[];
  sudo: boolean;
  code: number;
  machine: string;
  user: string;
}

export interface HistoryEntry {
  line: string;
  commands: RanCommand[];
  output: string;
  code: number;
}

export interface TermState {
  world: World;
  /** Stack of shells: ssh pushes, exit pops. The last one is active. */
  sessions: Session[];
  history: HistoryEntry[];
  /** Durable facts such as "ssh:web01:deploy" recorded by commands for objective checks. */
  events: string[];
  /** Counter that feeds the deterministic random generator (openssl rand, key generation). */
  entropy: number;
}

export interface CmdResult {
  out: string;
  code: number;
  clear?: boolean;
}

export interface Ctx {
  state: TermState;
  session: Session;
  machine: Machine;
  args: string[];
  stdin: string | null;
  /** Effective root (real root or via sudo). */
  root: boolean;
  user: string;
}

export type Command = (ctx: Ctx) => CmdResult;

export interface Objective {
  id: string;
  text: string;
  /** Progressive hints, from a nudge to the exact command. */
  hints: string[];
  check: (state: TermState) => boolean;
}
