// IAM / RBAC policy checker: explicit deny beats allow, anything not allowed is implicitly denied.

export type Effect = 'allow' | 'deny';

export interface Statement {
  id: string;
  effect: Effect;
  /** Action pattern such as "s3:GetObject", "s3:*" or "*". */
  action: string;
  /** Resource pattern such as "bucket/payroll", "bucket/*" or "*". */
  resource: string;
}

export interface Role {
  id: string;
  name: string;
  statements: Statement[];
}

export interface Principal {
  id: string;
  name: string;
  title: string;
  roles: string[];
}

export interface IamPolicy {
  roles: Role[];
  principals: Principal[];
}

export interface AccessRequest {
  principal: string;
  action: string;
  resource: string;
}

export interface Decision {
  allowed: boolean;
  reason: 'explicit-deny' | 'allow' | 'implicit-deny';
  via?: { roleId: string; statementId: string };
}

export interface IamTest {
  id: string;
  label: string;
  request: AccessRequest;
  expect: Effect;
  why: string;
}

/** Glob match where "*" stands for any run of characters. Case-insensitive, like cloud IAM actions. */
export function matchPattern(pattern: string, value: string): boolean {
  const re = new RegExp(
    '^' +
      pattern
        .split('*')
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$',
    'i',
  );
  return re.test(value);
}

export function evaluateAccess(policy: IamPolicy, req: AccessRequest): Decision {
  const principal = policy.principals.find((p) => p.id === req.principal);
  if (!principal) return { allowed: false, reason: 'implicit-deny' };
  let allow: Decision | null = null;
  for (const roleId of principal.roles) {
    const role = policy.roles.find((r) => r.id === roleId);
    if (!role) continue;
    for (const st of role.statements) {
      if (!matchPattern(st.action, req.action) || !matchPattern(st.resource, req.resource)) continue;
      if (st.effect === 'deny') {
        return { allowed: false, reason: 'explicit-deny', via: { roleId: role.id, statementId: st.id } };
      }
      if (!allow) allow = { allowed: true, reason: 'allow', via: { roleId: role.id, statementId: st.id } };
    }
  }
  return allow ?? { allowed: false, reason: 'implicit-deny' };
}

export interface Catalog {
  actions: string[];
  resources: string[];
  /**
   * Which resources an action can apply to, e.g. "s3:" actions only apply to "bucket/" resources.
   * Each entry is [actionPrefix, resourcePrefix].
   */
  applies: [string, string][];
}

export function actionApplies(catalog: Catalog, action: string, resource: string): boolean {
  return catalog.applies.some(([a, r]) => action.startsWith(a) && resource.startsWith(r));
}

export interface Excess {
  principal: string;
  action: string;
  resource: string;
}

export interface IamGrade {
  results: { test: IamTest; decision: Decision; pass: boolean }[];
  passed: number;
  total: number;
  /** Permissions that are granted but that no "allow" test says the job needs. */
  excess: Excess[];
  /** Allow statements that use a bare "*" for the action or the resource. */
  wildcards: { roleId: string; statementId: string }[];
  allPassed: boolean;
}

export function findWildcards(policy: IamPolicy): { roleId: string; statementId: string }[] {
  const out: { roleId: string; statementId: string }[] = [];
  for (const role of policy.roles) {
    for (const st of role.statements) {
      if (st.effect === 'allow' && (st.action === '*' || st.resource === '*')) {
        out.push({ roleId: role.id, statementId: st.id });
      }
    }
  }
  return out;
}

/** Every (principal, action, resource) the policy allows beyond what the allow-tests require. */
export function findExcess(policy: IamPolicy, catalog: Catalog, tests: IamTest[]): Excess[] {
  const needed = new Set(
    tests.filter((t) => t.expect === 'allow').map((t) => `${t.request.principal}|${t.request.action}|${t.request.resource}`),
  );
  const out: Excess[] = [];
  for (const p of policy.principals) {
    for (const action of catalog.actions) {
      for (const resource of catalog.resources) {
        if (!actionApplies(catalog, action, resource)) continue;
        if (needed.has(`${p.id}|${action}|${resource}`)) continue;
        if (evaluateAccess(policy, { principal: p.id, action, resource }).allowed) {
          out.push({ principal: p.id, action, resource });
        }
      }
    }
  }
  return out;
}

export function gradeIam(policy: IamPolicy, catalog: Catalog, tests: IamTest[]): IamGrade {
  const results = tests.map((test) => {
    const decision = evaluateAccess(policy, test.request);
    return { test, decision, pass: decision.allowed === (test.expect === 'allow') };
  });
  const passed = results.filter((r) => r.pass).length;
  const excess = findExcess(policy, catalog, tests);
  const wildcards = findWildcards(policy);
  return {
    results,
    passed,
    total: tests.length,
    excess,
    wildcards,
    allPassed: passed === tests.length && excess.length === 0 && wildcards.length === 0,
  };
}

/** Patterns offered in the editor: each concrete value plus prefix wildcards and "*". */
export function patternChoices(values: string[], separator: string): string[] {
  const prefixes = new Set<string>();
  for (const v of values) {
    const i = v.indexOf(separator);
    if (i > 0) prefixes.add(`${v.slice(0, i + 1)}*`);
  }
  return [...values, ...[...prefixes].sort(), '*'];
}
