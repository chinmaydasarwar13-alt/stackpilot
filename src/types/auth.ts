export type UserRole = 'VIEWER' | 'LEARNER' | 'INSTRUCTOR' | 'ADMIN';

export interface UserProgress {
  exploredServices: string[];
  recentlyPracticed: string[];
  favoriteServiceIds?: string[];
  commandsExecuted: number;
  resourcesCreated: number;
  completedLabIds: string[];
  completedChallengeIds: string[];
  challengeScores: Record<string, number>;
  diagramsCreated: number;
  streakDays: number;
  lastActiveDate: string;
  signupPromptDismissed: boolean;
}

export interface CloudLabUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  provider: 'email';
  createdAt?: string;
}

export interface SavedSnapshot {
  id: string;
  name: string;
  createdAt: string;
  resourceCount: number;
}

export interface RemoteEnvironmentSummary {
  id: string;
  name: string;
  region: string;
  createdAt: string;
  updatedAt: string;
  _count?: { resources: number };
  resources?: { id: string; service: string; resourceId: string; name: string; status: string }[];
}

export interface RemoteEnvironmentDetail extends RemoteEnvironmentSummary {
  stateJson: Record<string, unknown>;
}
