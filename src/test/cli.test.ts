import { describe, it, expect, beforeEach } from 'vitest';
import { executeCliCommand } from '../engine/cli/registry';
import { useCloudStore } from '../engine/cloudStore';

describe('Interactive AWS CLI Engine', () => {
  beforeEach(() => {
    useCloudStore.getState().resetEnvironment();
  });

  it('returns real simulated instances from aws ec2 describe-instances', () => {
    const res = executeCliCommand('aws ec2 describe-instances');
    expect(res.isError).toBeFalsy();
    const parsed = JSON.parse(res.output);
    expect(parsed.Reservations[0].Instances[0].InstanceId).toBe('i-0cloudlab00000001');
  });

  it('creates and lists an S3 bucket across shared state', () => {
    const mk = executeCliCommand('aws s3 mb s3://cli-test-bucket-99');
    expect(mk.output).toContain('make_bucket: cli-test-bucket-99');
    const ls = executeCliCommand('aws s3 ls');
    expect(ls.output).toContain('cli-test-bucket-99');
  });

  it('returns AccessDenied when active IAM user lacks permission', () => {
    const store = useCloudStore.getState();
    const alice = store.iamUsers.find((u) => u.userName === 'dev-alice')!;
    store.setActivePrincipal({ type: 'user', name: alice.userName, arn: alice.arn });
    const res = executeCliCommand('aws ec2 terminate-instances --instance-ids i-0cloudlab00000001');
    expect(res.isError).toBe(true);
    expect(res.output).toContain('AccessDenied');
  });

  it('prevents starting a terminated instance with IncorrectInstanceState', () => {
    executeCliCommand('aws ec2 terminate-instances --instance-ids i-0cloudlab00000001');
    const res = executeCliCommand('aws ec2 start-instances --instance-ids i-0cloudlab00000001');
    expect(res.isError).toBe(true);
    expect(res.output).toContain('IncorrectInstanceState');
  });

  it('invokes Lambda functions live via CLI', () => {
    const res = executeCliCommand(`aws lambda invoke --function-name hello-cloudlab --payload '{"name":"CLI"}'`);
    expect(res.isError).toBeFalsy();
    const parsed = JSON.parse(res.output);
    expect(parsed.StatusCode).toBe(200);
    expect(parsed.Payload.body.receivedName).toBe('CLI');
  });
});
