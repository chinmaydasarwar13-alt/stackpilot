export type ServiceCategory =
  | 'Compute'
  | 'Storage'
  | 'Networking'
  | 'Databases'
  | 'Security'
  | 'Monitoring'
  | 'Integration'
  | 'DevOps'
  | 'Analytics';

export type ServiceDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export type ImplementationStatus = 'full' | 'overview';

export interface AwsServiceMeta {
  id: string;
  name: string;
  shortName: string;
  category: ServiceCategory;
  description: string;
  difficulty: ServiceDifficulty;
  status: ImplementationStatus;
  popular?: boolean;
  accentColor: string;
  consolePath: string;
  capabilities: string[];
  limitations: string[];
  relatedServices: string[];
}
