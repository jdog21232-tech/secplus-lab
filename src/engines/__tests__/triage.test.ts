import { describe, expect, it } from 'vitest';
import { phishingHeaders, riskQuant, siemTriage } from '../../data/labs/triageLabs';
import { ale, controlValue, gradeRisk, parseMoney, sle, solveRow } from '../risk';
import { analyzeEmail, filterEvents, gradeEmail, gradeFlags, gradePhishingLab, levenshtein, orgDomain, parseHeaders, parseMailbox, parseQuery, unknownFields, type IndicatorId } from '../triage';

describe('SIEM query filter', () => {
  const events = siemTriage.events;
  it('parses field terms, phrases and negation', () => {
    expect(parseQuery('host:WS-114 -source:proxy "lsass.exe" user:"svc backup"')).toEqual([
      { field: 'host', value: 'ws-114', negate: false },
      { field: 'source', value: 'proxy', negate: true },
      { field: null, value: 'lsass.exe', negate: false },
      { field: 'user', value: 'svc backup', negate: false },
    ]);
  });
  it('filters by field, free text and negation (AND semantics)', () => {
    expect(filterEvents(events, '')).toHaveLength(events.length);
    expect(filterEvents(events, 'host:WS-114').map((e) => e.id)).toEqual(['e06', 'e08', 'e13']);
    expect(filterEvents(events, 'user:svc-backup -source:backup').map((e) => e.id)).toEqual(['e15', 'e17', 'e18', 'e20', 'e26']);
    expect(filterEvents(events, 'dst:203.0.113.77').map((e) => e.id)).toEqual(['e07', 'e11', 'e23']);
    expect(filterEvents(events, 'POWERSHELL').map((e) => e.id)).toEqual(['e06']);
    expect(filterEvents(events, 'severity:high source:edr host:fs01')).toHaveLength(3);
    expect(filterEvents(events, 'nosuchfield:x')).toHaveLength(0);
    expect(unknownFields('hostname:x user:y')).toEqual(['hostname']);
  });
  it('grades flags with precision, recall and a false-positive budget', () => {
    const perfect = gradeFlags(siemTriage.malicious, siemTriage.malicious, siemTriage.thresholds);
    expect(perfect).toMatchObject({ precision: 1, recall: 1, pass: true });
    const oneMissed = gradeFlags(siemTriage.malicious.slice(1), siemTriage.malicious, siemTriage.thresholds);
    expect(oneMissed.missed).toEqual(['e04']);
    expect(oneMissed.pass).toBe(true);
    const threeMissed = gradeFlags(siemTriage.malicious.slice(3), siemTriage.malicious, siemTriage.thresholds);
    expect(threeMissed.pass).toBe(false);
    const flagEverything = gradeFlags(siemTriage.events.map((e) => e.id), siemTriage.malicious, siemTriage.thresholds);
    expect(flagEverything.recall).toBe(1);
    expect(flagEverything.pass).toBe(false);
    expect(gradeFlags([], siemTriage.malicious).pass).toBe(false);
  });
  it('lab data is consistent', () => {
    const ids = new Set(events.map((e) => e.id));
    expect(ids.size).toBe(events.length);
    for (const id of siemTriage.malicious) {
      expect(ids.has(id)).toBe(true);
      expect(siemTriage.notes[id]).toBeTruthy();
    }
    for (const q of siemTriage.exampleQueries) expect(filterEvents(events, q).length).toBeGreaterThan(0);
  });
});

describe('phishing header analysis', () => {
  it('parses folded headers and mailboxes', () => {
    const headers = parseHeaders('Subject: hello\r\n world\r\nFrom: "A B" <a.b@Mail.Example.com>\r\n\r\n');
    expect(headers).toEqual([
      { name: 'Subject', value: 'hello world' },
      { name: 'From', value: '"A B" <a.b@Mail.Example.com>' },
    ]);
    expect(parseMailbox('"A B" <a.b@Mail.Example.com>')).toEqual({ display: 'A B', address: 'a.b@mail.example.com', domain: 'mail.example.com' });
    expect(parseMailbox('plain@x.example')).toEqual({ display: '', address: 'plain@x.example', domain: 'x.example' });
    expect(orgDomain('em.mail.parcelwise.example')).toBe('parcelwise.example');
    expect(orgDomain('shop.example.co.uk')).toBe('example.co.uk');
    expect(levenshtein('harb0rcredit', 'harborcredit')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
  });

  const expected: Record<string, IndicatorId[]> = {
    m1: ['spf-fail', 'dkim-fail', 'dmarc-fail', 'replyto-mismatch', 'returnpath-mismatch', 'lookalike-domain'],
    m2: [],
    m3: ['display-name-spoof'],
    m4: ['returnpath-mismatch'],
    m5: ['spf-fail', 'dkim-fail', 'dmarc-fail', 'lookalike-domain'],
  };

  it('derives the right indicators for every lab email', () => {
    for (const email of phishingHeaders.emails) {
      const a = analyzeEmail(email.headers, phishingHeaders.trustedDomains);
      expect([...a.indicators].sort(), email.id).toEqual([...expected[email.id]].sort());
    }
  });
  it('extracts authentication results and the origin hop', () => {
    const a = analyzeEmail(phishingHeaders.emails[0].headers, phishingHeaders.trustedDomains);
    expect(a).toMatchObject({ spf: 'fail', dkim: 'none', dmarc: 'fail', originIp: '192.0.2.61' });
    expect(a.from.domain).toBe('harb0rcredit.example');
    expect(a.replyTo?.domain).toBe('mail-secure-check.example');
    expect(a.hops[0].from).toBe('vps-4471.hostcheap.example');
    const b = analyzeEmail(phishingHeaders.emails[3].headers, phishingHeaders.trustedDomains);
    expect(b).toMatchObject({ spf: 'pass', dkim: 'pass', dmarc: 'pass', dkimDomain: 'larkfield.example' });
  });
  it('a BEC that passes SPF, DKIM and DMARC is still graded as phishing', () => {
    const bec = phishingHeaders.emails[2];
    const a = analyzeEmail(bec.headers, phishingHeaders.trustedDomains);
    expect([a.spf, a.dkim, a.dmarc]).toEqual(['pass', 'pass', 'pass']);
    expect(gradeEmail(a, bec.verdict, ['display-name-spoof'], 'phishing').pass).toBe(true);
    expect(gradeEmail(a, bec.verdict, [], 'legitimate')).toMatchObject({ verdictCorrect: false, missedIndicators: ['display-name-spoof'], pass: false });
  });
  it('grades the whole inbox with a small tolerance for indicator slips', () => {
    const perfect = Object.fromEntries(phishingHeaders.emails.map((e) => [e.id, { indicators: expected[e.id], verdict: e.verdict }]));
    expect(gradePhishingLab(phishingHeaders.emails, phishingHeaders.trustedDomains, perfect)).toMatchObject({ pass: true, indicatorMistakes: 0, verdictsCorrect: 5 });
    const slip = { ...perfect, m4: { indicators: [], verdict: 'legitimate' as const } };
    expect(gradePhishingLab(phishingHeaders.emails, phishingHeaders.trustedDomains, slip)).toMatchObject({ pass: true, indicatorMistakes: 1 });
    const wrongVerdict = { ...perfect, m3: { indicators: expected.m3, verdict: 'legitimate' as const } };
    expect(gradePhishingLab(phishingHeaders.emails, phishingHeaders.trustedDomains, wrongVerdict).pass).toBe(false);
    expect(gradePhishingLab(phishingHeaders.emails, phishingHeaders.trustedDomains, {}).pass).toBe(false);
  });
});

describe('quantitative risk', () => {
  it('computes SLE, ALE and control value', () => {
    expect(sle(120000, 0.4)).toBe(48000);
    expect(ale(48000, 0.5)).toBe(24000);
    expect(controlValue(24000, 2400, 9000)).toBe(12600);
  });
  it('solves every lab row and recommends accept when the control costs more than it saves', () => {
    const solved = Object.fromEntries(riskQuant.rows.map((r) => [r.id, solveRow(r)]));
    expect(solved.r1).toMatchObject({ sle: 48000, ale: 24000, decision: 'implement' });
    expect(Math.round(solved.r1.value)).toBe(12600);
    expect(solved.r2).toMatchObject({ sle: 6000, ale: 3000, value: 1100, decision: 'implement' });
    expect(solved.r3).toMatchObject({ sle: 1000, ale: 1000, value: -2700, decision: 'accept' });
    expect(Math.round(solved.r4.value)).toBe(100);
    expect(solved.r5.decision).toBe('accept');
    expect(Math.round(solved.r5.value)).toBe(-1600);
  });
  it('accepts money formatting and rejects wrong or missing answers', () => {
    expect(parseMoney('$12,600')).toBe(12600);
    expect(parseMoney('-2,700.00')).toBe(-2700);
    expect(parseMoney('twelve')).toBeNull();
    expect(parseMoney('')).toBeNull();
    const right = Object.fromEntries(
      riskQuant.rows.map((r) => {
        const s = solveRow(r);
        return [r.id, { sle: `$${s.sle.toLocaleString('en-US')}`, ale: String(s.ale), value: s.value.toFixed(2), decision: s.decision }];
      }),
    );
    expect(gradeRisk(riskQuant.rows, right).allCorrect).toBe(true);
    const wrong = { ...right, r3: { ...right.r3, decision: 'implement' as const } };
    const g = gradeRisk(riskQuant.rows, wrong);
    expect(g.allCorrect).toBe(false);
    expect(g.rows.find((r) => r.id === 'r3')).toMatchObject({ sle: true, ale: true, value: true, decision: false });
    expect(gradeRisk(riskQuant.rows, {}).rows.every((r) => !r.correct)).toBe(true);
  });
});
