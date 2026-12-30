import { SecurityChallenge } from '../types/labs';
import { isBucketPubliclyReadable, isPolicyOverprivileged } from '../engine/iamEvaluator';
import { isOverlyPermissiveSg } from '../engine/networkEngine';
import { SIMULATED_ACCOUNT_ID } from '../types/cloud';
import { nowIso } from '../engine/ids';

const EXPOSED_BUCKET = 'acme-finance-backups-exposed';
const OVERPRIV_ROLE = 'ReportGeneratorRole-Vuln';
const INSECURE_SG_NAME = 'legacy-ssh-open-sg';

export const SECURITY_CHALLENGES: SecurityChallenge[] = [
  {
    id: 'sec-1-exposed-s3',
    number: 1,
    title: 'Exposed S3 Bucket',
    category: 'S3 Security',
    difficulty: 'Beginner',
    tools: ['Checkov', 'OWASP ZAP'],
    points: 100,
    initialVulnerability:
      'Bucket "acme-finance-backups-exposed" has Block Public Access disabled and a bucket policy allowing Principal "*" to call s3:GetObject on confidential reports.',
    expectedOutcome: 'Enable Block Public Access (blockPublicPolicy) or remove the wildcard public-read bucket policy.',
    explanation:
      'Public S3 buckets are one of the most common causes of cloud data breaches. Even accidental bucket policy changes are neutralized when S3 Block Public Access is enforced.',
    remediationGuide: [
      'Click "Load Misconfigured Scenario" to seed the vulnerable bucket.',
      'Open the S3 Console → acme-finance-backups-exposed → Permissions.',
      'Enable "Block public bucket policies" and clear/restrict the bucket policy.',
      'Return here and click "Validate Fix & Rescan".',
    ],
    consolePath: '/console/s3',
    seed: (state) => {
      if (state.buckets.some((b) => b.name === EXPOSED_BUCKET)) return {};
      return {
        buckets: [
          {
            name: EXPOSED_BUCKET,
            arn: `arn:aws:s3:::${EXPOSED_BUCKET}`,
            region: state.activeRegion,
            versioningEnabled: false,
            encryption: 'NONE',
            blockPublicAccess: {
              blockPublicAcls: false,
              ignorePublicAcls: false,
              blockPublicPolicy: false,
              restrictPublicBuckets: false,
            },
            staticWebsiteEnabled: false,
            websiteIndexDoc: 'index.html',
            bucketPolicy: JSON.stringify(
              {
                Version: '2012-10-17',
                Statement: [
                  {
                    Sid: 'ExposedPublicRead',
                    Effect: 'Allow',
                    Principal: '*',
                    Action: 's3:GetObject',
                    Resource: `arn:aws:s3:::${EXPOSED_BUCKET}/*`,
                  },
                ],
              },
              null,
              2
            ),
            lifecycleRules: [],
            objects: [
              {
                key: 'q4-payroll-summary.csv',
                sizeBytes: 2480,
                contentType: 'text/csv',
                content: 'employee,dept,salary_band\n[SIMULATED SAMPLE DATA]',
                etag: '"exposed-etag"',
                versionId: 'null',
                lastModified: nowIso(),
                isLatest: true,
                storageClass: 'STANDARD',
              },
            ],
            createdAt: nowIso(),
          },
          ...state.buckets,
        ],
      };
    },
    getFindings: (state) => {
      const b = state.buckets.find((x) => x.name === EXPOSED_BUCKET);
      if (!b) return [];
      const findings = [];
      if (isBucketPubliclyReadable(b.bucketPolicy, b.blockPublicAccess.blockPublicPolicy)) {
        findings.push({
          id: 'CKV_AWS_20',
          tool: 'Checkov' as const,
          severity: 'CRITICAL' as const,
          title: 'S3 Bucket allows public READ access',
          resource: b.arn,
          description: 'Principal "*" can call s3:GetObject with Block Public Policy disabled.',
          remediation: 'Enable Block Public Access and remove wildcard Principal from bucket policy.',
        });
      }
      if (b.encryption === 'NONE') {
        findings.push({
          id: 'CKV_AWS_19',
          tool: 'Checkov' as const,
          severity: 'HIGH' as const,
          title: 'S3 Bucket lacks default encryption',
          resource: b.arn,
          description: 'Data at rest is not encrypted.',
          remediation: 'Set encryption to SSE-S3 or SSE-KMS.',
        });
      }
      return findings;
    },
    validate: (state) => {
      const b = state.buckets.find((x) => x.name === EXPOSED_BUCKET);
      if (!b) return { passed: false, score: 0, feedback: ['Load the scenario first to create the vulnerable bucket.'] };
      const publicRead = isBucketPubliclyReadable(b.bucketPolicy, b.blockPublicAccess.blockPublicPolicy);
      const encrypted = b.encryption !== 'NONE';
      const feedback = [];
      let score = 0;
      if (!publicRead) {
        score += 70;
        feedback.push('✓ Public read access eliminated.');
      } else {
        feedback.push('✗ Bucket is still publicly readable — enable Block Public Policy or remove Principal "*".');
      }
      if (encrypted) {
        score += 30;
        feedback.push(`✓ Default encryption enabled (${b.encryption}).`);
      } else {
        feedback.push('! Bonus: enable SSE-S3 or SSE-KMS encryption under Properties for 100/100.');
      }
      return { passed: !publicRead, score, feedback };
    },
  },
  {
    id: 'sec-2-overprivileged-iam',
    number: 2,
    title: 'Overprivileged IAM Role',
    category: 'IAM Security',
    difficulty: 'Beginner',
    tools: ['Checkov', 'Falco'],
    points: 120,
    initialVulnerability:
      'IAM role "ReportGeneratorRole-Vuln" has AdministratorAccess (*:* on *) attached, despite only needing read-only S3 access.',
    expectedOutcome: 'Detach AdministratorAccess and attach AmazonS3ReadOnlyAccess (least privilege).',
    explanation:
      'Wildcard Action "*" and Resource "*" grants total account takeover if the workload is compromised. Always scope IAM roles to the exact services and resources needed.',
    remediationGuide: [
      'Click "Load Misconfigured Scenario".',
      'Open IAM Console → Roles → ReportGeneratorRole-Vuln.',
      'Detach AdministratorAccess and attach AmazonS3ReadOnlyAccess.',
    ],
    consolePath: '/console/iam',
    seed: (state) => {
      if (state.iamRoles.some((r) => r.roleName === OVERPRIV_ROLE)) return {};
      return {
        iamRoles: [
          ...state.iamRoles,
          {
            id: 'role-vuln-sec2',
            arn: `arn:aws:iam::${SIMULATED_ACCOUNT_ID}:role/${OVERPRIV_ROLE}`,
            roleName: OVERPRIV_ROLE,
            description: 'Generates daily CSV reports from S3 (overprivileged!)',
            trustedService: 'lambda.amazonaws.com',
            attachedPolicyArns: ['arn:aws:iam::aws:policy/AdministratorAccess'],
            createdAt: nowIso(),
          },
        ],
      };
    },
    getFindings: (state) => {
      const r = state.iamRoles.find((x) => x.roleName === OVERPRIV_ROLE);
      if (!r) return [];
      const hasAdmin = r.attachedPolicyArns.some((arn) => {
        const p = state.iamPolicies.find((pol) => pol.arn === arn);
        return p ? isPolicyOverprivileged(p.document) : false;
      });
      return hasAdmin
        ? [
            {
              id: 'IAM-001',
              tool: 'Checkov',
              severity: 'CRITICAL',
              title: 'IAM Role grants full AdministratorAccess (*:*)',
              resource: r.arn,
              description: 'Role violates least-privilege by attaching wildcard admin permissions.',
              remediation: 'Detach AdministratorAccess and attach AmazonS3ReadOnlyAccess.',
            },
          ]
        : [];
    },
    validate: (state) => {
      const r = state.iamRoles.find((x) => x.roleName === OVERPRIV_ROLE);
      if (!r) return { passed: false, score: 0, feedback: ['Load the scenario first.'] };
      const hasAdmin = r.attachedPolicyArns.some((a) => a.includes('AdministratorAccess'));
      const hasS3Ro = r.attachedPolicyArns.some((a) => a.includes('AmazonS3ReadOnlyAccess'));
      const feedback = [];
      let score = 0;
      if (!hasAdmin) {
        score += 60;
        feedback.push('✓ AdministratorAccess detached.');
      } else {
        feedback.push('✗ Detach AdministratorAccess from ReportGeneratorRole-Vuln.');
      }
      if (hasS3Ro) {
        score += 40;
        feedback.push('✓ AmazonS3ReadOnlyAccess attached (least privilege).');
      } else {
        feedback.push('✗ Attach AmazonS3ReadOnlyAccess so the role can still read S3 reports.');
      }
      return { passed: !hasAdmin && hasS3Ro, score, feedback };
    },
  },
  {
    id: 'sec-3-insecure-sg',
    number: 3,
    title: 'Insecure Security Group (0.0.0.0/0 SSH)',
    category: 'Network Security',
    difficulty: 'Beginner',
    tools: ['Checkov', 'OWASP ZAP'],
    points: 100,
    initialVulnerability:
      'Security group "legacy-ssh-open-sg" exposes TCP port 22 (SSH) and TCP 5432 (Postgres) to the entire internet (0.0.0.0/0).',
    expectedOutcome: 'Remove the overly permissive 0.0.0.0/0 rules on ports 22 and 5432.',
    explanation:
      'Exposing administrative ports (22/SSH, 3389/RDP) or database ports (5432/3306) to 0.0.0.0/0 invites brute-force attacks and automated bot scans within seconds.',
    remediationGuide: [
      'Click "Load Misconfigured Scenario".',
      'Open VPC Console → Security Groups → legacy-ssh-open-sg.',
      'Remove the 0.0.0.0/0 inbound rules on port 22 and port 5432 (optionally restrict SSH to 10.0.0.0/16).',
    ],
    consolePath: '/console/vpc?tab=security-groups',
    seed: (state) => {
      if (state.securityGroups.some((g) => g.name === INSECURE_SG_NAME)) return {};
      const vpcId = state.vpcs[0]?.id ?? 'vpc-0a1b2c3d4e5f00001';
      return {
        securityGroups: [
          ...state.securityGroups,
          {
            id: 'sg-vuln-ssh-001',
            arn: `arn:aws:ec2:${state.activeRegion}:${SIMULATED_ACCOUNT_ID}:security-group/sg-vuln-ssh-001`,
            name: INSECURE_SG_NAME,
            description: 'Overly permissive inbound firewall (remediate!)',
            vpcId,
            region: state.activeRegion,
            inboundRules: [
              { id: 'r-vuln-22', protocol: 'tcp', fromPort: 22, toPort: 22, sourceCidr: '0.0.0.0/0', description: 'Open SSH' },
              { id: 'r-vuln-5432', protocol: 'tcp', fromPort: 5432, toPort: 5432, sourceCidr: '0.0.0.0/0', description: 'Open Postgres' },
            ],
            outboundRules: [{ id: 'r-out-all', protocol: '-1', fromPort: 0, toPort: 65535, sourceCidr: '0.0.0.0/0', description: 'All outbound' }],
            createdAt: nowIso(),
          },
        ],
      };
    },
    getFindings: (state) => {
      const sg = state.securityGroups.find((g) => g.name === INSECURE_SG_NAME);
      if (!sg || !isOverlyPermissiveSg(sg)) return [];
      return [
        {
          id: 'CKV_AWS_24',
          tool: 'Checkov',
          severity: 'CRITICAL',
          title: 'Security Group exposes SSH/DB port to 0.0.0.0/0',
          resource: sg.arn,
          description: 'Sensitive inbound ports are reachable from the entire public internet.',
          remediation: 'Remove 0.0.0.0/0 rules on ports 22 & 5432; restrict to VPN or VPC CIDR.',
        },
      ];
    },
    validate: (state) => {
      const sg = state.securityGroups.find((g) => g.name === INSECURE_SG_NAME);
      if (!sg) return { passed: false, score: 0, feedback: ['Load the scenario first.'] };
      const risky = isOverlyPermissiveSg(sg);
      return {
        passed: !risky,
        score: risky ? 0 : 100,
        feedback: [
          risky
            ? '✗ Remove the 0.0.0.0/0 inbound rules on port 22 / 5432 inside legacy-ssh-open-sg.'
            : '✓ No sensitive ports exposed to 0.0.0.0/0!',
        ],
      };
    },
  },
  {
    id: 'sec-4-exposed-creds',
    number: 4,
    title: 'Exposed Application Credentials',
    category: 'Secrets Management',
    difficulty: 'Intermediate',
    tools: ['SonarQube', 'GitHub Actions'],
    points: 120,
    initialVulnerability:
      'Simulated app "checkout-service" has hardcoded DB credentials in source code instead of referencing AWS Secrets Manager.',
    expectedOutcome: 'Create a rotated secret named "prod/checkout/db" in Secrets Manager and mark the hardcoded secret removed.',
    explanation:
      'Hardcoded secrets leak via Git history, logs, and CI artifacts. Use AWS Secrets Manager with automatic rotation and fetch credentials at runtime using an IAM Role.',
    remediationGuide: [
      'Open Secrets Manager Console → Store a new secret named "prod/checkout/db".',
      'Enable automatic rotation.',
      'Return here and click "Validate Fix & Rescan".',
    ],
    consolePath: '/console/secrets-manager',
    seed: () => ({}),
    getFindings: (state) => {
      const hasSecret = state.secrets.some((s) => s.name === 'prod/checkout/db');
      return hasSecret
        ? []
        : [
            {
              id: 'SONAR-SEC-2068',
              tool: 'SonarQube',
              severity: 'CRITICAL',
              title: 'Hardcoded database password detected in checkout-service/config.ts',
              resource: 'repo/checkout-service/config.ts:14',
              description: 'Static credential found committed in application source.',
              remediation: 'Move credential into AWS Secrets Manager (prod/checkout/db) and enable rotation.',
            },
          ];
    },
    validate: (state) => {
      const sec = state.secrets.find((s) => s.name === 'prod/checkout/db');
      const feedback = [];
      let score = 0;
      if (sec) {
        score += 70;
        feedback.push('✓ Secret prod/checkout/db stored in Secrets Manager.');
        if (sec.rotationEnabled) {
          score += 30;
          feedback.push('✓ Automatic rotation enabled.');
        } else {
          feedback.push('! Tip: enable rotation for 100/100.');
        }
      } else {
        feedback.push('✗ Create secret named "prod/checkout/db" in Secrets Manager.');
      }
      return { passed: Boolean(sec), score, feedback };
    },
  },
  {
    id: 'sec-5-container-trivy',
    number: 5,
    title: 'Vulnerable Container Image (Trivy)',
    category: 'Container Security',
    difficulty: 'Intermediate',
    tools: ['Trivy'],
    points: 130,
    initialVulnerability:
      'Container image "cloudlab-api:1.0.0-debian-old" contains 3 CRITICAL/HIGH CVEs from an outdated Debian base image and root user.',
    expectedOutcome: 'Upgrade to a minimal patched distroless/alpine image tag and rescan with Trivy.',
    explanation:
      'Outdated OS base images accumulate CVEs quickly. Switching to minimal Alpine or Distroless images running as a non-root user dramatically shrinks container attack surface.',
    remediationGuide: [
      'Review the simulated Trivy scan findings below.',
      'Update the Dockerfile / image tag in the inline remediation editor to alpine or distroless (patched).',
      'Click "Rescan with Trivy" and validate.',
    ],
    isInteractiveArtifact: 'container',
    seed: (state) => ({
      devSecOpsState: {
        ...state.devSecOpsState,
        containerImageTag: 'cloudlab-api:1.0.0-debian-old',
        containerVulnerabilitiesFixed: false,
      },
    }),
    getFindings: (state) => {
      if (state.devSecOpsState.containerVulnerabilitiesFixed) return [];
      return [
        {
          id: 'CVE-2024-3094',
          tool: 'Trivy',
          severity: 'CRITICAL',
          title: 'Outdated OpenSSL & zlib in debian-old base image',
          resource: state.devSecOpsState.containerImageTag,
          description: 'Vulnerable system packages detected in bloated OS layer.',
          remediation: 'Switch base image tag to a patched distroless or alpine build (e.g., cloudlab-api:2.0.0-distroless).',
        },
        {
          id: 'DS002',
          tool: 'Trivy',
          severity: 'HIGH',
          title: 'Container configured to run as root user',
          resource: 'Dockerfile',
          description: 'Running processes as UID 0 increases container escape impact.',
          remediation: 'Add non-root USER instruction.',
        },
      ];
    },
    validate: (state) => {
      const fixed = state.devSecOpsState.containerVulnerabilitiesFixed;
      return {
        passed: fixed,
        score: fixed ? 100 : 0,
        feedback: [
          fixed
            ? `✓ Trivy scan clean on ${state.devSecOpsState.containerImageTag} (0 CRITICAL / 0 HIGH CVEs).`
            : '✗ Image still contains CRITICAL CVEs. Switch to a patched alpine/distroless tag and run rescan.',
        ],
      };
    },
  },
  {
    id: 'sec-6-insecure-iac',
    number: 6,
    title: 'Insecure Infrastructure as Code (Terraform)',
    category: 'IaC Security',
    difficulty: 'Intermediate',
    tools: ['Checkov'],
    points: 140,
    initialVulnerability:
      'A Terraform configuration declares a public-read S3 bucket, SSH open to 0.0.0.0/0, and a publicly accessible unencrypted RDS database.',
    expectedOutcome: 'Harden all three Terraform resources so Checkov passes.',
    explanation:
      'Catching misconfigurations in Terraform before "terraform apply" (shift-left security) prevents vulnerable infrastructure from ever reaching production.',
    remediationGuide: [
      'Change acl = "public-read" to acl = "private".',
      'Restrict cidr_blocks from ["0.0.0.0/0"] to ["10.0.0.0/16"].',
      'Set publicly_accessible = false and storage_encrypted = true on aws_db_instance.',
    ],
    isInteractiveArtifact: 'terraform',
    seed: () => ({}),
    getFindings: (state) => {
      const tf = state.devSecOpsState.terraformConfig;
      const list = [];
      if (tf.includes('public-read')) {
        list.push({
          id: 'CKV_AWS_20',
          tool: 'Checkov' as const,
          severity: 'CRITICAL' as const,
          title: 'S3 bucket ACL set to public-read',
          resource: 'aws_s3_bucket.data',
          description: 'Public bucket ACL exposes objects to anyone.',
          remediation: 'Change acl to "private".',
        });
      }
      if (tf.includes('0.0.0.0/0')) {
        list.push({
          id: 'CKV_AWS_24',
          tool: 'Checkov' as const,
          severity: 'HIGH' as const,
          title: 'Security group ingress open to 0.0.0.0/0 on port 22',
          resource: 'aws_security_group.web',
          description: 'Unrestricted SSH exposure.',
          remediation: 'Restrict cidr_blocks to internal VPC CIDR (e.g., 10.0.0.0/16).',
        });
      }
      if (tf.includes('publicly_accessible = true') || tf.includes('storage_encrypted   = false') || tf.includes('storage_encrypted = false')) {
        list.push({
          id: 'CKV_AWS_16',
          tool: 'Checkov' as const,
          severity: 'CRITICAL' as const,
          title: 'RDS instance is publicly accessible or unencrypted',
          resource: 'aws_db_instance.main',
          description: 'Production database lacks encryption and private isolation.',
          remediation: 'Set publicly_accessible = false and storage_encrypted = true.',
        });
      }
      return list;
    },
    validate: (state) => {
      const tf = state.devSecOpsState.terraformConfig;
      const okS3 = !tf.includes('public-read') && tf.includes('private');
      const okSg = !tf.includes('0.0.0.0/0');
      const okDb = tf.includes('publicly_accessible = false') && /storage_encrypted\s*=\s*true/.test(tf);
      const score = (okS3 ? 33 : 0) + (okSg ? 33 : 0) + (okDb ? 34 : 0);
      return {
        passed: okS3 && okSg && okDb,
        score,
        feedback: [
          okS3 ? '✓ S3 bucket ACL set to private.' : '✗ Change acl = "public-read" to "private".',
          okSg ? '✓ SSH CIDR restricted.' : '✗ Remove 0.0.0.0/0 from security group ingress.',
          okDb ? '✓ RDS encrypted & private.' : '✗ Set publicly_accessible = false and storage_encrypted = true.',
        ],
      };
    },
  },
  {
    id: 'sec-7-missing-monitoring',
    number: 7,
    title: 'Missing Cloud Security Monitoring',
    category: 'Cloud Monitoring',
    difficulty: 'Intermediate',
    tools: ['Falco'],
    points: 110,
    initialVulnerability:
      'Production environment has zero CloudWatch metric alarms configured for anomalies, outages, or high error rates.',
    expectedOutcome: 'Create at least 2 CloudWatch alarms (at least one linked to an SNS notification topic).',
    explanation:
      'Without alerting and anomaly detection, attackers can persist inside cloud environments undetected for months.',
    remediationGuide: [
      'Open CloudWatch Console.',
      'Create at least 2 metric alarms (e.g., CPUUtilization and Errors).',
      'Link at least one alarm to an SNS topic.',
    ],
    consolePath: '/console/cloudwatch',
    seed: () => ({}),
    getFindings: (state) =>
      state.alarms.length < 2
        ? [
            {
              id: 'MON-001',
              tool: 'Falco',
              severity: 'HIGH',
              title: 'Insufficient CloudWatch alerting coverage',
              resource: 'cloudwatch/alarms',
              description: `Only ${state.alarms.length} alarm(s) configured. Minimum 2 recommended.`,
              remediation: 'Create at least 2 CloudWatch alarms and attach an SNS topic.',
            },
          ]
        : [],
    validate: (state) => {
      const countOk = state.alarms.length >= 2;
      const snsOk = state.alarms.some((a) => Boolean(a.snsTopicArn));
      return {
        passed: countOk && snsOk,
        score: (countOk ? 60 : state.alarms.length * 30) + (snsOk ? 40 : 0),
        feedback: [
          countOk ? `✓ ${state.alarms.length} CloudWatch alarms active.` : `✗ Create at least 2 CloudWatch alarms (currently ${state.alarms.length}).`,
          snsOk ? '✓ SNS notification target linked.' : '✗ Attach an SNS topic to at least one alarm.',
        ],
      };
    },
  },
  {
    id: 'sec-8-broken-cicd',
    number: 8,
    title: 'Broken CI/CD Pipeline Security',
    category: 'CI/CD Security',
    difficulty: 'Advanced',
    tools: ['GitHub Actions', 'Trivy', 'SonarQube'],
    points: 150,
    initialVulnerability:
      'The GitHub Actions deploy pipeline contains a hardcoded AWS_SECRET_ACCESS_KEY and skips SAST, SCA, and container vulnerability scanning.',
    expectedOutcome: 'Replace hardcoded secret with GitHub Secrets / OIDC and add trivy & sast/sonar scanning steps.',
    explanation:
      'CI/CD pipelines are high-value targets. Enforce automated secret scanning, SAST, container image scanning (Trivy), and short-lived OIDC credentials before every deploy.',
    remediationGuide: [
      'Remove the hardcoded AKIA_HARDCODED_EXAMPLE_DO_NOT_USE key and use ${{ secrets.AWS_ROLE_ARN }} or OIDC.',
      'Add a Trivy scan step (e.g., trivy image api:latest).',
      'Add a SAST/SonarQube or Checkov scan step.',
    ],
    isInteractiveArtifact: 'pipeline',
    seed: () => ({}),
    getFindings: (state) => {
      const yaml = state.devSecOpsState.pipelineConfig.toLowerCase();
      const list = [];
      if (yaml.includes('akia_hardcoded')) {
        list.push({
          id: 'GHA-SEC-01',
          tool: 'GitHub Actions' as const,
          severity: 'CRITICAL' as const,
          title: 'Hardcoded AWS secret key in workflow YAML',
          resource: '.github/workflows/deploy.yml',
          description: 'Long-lived AWS secret key committed directly in CI config.',
          remediation: 'Use OIDC role assumption or ${{ secrets.* }}.',
        });
      }
      if (!yaml.includes('trivy')) {
        list.push({
          id: 'GHA-SEC-02',
          tool: 'Trivy' as const,
          severity: 'HIGH' as const,
          title: 'Missing container vulnerability scan in CI',
          resource: '.github/workflows/deploy.yml',
          description: 'Images are pushed without CVE scanning.',
          remediation: 'Add a Trivy scan step before deployment.',
        });
      }
      if (!yaml.includes('sonar') && !yaml.includes('sast') && !yaml.includes('checkov')) {
        list.push({
          id: 'GHA-SEC-03',
          tool: 'SonarQube' as const,
          severity: 'MEDIUM' as const,
          title: 'Missing SAST / IaC security gate',
          resource: '.github/workflows/deploy.yml',
          description: 'No static code or IaC analysis runs prior to deploy.',
          remediation: 'Add SonarQube, SAST, or Checkov scanning step.',
        });
      }
      return list;
    },
    validate: (state) => {
      const yaml = state.devSecOpsState.pipelineConfig.toLowerCase();
      const noSecret = !yaml.includes('akia_hardcoded');
      const hasTrivy = yaml.includes('trivy');
      const hasSast = yaml.includes('sonar') || yaml.includes('sast') || yaml.includes('checkov');
      const score = (noSecret ? 40 : 0) + (hasTrivy ? 30 : 0) + (hasSast ? 30 : 0);
      return {
        passed: noSecret && hasTrivy && hasSast,
        score,
        feedback: [
          noSecret ? '✓ Hardcoded AWS credential removed.' : '✗ Remove AKIA_HARDCODED_EXAMPLE_DO_NOT_USE.',
          hasTrivy ? '✓ Container scanning (Trivy) step present.' : '✗ Add a Trivy scanning step.',
          hasSast ? '✓ SAST/SonarQube/Checkov gate present.' : '✗ Add a SAST, SonarQube, or Checkov step.',
        ],
      };
    },
  },
];
