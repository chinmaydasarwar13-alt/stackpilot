import { useCloudStore } from '../cloudStore';
import { SIMULATED_ACCOUNT_ID } from '../../types/cloud';
import { parseCliCommand, ParsedCliCommand } from './parser';

export interface CliOutput {
  output: string;
  isError?: boolean;
  isJson?: boolean;
  clear?: boolean;
}

type CommandHandler = (cmd: ParsedCliCommand) => CliOutput;

const REGISTRY: Record<string, CommandHandler> = {};

function register(key: string, handler: CommandHandler) {
  REGISTRY[key] = handler;
}

function getFlagStr(cmd: ParsedCliCommand, name: string): string | undefined {
  const v = cmd.flags[name];
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v[0];
  return undefined;
}

function getFlagList(cmd: ParsedCliCommand, name: string): string[] {
  const v = cmd.flags[name];
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return v.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

function jsonOut(data: unknown): CliOutput {
  return { output: JSON.stringify(data, null, 2), isJson: true };
}

function errOut(code: string, message: string): CliOutput {
  return {
    output: `An error occurred (${code}) when calling this operation: ${message}`,
    isError: true,
  };
}

// --- STS ---
register('sts get-caller-identity', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    UserId: s.activePrincipal.type === 'root' ? SIMULATED_ACCOUNT_ID : s.activePrincipal.name,
    Account: SIMULATED_ACCOUNT_ID,
    Arn: s.activePrincipal.arn,
  });
});

// --- EC2 ---
register('ec2 describe-instances', (cmd) => {
  const s = useCloudStore.getState();
  const ids = getFlagList(cmd, 'instance-ids');
  const filtered = ids.length > 0 ? s.instances.filter((i) => ids.includes(i.id)) : s.instances;
  if (ids.length > 0 && filtered.length === 0) {
    return errOut('InvalidInstanceID.NotFound', `The instance ID '${ids.join(', ')}' does not exist.`);
  }
  return jsonOut({
    Reservations: [
      {
        ReservationId: 'r-cloudlab001',
        OwnerId: SIMULATED_ACCOUNT_ID,
        Instances: filtered.map((i) => ({
          InstanceId: i.id,
          Name: i.name,
          InstanceType: i.instanceType,
          ImageId: i.amiId,
          State: { Name: i.state },
          PrivateIpAddress: i.privateIp,
          PublicIpAddress: i.publicIp ?? undefined,
          VpcId: i.vpcId,
          SubnetId: i.subnetId,
          SecurityGroups: i.securityGroupIds.map((sgId) => ({
            GroupId: sgId,
            GroupName: s.securityGroups.find((g) => g.id === sgId)?.name ?? sgId,
          })),
          KeyName: i.keyPairName ?? undefined,
          IamInstanceProfile: i.iamRoleName ? { Arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:instance-profile/${i.iamRoleName}` } : undefined,
          Placement: { AvailabilityZone: i.availabilityZone },
          LaunchTime: i.launchedAt,
        })),
      },
    ],
  });
});

register('ec2 start-instances', (cmd) => {
  const ids = getFlagList(cmd, 'instance-ids');
  if (ids.length === 0) return errOut('MissingParameter', 'The parameter --instance-ids is required.');
  const store = useCloudStore.getState();
  const results = [];
  for (const id of ids) {
    const prev = store.instances.find((i) => i.id === id)?.state;
    const res = store.startInstance(id);
    if (!res.ok) return errOut(res.errorCode ?? 'InvalidParameter', res.error ?? 'Failed to start instance.');
    results.push({ InstanceId: id, PreviousState: { Name: prev }, CurrentState: { Name: 'running' } });
  }
  return jsonOut({ StartingInstances: results });
});

register('ec2 stop-instances', (cmd) => {
  const ids = getFlagList(cmd, 'instance-ids');
  if (ids.length === 0) return errOut('MissingParameter', 'The parameter --instance-ids is required.');
  const store = useCloudStore.getState();
  const results = [];
  for (const id of ids) {
    const prev = store.instances.find((i) => i.id === id)?.state;
    const res = store.stopInstance(id);
    if (!res.ok) return errOut(res.errorCode ?? 'InvalidParameter', res.error ?? 'Failed to stop instance.');
    results.push({ InstanceId: id, PreviousState: { Name: prev }, CurrentState: { Name: 'stopped' } });
  }
  return jsonOut({ StoppingInstances: results });
});

register('ec2 terminate-instances', (cmd) => {
  const ids = getFlagList(cmd, 'instance-ids');
  if (ids.length === 0) return errOut('MissingParameter', 'The parameter --instance-ids is required.');
  const store = useCloudStore.getState();
  const results = [];
  for (const id of ids) {
    const prev = store.instances.find((i) => i.id === id)?.state;
    const res = store.terminateInstance(id);
    if (!res.ok) return errOut(res.errorCode ?? 'InvalidParameter', res.error ?? 'Failed to terminate instance.');
    results.push({ InstanceId: id, PreviousState: { Name: prev }, CurrentState: { Name: 'terminated' } });
  }
  return jsonOut({ TerminatingInstances: results });
});

register('ec2 run-instances', (cmd) => {
  const s = useCloudStore.getState();
  const imageId = getFlagStr(cmd, 'image-id') ?? 'ami-0c7217cdde317cfec';
  const instanceType = getFlagStr(cmd, 'instance-type') ?? 't3.micro';
  const subnetId = getFlagStr(cmd, 'subnet-id') ?? s.subnets[0]?.id;
  const sgIds = getFlagList(cmd, 'security-group-ids');
  const keyName = getFlagStr(cmd, 'key-name') ?? null;
  const name = getFlagStr(cmd, 'tag-name') ?? `cli-${instanceType}`;
  if (!subnetId) return errOut('MissingParameter', 'No subnet available. Provide --subnet-id.');
  const res = s.launchInstance({
    name,
    amiId: imageId,
    instanceType,
    subnetId,
    securityGroupIds: sgIds.length > 0 ? sgIds : s.securityGroups[0] ? [s.securityGroups[0].id] : [],
    keyPairName: keyName,
    iamRoleName: null,
  });
  if (!res.ok) return errOut(res.errorCode ?? 'LaunchFailed', res.error ?? 'Failed to launch instance.');
  return jsonOut({ Instances: [res.data] });
});

register('ec2 describe-security-groups', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    SecurityGroups: s.securityGroups.map((sg) => ({
      GroupId: sg.id,
      GroupName: sg.name,
      Description: sg.description,
      VpcId: sg.vpcId,
      IpPermissions: sg.inboundRules.map((r) => ({
        IpProtocol: r.protocol,
        FromPort: r.fromPort,
        ToPort: r.toPort,
        IpRanges: [{ CidrIp: r.sourceCidr, Description: r.description }],
      })),
      IpPermissionsEgress: sg.outboundRules.map((r) => ({
        IpProtocol: r.protocol,
        FromPort: r.fromPort,
        ToPort: r.toPort,
        IpRanges: [{ CidrIp: r.sourceCidr }],
      })),
    })),
  });
});

register('ec2 describe-vpcs', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Vpcs: s.vpcs.map((v) => ({
      VpcId: v.id,
      CidrBlock: v.cidrBlock,
      State: v.state,
      IsDefault: v.isDefault,
      Tags: [{ Key: 'Name', Value: v.name }, ...v.tags.map((t) => ({ Key: t.key, Value: t.value }))],
    })),
  });
});

register('ec2 describe-subnets', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Subnets: s.subnets.map((sub) => ({
      SubnetId: sub.id,
      VpcId: sub.vpcId,
      CidrBlock: sub.cidrBlock,
      AvailabilityZone: sub.availabilityZone,
      MapPublicIpOnLaunch: sub.mapPublicIpOnLaunch,
      State: sub.state,
    })),
  });
});

register('ec2 describe-volumes', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Volumes: s.volumes.map((v) => ({
      VolumeId: v.id,
      Size: v.sizeGb,
      VolumeType: v.volumeType,
      State: v.state,
      Encrypted: v.encrypted,
      AvailabilityZone: v.availabilityZone,
      Attachments: v.attachedInstanceId ? [{ InstanceId: v.attachedInstanceId, Device: v.device }] : [],
    })),
  });
});

// --- S3 ---
register('s3 ls', (cmd) => {
  const s = useCloudStore.getState();
  const target = cmd.positionals[0];
  if (!target) {
    if (s.buckets.length === 0) return { output: '(no buckets)' };
    return {
      output: s.buckets
        .map((b) => `${b.createdAt.slice(0, 19).replace('T', ' ')} ${b.name}`)
        .join('\n'),
    };
  }
  const match = /^s3:\/\/([^/]+)\/?(.*)$/.exec(target);
  const bucketName = match ? match[1] : target.replace(/^s3:\/\//, '');
  const prefix = match ? match[2] : '';
  const bucket = s.buckets.find((b) => b.name === bucketName);
  if (!bucket) return errOut('NoSuchBucket', `The specified bucket '${bucketName}' does not exist.`);
  const objs = bucket.objects.filter((o) => o.isLatest !== false && (!prefix || o.key.startsWith(prefix)));
  if (objs.length === 0) return { output: '' };
  return {
    output: objs
      .map((o) =>
        o.isFolder
          ? `                           PRE ${o.key}`
          : `${o.lastModified.slice(0, 19).replace('T', ' ')} ${String(o.sizeBytes).padStart(10, ' ')} ${o.key}`
      )
      .join('\n'),
  };
});

register('s3 mb', (cmd) => {
  const uri = cmd.positionals[0];
  if (!uri || !uri.startsWith('s3://')) {
    return errOut('InvalidURI', 'Usage: aws s3 mb s3://<bucket-name>');
  }
  const name = uri.slice(5).replace(/\/+$/, '');
  const res = useCloudStore.getState().createBucket(name);
  if (!res.ok) return errOut(res.errorCode ?? 'BucketError', res.error ?? 'Failed to create bucket.');
  return { output: `make_bucket: ${name}` };
});

register('s3 rb', (cmd) => {
  const uri = cmd.positionals[0];
  if (!uri || !uri.startsWith('s3://')) {
    return errOut('InvalidURI', 'Usage: aws s3 rb s3://<bucket-name> [--force]');
  }
  const name = uri.slice(5).replace(/\/+$/, '');
  const force = Boolean(cmd.flags['force']);
  const res = useCloudStore.getState().deleteBucket(name, force);
  if (!res.ok) return errOut(res.errorCode ?? 'BucketError', res.error ?? 'Failed to remove bucket.');
  return { output: `remove_bucket: ${name}` };
});

register('s3api list-buckets', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Buckets: s.buckets.map((b) => ({ Name: b.name, CreationDate: b.createdAt })),
    Owner: { DisplayName: 'cloudlab', ID: SIMULATED_ACCOUNT_ID },
  });
});

// --- IAM ---
register('iam list-users', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Users: s.iamUsers.map((u) => ({
      UserName: u.userName,
      UserId: u.id,
      Arn: u.arn,
      CreateDate: u.createdAt,
    })),
  });
});

register('iam list-roles', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Roles: s.iamRoles.map((r) => ({
      RoleName: r.roleName,
      RoleId: r.id,
      Arn: r.arn,
      Description: r.description,
      TrustedService: r.trustedService,
      AttachedPolicies: r.attachedPolicyArns,
    })),
  });
});

register('iam list-policies', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Policies: s.iamPolicies.map((p) => ({
      PolicyName: p.name,
      Arn: p.arn,
      Description: p.description,
      IsAwsManaged: p.isAwsManaged,
    })),
  });
});

register('iam create-user', (cmd) => {
  const userName = getFlagStr(cmd, 'user-name');
  if (!userName) return errOut('MissingParameter', 'The parameter --user-name is required.');
  const res = useCloudStore.getState().createIamUser({
    userName,
    consoleAccess: true,
    programmaticAccess: true,
  });
  if (!res.ok) return errOut(res.errorCode ?? 'IAMError', res.error ?? 'Failed to create user.');
  return jsonOut({ User: res.data });
});

register('iam list-attached-user-policies', (cmd) => {
  const userName = getFlagStr(cmd, 'user-name');
  const s = useCloudStore.getState();
  const user = s.iamUsers.find((u) => u.userName === userName);
  if (!user) return errOut('NoSuchEntity', `The user with name ${userName ?? ''} cannot be found.`);
  return jsonOut({
    AttachedPolicies: user.attachedPolicyArns.map((arn) => ({
      PolicyArn: arn,
      PolicyName: s.iamPolicies.find((p) => p.arn === arn)?.name ?? arn.split('/').pop(),
    })),
  });
});

// --- LAMBDA ---
register('lambda list-functions', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    Functions: s.lambdaFunctions.map((f) => ({
      FunctionName: f.name,
      FunctionArn: f.arn,
      Runtime: f.runtime,
      Handler: f.handler,
      MemorySize: f.memoryMb,
      Timeout: f.timeoutSec,
      LastModified: f.lastModified,
    })),
  });
});

register('lambda invoke', (cmd) => {
  const fnName = getFlagStr(cmd, 'function-name');
  const payload = getFlagStr(cmd, 'payload') ?? '{}';
  if (!fnName) return errOut('MissingParameter', 'The parameter --function-name is required.');
  const res = useCloudStore.getState().invokeLambdaFunction(fnName, payload);
  if (!res.ok) return errOut(res.errorCode ?? 'InvokeError', res.error ?? 'Lambda invoke failed.');
  return jsonOut({
    StatusCode: res.data?.status === 'SUCCESS' ? 200 : 500,
    ExecutedVersion: '$LATEST',
    DurationMs: res.data?.durationMs,
    Payload: JSON.parse(res.data?.response ?? '{}'),
  });
});

// --- RDS ---
register('rds describe-db-instances', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    DBInstances: s.rdsInstances.map((db) => ({
      DBInstanceIdentifier: db.identifier,
      Engine: db.engine,
      EngineVersion: db.engineVersion,
      DBInstanceClass: db.instanceClass,
      DBInstanceStatus: db.state,
      Endpoint: { Address: db.endpoint, Port: db.port },
      PubliclyAccessible: db.publiclyAccessible,
      StorageEncrypted: db.storageEncrypted,
      MultiAZ: db.multiAz,
    })),
  });
});

// --- SQS & SNS ---
register('sqs list-queues', () => {
  const s = useCloudStore.getState();
  return jsonOut({ QueueUrls: s.sqsQueues.map((q) => q.url) });
});

register('sns list-topics', () => {
  const s = useCloudStore.getState();
  return jsonOut({ Topics: s.snsTopics.map((t) => ({ TopicArn: t.arn })) });
});

// --- SECRETS MANAGER ---
register('secretsmanager list-secrets', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    SecretList: s.secrets.map((sec) => ({
      ARN: sec.arn,
      Name: sec.name,
      Description: sec.description,
      RotationEnabled: sec.rotationEnabled,
      LastChangedDate: sec.lastChanged,
    })),
  });
});

// --- CLOUDWATCH ---
register('cloudwatch describe-alarms', () => {
  const s = useCloudStore.getState();
  return jsonOut({
    MetricAlarms: s.alarms.map((a) => ({
      AlarmName: a.name,
      Namespace: a.namespace,
      MetricName: a.metricName,
      Threshold: a.threshold,
      StateValue: a.state,
    })),
  });
});

export const SUPPORTED_CLI_COMMANDS: string[] = [
  ...Object.keys(REGISTRY).map((k) => `aws ${k}`),
  'aws configure list',
  'help',
  'clear',
].sort();

const HELP_TEXT = `CloudLab Interactive AWS CLI (Simulated — runs against live browser state)
─────────────────────────────────────────────────────────────────────────
Identity:
  aws sts get-caller-identity
  aws configure list

EC2 & VPC:
  aws ec2 describe-instances [--instance-ids i-...]
  aws ec2 run-instances --image-id ami-... --instance-type t3.micro [--tag-name web]
  aws ec2 start-instances --instance-ids i-...
  aws ec2 stop-instances --instance-ids i-...
  aws ec2 terminate-instances --instance-ids i-...
  aws ec2 describe-security-groups
  aws ec2 describe-vpcs
  aws ec2 describe-subnets
  aws ec2 describe-volumes

S3:
  aws s3 ls [s3://bucket-name]
  aws s3 mb s3://my-bucket
  aws s3 rb s3://my-bucket [--force]
  aws s3api list-buckets

IAM:
  aws iam list-users | list-roles | list-policies
  aws iam create-user --user-name alice
  aws iam list-attached-user-policies --user-name dev-alice

Lambda:
  aws lambda list-functions
  aws lambda invoke --function-name hello-cloudlab --payload '{"name":"Cloud"}'

RDS / SQS / SNS / Secrets / CloudWatch:
  aws rds describe-db-instances
  aws sqs list-queues
  aws sns list-topics
  aws secretsmanager list-secrets
  aws cloudwatch describe-alarms

Shell:
  help    Show this reference
  clear   Clear terminal output`;

export function executeCliCommand(input: string): CliOutput {
  const parsed = parseCliCommand(input);
  if (!parsed) return { output: '' };

  if (parsed.program === 'clear' || parsed.program === 'cls') {
    return { output: '', clear: true };
  }
  if (parsed.program === 'help' || (parsed.program === 'aws' && parsed.service === 'help')) {
    return { output: HELP_TEXT };
  }
  if (parsed.program !== 'aws') {
    return {
      output: `Command not found: ${parsed.program}. Type 'help' to see supported AWS CLI commands.`,
      isError: true,
    };
  }
  if (parsed.service === 'configure' && parsed.operation === 'list') {
    const s = useCloudStore.getState();
    return {
      output: `      Name                    Value             Type    Location
      ----                    -----             ----    --------
   profile                <not set>             None    None
access_key     ****SIMULATED012    cloudlab-mock    browser-storage
    region              ${s.activeRegion.padEnd(11, ' ')}    cloudlab-mock    browser-storage
 principal     ${s.activePrincipal.name.slice(0, 18).padStart(18, ' ')}         iam-sim    active-session`,
    };
  }

  const key = `${parsed.service} ${parsed.operation}`.trim();
  const handler = REGISTRY[key];
  if (!handler) {
    return {
      output: `aws: error: argument ${parsed.service}: Invalid choice '${parsed.operation || '(empty)'}'.\nType 'help' for supported simulated AWS CLI commands.`,
      isError: true,
    };
  }

  useCloudStore.getState().trackCommandExecuted();
  return handler(parsed);
}
