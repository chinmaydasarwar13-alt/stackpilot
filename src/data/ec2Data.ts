export interface AmiOption {
  id: string;
  name: string;
  os: string;
  arch: 'x86_64' | 'arm64';
  rootSizeGb: number;
  description: string;
}

export interface InstanceTypeOption {
  type: string;
  family: string;
  vcpu: number;
  memoryGb: number;
  network: string;
  hourlyUsdEst: string;
  freeTier?: boolean;
}

export const AMI_OPTIONS: AmiOption[] = [
  {
    id: 'ami-0c7217cdde317cfec',
    name: 'Amazon Linux 2023 AMI',
    os: 'Linux',
    arch: 'x86_64',
    rootSizeGb: 8,
    description: 'General purpose, optimized for AWS, 5-year support.',
  },
  {
    id: 'ami-080e1f13689e07408',
    name: 'Ubuntu Server 24.04 LTS',
    os: 'Ubuntu',
    arch: 'x86_64',
    rootSizeGb: 8,
    description: 'Canonical Ubuntu 24.04 LTS HVM, SSD volume type.',
  },
  {
    id: 'ami-07caf09b362be10b8',
    name: 'Red Hat Enterprise Linux 9',
    os: 'RHEL',
    arch: 'x86_64',
    rootSizeGb: 10,
    description: 'Enterprise Linux with SELinux enabled by default.',
  },
  {
    id: 'ami-0a0e5d9c7acc336f1',
    name: 'Windows Server 2022 Base',
    os: 'Windows',
    arch: 'x86_64',
    rootSizeGb: 30,
    description: 'Microsoft Windows Server 2022 Full Locale English.',
  },
  {
    id: 'ami-0b72821e2f351e396',
    name: 'Debian 12 (Bookworm)',
    os: 'Debian',
    arch: 'arm64',
    rootSizeGb: 8,
    description: 'Minimal Debian image for AWS Graviton processors.',
  },
];

export const INSTANCE_TYPES: InstanceTypeOption[] = [
  { type: 't3.micro', family: 'General purpose', vcpu: 2, memoryGb: 1, network: 'Up to 5 Gbps', hourlyUsdEst: '$0.0104/hr', freeTier: true },
  { type: 't3.small', family: 'General purpose', vcpu: 2, memoryGb: 2, network: 'Up to 5 Gbps', hourlyUsdEst: '$0.0208/hr' },
  { type: 't3.medium', family: 'General purpose', vcpu: 2, memoryGb: 4, network: 'Up to 5 Gbps', hourlyUsdEst: '$0.0416/hr' },
  { type: 'm6i.large', family: 'General purpose', vcpu: 2, memoryGb: 8, network: 'Up to 12.5 Gbps', hourlyUsdEst: '$0.096/hr' },
  { type: 'c6i.large', family: 'Compute optimized', vcpu: 2, memoryGb: 4, network: 'Up to 12.5 Gbps', hourlyUsdEst: '$0.085/hr' },
  { type: 'r6i.large', family: 'Memory optimized', vcpu: 2, memoryGb: 16, network: 'Up to 12.5 Gbps', hourlyUsdEst: '$0.126/hr' },
];

export const RDS_ENGINES = [
  { id: 'postgres' as const, name: 'PostgreSQL', version: '16.2', port: 5432 },
  { id: 'mysql' as const, name: 'MySQL', version: '8.0.36', port: 3306 },
  { id: 'mariadb' as const, name: 'MariaDB', version: '10.11.6', port: 3306 },
  { id: 'aurora-postgresql' as const, name: 'Amazon Aurora (PostgreSQL)', version: '15.5', port: 5432 },
  { id: 'aurora-mysql' as const, name: 'Amazon Aurora (MySQL)', version: '8.0.mysql_aurora.3.05', port: 3306 },
];

export const RDS_CLASSES = ['db.t3.micro', 'db.t3.small', 'db.t3.medium', 'db.r6g.large', 'db.m6g.large'];
