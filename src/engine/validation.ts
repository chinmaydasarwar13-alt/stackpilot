import { CloudEnvironmentState } from '../types/cloud';
import { isBucketPubliclyReadable } from './iamEvaluator';
import { isOverlyPermissiveSg } from './networkEngine';

export interface ArchNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    kind: string;
    label: string;
    subtitle?: string;
    subnetTier?: 'public' | 'private';
    publicAccess?: boolean;
    hasOpenSsh?: boolean;
    encrypted?: boolean;
    linkedResourceId?: string;
    [key: string]: unknown;
  };
}

export interface ArchEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface ValidationFinding {
  severity: 'error' | 'warning' | 'pass';
  title: string;
  detail: string;
  nodeIds: string[];
}

export interface ArchitectureValidationReport {
  score: number;
  passedConnections: number;
  failedConnections: number;
  securityWarnings: number;
  findings: ValidationFinding[];
  summary: string;
}

/**
 * Evaluates a visual architecture diagram against cloud engineering & AWS Well-Architected rules,
 * cross-referencing the live shared simulation engine state.
 */
export function validateArchitecture(
  nodes: ArchNode[],
  edges: ArchEdge[],
  engineState: CloudEnvironmentState
): ArchitectureValidationReport {
  const findings: ValidationFinding[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  let passedConnections = 0;
  let failedConnections = 0;

  if (nodes.length === 0) {
    return {
      score: 0,
      passedConnections: 0,
      failedConnections: 0,
      securityWarnings: 0,
      findings: [
        {
          severity: 'warning',
          title: 'Empty Canvas',
          detail: 'Drag AWS service nodes onto the canvas and connect them to run validation.',
          nodeIds: [],
        },
      ],
      summary: 'No resources placed on the architecture canvas yet.',
    };
  }

  const hasKind = (k: string) => nodes.some((n) => n.data.kind === k);
  const connectedIds = new Set<string>();
  edges.forEach((e) => {
    connectedIds.add(e.source);
    connectedIds.add(e.target);
  });

  // Check VPC / Subnet / IGW / NAT relationships
  const hasIgw = hasKind('igw');
  const hasNat = hasKind('nat');
  const hasSg = hasKind('sg');

  if (hasKind('ec2') && !hasSg) {
    findings.push({
      severity: 'warning',
      title: 'Missing Security Group',
      detail: 'EC2 instances are present without an explicit Security Group node guarding traffic.',
      nodeIds: nodes.filter((n) => n.data.kind === 'ec2').map((n) => n.id),
    });
  }

  if (hasKind('private-subnet') && !hasNat) {
    findings.push({
      severity: 'warning',
      title: 'Private Subnet Has No NAT Gateway',
      detail: 'Resources inside private subnets cannot reach the internet for updates/patches without a NAT Gateway or VPC Endpoints.',
      nodeIds: nodes.filter((n) => n.data.kind === 'private-subnet').map((n) => n.id),
    });
  }

  if (hasKind('public-subnet') && !hasIgw) {
    findings.push({
      severity: 'error',
      title: 'Public Subnet Missing Internet Gateway',
      detail: 'A public subnet requires an Internet Gateway attached to the VPC for bidirectional internet routing.',
      nodeIds: nodes.filter((n) => n.data.kind === 'public-subnet').map((n) => n.id),
    });
  }

  // Check edges for valid cloud patterns
  for (const edge of edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    // Public internet / Route53 / CloudFront directly to private subnet or RDS = error
    if (
      (src.data.kind === 'route53' || src.data.kind === 'cloudfront' || src.data.kind === 'igw') &&
      tgt.data.kind === 'rds'
    ) {
      failedConnections++;
      findings.push({
        severity: 'error',
        title: 'Direct Internet Exposure to RDS',
        detail: `${src.data.label} should NEVER connect directly to RDS (${tgt.data.label}). Route through an API/compute tier inside private subnets.`,
        nodeIds: [src.id, tgt.id],
      });
      continue;
    }

    // Direct Route53 -> EC2 in private subnet
    if (src.data.kind === 'route53' && tgt.data.kind === 'private-subnet') {
      failedConnections++;
      findings.push({
        severity: 'error',
        title: 'Invalid Route to Private Subnet',
        detail: 'Route 53 cannot route external traffic directly to a private subnet without a Load Balancer in a public subnet.',
        nodeIds: [src.id, tgt.id],
      });
      continue;
    }

    passedConnections++;
  }

  // Check S3 security
  for (const n of nodes.filter((nd) => nd.data.kind === 's3')) {
    if (n.data.publicAccess) {
      findings.push({
        severity: 'warning',
        title: `Public S3 Bucket: ${n.data.label}`,
        detail: 'Public access is enabled on this bucket. Unless hosting a static site behind CloudFront, enable Block Public Access.',
        nodeIds: [n.id],
      });
    } else {
      findings.push({
        severity: 'pass',
        title: `S3 Bucket Protected: ${n.data.label}`,
        detail: 'Block Public Access is enabled.',
        nodeIds: [n.id],
      });
    }
  }

  // Check live engine cross-checks!
  const publicBuckets = engineState.buckets.filter((b) =>
    isBucketPubliclyReadable(b.bucketPolicy, b.blockPublicAccess.blockPublicPolicy)
  );
  if (publicBuckets.length > 0 && hasKind('s3')) {
    findings.push({
      severity: 'warning',
      title: `Live Account Warning: ${publicBuckets.length} Public S3 Bucket(s)`,
      detail: `Simulated account currently exposes: ${publicBuckets.map((b) => b.name).join(', ')}. Review S3 Block Public Access.`,
      nodeIds: nodes.filter((n) => n.data.kind === 's3').map((n) => n.id),
    });
  }

  const openSgs = engineState.securityGroups.filter(isOverlyPermissiveSg);
  if (openSgs.length > 0) {
    findings.push({
      severity: 'warning',
      title: `Live Account Warning: Permissive Security Group(s)`,
      detail: `${openSgs.map((g) => g.name).join(', ')} allow 0.0.0.0/0 on sensitive ports (SSH/RDP/DB/All).`,
      nodeIds: nodes.filter((n) => n.data.kind === 'sg' || n.data.kind === 'ec2').map((n) => n.id),
    });
  }

  // RDS without IAM or SG check
  if (hasKind('rds')) {
    if (!hasKind('private-subnet')) {
      findings.push({
        severity: 'warning',
        title: 'RDS Best Practice: Isolate in Private Subnet',
        detail: 'Place Amazon RDS instances in private subnets with restricted Security Group ingress from app servers only.',
        nodeIds: nodes.filter((n) => n.data.kind === 'rds').map((n) => n.id),
      });
    }
    if (!hasKind('ec2') && !hasKind('lambda') && !hasKind('ecs')) {
      findings.push({
        severity: 'warning',
        title: 'Unconnected Data Tier',
        detail: 'RDS database has no compute resource (EC2, Lambda) connecting to it.',
        nodeIds: nodes.filter((n) => n.data.kind === 'rds').map((n) => n.id),
      });
    }
  }

  // Isolated nodes
  const orphans = nodes.filter(
    (n) => !connectedIds.has(n.id) && n.data.kind !== 'vpc'
  );
  if (orphans.length > 0 && nodes.length > 1) {
    findings.push({
      severity: 'warning',
      title: `${orphans.length} Unconnected Resource(s)`,
      detail: `Connect these nodes to model traffic/dependency flow: ${orphans.map((o) => o.data.label).join(', ')}.`,
      nodeIds: orphans.map((o) => o.id),
    });
  }

  if (findings.filter((f) => f.severity === 'error').length === 0 && edges.length > 0) {
    findings.push({
      severity: 'pass',
      title: 'Valid Core Architecture Flow',
      detail: `All ${passedConnections} connection(s) passed structural routing checks.`,
      nodeIds: [],
    });
  }

  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;
  const score = Math.max(0, Math.min(100, 100 - errors * 25 - warnings * 10));

  const kindsList = Array.from(new Set(nodes.map((n) => n.data.label))).slice(0, 8).join(', ');
  return {
    score,
    passedConnections,
    failedConnections,
    securityWarnings: warnings,
    findings,
    summary: `Architecture contains ${nodes.length} node(s) (${kindsList}) and ${edges.length} connection(s). Validation score: ${score}/100 with ${errors} error(s) and ${warnings} security/best-practice warning(s).`,
  };
}
