import { PracticeLab } from '../types/labs';
import { isSubnetPublic, subnetHasNatRoute } from '../engine/networkEngine';

export const PRACTICE_LABS: PracticeLab[] = [
  // BEGINNER
  {
    id: 'lab-first-ec2',
    title: 'Launch Your First EC2 Instance',
    difficulty: 'Beginner',
    durationMin: 10,
    category: 'Compute',
    services: ['EC2', 'VPC'],
    scenario: 'Your team needs a new development web server running Amazon Linux or Ubuntu in the default VPC.',
    objective: 'Launch a running EC2 instance named "dev-web" with an attached security group.',
    requirements: [
      'Instance must be in the running state.',
      'Instance name must be "dev-web" (case-insensitive).',
      'At least one security group must be attached.',
    ],
    instructions: [
      'Open the EC2 Console.',
      'Click "Launch Instance".',
      'Set the Name tag to dev-web and keep t3.micro.',
      'Select a public subnet and attach a security group, then click Launch.',
    ],
    hints: [
      'Use the default-vpc public-subnet-1a so your instance receives a public IP.',
      'You can also launch via CLI: aws ec2 run-instances --tag-name dev-web --instance-type t3.micro',
    ],
    solutionExplanation:
      'Launching an EC2 instance allocates a virtual machine with a root EBS volume, private IP inside the chosen subnet CIDR, and security group firewall.',
    recommendedPath: '/console/ec2',
    validate: (state) => {
      const inst = state.instances.find((i) => i.name.toLowerCase().includes('dev-web') && i.state === 'running');
      const hasSg = Boolean(inst && inst.securityGroupIds.length > 0);
      const checks = [
        {
          label: 'Running EC2 instance named "dev-web"',
          passed: Boolean(inst),
          detail: inst ? `Found ${inst.name} (${inst.id}) in state running.` : 'No running instance containing "dev-web" found.',
        },
        {
          label: 'Security group attached',
          passed: hasSg,
          detail: hasSg ? `${inst!.securityGroupIds.length} security group(s) attached.` : 'Attach at least one security group.',
        },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
  {
    id: 'lab-s3-static-site',
    title: 'Host a Static Website on S3',
    difficulty: 'Beginner',
    durationMin: 12,
    category: 'Storage',
    services: ['S3'],
    scenario: 'Marketing wants a fast, serverless landing page served directly from Amazon S3.',
    objective: 'Create an S3 bucket, upload index.html, and enable Static Website Hosting.',
    requirements: [
      'Create a new S3 bucket (besides the starter sandbox bucket).',
      'Upload an object named index.html.',
      'Enable Static Website Hosting in bucket Properties.',
    ],
    instructions: [
      'Navigate to the S3 Console.',
      'Click "Create bucket" and pick a unique lowercase name.',
      'Open the bucket, click Upload, and add index.html.',
      'Switch to the Properties tab and enable Static Website Hosting.',
    ],
    hints: [
      'Object key must be exact: index.html (not index.html.txt).',
    ],
    solutionExplanation:
      'S3 Static Website Hosting serves HTML/CSS/JS directly without EC2 servers. In production, pair it with CloudFront + Origin Access Control (OAC) so the bucket itself stays private.',
    recommendedPath: '/console/s3',
    validate: (state) => {
      const siteBucket = state.buckets.find((b) => b.staticWebsiteEnabled);
      const hasIndex = Boolean(siteBucket?.objects.some((o) => o.key === 'index.html'));
      const checks = [
        {
          label: 'Bucket with Static Website Hosting enabled',
          passed: Boolean(siteBucket),
          detail: siteBucket ? `Enabled on s3://${siteBucket.name}.` : 'Enable Static Website Hosting under bucket Properties.',
        },
        {
          label: 'index.html uploaded',
          passed: hasIndex,
          detail: hasIndex ? `Found index.html in s3://${siteBucket!.name}.` : 'Upload an object with key "index.html".',
        },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
  {
    id: 'lab-iam-user',
    title: 'Create a Least-Privilege IAM User',
    difficulty: 'Beginner',
    durationMin: 10,
    category: 'Security',
    services: ['IAM'],
    scenario: 'A new analyst named "analyst-sam" needs read-only access to S3 without administrator privileges.',
    objective: 'Create IAM user "analyst-sam" and attach AmazonS3ReadOnlyAccess.',
    requirements: [
      'Create IAM user "analyst-sam".',
      'Attach AmazonS3ReadOnlyAccess policy.',
      'Do NOT attach AdministratorAccess.',
    ],
    instructions: [
      'Open the IAM Console.',
      'Click Add User and enter analyst-sam.',
      'Attach AmazonS3ReadOnlyAccess to the user.',
    ],
    hints: ['Never give analysts AdministratorAccess when read-only suffices.'],
    solutionExplanation:
      'Least privilege limits blast radius. Attaching AmazonS3ReadOnlyAccess grants only s3:Get* and s3:List* actions while implicitly denying writes and deletes.',
    recommendedPath: '/console/iam',
    validate: (state) => {
      const user = state.iamUsers.find((u) => u.userName === 'analyst-sam');
      const hasRo = Boolean(user?.attachedPolicyArns.some((a) => a.includes('AmazonS3ReadOnlyAccess')));
      const noAdmin = !user?.attachedPolicyArns.some((a) => a.includes('AdministratorAccess'));
      const checks = [
        { label: 'User "analyst-sam" exists', passed: Boolean(user), detail: user ? user.arn : 'Create IAM user analyst-sam.' },
        { label: 'AmazonS3ReadOnlyAccess attached', passed: hasRo, detail: hasRo ? 'Read-only policy attached.' : 'Attach AmazonS3ReadOnlyAccess.' },
        { label: 'No AdministratorAccess', passed: Boolean(user) && noAdmin, detail: noAdmin ? 'Good — not overprivileged.' : 'Remove AdministratorAccess!' },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
  {
    id: 'lab-cloudwatch-alarm',
    title: 'Configure CloudWatch CPU Alerting',
    difficulty: 'Beginner',
    durationMin: 8,
    category: 'Monitoring',
    services: ['CloudWatch', 'SNS'],
    scenario: 'Operations wants immediate alerts whenever an EC2 instance exceeds 80% CPU utilization.',
    objective: 'Create a CloudWatch alarm for CPUUtilization linked to an SNS topic.',
    requirements: [
      'Create a CloudWatch alarm monitoring CPUUtilization.',
      'Connect the alarm to an SNS topic notification target.',
    ],
    instructions: [
      'Open CloudWatch Console.',
      'Click Create Alarm.',
      'Select CPUUtilization and pick the ops-alerts SNS topic.',
    ],
    hints: ['The starter ops-alerts SNS topic is already created for you.'],
    solutionExplanation:
      'Pairing CloudWatch Alarms with SNS enables automated fan-out notifications to on-call teams, Slack webhooks, or auto-remediation Lambdas.',
    recommendedPath: '/console/cloudwatch',
    validate: (state) => {
      const alarm = state.alarms.find((a) => a.metricName === 'CPUUtilization' && Boolean(a.snsTopicArn));
      return {
        passed: Boolean(alarm),
        checks: [
          {
            label: 'CPUUtilization alarm with SNS target',
            passed: Boolean(alarm),
            detail: alarm ? `Alarm "${alarm.name}" connected to ${alarm.snsTopicArn}.` : 'Create a CPUUtilization alarm linked to an SNS topic.',
          },
        ],
      };
    },
  },

  // INTERMEDIATE
  {
    id: 'lab-vpc-pub-priv',
    title: 'Build a VPC with Public & Private Subnets',
    difficulty: 'Intermediate',
    durationMin: 20,
    category: 'Networking',
    services: ['VPC', 'IGW', 'NAT Gateway'],
    scenario: 'Architect an isolated custom VPC for a production workload with separate public and private tiers.',
    objective: 'Create a non-default VPC with at least one public subnet (IGW route) and one private subnet routed through a NAT Gateway.',
    requirements: [
      'Create a custom (non-default) VPC.',
      'Add an Internet Gateway attached to the new VPC.',
      'Create at least one public subnet with a route to the IGW.',
      'Deploy a NAT Gateway in the public subnet and route a private subnet through it.',
    ],
    instructions: [
      'Open VPC Console → Create VPC (e.g., prod-vpc, 10.2.0.0/16).',
      'Create a public subnet and private subnet in prod-vpc.',
      'Create and attach an IGW to prod-vpc.',
      'Add 0.0.0.0/0 -> IGW on the public route table.',
      'Deploy a NAT Gateway in the public subnet and create a private route table pointing 0.0.0.0/0 -> NAT.',
    ],
    hints: [
      'A subnet is only considered public once its associated route table routes 0.0.0.0/0 to an attached IGW.',
    ],
    solutionExplanation:
      'Separating public (ALB/NAT/bastion) and private (app/DB) subnets enforces defense in depth. NAT Gateways let private instances fetch patches outbound without accepting inbound internet connections.',
    recommendedPath: '/console/vpc',
    validate: (state) => {
      const customVpc = state.vpcs.find((v) => !v.isDefault);
      const hasIgw = Boolean(customVpc && state.internetGateways.some((g) => g.vpcId === customVpc.id && g.state === 'attached'));
      const pubSub = customVpc ? state.subnets.find((s) => s.vpcId === customVpc.id && isSubnetPublic(state, s.id)) : undefined;
      const privNatSub = customVpc ? state.subnets.find((s) => s.vpcId === customVpc.id && !isSubnetPublic(state, s.id) && subnetHasNatRoute(state, s.id)) : undefined;
      const checks = [
        { label: 'Custom non-default VPC created', passed: Boolean(customVpc), detail: customVpc ? `${customVpc.name} (${customVpc.cidrBlock})` : 'Create a new VPC.' },
        { label: 'IGW attached to custom VPC', passed: hasIgw, detail: hasIgw ? 'Attached.' : 'Attach an IGW to your new VPC.' },
        { label: 'Public subnet routed to IGW', passed: Boolean(pubSub), detail: pubSub ? pubSub.name : 'Add 0.0.0.0/0 -> IGW to a subnet route table.' },
        { label: 'Private subnet routed to NAT Gateway', passed: Boolean(privNatSub), detail: privNatSub ? privNatSub.name : 'Create a NAT Gateway in public subnet and route private subnet to it.' },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
  {
    id: 'lab-rds-private',
    title: 'Connect App Tier to Encrypted Private RDS',
    difficulty: 'Intermediate',
    durationMin: 18,
    category: 'Databases',
    services: ['RDS', 'VPC', 'Security Groups'],
    scenario: 'Your backend needs a durable PostgreSQL database that is NEVER exposed to the public internet.',
    objective: 'Provision an encrypted, non-public RDS instance with Multi-AZ or private subnet placement.',
    requirements: [
      'Create an RDS database instance.',
      'Enable storage encryption.',
      'Set publicly accessible to false.',
    ],
    instructions: [
      'Open RDS Console → Create database.',
      'Choose PostgreSQL or Aurora PostgreSQL.',
      'Select a private subnet, keep "Publicly accessible" unchecked, and keep "Encrypt storage" checked.',
    ],
    hints: ['Never enable Publicly accessible on production databases.'],
    solutionExplanation:
      'Encrypting RDS at rest protects snapshots and volumes; disabling public access ensures only resources inside the VPC with Security Group rules can reach port 5432.',
    recommendedPath: '/console/rds',
    validate: (state) => {
      const db = state.rdsInstances.find((d) => d.storageEncrypted && !d.publiclyAccessible);
      return {
        passed: Boolean(db),
        checks: [
          {
            label: 'Encrypted, private RDS instance exists',
            passed: Boolean(db),
            detail: db ? `${db.identifier} (${db.engine}) encrypted & private.` : 'Provision an RDS instance with encryption enabled and public access disabled.',
          },
        ],
      };
    },
  },
  {
    id: 'lab-sqs-sns-fanout',
    title: 'Build an SNS → SQS Event Fan-Out',
    difficulty: 'Intermediate',
    durationMin: 15,
    category: 'Integration',
    services: ['SNS', 'SQS'],
    scenario: 'Decouple order ingestion from fulfillment by publishing order events to SNS and fanning them out to an SQS queue.',
    objective: 'Subscribe an SQS queue to an SNS topic and publish at least one message.',
    requirements: [
      'Create or select an SNS topic with an SQS subscription.',
      'Publish a message to the SNS topic so it lands in SQS.',
    ],
    instructions: [
      'Open SQS & SNS Console.',
      'Go to SNS Topics, select ops-alerts (or create order-events).',
      'Add an SQS subscription pointing to orders-queue ARN.',
      'Publish a message and verify message count increments in SQS.',
    ],
    hints: ['SQS queues receive fan-out messages immediately when you click Publish in CloudLab.'],
    solutionExplanation:
      'The SNS → SQS fan-out pattern lets multiple independent consumers process the same event reliably with retries and dead-letter queues.',
    recommendedPath: '/console/messaging?tab=sns',
    validate: (state) => {
      const topic = state.snsTopics.find((t) => t.subscriptions.some((s) => s.protocol === 'sqs'));
      const published = Boolean(topic && topic.publishedCount > 0);
      const checks = [
        { label: 'SNS topic has SQS subscription', passed: Boolean(topic), detail: topic ? `${topic.name} subscribed to SQS.` : 'Add an SQS subscription to an SNS topic.' },
        { label: 'Message published to topic', passed: published, detail: published ? `${topic!.publishedCount} message(s) published.` : 'Publish at least 1 message.' },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },

  // ADVANCED
  {
    id: 'lab-lambda-event-driven',
    title: 'Event-Driven Serverless Pipeline (Lambda + Trigger)',
    difficulty: 'Advanced',
    durationMin: 20,
    category: 'Compute',
    services: ['Lambda', 'IAM', 'SQS'],
    scenario: 'Process asynchronous events serverlessly with custom business logic, environment config, and verified invocation logs.',
    objective: 'Create a custom Lambda function with an environment variable, an event trigger, and at least one successful test invocation.',
    requirements: [
      'Create a new Lambda function (not hello-cloudlab).',
      'Add at least one environment variable.',
      'Attach an S3, SQS, SNS, or API Gateway trigger.',
      'Invoke the function successfully at least once.',
    ],
    instructions: [
      'Open Lambda Console → Create function.',
      'Add an environment variable under Config.',
      'Add an SQS or S3 trigger under Triggers.',
      'Run a test invocation and confirm SUCCESS.',
    ],
    hints: ['Node.js 20 functions execute your JS code live in the browser!'],
    solutionExplanation:
      'Event-driven Lambda architectures scale automatically to zero when idle and emit structured execution telemetry to CloudWatch Logs.',
    recommendedPath: '/console/lambda',
    validate: (state) => {
      const fn = state.lambdaFunctions.find((f) => f.name !== 'hello-cloudlab');
      const hasEnv = Boolean(fn && fn.envVars.length > 0);
      const hasTrg = Boolean(fn && fn.triggers.length > 0);
      const hasInv = Boolean(fn && fn.invocations.some((i) => i.status === 'SUCCESS'));
      const checks = [
        { label: 'Custom Lambda function created', passed: Boolean(fn), detail: fn ? fn.name : 'Create a new Lambda function.' },
        { label: 'Environment variable configured', passed: hasEnv, detail: hasEnv ? `${fn!.envVars.length} var(s) set.` : 'Add at least 1 env var.' },
        { label: 'Event trigger attached', passed: hasTrg, detail: hasTrg ? `${fn!.triggers[0].type} attached.` : 'Attach a trigger.' },
        { label: 'Successful invocation recorded', passed: hasInv, detail: hasInv ? 'Verified SUCCESS invocation.' : 'Run a test invocation.' },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
  {
    id: 'lab-secure-secrets',
    title: 'Zero-Trust Secret Management & IAM Role',
    difficulty: 'Advanced',
    durationMin: 18,
    category: 'Security',
    services: ['Secrets Manager', 'IAM'],
    scenario: 'Eliminate static credentials across your multi-tier architecture by combining Secrets Manager with IAM roles.',
    objective: 'Store a rotated database secret in Secrets Manager and create a dedicated IAM role for EC2/Lambda.',
    requirements: [
      'Create a secret in Secrets Manager with automatic rotation enabled.',
      'Create a new custom IAM role.',
    ],
    instructions: [
      'Open Secrets Manager → Store a new secret with rotation checked.',
      'Open IAM Console → Create Role trusted by ec2.amazonaws.com or lambda.amazonaws.com.',
    ],
    hints: ['Name the secret prod/db/credentials for best practice.'],
    solutionExplanation:
      'Applications should assume IAM roles via short-lived STS tokens and retrieve rotated credentials from Secrets Manager at runtime rather than reading static keys from env files.',
    recommendedPath: '/console/secrets-manager',
    validate: (state) => {
      const sec = state.secrets.find((s) => s.rotationEnabled);
      const customRole = state.iamRoles.find((r) => r.roleName !== 'EC2-S3-ReadOnlyRole' && r.roleName !== 'LambdaExecutionRole');
      const checks = [
        { label: 'Rotated secret in Secrets Manager', passed: Boolean(sec), detail: sec ? sec.name : 'Store a secret with rotation enabled.' },
        { label: 'Custom IAM Role created', passed: Boolean(customRole), detail: customRole ? customRole.roleName : 'Create a custom IAM role.' },
      ];
      return { passed: checks.every((c) => c.passed), checks };
    },
  },
];
