#!/usr/bin/env node
/**
 * Scan the working tree for content that should not appear in a public repo.
 * Reports file, line, and rule name only. Never prints matched secret values.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const SKIP_FILES = new Set(['scripts/scan-public-repo.mjs', 'package-lock.json']);

const TEXT_EXT = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.svg',
  '.ts',
  '.tsx',
  '.txt',
  '.yml',
  '.yaml',
]);

/** Simulated terminal and study files that may contain fake lab artefacts. */
const LAB_HOME_FILES = [
  /^src\/data\/labs\//,
  /^src\/engines\/terminal\//,
  /^src\/engines\/__tests__\/terminal\.test\.ts$/,
];

const LAB_NETWORK_FILES = [/^src\/data\//, /^src\/engines\//];

const PRIVATE_KEY_FILES = new Set(['src/data/labs/world.ts', 'src/engines/terminal/openssl.ts']);

const SHADOW_HASH_FILES = new Set(['src/data/labs/world.ts', 'src/data/labs/terminalLabs.ts']);

/** Fictional domains used only in study questions, labs, and projects. */
const STUDY_EMAIL_DOMAINS = new Set([
  'example.com',
  'example-corp.com',
  'examp1e-corp.com',
  'examplebank.com',
  'mailer-svc.net',
]);

const SIM_HOME_USER = /\/home\/(?:admin|analyst|backup|www-data|\$\{[^}]+\})(?:\/|$|[^A-Za-z0-9._-])/;

const RULES = [
  {
    id: 'macos-home-path',
    re: /\/Users\/[A-Za-z0-9._-]+/g,
  },
  {
    id: 'volume-path',
    re: /\/Volumes\/[A-Za-z0-9._-]+/g,
  },
  {
    id: 'unix-home-path',
    re: /\/home\/[A-Za-z0-9._${}-]+/g,
    allow: (file, line) => LAB_HOME_FILES.some((p) => p.test(file)) && (SIM_HOME_USER.test(line) || /\/home\/\$\{/.test(line)),
  },
  {
    id: 'owner-identifier',
    re: /jonathanfauth/gi,
  },
  {
    id: 'machine-hostname',
    re: /\b(?:macmini(?:HQ)?|Jonathans-Mac(?:-mini)?(?:\.local)?)\b/gi,
  },
  {
    id: 'bonjour-local-hostname',
    re: /\b[A-Za-z][A-Za-z0-9-]{2,}\.local\b/g,
    allow: (_file, line) => /\.corp\.local\b/.test(line) || /\blocaldomain\.local\b/.test(line),
  },
  {
    id: 'tailscale-name',
    re: /\b(?:tailscale|[A-Za-z0-9-]+\.ts\.net)\b/gi,
  },
  {
    id: 'cgnat-or-tailscale-ip',
    re: /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g,
  },
  {
    id: 'rfc1918-ip',
    re: /\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b/g,
    allow: (file) => LAB_NETWORK_FILES.some((p) => p.test(file)),
  },
  {
    id: 'personal-email',
    re: /\b[A-Za-z0-9._%+-]+@(?:gmail|googlemail|icloud|me|mac|yahoo|outlook|hotmail|live|proton|protonmail)\.[A-Za-z.]{2,}\b/gi,
  },
  {
    id: 'non-example-email',
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    allow: (file, _line, match) => {
      const domain = match.split('@')[1]?.toLowerCase() ?? '';
      if (
        domain === 'example.com' ||
        domain.endsWith('.example') ||
        domain.endsWith('.example.com') ||
        domain.endsWith('.test') ||
        domain.endsWith('.invalid') ||
        domain.endsWith('.localhost')
      ) {
        return true;
      }
      return file.startsWith('src/data/') && STUDY_EMAIL_DOMAINS.has(domain);
    },
  },
  {
    id: 'private-key-header',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
    allow: (file) => PRIVATE_KEY_FILES.has(file),
  },
  {
    id: 'shadow-hash',
    re: /\$6\$[A-Za-z0-9./]+\$[A-Za-z0-9./]+/g,
    allow: (file) => SHADOW_HASH_FILES.has(file),
  },
  {
    id: 'aws-access-key',
    re: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    id: 'github-token',
    re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  },
  {
    id: 'slack-token',
    re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  },
  {
    id: 'generic-secret-assignment',
    re: /\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"][^'"]{12,}['"]/gi,
  },
  {
    id: 'chat-transcript',
    re: /\b(?:chat logs?|conversation transcript|exported transcript)\b/gi,
  },
  {
    id: 'chat-role-dump',
    re: /"role"\s*:\s*"(?:user|assistant|system)"/g,
  },
  {
    id: 'internal-review-note',
    re: /\b(?:Prepared for:\s*\S+|design-master|not committed, not pushed)\b/gi,
  },
];

const SENSITIVE_NAMES = [
  /^\.env(?:\..+)?$/,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/,
  /\.pem$/i,
  /(?:^|\/)(?:chat[-_]?logs?|transcripts?|conversations?)(?:\.|$)/i,
];

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const rel = path.relative(ROOT, full).split(path.sep).join('/');
    const st = statSync(full);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(entry)) walk(full, files);
      continue;
    }
    files.push(rel);
  }
  return files;
}

function isTextFile(rel) {
  const ext = path.extname(rel).toLowerCase();
  if (TEXT_EXT.has(ext)) return true;
  return rel === '.gitignore' || rel === 'render.yaml' || rel.startsWith('.github/');
}

const findings = [];

for (const rel of walk(ROOT)) {
  const base = path.basename(rel);
  if (SENSITIVE_NAMES.some((re) => re.test(base) || re.test(rel))) {
    findings.push({ file: rel, line: 0, rule: 'sensitive-filename' });
  }
  if (SKIP_FILES.has(rel) || !isTextFile(rel)) continue;

  const text = readFileSync(path.join(ROOT, rel), 'utf8');
  const lines = text.split(/\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      let match;
      while ((match = rule.re.exec(line))) {
        if (rule.allow?.(rel, line, match[0])) continue;
        findings.push({ file: rel, line: i + 1, rule: rule.id });
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`Public repo scan failed with ${findings.length} finding(s):`);
  for (const f of findings) {
    const loc = f.line > 0 ? `${f.file}:${f.line}` : f.file;
    console.error(`  ${loc}  [${f.rule}]`);
  }
  process.exit(1);
}

console.log('Public repo scan passed.');
