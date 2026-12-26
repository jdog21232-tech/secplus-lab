import { describe, expect, it } from 'vitest';
import { briefs } from '../../data/briefs';
import { domains } from '../../data/domains';
import { labs } from '../../data/labs';
import { pbqs } from '../../data/pbqs';
import { projects } from '../../data/projects';
import { questions } from '../../data/questions';
import { BLUEPRINT, DOMAIN_IDS } from '../exam';

const unique = (xs: string[]) => new Set(xs).size === xs.length;

describe('curriculum dataset', () => {
  it('covers the five official domains at the official weights', () => {
    expect(domains.map((d) => d.id)).toEqual([1, 2, 3, 4, 5]);
    for (const d of domains) expect(d.weight).toBe(BLUEPRINT[d.id]);
    expect(domains.reduce((s, d) => s + d.weight, 0)).toBe(100);
  });

  it('has at least 10 labs, 5 PBQs, 5 projects and 90 questions', () => {
    expect(labs.length).toBeGreaterThanOrEqual(10);
    expect(pbqs.length).toBeGreaterThanOrEqual(5);
    expect(projects).toHaveLength(5);
    expect(questions.length).toBeGreaterThanOrEqual(90);
  });

  it('every domain has labs, briefs and a PBQ', () => {
    for (const d of DOMAIN_IDS) {
      expect(labs.filter((l) => l.domain === d).length, `labs d${d}`).toBeGreaterThan(0);
      expect(briefs.filter((b) => b.domain === d).length, `briefs d${d}`).toBeGreaterThanOrEqual(3);
      expect(pbqs.filter((p) => p.domain === d).length, `pbqs d${d}`).toBeGreaterThan(0);
    }
  });

  it('ids are unique everywhere', () => {
    expect(unique(labs.map((l) => l.id))).toBe(true);
    expect(unique(pbqs.map((p) => p.id))).toBe(true);
    expect(unique(projects.map((p) => p.id))).toBe(true);
    expect(unique(briefs.map((b) => b.id))).toBe(true);
    expect(unique(questions.map((q) => q.id))).toBe(true);
  });

  it('every required terminal command has a lab that teaches it', () => {
    const skills = labs.filter((l) => l.kind === 'terminal').flatMap((l) => (l.kind === 'terminal' ? l.terminal.solution : [])).join('\n');
    for (const cmd of ['nmap', 'iptables', 'chmod', 'ssh', 'grep', 'dig', 'netstat', 'openssl']) expect(skills, cmd).toMatch(new RegExp(`\\b${cmd}\\b`));
  });

  it('questions are well formed', () => {
    const stems = new Set<string>();
    for (const q of questions) {
      expect(q.options, q.id).toHaveLength(4);
      expect(q.rationales, q.id).toHaveLength(4);
      expect(new Set(q.options).size, `${q.id} duplicate options`).toBe(4);
      expect([0, 1, 2, 3], q.id).toContain(q.answer);
      expect(q.stem.length, q.id).toBeGreaterThan(30);
      for (const r of q.rationales) expect(r.length, `${q.id} rationale`).toBeGreaterThan(20);
      expect(q.objective.startsWith(`${q.domain}.`), `${q.id} objective ${q.objective}`).toBe(true);
      expect(q.id.startsWith(`d${q.domain}-`), q.id).toBe(true);
      expect(stems.has(q.stem), `${q.id} duplicate stem`).toBe(false);
      stems.add(q.stem);
    }
  });

  it('correct answers are spread across all four positions', () => {
    const counts = [0, 0, 0, 0];
    for (const q of questions) counts[q.answer]++;
    for (const c of counts) expect(c).toBeGreaterThanOrEqual(questions.length * 0.18);
  });

  it('projects have steps, checklists, verification questions and valid lab links', () => {
    const labIds = new Set(labs.map((l) => l.id));
    const titles = projects.map((p) => p.title);
    for (const t of ['Hardening a Linux Server', 'Building a Home-Lab Firewall Policy', 'Phishing Header Analysis Playbook', 'Incident Response Tabletop', 'Risk Register for a Small Business']) {
      expect(titles).toContain(t);
    }
    for (const p of projects) {
      expect(p.steps.length, p.id).toBeGreaterThanOrEqual(4);
      const checklistIds = p.steps.flatMap((s) => s.checklist.map((c) => c.id));
      expect(unique(checklistIds), `${p.id} checklist ids`).toBe(true);
      expect(checklistIds.length, p.id).toBeGreaterThanOrEqual(8);
      for (const s of p.steps) expect(s.instructions.length, `${p.id}/${s.id}`).toBeGreaterThan(0);
      expect(p.verification.length, p.id).toBeGreaterThanOrEqual(3);
      expect(unique(p.verification.map((v) => v.id))).toBe(true);
      for (const v of p.verification) {
        expect(v.answer, `${p.id}/${v.id}`).toBeGreaterThanOrEqual(0);
        expect(v.answer, `${p.id}/${v.id}`).toBeLessThan(v.options.length);
        expect(v.explanation.length).toBeGreaterThan(20);
      }
      for (const id of p.relatedLabs) expect(labIds.has(id), `${p.id} -> ${id}`).toBe(true);
    }
  });

  it('briefs are concise and only link to the vetted refresher', () => {
    for (const b of briefs) {
      expect(b.points.length, b.id).toBeGreaterThanOrEqual(3);
      expect(b.points.length, b.id).toBeLessThanOrEqual(6);
      for (const pt of b.points) expect(pt.split(/\s+/).length, `${b.id} bullet length`).toBeLessThanOrEqual(40);
      expect(b.examTip.length, b.id).toBeGreaterThan(20);
      if (b.refresher) expect(b.refresher.url.startsWith('https://www.professormesser.com/'), b.id).toBe(true);
    }
  });

  it('PBQs are internally consistent', () => {
    for (const p of pbqs) {
      if (p.kind === 'match') {
        const buckets = new Set(p.buckets.map((b) => b.id));
        expect(unique(p.items.map((i) => i.id)), p.id).toBe(true);
        for (const i of p.items) expect(buckets.has(i.bucket), `${p.id}/${i.id}`).toBe(true);
        for (const b of p.buckets) expect(p.items.some((i) => i.bucket === b.id), `${p.id} empty bucket ${b.id}`).toBe(true);
      } else if (p.kind === 'order') {
        expect(p.items.length, p.id).toBeGreaterThanOrEqual(5);
      } else {
        for (const l of p.lines) {
          expect(l.answer, `${p.id}/${l.id}`).toBeLessThan(l.options.length);
          expect(l.initial, `${p.id}/${l.id} must start wrong`).not.toBe(l.answer);
        }
      }
    }
  });

  it('no placeholder text slipped into the content', () => {
    const blob = JSON.stringify({ questions, projects, briefs, pbqs, domains, labs: labs.map((l) => ({ ...l, terminal: undefined })) });
    expect(blob).not.toMatch(/TODO|FIXME|lorem ipsum|placeholder|coming soon/i);
  });
});
