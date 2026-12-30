import { CloudEnvironmentState } from './cloud';

export type LabDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface LabValidationResult {
  passed: boolean;
  checks: {
    label: string;
    passed: boolean;
    detail: string;
  }[];
}

export interface PracticeLab {
  id: string;
  title: string;
  difficulty: LabDifficulty;
  durationMin: number;
  category: string;
  services: string[];
  scenario: string;
  objective: string;
  requirements: string[];
  instructions: string[];
  hints: string[];
  solutionExplanation: string;
  recommendedPath: string;
  validate: (state: CloudEnvironmentState) => LabValidationResult;
}

export interface SecurityFinding {
  id: string;
  tool: 'Trivy' | 'Checkov' | 'SonarQube' | 'OWASP ZAP' | 'Falco' | 'GitHub Actions';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  resource: string;
  description: string;
  remediation: string;
}

export interface SecurityChallenge {
  id: string;
  number: number;
  title: string;
  category:
    | 'S3 Security'
    | 'IAM Security'
    | 'Network Security'
    | 'Secrets Management'
    | 'Container Security'
    | 'IaC Security'
    | 'Cloud Monitoring'
    | 'CI/CD Security';
  difficulty: LabDifficulty;
  tools: ('Trivy' | 'Checkov' | 'SonarQube' | 'OWASP ZAP' | 'Falco' | 'GitHub Actions')[];
  points: number;
  initialVulnerability: string;
  expectedOutcome: string;
  explanation: string;
  remediationGuide: string[];
  consolePath?: string;
  isInteractiveArtifact?: 'container' | 'terraform' | 'pipeline';
  seed: (state: CloudEnvironmentState) => Partial<CloudEnvironmentState>;
  getFindings: (state: CloudEnvironmentState) => SecurityFinding[];
  validate: (state: CloudEnvironmentState) => { passed: boolean; score: number; feedback: string[] };
}
