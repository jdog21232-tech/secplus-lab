import { describe, expect, it } from 'vitest';
import { firewallDmz, firewallFirstMatch, iamLeastPrivilege, iamRbac } from '../../data/labs/builderLabs';
import { evaluatePacket, findShadowedRules, gradeFirewall, moveRule, ruleCovers, validateRule, type FwRule } from '../firewall';
import { evaluateAccess, findExcess, gradeIam, matchPattern, patternChoices, type IamPolicy } from '../iam';
import { cidrContains, ipInCidr, parseCidr, parsePorts, portInSpec } from '../net';

const rule = (id: string, action: FwRule['action'], proto: FwRule['proto'], src: string, dst: string, port: string): FwRule => ({ id, action, proto, src, dst, port });

describe('network helpers', () => {
  it('matches addresses against CIDR blocks', () => {
    expect(ipInCidr('10.1.20.14', '10.1.0.0/16')).toBe(true);
    expect(ipInCidr('10.2.0.1', '10.1.0.0/16')).toBe(false);
    expect(ipInCidr('8.8.8.8', 'any')).toBe(true);
    expect(ipInCidr('172.16.10.10', '172.16.10.10')).toBe(true);
    expect(ipInCidr('255.255.255.255', '0.0.0.0/0')).toBe(true);
    expect(parseCidr('10.0.0.0/33')).toBeNull();
    expect(parseCidr('10.0.0.256')).toBeNull();
    expect(cidrContains('10.0.0.0/8', '10.1.20.0/24')).toBe(true);
    expect(cidrContains('10.1.20.0/24', '10.0.0.0/8')).toBe(false);
  });
  it('parses port specs', () => {
    expect(portInSpec(443, '80,443')).toBe(true);
    expect(portInSpec(8050, '8000-8100')).toBe(true);
    expect(portInSpec(22, '80,443')).toBe(false);
    expect(portInSpec(1, 'any')).toBe(true);
    expect(parsePorts('70000')).toBeNull();
    expect(parsePorts('90-80')).toBeNull();
    expect(parsePorts('http')).toBeNull();
  });
});

describe('firewall evaluator', () => {
  const rules = [rule('a', 'deny', 'tcp', '10.1.20.0/24', '10.1.50.20', '3306'), rule('b', 'allow', 'any', '10.1.0.0/16', 'any', 'any'), rule('c', 'deny', 'tcp', '10.1.0.0/16', 'any', '23')];
  it('uses the first matching rule', () => {
    expect(evaluatePacket(rules, { proto: 'tcp', src: '10.1.20.14', dst: '10.1.50.20', port: 3306 })).toMatchObject({ action: 'deny', matchedRuleId: 'a', implicit: false });
    expect(evaluatePacket(rules, { proto: 'tcp', src: '10.1.20.14', dst: '8.8.8.8', port: 23 })).toMatchObject({ action: 'allow', matchedIndex: 1 });
  });
  it('falls back to an implicit deny when nothing matches', () => {
    expect(evaluatePacket(rules, { proto: 'tcp', src: '198.51.100.7', dst: '10.1.50.20', port: 3306 })).toEqual({ action: 'deny', matchedIndex: -1, matchedRuleId: null, implicit: true });
    expect(evaluatePacket([], { proto: 'udp', src: '1.1.1.1', dst: '2.2.2.2', port: 53 }).implicit).toBe(true);
  });
  it('a port-specific rule never matches ICMP', () => {
    const r = [rule('p', 'allow', 'any', 'any', 'any', '80'), rule('i', 'allow', 'icmp', '10.9.0.10', 'any', 'any')];
    expect(evaluatePacket(r, { proto: 'icmp', src: '1.2.3.4', dst: '5.6.7.8' }).action).toBe('deny');
    expect(evaluatePacket(r, { proto: 'icmp', src: '10.9.0.10', dst: '5.6.7.8' }).action).toBe('allow');
  });
  it('detects shadowed rules and flags conflicts', () => {
    expect(findShadowedRules(rules)).toEqual([{ index: 2, shadowedBy: 1, conflict: true }]);
    expect(ruleCovers(rules[1], rules[0])).toBe(true);
    expect(ruleCovers(rules[0], rules[1])).toBe(false);
    expect(findShadowedRules(firewallFirstMatch.solution).filter((s) => s.conflict)).toEqual([]);
  });
  it('validates rule fields', () => {
    expect(validateRule(rule('x', 'allow', 'tcp', '10.0.0.0/8', 'any', '443'))).toEqual([]);
    expect(validateRule(rule('x', 'allow', 'tcp', 'ten', 'any', '99999'))).toHaveLength(2);
    expect(validateRule(rule('x', 'allow', 'icmp', 'any', 'any', '80'))).toHaveLength(1);
  });
  it('moves rules without mutating the input', () => {
    const moved = moveRule(rules, 2, 0);
    expect(moved.map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(rules.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(moveRule(rules, 0, 9).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('firewall labs', () => {
  it('first-match lab: broken as shipped, fixed by reordering alone', () => {
    const before = gradeFirewall(firewallFirstMatch.initialRules, firewallFirstMatch.tests);
    expect(before.allPassed).toBe(false);
    expect(before.results.filter((r) => !r.pass).map((r) => r.test.id).sort()).toEqual(['t4', 't5', 't7', 't9']);
    const after = gradeFirewall(firewallFirstMatch.solution, firewallFirstMatch.tests);
    expect(after.results.filter((r) => !r.pass)).toEqual([]);
    expect([...firewallFirstMatch.solution].map((r) => r.id).sort()).toEqual([...firewallFirstMatch.initialRules].map((r) => r.id).sort());
  });
  it('DMZ lab: empty ruleset denies everything, the reference solution passes, allow-all fails', () => {
    const empty = gradeFirewall([], firewallDmz.tests);
    expect(empty.results.every((r) => r.verdict.implicit)).toBe(true);
    expect(empty.allPassed).toBe(false);
    expect(gradeFirewall(firewallDmz.solution, firewallDmz.tests).allPassed).toBe(true);
    expect(firewallDmz.solution.every((r) => r.action === 'allow')).toBe(true);
    expect(gradeFirewall([rule('any', 'allow', 'any', 'any', 'any', 'any')], firewallDmz.tests).allPassed).toBe(false);
  });
  it('an invalid rule blocks a pass', () => {
    const g = gradeFirewall([...firewallDmz.solution, rule('bad', 'allow', 'tcp', 'nonsense', 'any', '1')], firewallDmz.tests);
    expect(g.invalid).toHaveLength(1);
    expect(g.allPassed).toBe(false);
  });
});

describe('IAM policy checker', () => {
  const policy: IamPolicy = {
    principals: [{ id: 'u', name: 'U', title: '', roles: ['r1', 'r2'] }],
    roles: [
      { id: 'r1', name: 'r1', statements: [{ id: 's1', effect: 'allow', action: 's3:*', resource: 'bucket/*' }] },
      { id: 'r2', name: 'r2', statements: [{ id: 's2', effect: 'deny', action: 's3:DeleteObject', resource: 'bucket/payroll' }] },
    ],
  };
  it('matches wildcard patterns', () => {
    expect(matchPattern('s3:*', 's3:GetObject')).toBe(true);
    expect(matchPattern('s3:*', 'db:Read')).toBe(false);
    expect(matchPattern('*', 'anything')).toBe(true);
    expect(matchPattern('bucket/pay*', 'bucket/payroll')).toBe(true);
    expect(matchPattern('db.Read', 'dbxRead')).toBe(false);
  });
  it('explicit deny beats allow, and no match is an implicit deny', () => {
    expect(evaluateAccess(policy, { principal: 'u', action: 's3:GetObject', resource: 'bucket/payroll' })).toMatchObject({ allowed: true, reason: 'allow' });
    expect(evaluateAccess(policy, { principal: 'u', action: 's3:DeleteObject', resource: 'bucket/payroll' })).toMatchObject({ allowed: false, reason: 'explicit-deny' });
    expect(evaluateAccess(policy, { principal: 'u', action: 'db:Read', resource: 'db/x' })).toEqual({ allowed: false, reason: 'implicit-deny' });
    expect(evaluateAccess(policy, { principal: 'ghost', action: 's3:GetObject', resource: 'bucket/x' }).allowed).toBe(false);
  });
  it('offers concrete values, prefix wildcards and *', () => {
    expect(patternChoices(['s3:Get', 's3:Put', 'db:Read'], ':')).toEqual(['s3:Get', 's3:Put', 'db:Read', 'db:*', 's3:*', '*']);
  });
  for (const [name, lab] of [['least-privilege', iamLeastPrivilege], ['rbac', iamRbac]] as const) {
    it(`${name} lab: fails as shipped and passes with the reference solution`, () => {
      const before = gradeIam(lab.initial, lab.catalog, lab.tests);
      expect(before.allPassed).toBe(false);
      expect(before.excess.length).toBeGreaterThan(0);
      const after = gradeIam(lab.solution, lab.catalog, lab.tests);
      expect(after.results.filter((r) => !r.pass).map((r) => r.test.id)).toEqual([]);
      expect(after.excess).toEqual([]);
      expect(after.wildcards).toEqual([]);
      expect(after.allPassed).toBe(true);
    });
  }
  it('passing every listed test is not enough when extra permissions remain', () => {
    const sneaky: IamPolicy = JSON.parse(JSON.stringify(iamLeastPrivilege.solution));
    sneaky.roles[3].statements.push({ id: 'extra', effect: 'allow', action: 's3:PutObject', resource: 'bucket/backups' });
    const g = gradeIam(sneaky, iamLeastPrivilege.catalog, iamLeastPrivilege.tests);
    expect(g.passed).toBe(g.total);
    expect(findExcess(sneaky, iamLeastPrivilege.catalog, iamLeastPrivilege.tests)).toEqual([{ principal: 'chen', action: 's3:PutObject', resource: 'bucket/backups' }]);
    expect(g.allPassed).toBe(false);
  });
});
