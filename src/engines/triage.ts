// SIEM log filtering and phishing-header analysis. Both graders are pure functions.

// ---------- SIEM ----------

export type Severity = 'info' | 'low' | 'medium' | 'high';

export interface LogEvent {
  id: string;
  ts: string;
  source: string;
  host: string;
  severity: Severity;
  user?: string;
  src?: string;
  dst?: string;
  action?: string;
  message: string;
}

export interface QueryTerm {
  field: string | null;
  value: string;
  negate: boolean;
}

/**
 * Query language: space-separated terms, all must match (AND).
 *   field:value   substring match on one field (ts, source, host, severity, user, src, dst, action, message)
 *   "two words"   quoted phrase, as free text or as field:"two words"
 *   -term         negation
 * Free-text terms search every field.
 */
export function parseQuery(query: string): QueryTerm[] {
  const terms: QueryTerm[] = [];
  const re = /(-?)(?:([a-z]+):)?(?:"([^"]*)"|(\S+))/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) {
    const value = (m[3] ?? m[4] ?? '').toLowerCase();
    if (value === '') continue;
    terms.push({ field: m[2] ? m[2].toLowerCase() : null, value, negate: m[1] === '-' });
  }
  return terms;
}

const FIELDS = ['ts', 'source', 'host', 'severity', 'user', 'src', 'dst', 'action', 'message'] as const;

function fieldValue(e: LogEvent, field: string): string | null {
  if (!(FIELDS as readonly string[]).includes(field)) return null;
  const v = (e as unknown as Record<string, string | undefined>)[field];
  return (v ?? '').toLowerCase();
}

function termMatches(e: LogEvent, t: QueryTerm): boolean {
  if (t.field) {
    const v = fieldValue(e, t.field);
    if (v === null) return false;
    return v.includes(t.value);
  }
  return FIELDS.some((f) => (fieldValue(e, f) ?? '').includes(t.value));
}

export function filterEvents(events: LogEvent[], query: string): LogEvent[] {
  const terms = parseQuery(query);
  if (terms.length === 0) return events;
  return events.filter((e) => terms.every((t) => termMatches(e, t) !== t.negate));
}

/** Field names in a query that the engine does not know, so the UI can warn about typos. */
export function unknownFields(query: string): string[] {
  return [...new Set(parseQuery(query).map((t) => t.field).filter((f): f is string => !!f && !(FIELDS as readonly string[]).includes(f)))];
}

export interface FlagGrade {
  truePositives: string[];
  falsePositives: string[];
  missed: string[];
  precision: number;
  recall: number;
  pass: boolean;
}

export function gradeFlags(
  flagged: string[],
  malicious: string[],
  thresholds: { minRecall: number; maxFalsePositives: number } = { minRecall: 1, maxFalsePositives: 1 },
): FlagGrade {
  const truth = new Set(malicious);
  const picked = new Set(flagged);
  const truePositives = [...picked].filter((id) => truth.has(id));
  const falsePositives = [...picked].filter((id) => !truth.has(id));
  const missed = [...truth].filter((id) => !picked.has(id));
  const precision = picked.size === 0 ? 0 : truePositives.length / picked.size;
  const recall = truth.size === 0 ? 1 : truePositives.length / truth.size;
  return {
    truePositives,
    falsePositives,
    missed,
    precision,
    recall,
    pass: recall >= thresholds.minRecall && falsePositives.length <= thresholds.maxFalsePositives,
  };
}

// ---------- Phishing headers ----------

export interface Header {
  name: string;
  value: string;
}

/** RFC 5322 style parsing: "Name: value", continuation lines start with whitespace. */
export function parseHeaders(raw: string): Header[] {
  const out: Header[] = [];
  for (const line of raw.replace(/\r\n/g, '\n').split('\n')) {
    if (line.trim() === '') continue;
    if (/^[ \t]/.test(line) && out.length > 0) {
      out[out.length - 1].value += ' ' + line.trim();
      continue;
    }
    const i = line.indexOf(':');
    if (i <= 0) continue;
    out.push({ name: line.slice(0, i).trim(), value: line.slice(i + 1).trim() });
  }
  return out;
}

export interface Mailbox {
  display: string;
  address: string;
  domain: string;
}

export function parseMailbox(value: string): Mailbox {
  const m = /^(.*)<([^>]+)>\s*$/.exec(value.trim());
  const address = (m ? m[2] : value).trim().toLowerCase();
  const display = m ? m[1].trim().replace(/^"|"$/g, '') : '';
  const at = address.lastIndexOf('@');
  return { display, address, domain: at >= 0 ? address.slice(at + 1) : '' };
}

/** "mail.payroll.example.co.uk" style organisational domain, using the last two labels (three for common ccTLD pairs). */
export function orgDomain(domain: string): string {
  const labels = domain.toLowerCase().split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const twoPart = ['co.uk', 'com.au', 'co.nz', 'co.jp', 'com.br', 'co.za'];
  const lastTwo = labels.slice(-2).join('.');
  return twoPart.includes(lastTwo) ? labels.slice(-3).join('.') : lastTwo;
}

export function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = tmp;
    }
  }
  return prev[b.length];
}

export type AuthResult = 'pass' | 'fail' | 'softfail' | 'none' | 'neutral' | 'temperror' | 'permerror';

export type IndicatorId =
  | 'spf-fail'
  | 'dkim-fail'
  | 'dmarc-fail'
  | 'replyto-mismatch'
  | 'returnpath-mismatch'
  | 'lookalike-domain'
  | 'display-name-spoof';

export const INDICATORS: { id: IndicatorId; label: string; meaning: string }[] = [
  { id: 'spf-fail', label: 'SPF did not pass', meaning: 'The sending server is not authorised by the envelope domain\'s SPF record.' },
  { id: 'dkim-fail', label: 'DKIM missing or failed', meaning: 'No valid signature proves the message was signed by the claimed domain and left unmodified.' },
  { id: 'dmarc-fail', label: 'DMARC failed', meaning: 'Neither SPF nor DKIM passed in alignment with the visible From domain.' },
  { id: 'replyto-mismatch', label: 'Reply-To points to a different domain', meaning: 'Replies go to an address the visible sender does not control.' },
  { id: 'returnpath-mismatch', label: 'Return-Path differs from the From domain', meaning: 'The envelope sender (bounce address) belongs to another organisation.' },
  { id: 'lookalike-domain', label: 'Lookalike or cousin sender domain', meaning: 'The From domain is a near miss of a trusted domain, or wraps the brand in a longer name.' },
  { id: 'display-name-spoof', label: 'Display name impersonates a trusted brand', meaning: 'The friendly name claims a trusted sender but the address is on an unrelated domain.' },
];

export interface EmailAnalysis {
  from: Mailbox;
  replyTo: Mailbox | null;
  returnPath: Mailbox | null;
  subject: string;
  spf: AuthResult;
  dkim: AuthResult;
  dkimDomain: string | null;
  dmarc: AuthResult;
  /** Received hops from first (origin) to last. */
  hops: { from: string; by: string; ip: string | null }[];
  originIp: string | null;
  indicators: IndicatorId[];
}

function authResult(authHeader: string, mech: string): AuthResult {
  const m = new RegExp(`\\b${mech}=([a-z]+)`, 'i').exec(authHeader);
  if (!m) return 'none';
  const v = m[1].toLowerCase();
  return (['pass', 'fail', 'softfail', 'none', 'neutral', 'temperror', 'permerror'] as const).includes(v as AuthResult)
    ? (v as AuthResult)
    : 'none';
}

function get(headers: Header[], name: string): string | null {
  const h = headers.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

/**
 * Derives authentication results and spoofing indicators from raw headers.
 * `trustedDomains` are the organisational domains the recipient really deals with.
 */
export function analyzeEmail(raw: string, trustedDomains: string[]): EmailAnalysis {
  const headers = parseHeaders(raw);
  const from = parseMailbox(get(headers, 'From') ?? '');
  const replyToRaw = get(headers, 'Reply-To');
  const returnPathRaw = get(headers, 'Return-Path');
  const replyTo = replyToRaw ? parseMailbox(replyToRaw) : null;
  const returnPath = returnPathRaw ? parseMailbox(returnPathRaw) : null;
  const auth = headers
    .filter((h) => h.name.toLowerCase() === 'authentication-results')
    .map((h) => h.value)
    .join('; ');
  const spf = authResult(auth, 'spf');
  const dkim = authResult(auth, 'dkim');
  const dmarc = authResult(auth, 'dmarc');
  const dkimDomainMatch = /header\.d=([a-z0-9.-]+)/i.exec(auth);

  // Received headers are prepended by each hop, so the last one in the file is the origin.
  const hops = headers
    .filter((h) => h.name.toLowerCase() === 'received')
    .map((h) => {
      const f = /from\s+(\S+)/i.exec(h.value);
      const b = /by\s+(\S+)/i.exec(h.value);
      const ip = /\[(\d{1,3}(?:\.\d{1,3}){3})\]/.exec(h.value);
      return { from: f ? f[1] : '', by: b ? b[1] : '', ip: ip ? ip[1] : null };
    })
    .reverse();
  const originIp = hops.find((h) => h.ip)?.ip ?? null;

  const trusted = trustedDomains.map((d) => orgDomain(d));
  const fromOrg = orgDomain(from.domain);
  const indicators: IndicatorId[] = [];
  if (spf !== 'pass') indicators.push('spf-fail');
  if (dkim !== 'pass') indicators.push('dkim-fail');
  if (dmarc !== 'pass') indicators.push('dmarc-fail');
  if (replyTo && orgDomain(replyTo.domain) !== fromOrg) indicators.push('replyto-mismatch');
  if (returnPath && returnPath.domain !== '' && orgDomain(returnPath.domain) !== fromOrg) indicators.push('returnpath-mismatch');

  const isTrusted = trusted.includes(fromOrg);
  const lookalike =
    !isTrusted &&
    trusted.some((t) => {
      const a = fromOrg.replace(/[0-9]/g, (d) => ({ '0': 'o', '1': 'l', '3': 'e', '5': 's' })[d] ?? d);
      const dist = levenshtein(fromOrg, t);
      // Cousin domains keep the real brand as one word of a longer name, e.g. brand-support.example.
      const cousin = fromOrg.split('.')[0].split('-').includes(t.split('.')[0]);
      return (dist > 0 && dist <= 2) || a === t || fromOrg.replace(/-/g, '') === t.replace(/-/g, '') || cousin;
    });
  if (lookalike) indicators.push('lookalike-domain');

  const displayLower = from.display.toLowerCase();
  const spoofedName =
    !isTrusted &&
    !lookalike &&
    trusted.some((t) => {
      const brand = t.split('.')[0];
      return brand.length >= 3 && displayLower.replace(/[^a-z0-9]/g, '').includes(brand.replace(/[^a-z0-9]/g, ''));
    });
  if (spoofedName) indicators.push('display-name-spoof');

  return {
    from,
    replyTo,
    returnPath,
    subject: get(headers, 'Subject') ?? '',
    spf,
    dkim,
    dkimDomain: dkimDomainMatch ? dkimDomainMatch[1].toLowerCase() : null,
    dmarc,
    hops,
    originIp,
    indicators,
  };
}

export type EmailVerdict = 'phishing' | 'legitimate';

export interface EmailGrade {
  verdictCorrect: boolean;
  missedIndicators: IndicatorId[];
  wrongIndicators: IndicatorId[];
  pass: boolean;
}

export function gradeEmail(
  analysis: EmailAnalysis,
  truthVerdict: EmailVerdict,
  pickedIndicators: IndicatorId[],
  pickedVerdict: EmailVerdict | null,
): EmailGrade {
  const truth = new Set(analysis.indicators);
  const picked = new Set(pickedIndicators);
  const missedIndicators = [...truth].filter((i) => !picked.has(i));
  const wrongIndicators = [...picked].filter((i) => !truth.has(i));
  const verdictCorrect = pickedVerdict === truthVerdict;
  return {
    verdictCorrect,
    missedIndicators,
    wrongIndicators,
    pass: verdictCorrect && missedIndicators.length === 0 && wrongIndicators.length === 0,
  };
}

export interface PhishingLabGrade {
  perEmail: Record<string, EmailGrade>;
  verdictsCorrect: number;
  indicatorMistakes: number;
  total: number;
  pass: boolean;
}

/**
 * Grades a whole inbox. Passing needs every verdict right and at most `allowedMistakes`
 * indicator slips (missed or wrongly ticked) across all emails.
 */
export function gradePhishingLab(
  emails: { id: string; headers: string; verdict: EmailVerdict }[],
  trustedDomains: string[],
  picks: Record<string, { indicators: IndicatorId[]; verdict: EmailVerdict | null } | undefined>,
  allowedMistakes = 2,
): PhishingLabGrade {
  const perEmail: Record<string, EmailGrade> = {};
  let verdictsCorrect = 0;
  let indicatorMistakes = 0;
  for (const e of emails) {
    const pick = picks[e.id] ?? { indicators: [], verdict: null };
    const g = gradeEmail(analyzeEmail(e.headers, trustedDomains), e.verdict, pick.indicators, pick.verdict);
    perEmail[e.id] = g;
    if (g.verdictCorrect) verdictsCorrect++;
    indicatorMistakes += g.missedIndicators.length + g.wrongIndicators.length;
  }
  return { perEmail, verdictsCorrect, indicatorMistakes, total: emails.length, pass: verdictsCorrect === emails.length && indicatorMistakes <= allowedMistakes };
}
