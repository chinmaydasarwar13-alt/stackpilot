import { describe, it, expect } from 'vitest';
import { createSeedState } from '../engine/seedState';
import {
  evaluateIamAccess,
  isBucketPubliclyReadable,
  isPolicyOverprivileged,
} from '../engine/iamEvaluator';

describe('IAM Policy Evaluator', () => {
  it('allows root principal unconditionally', () => {
    const state = createSeedState();
    const res = evaluateIamAccess(state, {
      principal: { type: 'root', name: 'root', arn: 'arn:aws:iam::123456789012:root' },
      action: 's3:DeleteBucket',
      resource: '*',
    });
    expect(res.allowed).toBe(true);
    expect(res.decision).toBe('ALLOWED');
  });

  it('grants inherited group policy permissions (dev-alice -> Developers -> S3ReadOnly)', () => {
    const state = createSeedState();
    const res = evaluateIamAccess(state, {
      principal: { type: 'user', name: 'dev-alice', arn: 'arn:aws:iam::123456789012:user/dev-alice' },
      action: 's3:GetObject',
      resource: 'arn:aws:s3:::cloudlab-assets-sandbox/welcome.txt',
    });
    expect(res.allowed).toBe(true);
  });

  it('implicitly denies actions not matched by any Allow policy', () => {
    const state = createSeedState();
    const res = evaluateIamAccess(state, {
      principal: { type: 'user', name: 'dev-alice', arn: 'arn:aws:iam::123456789012:user/dev-alice' },
      action: 'ec2:TerminateInstances',
      resource: '*',
    });
    expect(res.allowed).toBe(false);
    expect(res.decision).toBe('IMPLICIT_DENY');
  });

  it('enforces Explicit Deny precedence even when AdministratorAccess is attached', () => {
    const state = createSeedState();
    const alice = state.iamUsers.find((u) => u.userName === 'dev-alice')!;
    alice.attachedPolicyArns.push(
      'arn:aws:iam::aws:policy/AdministratorAccess',
      'arn:aws:iam::123456789012:policy/DenyS3DeletePolicy'
    );
    const res = evaluateIamAccess(state, {
      principal: { type: 'user', name: 'dev-alice', arn: alice.arn },
      action: 's3:DeleteObject',
      resource: 'arn:aws:s3:::any-bucket/file.txt',
    });
    expect(res.allowed).toBe(false);
    expect(res.decision).toBe('EXPLICIT_DENY');
  });

  it('detects public S3 bucket policy respecting Block Public Policy', () => {
    const policy = JSON.stringify({
      Version: '2012-10-17',
      Statement: [{ Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: '*' }],
    });
    expect(isBucketPubliclyReadable(policy, false)).toBe(true);
    expect(isBucketPubliclyReadable(policy, true)).toBe(false);
  });

  it('flags wildcard Action + Resource policies as overprivileged', () => {
    expect(
      isPolicyOverprivileged({
        Version: '2012-10-17',
        Statement: [{ Effect: 'Allow', Action: '*', Resource: '*' }],
      })
    ).toBe(true);
    expect(
      isPolicyOverprivileged({
        Version: '2012-10-17',
        Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: 'arn:aws:s3:::my-bucket/*' }],
      })
    ).toBe(false);
  });
});
