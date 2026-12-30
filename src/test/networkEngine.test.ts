import { describe, it, expect } from 'vitest';
import { createSeedState } from '../engine/seedState';
import {
  isValidCidr,
  isSubnetPublic,
  testNetworkConnectivity,
  isOverlyPermissiveSg,
} from '../engine/networkEngine';

describe('VPC Network Engine', () => {
  it('validates IPv4 CIDR syntax accurately', () => {
    expect(isValidCidr('10.0.0.0/16')).toBe(true);
    expect(isValidCidr('0.0.0.0/0')).toBe(true);
    expect(isValidCidr('10.0.0.0/33')).toBe(false);
    expect(isValidCidr('999.0.0.0/24')).toBe(false);
  });

  it('distinguishes public and private subnets based on route table + IGW', () => {
    const state = createSeedState();
    expect(isSubnetPublic(state, 'subnet-0a1b2c3d00000pub1')).toBe(true);
    expect(isSubnetPublic(state, 'subnet-0a1b2c3d00000prv1')).toBe(false);
  });

  it('permits HTTP traffic from internet to public subnet with web-server-sg', () => {
    const state = createSeedState();
    const res = testNetworkConnectivity(state, {
      sourceType: 'internet',
      sourceIpOrSubnetId: '',
      targetSubnetId: 'subnet-0a1b2c3d00000pub1',
      targetSecurityGroupIds: ['sg-0web0000000000001'],
      protocol: 'tcp',
      port: 80,
    });
    expect(res.reachable).toBe(true);
  });

  it('blocks direct internet traffic to private subnet', () => {
    const state = createSeedState();
    const res = testNetworkConnectivity(state, {
      sourceType: 'internet',
      sourceIpOrSubnetId: '',
      targetSubnetId: 'subnet-0a1b2c3d00000prv1',
      targetSecurityGroupIds: ['sg-0web0000000000001'],
      protocol: 'tcp',
      port: 80,
    });
    expect(res.reachable).toBe(false);
    expect(res.summary).toContain('Route Table');
  });

  it('flags 0.0.0.0/0 SSH rule as overly permissive', () => {
    const state = createSeedState();
    const sg = state.securityGroups[0];
    expect(isOverlyPermissiveSg(sg)).toBe(false);
    sg.inboundRules.push({
      id: 'bad',
      protocol: 'tcp',
      fromPort: 22,
      toPort: 22,
      sourceCidr: '0.0.0.0/0',
      description: 'Open SSH',
    });
    expect(isOverlyPermissiveSg(sg)).toBe(true);
  });
});
