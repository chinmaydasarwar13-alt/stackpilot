export type AwsRegion = 'us-east-1' | 'us-west-2' | 'eu-west-1' | 'ap-south-1';

export const AWS_REGIONS: { id: AwsRegion; name: string; azs: string[] }[] = [
  { id: 'us-east-1', name: 'US East (N. Virginia)', azs: ['us-east-1a', 'us-east-1b', 'us-east-1c'] },
  { id: 'us-west-2', name: 'US West (Oregon)', azs: ['us-west-2a', 'us-west-2b', 'us-west-2c'] },
  { id: 'eu-west-1', name: 'Europe (Ireland)', azs: ['eu-west-1a', 'eu-west-1b', 'eu-west-1c'] },
  { id: 'ap-south-1', name: 'Asia Pacific (Mumbai)', azs: ['ap-south-1a', 'ap-south-1b', 'ap-south-1c'] },
];

export const SIMULATED_ACCOUNT_ID = '123456789012';

export interface Tag {
  key: string;
  value: string;
}

// --- VPC & NETWORKING ---
export interface VpcResource {
  id: string;
  arn: string;
  name: string;
  cidrBlock: string;
  region: AwsRegion;
  state: 'available' | 'pending';
  isDefault: boolean;
  dnsHostnames: boolean;
  createdAt: string;
  tags: Tag[];
}

export interface SubnetResource {
  id: string;
  arn: string;
  name: string;
  vpcId: string;
  cidrBlock: string;
  availabilityZone: string;
  mapPublicIpOnLaunch: boolean;
  state: 'available';
  createdAt: string;
  tags: Tag[];
}

export interface InternetGatewayResource {
  id: string;
  arn: string;
  name: string;
  vpcId: string | null;
  region: AwsRegion;
  state: 'available' | 'attached' | 'detached';
  createdAt: string;
}

export interface NatGatewayResource {
  id: string;
  arn: string;
  name: string;
  vpcId: string;
  subnetId: string;
  publicIp: string;
  state: 'available' | 'pending' | 'deleted';
  region: AwsRegion;
  createdAt: string;
}

export interface RouteEntry {
  destinationCidr: string;
  targetType: 'local' | 'igw' | 'nat' | 'blackhole';
  targetId: string;
  state: 'active' | 'blackhole';
}

export interface RouteTableResource {
  id: string;
  arn: string;
  name: string;
  vpcId: string;
  isMain: boolean;
  routes: RouteEntry[];
  associatedSubnetIds: string[];
  createdAt: string;
}

export interface SecurityGroupRule {
  id: string;
  protocol: 'tcp' | 'udp' | 'icmp' | '-1';
  fromPort: number;
  toPort: number;
  sourceCidr: string; // or destination for egress
  description: string;
}

export interface SecurityGroupResource {
  id: string;
  arn: string;
  name: string;
  description: string;
  vpcId: string;
  region: AwsRegion;
  inboundRules: SecurityGroupRule[];
  outboundRules: SecurityGroupRule[];
  createdAt: string;
}

export interface NaclRule {
  ruleNumber: number;
  protocol: 'tcp' | 'udp' | '-1';
  fromPort: number;
  toPort: number;
  cidrBlock: string;
  action: 'allow' | 'deny';
}

export interface NaclResource {
  id: string;
  arn: string;
  name: string;
  vpcId: string;
  isDefault: boolean;
  associatedSubnetIds: string[];
  inboundRules: NaclRule[];
  outboundRules: NaclRule[];
  createdAt: string;
}

// --- EC2 & EBS ---
export type Ec2State = 'pending' | 'running' | 'stopping' | 'stopped' | 'terminated';

export interface Ec2Instance {
  id: string;
  arn: string;
  name: string;
  amiId: string;
  amiName: string;
  instanceType: string;
  vcpu: number;
  memoryGb: number;
  region: AwsRegion;
  availabilityZone: string;
  vpcId: string;
  subnetId: string;
  securityGroupIds: string[];
  keyPairName: string | null;
  iamRoleName: string | null;
  privateIp: string;
  publicIp: string | null;
  state: Ec2State;
  rootVolumeSizeGb: number;
  userData: string;
  launchedAt: string;
  logs: { timestamp: string; message: string }[];
  tags: Tag[];
}

export interface EbsVolume {
  id: string;
  arn: string;
  name: string;
  region: AwsRegion;
  availabilityZone: string;
  sizeGb: number;
  volumeType: 'gp3' | 'gp2' | 'io2' | 'st1';
  encrypted: boolean;
  state: 'available' | 'in-use';
  attachedInstanceId: string | null;
  device: string | null;
  createdAt: string;
}

export interface EbsSnapshot {
  id: string;
  arn: string;
  name: string;
  volumeId: string;
  volumeSizeGb: number;
  region: AwsRegion;
  state: 'completed';
  description: string;
  createdAt: string;
}

export interface CustomAmi {
  id: string;
  arn: string;
  name: string;
  sourceInstanceId: string;
  region: AwsRegion;
  state: 'available';
  description: string;
  createdAt: string;
}

export interface KeyPairResource {
  id: string;
  name: string;
  region: AwsRegion;
  keyType: 'rsa' | 'ed25519';
  fingerprint: string;
  createdAt: string;
}

// --- S3 ---
export interface S3Object {
  key: string;
  sizeBytes: number;
  contentType: string;
  content: string;
  etag: string;
  versionId: string;
  lastModified: string;
  isFolder?: boolean;
  isLatest?: boolean;
  storageClass: 'STANDARD' | 'STANDARD_IA' | 'GLACIER';
}

export interface S3LifecycleRule {
  id: string;
  prefix: string;
  enabled: boolean;
  transitionDays?: number;
  transitionClass?: 'STANDARD_IA' | 'GLACIER';
  expirationDays?: number;
}

export interface S3Bucket {
  name: string;
  arn: string;
  region: AwsRegion;
  versioningEnabled: boolean;
  encryption: 'SSE-S3' | 'SSE-KMS' | 'NONE';
  blockPublicAccess: {
    blockPublicAcls: boolean;
    ignorePublicAcls: boolean;
    blockPublicPolicy: boolean;
    restrictPublicBuckets: boolean;
  };
  staticWebsiteEnabled: boolean;
  websiteIndexDoc: string;
  bucketPolicy: string; // JSON string
  lifecycleRules: S3LifecycleRule[];
  objects: S3Object[];
  createdAt: string;
}

// --- IAM ---
export interface IamPolicyStatement {
  Sid?: string;
  Effect: 'Allow' | 'Deny';
  Principal?: string | { AWS?: string | string[]; Service?: string | string[] };
  Action: string | string[];
  Resource: string | string[];
}

export interface IamPolicyDocument {
  Version: string;
  Statement: IamPolicyStatement[];
}

export interface IamPolicy {
  id: string;
  arn: string;
  name: string;
  description: string;
  isAwsManaged: boolean;
  document: IamPolicyDocument;
  createdAt: string;
}

export interface IamUser {
  id: string;
  arn: string;
  userName: string;
  consoleAccess: boolean;
  programmaticAccess: boolean;
  accessKeyId?: string;
  groupIds: string[];
  attachedPolicyArns: string[];
  createdAt: string;
}

export interface IamGroup {
  id: string;
  arn: string;
  groupName: string;
  attachedPolicyArns: string[];
  createdAt: string;
}

export interface IamRole {
  id: string;
  arn: string;
  roleName: string;
  description: string;
  trustedService: string; // e.g., ec2.amazonaws.com, lambda.amazonaws.com
  attachedPolicyArns: string[];
  inlinePolicy?: IamPolicyDocument;
  createdAt: string;
}

// --- LAMBDA ---
export interface LambdaTrigger {
  id: string;
  type: 'API Gateway' | 'S3' | 'SQS' | 'SNS' | 'EventBridge';
  sourceArn: string;
  enabled: boolean;
}

export interface LambdaInvocationLog {
  id: string;
  timestamp: string;
  requestId: string;
  status: 'SUCCESS' | 'ERROR' | 'TIMEOUT';
  durationMs: number;
  memoryUsedMb: number;
  event: string;
  response: string;
  logs: string[];
}

export interface LambdaFunction {
  id: string;
  arn: string;
  name: string;
  description: string;
  runtime: 'nodejs20.x' | 'nodejs18.x' | 'python3.12' | 'python3.11';
  handler: string;
  memoryMb: number;
  timeoutSec: number;
  roleName: string;
  region: AwsRegion;
  vpcId: string | null;
  subnetIds: string[];
  securityGroupIds: string[];
  envVars: { key: string; value: string }[];
  code: string;
  triggers: LambdaTrigger[];
  invocations: LambdaInvocationLog[];
  lastModified: string;
}

// --- RDS ---
export type RdsEngine = 'postgres' | 'mysql' | 'mariadb' | 'aurora-postgresql' | 'aurora-mysql';

export interface RdsInstance {
  id: string;
  identifier: string;
  arn: string;
  engine: RdsEngine;
  engineVersion: string;
  instanceClass: string;
  allocatedStorageGb: number;
  storageEncrypted: boolean;
  multiAz: boolean;
  publiclyAccessible: boolean;
  masterUsername: string;
  dbName: string;
  endpoint: string;
  port: number;
  region: AwsRegion;
  vpcId: string;
  subnetIds: string[];
  securityGroupIds: string[];
  state: 'available' | 'stopped' | 'creating';
  backupRetentionDays: number;
  createdAt: string;
}

// --- SQS & SNS ---
export interface SqsMessage {
  messageId: string;
  body: string;
  sentAt: string;
  receiveCount: number;
  visibleAfter: number; // epoch ms
  receiptHandle: string;
}

export interface SqsQueue {
  name: string;
  url: string;
  arn: string;
  region: AwsRegion;
  type: 'standard' | 'fifo';
  visibilityTimeoutSec: number;
  messageRetentionSec: number;
  dlqArn: string | null;
  maxReceiveCount: number;
  messages: SqsMessage[];
  createdAt: string;
}

export interface SnsSubscription {
  id: string;
  protocol: 'sqs' | 'lambda' | 'email' | 'https';
  endpoint: string;
  status: 'Confirmed';
}

export interface SnsTopic {
  name: string;
  arn: string;
  region: AwsRegion;
  displayName: string;
  subscriptions: SnsSubscription[];
  publishedCount: number;
  createdAt: string;
}

// --- SECRETS MANAGER ---
export interface SecretResource {
  id: string;
  arn: string;
  name: string;
  description: string;
  region: AwsRegion;
  secretString: string; // JSON or plain
  kmsKeyId: string;
  rotationEnabled: boolean;
  lastChanged: string;
  createdAt: string;
}

// --- CLOUDWATCH ---
export interface CloudWatchAlarm {
  id: string;
  arn: string;
  name: string;
  namespace: string;
  metricName: string;
  resourceId: string;
  comparisonOperator: 'GreaterThanThreshold' | 'LessThanThreshold' | 'GreaterThanOrEqualToThreshold';
  threshold: number;
  evaluationPeriods: number;
  state: 'OK' | 'ALARM' | 'INSUFFICIENT_DATA';
  snsTopicArn: string | null;
  region: AwsRegion;
  updatedAt: string;
}

export interface CloudWatchLogEvent {
  id: string;
  logGroup: string;
  logStream: string;
  timestamp: string;
  message: string;
  level: 'INFO' | 'WARN' | 'ERROR';
}

// --- AUDIT LOG ---
export interface AuditEvent {
  id: string;
  timestamp: string;
  service: string;
  action: string;
  resourceId: string;
  region: AwsRegion;
  principal: string;
  status: 'SUCCESS' | 'DENIED' | 'ERROR';
  message: string;
}

// --- SAVED ARCHITECTURES ---
export interface SavedArchitecture {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
    parentId?: string;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    label?: string;
    data?: Record<string, unknown>;
  }>;
}

// --- ACTIVE PRINCIPAL (for IAM simulation & CLI) ---
export interface ActivePrincipal {
  type: 'root' | 'user' | 'role';
  name: string;
  arn: string;
}

// --- NOTIFICATION TOAST ---
export interface ToastNotification {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

// --- COMPLETE ENGINE STATE ---
export interface CloudEnvironmentState {
  activeRegion: AwsRegion;
  activePrincipal: ActivePrincipal;
  vpcs: VpcResource[];
  subnets: SubnetResource[];
  internetGateways: InternetGatewayResource[];
  natGateways: NatGatewayResource[];
  routeTables: RouteTableResource[];
  securityGroups: SecurityGroupResource[];
  nacls: NaclResource[];
  instances: Ec2Instance[];
  volumes: EbsVolume[];
  snapshots: EbsSnapshot[];
  customAmis: CustomAmi[];
  keyPairs: KeyPairResource[];
  buckets: S3Bucket[];
  iamUsers: IamUser[];
  iamGroups: IamGroup[];
  iamRoles: IamRole[];
  iamPolicies: IamPolicy[];
  lambdaFunctions: LambdaFunction[];
  rdsInstances: RdsInstance[];
  sqsQueues: SqsQueue[];
  snsTopics: SnsTopic[];
  secrets: SecretResource[];
  alarms: CloudWatchAlarm[];
  logEvents: CloudWatchLogEvent[];
  auditLog: AuditEvent[];
  architectures: SavedArchitecture[];
  // DevSecOps challenge mutable artifacts
  devSecOpsState: {
    containerImageTag: string;
    containerVulnerabilitiesFixed: boolean;
    terraformConfig: string;
    pipelineConfig: string;
    appConfigSecretRef: string | null;
    appHardcodedSecretRemoved: boolean;
  };
}
