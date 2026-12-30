import {
  CloudEnvironmentState,
  SecurityGroupResource,
  NaclResource,
  RouteTableResource,
} from '../types/cloud';

function ipToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return NaN;
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + parts[3];
}

export function isValidCidr(cidr: string): boolean {
  const match = /^(\d{1,3}\.){3}\d{1,3}\/(\d{1,2})$/.exec(cidr.trim());
  if (!match) return false;
  const prefix = Number(match[2]);
  if (prefix < 0 || prefix > 32) return false;
  const ip = cidr.split('/')[0];
  return !Number.isNaN(ipToInt(ip));
}

export function ipInCidr(ip: string, cidr: string): boolean {
  if (cidr === '0.0.0.0/0') return true;
  if (!isValidCidr(cidr)) return false;
  const [netIp, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const ipVal = ipToInt(ip);
  const netVal = ipToInt(netIp);
  if (Number.isNaN(ipVal) || Number.isNaN(netVal)) return false;
  if (prefix === 0) return true;
  const mask = (~0 << (32 - prefix)) >>> 0;
  return (ipVal & mask) === (netVal & mask);
}

export function cidrMatches(ruleCidr: string, targetCidr: string): boolean {
  if (ruleCidr === '0.0.0.0/0') return true;
  if (ruleCidr === targetCidr) return true;
  const targetIp = targetCidr.includes('/') ? targetCidr.split('/')[0] : targetCidr;
  return ipInCidr(targetIp, ruleCidr);
}

export function getRouteTableForSubnet(
  state: CloudEnvironmentState,
  subnetId: string
): RouteTableResource | undefined {
  const subnet = state.subnets.find((s) => s.id === subnetId);
  if (!subnet) return undefined;
  const explicit = state.routeTables.find((rt) => rt.associatedSubnetIds.includes(subnetId));
  if (explicit) return explicit;
  return state.routeTables.find((rt) => rt.vpcId === subnet.vpcId && rt.isMain);
}

export function getNaclForSubnet(
  state: CloudEnvironmentState,
  subnetId: string
): NaclResource | undefined {
  const subnet = state.subnets.find((s) => s.id === subnetId);
  if (!subnet) return undefined;
  const explicit = state.nacls.find((n) => n.associatedSubnetIds.includes(subnetId));
  if (explicit) return explicit;
  return state.nacls.find((n) => n.vpcId === subnet.vpcId && n.isDefault);
}

export function isSubnetPublic(state: CloudEnvironmentState, subnetId: string): boolean {
  const rt = getRouteTableForSubnet(state, subnetId);
  if (!rt) return false;
  const defaultRoute = rt.routes.find((r) => r.destinationCidr === '0.0.0.0/0');
  if (!defaultRoute || defaultRoute.targetType !== 'igw') return false;
  const igw = state.internetGateways.find((g) => g.id === defaultRoute.targetId);
  return Boolean(igw && igw.vpcId && igw.state === 'attached');
}

export function subnetHasNatRoute(state: CloudEnvironmentState, subnetId: string): boolean {
  const rt = getRouteTableForSubnet(state, subnetId);
  if (!rt) return false;
  const defaultRoute = rt.routes.find((r) => r.destinationCidr === '0.0.0.0/0');
  if (!defaultRoute || defaultRoute.targetType !== 'nat') return false;
  const nat = state.natGateways.find((n) => n.id === defaultRoute.targetId);
  return Boolean(nat && nat.state === 'available');
}

export function checkSgRule(
  sgs: SecurityGroupResource[],
  direction: 'inbound' | 'outbound',
  protocol: 'tcp' | 'udp' | 'icmp',
  port: number,
  cidr: string
): { allowed: boolean; matchedSg?: string; reason: string } {
  if (sgs.length === 0) {
    return { allowed: false, reason: 'No security groups attached.' };
  }
  for (const sg of sgs) {
    const rules = direction === 'inbound' ? sg.inboundRules : sg.outboundRules;
    for (const rule of rules) {
      const protoMatch = rule.protocol === '-1' || rule.protocol === protocol;
      const portMatch =
        rule.protocol === '-1' ||
        protocol === 'icmp' ||
        (port >= rule.fromPort && port <= rule.toPort);
      const cidrMatch = cidrMatches(rule.sourceCidr, cidr);
      if (protoMatch && portMatch && cidrMatch) {
        return {
          allowed: true,
          matchedSg: sg.name,
          reason: `Allowed by ${sg.name} (${direction} ${rule.protocol}:${rule.fromPort}-${rule.toPort} ${rule.sourceCidr}).`,
        };
      }
    }
  }
  return {
    allowed: false,
    reason: `Blocked by Security Group: no ${direction} rule allows ${protocol.toUpperCase()} port ${port} from/to ${cidr}.`,
  };
}

export function checkNaclRule(
  nacl: NaclResource | undefined,
  direction: 'inbound' | 'outbound',
  protocol: 'tcp' | 'udp' | 'icmp',
  port: number,
  cidr: string
): { allowed: boolean; reason: string } {
  if (!nacl) {
    return { allowed: true, reason: 'No NACL found; assuming default allow.' };
  }
  const rules = [...(direction === 'inbound' ? nacl.inboundRules : nacl.outboundRules)].sort(
    (a, b) => a.ruleNumber - b.ruleNumber
  );
  for (const rule of rules) {
    const protoMatch = rule.protocol === '-1' || rule.protocol === protocol;
    const portMatch =
      rule.protocol === '-1' || (port >= rule.fromPort && port <= rule.toPort);
    const cidrMatch = cidrMatches(rule.cidrBlock, cidr);
    if (protoMatch && portMatch && cidrMatch) {
      return {
        allowed: rule.action === 'allow',
        reason: `NACL ${nacl.name} rule #${rule.ruleNumber} (${rule.action.toUpperCase()}) matched ${direction} ${protocol.toUpperCase()}:${port} ${cidr}.`,
      };
    }
  }
  return {
    allowed: false,
    reason: `NACL ${nacl.name} implicitly denied ${direction} ${protocol.toUpperCase()}:${port} ${cidr}.`,
  };
}

export interface ConnectivityStep {
  layer: string;
  passed: boolean;
  detail: string;
}

export interface ConnectivityResult {
  reachable: boolean;
  summary: string;
  steps: ConnectivityStep[];
}

/**
 * Evaluates simulated network reachability from internet or another IP/subnet to a target subnet + SGs.
 */
export function testNetworkConnectivity(
  state: CloudEnvironmentState,
  params: {
    sourceType: 'internet' | 'subnet';
    sourceIpOrSubnetId: string;
    targetSubnetId: string;
    targetSecurityGroupIds: string[];
    protocol: 'tcp' | 'udp' | 'icmp';
    port: number;
    targetHasPublicIp?: boolean;
  }
): ConnectivityResult {
  const steps: ConnectivityStep[] = [];
  const targetSubnet = state.subnets.find((s) => s.id === params.targetSubnetId);
  if (!targetSubnet) {
    return {
      reachable: false,
      summary: 'Target subnet does not exist.',
      steps: [{ layer: 'Subnet', passed: false, detail: `Subnet ${params.targetSubnetId} not found.` }],
    };
  }

  const targetRt = getRouteTableForSubnet(state, targetSubnet.id);
  const targetNacl = getNaclForSubnet(state, targetSubnet.id);
  const targetSgs = state.securityGroups.filter((sg) => params.targetSecurityGroupIds.includes(sg.id));

  let sourceCidr = '203.0.113.10/32';

  if (params.sourceType === 'internet') {
    const publicIpOk = params.targetHasPublicIp !== false;
    steps.push({
      layer: 'Public IP',
      passed: publicIpOk,
      detail: publicIpOk
        ? 'Target has a public IPv4 address assigned.'
        : 'Target has no public IPv4 address; direct inbound internet traffic cannot reach it.',
    });

    const igwAttached = state.internetGateways.some(
      (g) => g.vpcId === targetSubnet.vpcId && g.state === 'attached'
    );
    steps.push({
      layer: 'Internet Gateway',
      passed: igwAttached,
      detail: igwAttached
        ? `VPC ${targetSubnet.vpcId} has an attached Internet Gateway.`
        : `VPC ${targetSubnet.vpcId} has NO attached Internet Gateway.`,
    });

    const hasIgwRoute = isSubnetPublic(state, targetSubnet.id);
    steps.push({
      layer: 'Route Table',
      passed: hasIgwRoute,
      detail: hasIgwRoute
        ? `Route table ${targetRt?.name ?? targetRt?.id} routes 0.0.0.0/0 to an attached IGW.`
        : `Route table ${targetRt?.name ?? 'none'} lacks a 0.0.0.0/0 route to an Internet Gateway (private subnet).`,
    });
  } else {
    const sourceSubnet = state.subnets.find((s) => s.id === params.sourceIpOrSubnetId);
    if (!sourceSubnet) {
      return {
        reachable: false,
        summary: 'Source subnet not found.',
        steps: [{ layer: 'Source Subnet', passed: false, detail: `Subnet ${params.sourceIpOrSubnetId} not found.` }],
      };
    }
    sourceCidr = sourceSubnet.cidrBlock;
    const sameVpc = sourceSubnet.vpcId === targetSubnet.vpcId;
    steps.push({
      layer: 'VPC Routing',
      passed: sameVpc,
      detail: sameVpc
        ? `Both subnets reside in VPC ${targetSubnet.vpcId} — local route applies.`
        : `Cross-VPC traffic requires VPC Peering or Transit Gateway (not configured).`,
    });
  }

  // NACL inbound check
  const naclIn = checkNaclRule(targetNacl, 'inbound', params.protocol, params.port, sourceCidr);
  steps.push({ layer: 'NACL (Inbound)', passed: naclIn.allowed, detail: naclIn.reason });

  // Security Group inbound check
  const sgIn = checkSgRule(targetSgs, 'inbound', params.protocol, params.port, sourceCidr);
  steps.push({ layer: 'Security Group (Inbound)', passed: sgIn.allowed, detail: sgIn.reason });

  const reachable = steps.every((s) => s.passed);
  const failedLayer = steps.find((s) => !s.passed);
  return {
    reachable,
    summary: reachable
      ? `REACHABLE: ${params.protocol.toUpperCase()} port ${params.port} traffic is permitted through all network layers.`
      : `UNREACHABLE: Blocked at ${failedLayer?.layer} — ${failedLayer?.detail}`,
    steps,
  };
}

/**
 * Tests outbound internet connectivity for a subnet (e.g., EC2 patching, NAT gateway check)
 */
export function testOutboundInternet(
  state: CloudEnvironmentState,
  subnetId: string
): { reachable: boolean; routeType: 'igw' | 'nat' | 'none'; detail: string } {
  const subnet = state.subnets.find((s) => s.id === subnetId);
  if (!subnet) return { reachable: false, routeType: 'none', detail: 'Subnet not found.' };
  if (isSubnetPublic(state, subnetId)) {
    return {
      reachable: true,
      routeType: 'igw',
      detail: 'Subnet has direct outbound internet access via Internet Gateway.',
    };
  }
  if (subnetHasNatRoute(state, subnetId)) {
    return {
      reachable: true,
      routeType: 'nat',
      detail: 'Private subnet has outbound internet access via NAT Gateway.',
    };
  }
  return {
    reachable: false,
    routeType: 'none',
    detail: 'Subnet has no route to an Internet Gateway or available NAT Gateway.',
  };
}

export function isOverlyPermissiveSg(sg: SecurityGroupResource): boolean {
  return sg.inboundRules.some(
    (r) =>
      r.sourceCidr === '0.0.0.0/0' &&
      (r.protocol === '-1' || r.fromPort === 22 || r.fromPort === 3389 || r.fromPort === 5432 || r.fromPort === 3306)
  );
}
