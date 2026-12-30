import { CloudEnvironmentState, SIMULATED_ACCOUNT_ID } from '../types/cloud';

export const DEFAULT_TERRAFORM_VULNERABLE = `resource "aws_s3_bucket" "data" {
  bucket = "company-analytics-prod"
  acl    = "public-read"
}

resource "aws_security_group" "web" {
  name = "web-sg"
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_instance" "main" {
  identifier          = "prod-db"
  engine              = "postgres"
  instance_class      = "db.t3.micro"
  publicly_accessible = true
  storage_encrypted   = false
}`;

export const DEFAULT_PIPELINE_VULNERABLE = `name: Deploy Production API
on: [push]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build Docker Image
        run: docker build -t api:latest .
      - name: Push & Deploy
        env:
          AWS_SECRET_ACCESS_KEY: "AKIA_HARDCODED_EXAMPLE_DO_NOT_USE"
        run: echo "Deploying without SAST, SCA, or container scan..."`;

export function createSeedState(): CloudEnvironmentState {
  const ts = '2026-12-20T09:00:00.000Z';

  return {
    activeRegion: 'us-east-1',
    activePrincipal: {
      type: 'root',
      name: 'root',
      arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:root`,
    },
    vpcs: [
      {
        id: 'vpc-0a1b2c3d4e5f00001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:vpc/vpc-0a1b2c3d4e5f00001`,
        name: 'default-vpc',
        cidrBlock: '10.0.0.0/16',
        region: 'us-east-1',
        state: 'available',
        isDefault: true,
        dnsHostnames: true,
        createdAt: ts,
        tags: [{ key: 'Env', value: 'sandbox' }],
      },
    ],
    subnets: [
      {
        id: 'subnet-0a1b2c3d00000pub1',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:subnet/subnet-0a1b2c3d00000pub1`,
        name: 'public-subnet-1a',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        cidrBlock: '10.0.1.0/24',
        availabilityZone: 'us-east-1a',
        mapPublicIpOnLaunch: true,
        state: 'available',
        createdAt: ts,
        tags: [{ key: 'Tier', value: 'public' }],
      },
      {
        id: 'subnet-0a1b2c3d00000prv1',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:subnet/subnet-0a1b2c3d00000prv1`,
        name: 'private-subnet-1b',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        cidrBlock: '10.0.2.0/24',
        availabilityZone: 'us-east-1b',
        mapPublicIpOnLaunch: false,
        state: 'available',
        createdAt: ts,
        tags: [{ key: 'Tier', value: 'private' }],
      },
    ],
    internetGateways: [
      {
        id: 'igw-0a1b2c3d000000001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:internet-gateway/igw-0a1b2c3d000000001`,
        name: 'default-igw',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        region: 'us-east-1',
        state: 'attached',
        createdAt: ts,
      },
    ],
    natGateways: [],
    routeTables: [
      {
        id: 'rtb-0a1b2c3d00000main',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:route-table/rtb-0a1b2c3d00000main`,
        name: 'default-public-rt',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        isMain: true,
        routes: [
          { destinationCidr: '10.0.0.0/16', targetType: 'local', targetId: 'local', state: 'active' },
          {
            destinationCidr: '0.0.0.0/0',
            targetType: 'igw',
            targetId: 'igw-0a1b2c3d000000001',
            state: 'active',
          },
        ],
        associatedSubnetIds: ['subnet-0a1b2c3d00000pub1'],
        createdAt: ts,
      },
      {
        id: 'rtb-0a1b2c3d00000priv',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:route-table/rtb-0a1b2c3d00000priv`,
        name: 'default-private-rt',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        isMain: false,
        routes: [
          { destinationCidr: '10.0.0.0/16', targetType: 'local', targetId: 'local', state: 'active' },
        ],
        associatedSubnetIds: ['subnet-0a1b2c3d00000prv1'],
        createdAt: ts,
      },
    ],
    securityGroups: [
      {
        id: 'sg-0web0000000000001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:security-group/sg-0web0000000000001`,
        name: 'web-server-sg',
        description: 'Allow HTTP/HTTPS web traffic',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        region: 'us-east-1',
        inboundRules: [
          { id: 'sgr-1', protocol: 'tcp', fromPort: 80, toPort: 80, sourceCidr: '0.0.0.0/0', description: 'HTTP' },
          { id: 'sgr-2', protocol: 'tcp', fromPort: 443, toPort: 443, sourceCidr: '0.0.0.0/0', description: 'HTTPS' },
        ],
        outboundRules: [
          { id: 'sgr-3', protocol: '-1', fromPort: 0, toPort: 65535, sourceCidr: '0.0.0.0/0', description: 'All outbound' },
        ],
        createdAt: ts,
      },
    ],
    nacls: [
      {
        id: 'acl-0default000000001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:network-acl/acl-0default000000001`,
        name: 'default-nacl',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        isDefault: true,
        associatedSubnetIds: ['subnet-0a1b2c3d00000pub1', 'subnet-0a1b2c3d00000prv1'],
        inboundRules: [
          { ruleNumber: 100, protocol: '-1', fromPort: 0, toPort: 65535, cidrBlock: '0.0.0.0/0', action: 'allow' },
        ],
        outboundRules: [
          { ruleNumber: 100, protocol: '-1', fromPort: 0, toPort: 65535, cidrBlock: '0.0.0.0/0', action: 'allow' },
        ],
        createdAt: ts,
      },
    ],
    instances: [
      {
        id: 'i-0cloudlab00000001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:instance/i-0cloudlab00000001`,
        name: 'web-app-01',
        amiId: 'ami-0c7217cdde317cfec',
        amiName: 'Amazon Linux 2023 AMI',
        instanceType: 't3.micro',
        vcpu: 2,
        memoryGb: 1,
        region: 'us-east-1',
        availabilityZone: 'us-east-1a',
        vpcId: 'vpc-0a1b2c3d4e5f00001',
        subnetId: 'subnet-0a1b2c3d00000pub1',
        securityGroupIds: ['sg-0web0000000000001'],
        keyPairName: 'cloudlab-default-key',
        iamRoleName: 'EC2-S3-ReadOnlyRole',
        privateIp: '10.0.1.10',
        publicIp: '54.210.44.18',
        state: 'running',
        rootVolumeSizeGb: 8,
        userData: '#!/bin/bash\nyum install -y nginx && systemctl enable --now nginx',
        launchedAt: ts,
        logs: [
          { timestamp: ts, message: '[    0.000000] Linux version 6.1.72-al2023 (x86_64)' },
          { timestamp: ts, message: '[    2.142100] cloud-init: Running user-data scripts' },
          { timestamp: ts, message: '[    4.892000] systemd: Started nginx - high performance web server' },
          { timestamp: ts, message: '[    4.910000] Instance reachability check passed (2/2)' },
        ],
        tags: [{ key: 'Role', value: 'webserver' }],
      },
    ],
    volumes: [
      {
        id: 'vol-0cloudlab00000001',
        arn: `arn:aws:ec2:us-east-1:${SIMULATED_ACCOUNT_ID}:volume/vol-0cloudlab00000001`,
        name: 'web-app-01-root',
        region: 'us-east-1',
        availabilityZone: 'us-east-1a',
        sizeGb: 8,
        volumeType: 'gp3',
        encrypted: true,
        state: 'in-use',
        attachedInstanceId: 'i-0cloudlab00000001',
        device: '/dev/xvda',
        createdAt: ts,
      },
    ],
    snapshots: [],
    customAmis: [],
    keyPairs: [
      {
        id: 'key-0cloudlab00000001',
        name: 'cloudlab-default-key',
        region: 'us-east-1',
        keyType: 'ed25519',
        fingerprint: 'a1:b2:c3:d4:e5:f6:07:18:29:3a:4b:5c:6d:7e:8f:90:12:34:56:78',
        createdAt: ts,
      },
    ],
    buckets: [
      {
        name: 'cloudlab-assets-sandbox',
        arn: 'arn:aws:s3:::cloudlab-assets-sandbox',
        region: 'us-east-1',
        versioningEnabled: true,
        encryption: 'SSE-S3',
        blockPublicAccess: {
          blockPublicAcls: true,
          ignorePublicAcls: true,
          blockPublicPolicy: true,
          restrictPublicBuckets: true,
        },
        staticWebsiteEnabled: false,
        websiteIndexDoc: 'index.html',
        bucketPolicy: '',
        lifecycleRules: [],
        objects: [
          {
            key: 'welcome.txt',
            sizeBytes: 124,
            contentType: 'text/plain',
            content: 'Welcome to CloudLab S3! This is a fully simulated S3 bucket persisted in your browser.',
            etag: '"8f14e45fceea167a5a36dedd4bea2543"',
            versionId: 'v-0001',
            lastModified: ts,
            isLatest: true,
            storageClass: 'STANDARD',
          },
          {
            key: 'configs/',
            sizeBytes: 0,
            contentType: 'application/x-directory',
            content: '',
            etag: '"d41d8cd98f00b204e9800998ecf8427e"',
            versionId: 'v-0002',
            lastModified: ts,
            isFolder: true,
            isLatest: true,
            storageClass: 'STANDARD',
          },
        ],
        createdAt: ts,
      },
    ],
    iamPolicies: [
      {
        id: 'pol-admin',
        arn: 'arn:aws:iam::aws:policy/AdministratorAccess',
        name: 'AdministratorAccess',
        description: 'Provides full access to AWS services and resources.',
        isAwsManaged: true,
        document: {
          Version: '2012-10-17',
          Statement: [{ Sid: 'AdminAll', Effect: 'Allow', Action: '*', Resource: '*' }],
        },
        createdAt: ts,
      },
      {
        id: 'pol-s3-ro',
        arn: 'arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess',
        name: 'AmazonS3ReadOnlyAccess',
        description: 'Provides read-only access to all buckets via AWS Management Console.',
        isAwsManaged: true,
        document: {
          Version: '2012-10-17',
          Statement: [
            {
              Sid: 'S3ReadOnly',
              Effect: 'Allow',
              Action: ['s3:Get*', 's3:List*', 's3:Describe*'],
              Resource: '*',
            },
          ],
        },
        createdAt: ts,
      },
      {
        id: 'pol-ec2-ro',
        arn: 'arn:aws:iam::aws:policy/AmazonEC2ReadOnlyAccess',
        name: 'AmazonEC2ReadOnlyAccess',
        description: 'Provides read-only access to Amazon EC2.',
        isAwsManaged: true,
        document: {
          Version: '2012-10-17',
          Statement: [{ Sid: 'EC2ReadOnly', Effect: 'Allow', Action: 'ec2:Describe*', Resource: '*' }],
        },
        createdAt: ts,
      },
      {
        id: 'pol-lambda-basic',
        arn: 'arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole',
        name: 'AWSLambdaBasicExecutionRole',
        description: 'Provides write permissions to CloudWatch Logs.',
        isAwsManaged: true,
        document: {
          Version: '2012-10-17',
          Statement: [
            {
              Sid: 'LambdaLogs',
              Effect: 'Allow',
              Action: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
              Resource: '*',
            },
          ],
        },
        createdAt: ts,
      },
      {
        id: 'pol-deny-delete-s3',
        arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:policy/DenyS3DeletePolicy`,
        name: 'DenyS3DeletePolicy',
        description: 'Explicitly denies deleting S3 buckets or objects.',
        isAwsManaged: false,
        document: {
          Version: '2012-10-17',
          Statement: [
            {
              Sid: 'ExplicitDenyDelete',
              Effect: 'Deny',
              Action: ['s3:DeleteBucket', 's3:DeleteObject'],
              Resource: '*',
            },
          ],
        },
        createdAt: ts,
      },
    ],
    iamGroups: [
      {
        id: 'grp-developers',
        arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:group/Developers`,
        groupName: 'Developers',
        attachedPolicyArns: ['arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess'],
        createdAt: ts,
      },
    ],
    iamUsers: [
      {
        id: 'usr-readonly',
        arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:user/dev-alice`,
        userName: 'dev-alice',
        consoleAccess: true,
        programmaticAccess: true,
        accessKeyId: 'AKIAEXAMPLEDEV00001',
        groupIds: ['grp-developers'],
        attachedPolicyArns: ['arn:aws:iam::aws:policy/AmazonEC2ReadOnlyAccess'],
        createdAt: ts,
      },
    ],
    iamRoles: [
      {
        id: 'role-ec2-s3',
        arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:role/EC2-S3-ReadOnlyRole`,
        roleName: 'EC2-S3-ReadOnlyRole',
        description: 'Allows EC2 instances to read objects from S3.',
        trustedService: 'ec2.amazonaws.com',
        attachedPolicyArns: ['arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess'],
        createdAt: ts,
      },
      {
        id: 'role-lambda-exec',
        arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:role/LambdaExecutionRole`,
        roleName: 'LambdaExecutionRole',
        description: 'Basic execution role for AWS Lambda functions.',
        trustedService: 'lambda.amazonaws.com',
        attachedPolicyArns: ['arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole'],
        createdAt: ts,
      },
    ],
    lambdaFunctions: [
      {
        id: 'fn-hello',
        arn: `arn:aws:lambda:us-east-1:${SIMULATED_ACCOUNT_ID}:function:hello-cloudlab`,
        name: 'hello-cloudlab',
        description: 'Starter Lambda function returning a JSON greeting.',
        runtime: 'nodejs20.x',
        handler: 'index.handler',
        memoryMb: 128,
        timeoutSec: 10,
        roleName: 'LambdaExecutionRole',
        region: 'us-east-1',
        vpcId: null,
        subnetIds: [],
        securityGroupIds: [],
        envVars: [{ key: 'ENV', value: 'sandbox' }],
        code: `// Simulated Node.js 20 Lambda handler
// Return a JSON object; console.log output is captured in CloudWatch Logs
console.log("Processing event for env:", env.ENV);
return {
  statusCode: 200,
  body: {
    message: "Hello from CloudLab Lambda!",
    receivedName: event.name || "Engineer",
    timestamp: new Date().toISOString()
  }
};`,
        triggers: [
          {
            id: 'trg-1',
            type: 'API Gateway',
            sourceArn: `arn:aws:execute-api:us-east-1:${SIMULATED_ACCOUNT_ID}:api-1/prod/GET/hello`,
            enabled: true,
          },
        ],
        invocations: [],
        lastModified: ts,
      },
    ],
    rdsInstances: [],
    sqsQueues: [
      {
        name: 'orders-queue',
        url: `https://sqs.us-east-1.amazonaws.com/${SIMULATED_ACCOUNT_ID}/orders-queue`,
        arn: `arn:aws:sqs:us-east-1:${SIMULATED_ACCOUNT_ID}:orders-queue`,
        region: 'us-east-1',
        type: 'standard',
        visibilityTimeoutSec: 30,
        messageRetentionSec: 345600,
        dlqArn: null,
        maxReceiveCount: 3,
        messages: [],
        createdAt: ts,
      },
    ],
    snsTopics: [
      {
        name: 'ops-alerts',
        arn: `arn:aws:sns:us-east-1:${SIMULATED_ACCOUNT_ID}:ops-alerts`,
        region: 'us-east-1',
        displayName: 'Operations Alerts',
        subscriptions: [
          {
            id: 'sub-1',
            protocol: 'email',
            endpoint: 'oncall@cloudlab.local',
            status: 'Confirmed',
          },
        ],
        publishedCount: 0,
        createdAt: ts,
      },
    ],
    secrets: [],
    alarms: [],
    logEvents: [
      {
        id: 'log-init-1',
        logGroup: '/cloudlab/system',
        logStream: 'bootstrap',
        timestamp: ts,
        message: 'CloudLab simulated AWS environment initialized (account 123456789012, region us-east-1).',
        level: 'INFO',
      },
    ],
    auditLog: [
      {
        id: 'aud-init-1',
        timestamp: ts,
        service: 'CloudLab',
        action: 'InitializeEnvironment',
        resourceId: SIMULATED_ACCOUNT_ID,
        region: 'us-east-1',
        principal: 'system',
        status: 'SUCCESS',
        message: 'Sandbox initialized with default VPC, public/private subnets, 1 EC2 instance, 1 S3 bucket, IAM entities, and starter Lambda.',
      },
    ],
    architectures: [],
    devSecOpsState: {
      containerImageTag: 'cloudlab-api:1.0.0-debian-old',
      containerVulnerabilitiesFixed: false,
      terraformConfig: DEFAULT_TERRAFORM_VULNERABLE,
      pipelineConfig: DEFAULT_PIPELINE_VULNERABLE,
      appConfigSecretRef: null,
      appHardcodedSecretRemoved: false,
    },
  };
}
