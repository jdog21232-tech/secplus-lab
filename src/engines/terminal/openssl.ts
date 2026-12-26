// openssl (dgst, x509, s_client, genrsa, req, rand, enc) plus sha256sum / sha1sum.
// Digests are real. Keys, certificates and the "enc" cipher are simulated stand-ins with realistic behaviour.
import { mulberry32 } from '../exam';
import { fail, hostByIp, machineOf, ok, readFile, resolveName, splitLines, writeFile } from './common';
import { fromBase64, sha1, sha256, toBase64 } from './hash';
import type { CertInfo, CmdResult, Command, Ctx } from './types';

const VERSION = 'OpenSSL 3.0.13 30 Jan 2024 (Library: OpenSSL 3.0.13 30 Jan 2024)';

export function encodeCert(info: CertInfo): string {
  const b64 = toBase64(JSON.stringify(info));
  const wrapped = b64.match(/.{1,64}/g)?.join('\n') ?? b64;
  return `-----BEGIN CERTIFICATE-----\n${wrapped}\n-----END CERTIFICATE-----\n`;
}

export function decodeCert(pem: string): CertInfo | null {
  const m = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(pem);
  if (!m) return null;
  const json = fromBase64(m[1]);
  if (!json) return null;
  try {
    const v = JSON.parse(json) as CertInfo;
    return typeof v.subject === 'string' && typeof v.notAfter === 'string' ? v : null;
  } catch {
    return null;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function certDate(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()} GMT`;
}

function fingerprint(info: CertInfo): string {
  return (sha256(JSON.stringify(info)).toUpperCase().match(/.{2}/g) ?? []).join(':');
}

/** 0 ok, 10 expired, 9 not yet valid, 18 self-signed. */
export function verifyCode(info: CertInfo, nowIso: string): { code: number; text: string } {
  const now = Date.parse(nowIso);
  if (Date.parse(info.notAfter) < now) return { code: 10, text: 'certificate has expired' };
  if (Date.parse(info.notBefore) > now) return { code: 9, text: 'certificate is not yet valid' };
  if (info.issuer === info.subject) return { code: 18, text: 'self-signed certificate' };
  return { code: 0, text: 'ok' };
}

function randomHex(ctx: Ctx, bytes: number): string {
  const rng = mulberry32(0x5ec0de + ctx.state.entropy++ * 7919);
  let out = '';
  for (let i = 0; i < bytes; i++) out += Math.floor(rng() * 256).toString(16).padStart(2, '0');
  return out;
}

function opt(args: string[], name: string): string | null {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
}

function dgst(ctx: Ctx, args: string[]): CmdResult {
  let algo = 'sha256';
  const files: string[] = [];
  for (const a of args) {
    if (a === '-sha256' || a === '-sha1') algo = a.slice(1);
    else if (a === '-md5' || a === '-md4' || a === '-md2') return fail(`dgst: ${a.slice(1)} is disabled on this host (collision-prone, not FIPS approved). Use -sha256.`);
    else if (a === '-sha512' || a === '-sha384' || a === '-sha3-256') return fail(`dgst: ${a.slice(1)} is not built into this lab. Use -sha256.`);
    else if (a === '-r' || a === '-hex') continue;
    else if (a.startsWith('-')) return fail(`dgst: Unknown option or message digest: ${a.slice(1)}\ndgst: Use -help for summary.`);
    else files.push(a);
  }
  const h = algo === 'sha1' ? sha1 : sha256;
  const label = algo === 'sha1' ? 'SHA1' : 'SHA2-256';
  if (files.length === 0) {
    if (ctx.stdin === null) return fail('dgst: no input: name a file or pipe data in');
    return ok(`${label}(stdin)= ${h(ctx.stdin)}`);
  }
  const out: string[] = [];
  let code = 0;
  for (const f of files) {
    const r = readFile(ctx, 'dgst', f);
    if (r.ok) out.push(`${label}(${f})= ${h(r.content)}`);
    else {
      out.push(r.error);
      code = 1;
    }
  }
  return { out: out.join('\n'), code };
}

function x509(ctx: Ctx, args: string[]): CmdResult {
  const file = opt(args, '-in');
  let pem: string;
  if (file) {
    const r = readFile(ctx, 'x509', file);
    if (!r.ok) return fail(`Could not open file or uri for loading certificate from ${file}\n${r.error}`);
    pem = r.content;
  } else if (ctx.stdin !== null) pem = ctx.stdin;
  else return fail('x509: no certificate given: use -in <file> or pipe a PEM certificate in');
  const cert = decodeCert(pem);
  if (!cert) return fail('Could not read certificate from ' + (file ?? '<stdin>') + '\nUnable to load certificate');
  const out: string[] = [];
  const has = (f: string) => args.includes(f);
  if (has('-text')) {
    out.push(
      'Certificate:',
      '    Data:',
      '        Version: 3 (0x2)',
      `        Serial Number: ${cert.serial}`,
      `        Signature Algorithm: ${cert.sigAlg}`,
      `        Issuer: ${cert.issuer}`,
      '        Validity',
      `            Not Before: ${certDate(cert.notBefore)}`,
      `            Not After : ${certDate(cert.notAfter)}`,
      `        Subject: ${cert.subject}`,
      '        Subject Public Key Info:',
      '            Public Key Algorithm: rsaEncryption',
      `                Public-Key: (${cert.keyBits} bit)`,
      '        X509v3 extensions:',
      '            X509v3 Subject Alternative Name:',
      `                ${cert.sans.map((s) => `DNS:${s}`).join(', ') || '(none)'}`,
    );
  }
  if (has('-subject')) out.push(`subject=${cert.subject}`);
  if (has('-issuer')) out.push(`issuer=${cert.issuer}`);
  if (has('-serial')) out.push(`serial=${cert.serial}`);
  if (has('-dates') || has('-startdate')) out.push(`notBefore=${certDate(cert.notBefore)}`);
  if (has('-dates') || has('-enddate')) out.push(`notAfter=${certDate(cert.notAfter)}`);
  if (has('-fingerprint')) out.push(`sha256 Fingerprint=${fingerprint(cert)}`);
  const checkend = opt(args, '-checkend');
  let code = 0;
  if (checkend !== null) {
    const expires = Date.parse(cert.notAfter) < Date.parse(ctx.state.world.now) + Number(checkend) * 1000;
    out.push(expires ? 'Certificate will expire' : 'Certificate will not expire');
    code = expires ? 1 : 0;
  }
  if (!has('-noout')) out.push(pem.trim());
  return { out: out.join('\n'), code };
}

const PROTO_FLAGS: Record<string, string> = { '-tls1': 'TLSv1', '-tls1_1': 'TLSv1.1', '-tls1_2': 'TLSv1.2', '-tls1_3': 'TLSv1.3', '-ssl3': 'SSLv3' };
const PROTO_ORDER = ['SSLv3', 'TLSv1', 'TLSv1.1', 'TLSv1.2', 'TLSv1.3'];

function sClient(ctx: Ctx, args: string[]): CmdResult {
  const connect = opt(args, '-connect');
  if (!connect) return fail('s_client: -connect host:port is required in this lab');
  const m = /^(.+):(\d+)$/.exec(connect);
  if (!m) return fail(`s_client: bad -connect value "${connect}", expected host:port`);
  const world = ctx.state.world;
  const ipAddr = resolveName(world, m[1]);
  const port = Number(m[2]);
  if (!ipAddr) return fail(`BIO_lookup_ex: system lib\nconnect:errno=22\n(could not resolve ${m[1]})`);
  const host = hostByIp(world, ipAddr);
  const remote = machineOf(world, host);
  const open = remote
    ? remote.listeners.some((l) => l.port === port && l.proto === 'tcp' && l.addr !== '127.0.0.1')
    : (host?.ports ?? []).some((p) => p.port === port && p.proto === 'tcp' && p.state === 'open');
  const endpoint = host?.tls?.[port];
  if (!host || !host.up || !open) return fail(`connect: Connection refused\nconnect:errno=111`);
  if (!endpoint) return fail('CONNECTED(00000003)\nerror:0A00010B:SSL routines:ssl3_get_record:wrong version number\n(the service on this port does not speak TLS)');
  const requested = Object.keys(PROTO_FLAGS).find((f) => args.includes(f));
  const supported = PROTO_ORDER.filter((p) => endpoint.protocols.includes(p));
  const protocol = requested ? PROTO_FLAGS[requested] : supported[supported.length - 1];
  if (!endpoint.protocols.includes(protocol)) {
    return fail(
      `CONNECTED(00000003)\nerror:0A000410:SSL routines:ssl3_read_bytes:sslv3 alert handshake failure\n---\nno peer certificate available\n---\nNew, (NONE), Cipher is (NONE)\nThe server refused ${protocol}.`,
    );
  }
  const v = verifyCode(endpoint.cert, world.now);
  const c = endpoint.cert;
  const out = [
    'CONNECTED(00000003)',
    `depth=0 ${c.subject}`,
    ...(v.code === 0 ? ['verify return:1'] : [`verify error:num=${v.code}:${v.text}`]),
    '---',
    'Certificate chain',
    ` 0 s:${c.subject}`,
    `   i:${c.issuer}`,
    `   a:PKEY: rsaEncryption, ${c.keyBits} (bit); sigalg: ${c.sigAlg}`,
    `   v:NotBefore: ${certDate(c.notBefore)}; NotAfter: ${certDate(c.notAfter)}`,
    '---',
    'Server certificate',
    encodeCert(c).trim(),
    `subject=${c.subject}`,
    `issuer=${c.issuer}`,
    '---',
    `New, ${protocol}, Cipher is ${endpoint.cipher}`,
    `Server public key is ${c.keyBits} bit`,
    'SSL-Session:',
    `    Protocol  : ${protocol}`,
    `    Cipher    : ${endpoint.cipher}`,
    `    Verify return code: ${v.code} (${v.text})`,
    '---',
  ];
  if (['SSLv3', 'TLSv1', 'TLSv1.1'].includes(protocol)) out.push(`(note: ${protocol} is deprecated; a hardened server only accepts TLS 1.2 and 1.3)`);
  return ok(out.join('\n'));
}

function keyPem(ctx: Ctx, bits: number): string {
  const body = toBase64(JSON.stringify({ type: 'rsa', bits, id: randomHex(ctx, 16) }));
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`;
}

function keyBits(pem: string): number | null {
  const m = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem);
  const json = m ? fromBase64(m[1]) : null;
  if (!json) return null;
  try {
    return (JSON.parse(json) as { bits: number }).bits ?? null;
  } catch {
    return null;
  }
}

function genrsa(ctx: Ctx, args: string[]): CmdResult {
  const out = opt(args, '-out');
  const positional = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '-out');
  const bits = positional.length ? Number(positional[0]) : 2048;
  if (!Number.isInteger(bits) || bits < 512) return fail('genrsa: key size too small (minimum 512 bits)');
  const warn = bits < 2048 ? `Warning: ${bits}-bit RSA is below the 2048-bit minimum recommended today.\n` : '';
  const pem = keyPem(ctx, bits);
  if (!out) return ok(warn + pem.trim());
  // Like the real tool, private keys are created readable by the owner only.
  const err = writeFile(ctx, 'genrsa', out, pem, false, 0o600);
  return err ? fail(err) : ok(warn.trim());
}

function req(ctx: Ctx, args: string[]): CmdResult {
  const out = opt(args, '-out');
  const subj = opt(args, '-subj');
  const days = Number(opt(args, '-days') ?? '30');
  let bits: number | null = null;
  const keyFile = opt(args, '-key');
  const newkey = opt(args, '-newkey');
  if (keyFile) {
    const r = readFile(ctx, 'req', keyFile);
    if (!r.ok) return fail(`Could not open file or uri for loading private key from ${keyFile}\n${r.error}`);
    bits = keyBits(r.content);
    if (bits === null) return fail(`Could not read private key from ${keyFile}`);
  } else if (newkey) {
    const m = /^rsa:(\d+)$/.exec(newkey);
    const keyout = opt(args, '-keyout');
    if (!m || !keyout) return fail('req: use -newkey rsa:<bits> together with -keyout <file>');
    if (!args.includes('-nodes') && !args.includes('-noenc')) return fail('req: this lab has no passphrase prompt; add -nodes to write the new key unencrypted');
    bits = Number(m[1]);
    const err = writeFile(ctx, 'req', keyout, keyPem(ctx, bits), false, 0o600);
    if (err) return fail(err);
  } else return fail('req: provide a key with -key <file> or create one with -newkey rsa:2048 -keyout <file> -nodes');
  if (!subj || !/CN\s*=/.test(subj)) return fail('req: this lab has no interactive prompts; pass the subject with -subj "/CN=host.example.com"');
  if (!out) return fail('req: -out <file> is required');
  const subject = subj.replace(/^\//, '').split('/').join(', ').replace(/=/g, ' = ');
  const cn = /CN\s*=\s*([^,/]+)/.exec(subj)![1].trim();
  if (!args.includes('-x509')) {
    const csr = `-----BEGIN CERTIFICATE REQUEST-----\n${toBase64(JSON.stringify({ subject, keyBits: bits }))}\n-----END CERTIFICATE REQUEST-----\n`;
    const err = writeFile(ctx, 'req', out, csr);
    return err ? fail(err) : ok();
  }
  const now = Date.parse(ctx.state.world.now);
  const cert: CertInfo = {
    subject,
    issuer: subject,
    notBefore: new Date(now).toISOString(),
    notAfter: new Date(now + days * 86_400_000).toISOString(),
    sans: [cn],
    keyBits: bits,
    sigAlg: args.includes('-sha1') ? 'sha1WithRSAEncryption' : 'sha256WithRSAEncryption',
    serial: randomHex(ctx, 8),
  };
  const err = writeFile(ctx, 'req', out, encodeCert(cert));
  return err ? fail(err) : ok();
}

function keystream(pass: string, length: number): number[] {
  const out: number[] = [];
  for (let block = 0; out.length < length; block++) {
    const h = sha256(`${pass}|${block}`);
    for (let i = 0; i < h.length && out.length < length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  }
  return out;
}

const CIPHERS = ['-aes-256-cbc', '-aes-128-cbc', '-aes-256-ctr', '-aes-256-gcm', '-des3', '-des', '-rc4'];

function enc(ctx: Ctx, args: string[]): CmdResult {
  const cipher = args.find((a) => CIPHERS.includes(a));
  if (!cipher) return fail(`enc: choose a cipher, e.g. -aes-256-cbc. Supported here: ${CIPHERS.map((c) => c.slice(1)).join(', ')}`);
  if (cipher === '-des' || cipher === '-rc4') return fail(`enc: ${cipher.slice(1)} is disabled on this host: it is a broken legacy cipher. Use -aes-256-cbc.`);
  const inFile = opt(args, '-in');
  const outFile = opt(args, '-out');
  const passArg = opt(args, '-pass');
  const pass = passArg?.startsWith('pass:') ? passArg.slice(5) : opt(args, '-k');
  if (!inFile || !outFile) return fail('enc: -in <file> and -out <file> are required');
  if (!pass) return fail('enc: this lab has no passphrase prompt; supply -pass pass:<passphrase>');
  const r = readFile(ctx, 'enc', inFile);
  if (!r.ok) return fail(`Can't open "${inFile}" for reading\n${r.error}`);
  const warn = args.includes('-pbkdf2') || args.includes('-iter') ? '' : '*** WARNING : deprecated key derivation used.\nUsing -iter or -pbkdf2 would be better.';
  if (args.includes('-d')) {
    const m = /^Salted__([0-9a-f]{16}):([0-9a-f]{64}):([0-9a-f]*)\s*$/.exec(r.content);
    if (!m) return fail('bad magic number');
    if (sha256(`${pass}|${m[1]}|tag`) !== m[2]) return fail('bad decrypt\nerror:1C800064:Provider routines:ossl_cipher_unpadblock:bad decrypt');
    const bytes = (m[3].match(/.{2}/g) ?? []).map((h) => parseInt(h, 16));
    const ks = keystream(`${pass}|${m[1]}`, bytes.length);
    const plain = new TextDecoder().decode(Uint8Array.from(bytes.map((b, i) => b ^ ks[i])));
    const err = writeFile(ctx, 'enc', outFile, plain);
    return err ? fail(err) : ok(warn);
  }
  const salt = randomHex(ctx, 8);
  const bytes = Array.from(new TextEncoder().encode(r.content));
  const ks = keystream(`${pass}|${salt}`, bytes.length);
  const hex = bytes.map((b, i) => (b ^ ks[i]).toString(16).padStart(2, '0')).join('');
  const err = writeFile(ctx, 'enc', outFile, `Salted__${salt}:${sha256(`${pass}|${salt}|tag`)}:${hex}\n`);
  return err ? fail(err) : ok(warn);
}

function rand(ctx: Ctx, args: string[]): CmdResult {
  const n = Number(args.find((a) => /^\d+$/.test(a)) ?? NaN);
  if (!Number.isInteger(n) || n < 1 || n > 1024) return fail('rand: usage: openssl rand -hex|-base64 <bytes>  (1-1024)');
  const hex = randomHex(ctx, n);
  if (args.includes('-base64')) {
    return ok(btoa((hex.match(/.{2}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join('')));
  }
  if (!args.includes('-hex')) return fail('rand: binary output would garble the terminal; add -hex or -base64');
  return ok(hex);
}

const HELP = `Standard commands in this lab:
  dgst      openssl dgst -sha256 <file>                         real SHA-256 / SHA-1 digests
  x509      openssl x509 -in cert.pem -noout -text|-dates|-subject|-issuer|-fingerprint|-checkend <s>
  s_client  openssl s_client -connect host:443 [-tls1|-tls1_1|-tls1_2|-tls1_3]
  genrsa    openssl genrsa -out key.pem 2048
  req       openssl req -x509 -new -key key.pem -out cert.pem -days 365 -subj "/CN=host"
  enc       openssl enc -aes-256-cbc -pbkdf2 -in f -out f.enc -pass pass:<pw>    (-d to decrypt)
  rand      openssl rand -hex 16
  version   openssl version`;

export const openssl: Command = (ctx) => {
  const [sub, ...args] = ctx.args;
  switch (sub) {
    case undefined:
    case 'help':
    case '-help':
      return ok(HELP);
    case 'version':
      return ok(VERSION);
    case 'dgst':
      return dgst(ctx, args);
    case 'sha256':
    case 'sha1':
      return dgst(ctx, [`-${sub}`, ...args]);
    case 'x509':
      return x509(ctx, args);
    case 's_client':
      return sClient(ctx, args);
    case 'genrsa':
      return genrsa(ctx, args);
    case 'req':
      return req(ctx, args);
    case 'enc':
      return enc(ctx, args);
    case 'rand':
      return rand(ctx, args);
    default:
      return fail(`Invalid command '${sub}'; type "openssl help" for a list.`);
  }
};

function shaSum(name: 'sha256sum' | 'sha1sum'): Command {
  const h = name === 'sha256sum' ? sha256 : sha1;
  return (ctx) => {
    const check = ctx.args.includes('-c') || ctx.args.includes('--check');
    const files = ctx.args.filter((a) => !a.startsWith('-'));
    if (check) {
      if (files.length !== 1) return fail(`${name}: -c needs exactly one checksum file`);
      const list = readFile(ctx, name, files[0]);
      if (!list.ok) return fail(list.error);
      const out: string[] = [];
      let failed = 0;
      for (const line of splitLines(list.content)) {
        const m = /^([0-9a-fA-F]+)\s+\*?(.+)$/.exec(line.trim());
        if (!m) continue;
        const r = readFile(ctx, name, m[2]);
        if (!r.ok) {
          out.push(`${name}: ${m[2]}: No such file or directory`, `${m[2]}: FAILED open or read`);
          failed++;
        } else if (h(r.content) === m[1].toLowerCase()) out.push(`${m[2]}: OK`);
        else {
          out.push(`${m[2]}: FAILED`);
          failed++;
        }
      }
      if (failed) out.push(`${name}: WARNING: ${failed} computed checksum${failed === 1 ? ' did' : 's did'} NOT match`);
      return { out: out.join('\n'), code: failed ? 1 : 0 };
    }
    if (files.length === 0) {
      if (ctx.stdin === null) return fail(`${name}: no input: name a file or pipe data in`);
      return ok(`${h(ctx.stdin)}  -`);
    }
    const out: string[] = [];
    let code = 0;
    for (const f of files) {
      const r = readFile(ctx, name, f);
      if (r.ok) out.push(`${h(r.content)}  ${f}`);
      else {
        out.push(r.error);
        code = 1;
      }
    }
    return { out: out.join('\n'), code };
  };
}

export const cryptoCommands: Record<string, Command> = {
  openssl,
  sha256sum: shaSum('sha256sum'),
  sha1sum: shaSum('sha1sum'),
  md5sum: () => fail('md5sum: MD5 is disabled on this host (collision-prone). Use sha256sum.'),
};
