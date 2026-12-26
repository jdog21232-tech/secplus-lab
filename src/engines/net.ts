// IPv4 helpers shared by the firewall evaluator and the terminal's iptables/nmap commands.

export function ipToInt(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    out = out * 256 + n;
  }
  return out;
}

export function intToIp(n: number): string {
  return [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
}

export interface Cidr {
  base: number;
  bits: number;
  size: number;
}

/** Accepts "any", a single address, or address/prefix. Returns null when malformed. */
export function parseCidr(spec: string): Cidr | null {
  const s = spec.trim().toLowerCase();
  if (s === 'any' || s === 'anywhere') return { base: 0, bits: 0, size: 2 ** 32 };
  const [addr, prefix, extra] = s.split('/');
  if (extra !== undefined) return null;
  const ip = ipToInt(addr);
  if (ip === null) return null;
  let bits = 32;
  if (prefix !== undefined) {
    if (!/^\d{1,2}$/.test(prefix)) return null;
    bits = Number(prefix);
    if (bits > 32) return null;
  }
  const size = 2 ** (32 - bits);
  return { base: Math.floor(ip / size) * size, bits, size };
}

export function isValidCidr(spec: string): boolean {
  return parseCidr(spec) !== null;
}

export function isValidIp(ip: string): boolean {
  return ipToInt(ip) !== null;
}

export function ipInCidr(ip: string, spec: string): boolean {
  const n = ipToInt(ip);
  const c = parseCidr(spec);
  if (n === null || c === null) return false;
  return n >= c.base && n < c.base + c.size;
}

/** True when every address in `inner` is also in `outer`. */
export function cidrContains(outer: string, inner: string): boolean {
  const o = parseCidr(outer);
  const i = parseCidr(inner);
  if (!o || !i) return false;
  return i.base >= o.base && i.base + i.size <= o.base + o.size;
}

/** Normalised text form, e.g. "10.0.1.7/24" -> "10.0.1.0/24", "any" -> "0.0.0.0/0". */
export function formatCidr(spec: string): string {
  const c = parseCidr(spec);
  if (!c) return spec;
  return `${intToIp(c.base)}/${c.bits}`;
}

export interface PortRange {
  from: number;
  to: number;
}

/** Parses "any", "443", "8000-8100", "80,443" (comma list of ports or ranges). Null when malformed. */
export function parsePorts(spec: string): PortRange[] | null {
  const s = spec.trim().toLowerCase();
  if (s === '' || s === 'any' || s === '*') return [{ from: 0, to: 65535 }];
  const out: PortRange[] = [];
  for (const part of s.split(',')) {
    const m = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/.exec(part.trim());
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from > 65535 || to > 65535 || from > to) return null;
    out.push({ from, to });
  }
  return out;
}

export function portInSpec(port: number, spec: string): boolean {
  const ranges = parsePorts(spec);
  if (!ranges) return false;
  return ranges.some((r) => port >= r.from && port <= r.to);
}

/** True when every port in `inner` is covered by `outer`. */
export function portsContain(outer: string, inner: string): boolean {
  const o = parsePorts(outer);
  const i = parsePorts(inner);
  if (!o || !i) return false;
  return i.every((r) => o.some((x) => r.from >= x.from && r.to <= x.to));
}
