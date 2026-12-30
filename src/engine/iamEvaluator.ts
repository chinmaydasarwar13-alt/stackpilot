import {
  CloudEnvironmentState,
  IamPolicyDocument,
  IamPolicyStatement,
  ActivePrincipal,
} from '../types/cloud';

export interface IamEvalRequest {
  principal: ActivePrincipal;
  action: string; // e.g., 's3:GetObject', 'ec2:TerminateInstances'
  resource: string; // ARN or '*'
}

export interface IamEvalTrace {
  policyName: string;
  statementSid?: string;
  effect: 'Allow' | 'Deny';
  matched: boolean;
  reason: string;
}

export interface IamEvalResult {
  allowed: boolean;
  decision: 'ALLOWED' | 'EXPLICIT_DENY' | 'IMPLICIT_DENY';
  reason: string;
  matchedPolicy?: string;
  trace: IamEvalTrace[];
}

function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const withWildcards = escaped.replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${withWildcards}$`, 'i');
}

export function matchesWildcard(pattern: string, value: string): boolean {
  if (pattern === '*') return true;
  return wildcardToRegex(pattern).test(value);
}

function toArray(val: string | string[]): string[] {
  return Array.isArray(val) ? val : [val];
}

function matchesStatement(statement: IamPolicyStatement, action: string, resource: string): boolean {
  const actions = toArray(statement.Action);
  const resources = toArray(statement.Resource);
  const actionMatch = actions.some((a) => matchesWildcard(a, action));
  const resourceMatch = resources.some((r) => matchesWildcard(r, resource));
  return actionMatch && resourceMatch;
}

export function collectPrincipalPolicies(
  state: CloudEnvironmentState,
  principal: ActivePrincipal
): { name: string; document: IamPolicyDocument }[] {
  if (principal.type === 'root') return [];

  const policyMap = new Map(state.iamPolicies.map((p) => [p.arn, p]));
  const collected: { name: string; document: IamPolicyDocument }[] = [];

  if (principal.type === 'user') {
    const user = state.iamUsers.find(
      (u) => u.arn === principal.arn || u.userName === principal.name
    );
    if (!user) return [];

    // Direct user policies
    for (const arn of user.attachedPolicyArns) {
      const p = policyMap.get(arn);
      if (p) collected.push({ name: p.name, document: p.document });
    }

    // Inherited group policies
    for (const groupId of user.groupIds) {
      const group = state.iamGroups.find((g) => g.id === groupId);
      if (!group) continue;
      for (const arn of group.attachedPolicyArns) {
        const p = policyMap.get(arn);
        if (p) collected.push({ name: `${p.name} (via group ${group.groupName})`, document: p.document });
      }
    }
  } else if (principal.type === 'role') {
    const role = state.iamRoles.find(
      (r) => r.arn === principal.arn || r.roleName === principal.name
    );
    if (!role) return [];

    for (const arn of role.attachedPolicyArns) {
      const p = policyMap.get(arn);
      if (p) collected.push({ name: p.name, document: p.document });
    }
    if (role.inlinePolicy) {
      collected.push({ name: `${role.roleName} (inline)`, document: role.inlinePolicy });
    }
  }

  return collected;
}

/**
 * Evaluates an IAM authorization request following AWS policy evaluation logic:
 * 1. Root account has full access (unless explicitly testing a policy directly).
 * 2. Explicit Deny in ANY attached policy ALWAYS wins.
 * 3. Explicit Allow in ANY attached policy grants access (if no Explicit Deny).
 * 4. Default is Implicit Deny.
 */
export function evaluateIamAccess(
  state: CloudEnvironmentState,
  request: IamEvalRequest
): IamEvalResult {
  const trace: IamEvalTrace[] = [];

  if (request.principal.type === 'root') {
    return {
      allowed: true,
      decision: 'ALLOWED',
      reason: 'Account root principal has unrestricted access (in production AWS, avoid using root).',
      matchedPolicy: 'AWS Root Account',
      trace: [
        {
          policyName: 'RootAccount',
          effect: 'Allow',
          matched: true,
          reason: 'Root bypasses identity-based policies',
        },
      ],
    };
  }

  const policies = collectPrincipalPolicies(state, request.principal);

  if (policies.length === 0) {
    return {
      allowed: false,
      decision: 'IMPLICIT_DENY',
      reason: `Principal ${request.principal.name} has no attached policies. Implicitly denied for ${request.action}.`,
      trace,
    };
  }

  let matchedAllow: { policyName: string; sid?: string } | null = null;
  let matchedDeny: { policyName: string; sid?: string } | null = null;

  for (const policy of policies) {
    for (const stmt of policy.document.Statement) {
      const matched = matchesStatement(stmt, request.action, request.resource);
      trace.push({
        policyName: policy.name,
        statementSid: stmt.Sid,
        effect: stmt.Effect,
        matched,
        reason: matched
          ? `Matched ${stmt.Effect} for action ${request.action} on ${request.resource}`
          : `Did not match action/resource`,
      });
      if (matched) {
        if (stmt.Effect === 'Deny' && !matchedDeny) {
          matchedDeny = { policyName: policy.name, sid: stmt.Sid };
        } else if (stmt.Effect === 'Allow' && !matchedAllow) {
          matchedAllow = { policyName: policy.name, sid: stmt.Sid };
        }
      }
    }
  }

  // Explicit Deny ALWAYS overrides Allow
  if (matchedDeny) {
    return {
      allowed: false,
      decision: 'EXPLICIT_DENY',
      reason: `Explicitly denied by policy "${matchedDeny.policyName}"${matchedDeny.sid ? ` (Sid: ${matchedDeny.sid})` : ''}. Explicit Deny always takes precedence over Allow.`,
      matchedPolicy: matchedDeny.policyName,
      trace,
    };
  }

  if (matchedAllow) {
    return {
      allowed: true,
      decision: 'ALLOWED',
      reason: `Allowed by policy "${matchedAllow.policyName}"${matchedAllow.sid ? ` (Sid: ${matchedAllow.sid})` : ''}.`,
      matchedPolicy: matchedAllow.policyName,
      trace,
    };
  }

  return {
    allowed: false,
    decision: 'IMPLICIT_DENY',
    reason: `No policy explicitly allows ${request.action} on ${request.resource}. Default AWS evaluation is implicit deny.`,
    trace,
  };
}

/**
 * Evaluates whether a bucket policy allows public s3:GetObject access
 */
export function isBucketPubliclyReadable(
  bucketPolicyJson: string,
  blockPublicPolicy: boolean
): boolean {
  if (blockPublicPolicy) return false;
  if (!bucketPolicyJson || !bucketPolicyJson.trim()) return false;
  try {
    const doc = JSON.parse(bucketPolicyJson) as IamPolicyDocument;
    if (!Array.isArray(doc.Statement)) return false;
    const hasPublicDeny = doc.Statement.some((s) => {
      if (s.Effect !== 'Deny') return false;
      const acts = toArray(s.Action);
      return acts.some((a) => matchesWildcard(a, 's3:GetObject'));
    });
    if (hasPublicDeny) return false;
    return doc.Statement.some((s) => {
      if (s.Effect !== 'Allow') return false;
      const principalIsPublic =
        s.Principal === '*' ||
        (typeof s.Principal === 'object' &&
          s.Principal !== null &&
          (s.Principal.AWS === '*' ||
            (Array.isArray(s.Principal.AWS) && s.Principal.AWS.includes('*'))));
      const acts = toArray(s.Action);
      const allowsGet = acts.some((a) => matchesWildcard(a, 's3:GetObject'));
      return principalIsPublic && allowsGet;
    });
  } catch {
    return false;
  }
}

export function isPolicyOverprivileged(doc: IamPolicyDocument): boolean {
  if (!Array.isArray(doc.Statement)) return false;
  return doc.Statement.some((s) => {
    if (s.Effect !== 'Allow') return false;
    const acts = toArray(s.Action);
    const res = toArray(s.Resource);
    const wildcardAction = acts.some((a) => a === '*' || a === '*:*' || a.endsWith(':*'));
    const wildcardResource = res.includes('*');
    return wildcardAction && wildcardResource;
  });
}

export function checkAssumeRoleAllowed(
  state: CloudEnvironmentState,
  principal: ActivePrincipal,
  roleName: string
): { allowed: boolean; reason: string } {
  const role = state.iamRoles.find((r) => r.roleName === roleName);
  if (!role) {
    return { allowed: false, reason: `Role "${roleName}" does not exist.` };
  }
  if (principal.type === 'root') {
    return { allowed: true, reason: `Root assumed role ${role.arn}.` };
  }
  const evalResult = evaluateIamAccess(state, {
    principal,
    action: 'sts:AssumeRole',
    resource: role.arn,
  });
  return { allowed: evalResult.allowed, reason: evalResult.reason };
}
