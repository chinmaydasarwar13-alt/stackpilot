import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  ActivePrincipal,
  AwsRegion,
  CloudEnvironmentState,
  CloudWatchAlarm,
  Ec2Instance,
  IamGroup,
  IamPolicy,
  IamPolicyDocument,
  IamRole,
  IamUser,
  LambdaFunction,
  NaclRule,
  RdsEngine,
  RdsInstance,
  RouteEntry,
  S3Bucket,
  S3LifecycleRule,
  SavedArchitecture,
  SecretResource,
  SecurityGroupRule,
  SIMULATED_ACCOUNT_ID,
  SnsTopic,
  SqsQueue,
  ToastNotification,
  VpcResource,
} from '../types/cloud';
import { CloudLabUser, RemoteEnvironmentSummary, SavedSnapshot, UserProgress } from '../types/auth';
import {
  ApiError,
  authApi,
  environmentsApi,
  labsApi,
  setOnUnauthorized,
} from '../lib/apiClient';
import { AMI_OPTIONS, INSTANCE_TYPES, RDS_ENGINES } from '../data/ec2Data';
import { createSeedState } from './seedState';
import { evaluateIamAccess, isBucketPubliclyReadable } from './iamEvaluator';
import { isSubnetPublic, isValidCidr } from './networkEngine';
import {
  genAccessKeyId,
  genArn,
  genEtag,
  genFingerprint,
  genId,
  genPrivateIp,
  genPublicIp,
  genShortId,
  genUuid,
  nowIso,
} from './ids';

export interface OpResult<T = void> {
  ok: boolean;
  error?: string;
  errorCode?: string;
  data?: T;
}

const initialProgress: UserProgress = {
  exploredServices: [],
  recentlyPracticed: [],
  commandsExecuted: 0,
  resourcesCreated: 0,
  completedLabIds: [],
  completedChallengeIds: [],
  challengeScores: {},
  diagramsCreated: 0,
  streakDays: 1,
  lastActiveDate: new Date().toISOString().slice(0, 10),
  signupPromptDismissed: false,
};

interface CloudStore extends CloudEnvironmentState {
  // UI / Auth / Progress state
  toasts: ToastNotification[];
  cliDrawerOpen: boolean;
  user: CloudLabUser | null;
  authLoading: boolean;
  sessionChecked: boolean;
  remoteEnvironments: RemoteEnvironmentSummary[];
  envLoading: boolean;
  envError: string | null;
  progress: UserProgress;
  snapshotsData: { meta: SavedSnapshot; state: CloudEnvironmentState }[];
  authModalOpen: boolean;
  authPromptReason: string | null;

  // UI actions
  setActiveRegion: (region: AwsRegion) => void;
  setActivePrincipal: (principal: ActivePrincipal) => void;
  setCliDrawerOpen: (open: boolean) => void;
  pushToast: (type: ToastNotification['type'], title: string, message: string) => void;
  dismissToast: (id: string) => void;
  setAuthModalOpen: (open: boolean, reason?: string | null) => void;

  // Progress & Real Backend Auth
  trackServiceVisit: (serviceId: string) => void;
  toggleFavoriteService: (serviceId: string) => void;
  trackCommandExecuted: () => void;
  markLabCompleted: (labId: string) => void;
  markChallengeCompleted: (challengeId: string, score: number) => void;
  dismissSignupPrompt: () => void;
  restoreSession: () => Promise<void>;
  registerAccount: (name: string, email: string, password: string) => Promise<OpResult<CloudLabUser>>;
  loginAccount: (email: string, password: string) => Promise<OpResult<CloudLabUser>>;
  logoutAccount: () => Promise<void>;
  handleSessionExpired: () => void;
  loadRemoteEnvironments: () => Promise<void>;
  createRemoteEnvironment: (name: string) => Promise<OpResult<RemoteEnvironmentSummary>>;
  updateRemoteEnvironment: (id: string, patch: { name?: string; region?: string }) => Promise<OpResult>;
  restoreRemoteEnvironment: (id: string) => Promise<OpResult>;
  deleteRemoteEnvironment: (id: string) => Promise<OpResult>;
  syncLabsToBackend: () => Promise<void>;
  // Kept for backwards compatibility in tests/internal callers (does NOT bypass backend auth in UI)
  signIn: (name: string, email: string, provider: 'email') => void;
  signOut: () => void;
  saveSnapshot: (name: string) => OpResult<SavedSnapshot>;
  restoreSnapshot: (snapshotId: string) => OpResult;
  deleteSnapshot: (snapshotId: string) => void;
  resetEnvironment: () => void;
  applyStatePatch: (patch: Partial<CloudEnvironmentState>) => void;

  // VPC & Networking
  createVpc: (params: { name: string; cidrBlock: string; dnsHostnames?: boolean }) => OpResult<VpcResource>;
  deleteVpc: (vpcId: string) => OpResult;
  createSubnet: (params: {
    name: string;
    vpcId: string;
    cidrBlock: string;
    availabilityZone: string;
    mapPublicIpOnLaunch: boolean;
  }) => OpResult<string>;
  deleteSubnet: (subnetId: string) => OpResult;
  createIgw: (name: string) => OpResult<string>;
  attachIgw: (igwId: string, vpcId: string) => OpResult;
  detachIgw: (igwId: string) => OpResult;
  createNatGateway: (name: string, subnetId: string) => OpResult<string>;
  createRouteTable: (name: string, vpcId: string) => OpResult<string>;
  addRoute: (routeTableId: string, route: RouteEntry) => OpResult;
  removeRoute: (routeTableId: string, destinationCidr: string) => OpResult;
  associateSubnetRouteTable: (subnetId: string, routeTableId: string) => OpResult;
  createSecurityGroup: (params: { name: string; description: string; vpcId: string }) => OpResult<string>;
  addSgRule: (sgId: string, direction: 'inbound' | 'outbound', rule: Omit<SecurityGroupRule, 'id'>) => OpResult;
  removeSgRule: (sgId: string, direction: 'inbound' | 'outbound', ruleId: string) => OpResult;
  deleteSecurityGroup: (sgId: string) => OpResult;
  updateNaclRules: (naclId: string, direction: 'inbound' | 'outbound', rules: NaclRule[]) => OpResult;

  // EC2, EBS, Snapshots, AMIs, KeyPairs
  launchInstance: (params: {
    name: string;
    amiId: string;
    instanceType: string;
    subnetId: string;
    securityGroupIds: string[];
    keyPairName: string | null;
    iamRoleName: string | null;
    rootVolumeSizeGb?: number;
    assignPublicIp?: boolean;
    userData?: string;
  }) => OpResult<Ec2Instance>;
  startInstance: (instanceId: string) => OpResult;
  stopInstance: (instanceId: string) => OpResult;
  rebootInstance: (instanceId: string) => OpResult;
  terminateInstance: (instanceId: string) => OpResult;
  updateInstanceSecurityGroups: (instanceId: string, sgIds: string[]) => OpResult;
  createVolume: (params: {
    name: string;
    availabilityZone: string;
    sizeGb: number;
    volumeType: 'gp3' | 'gp2' | 'io2' | 'st1';
    encrypted: boolean;
  }) => OpResult<string>;
  attachVolume: (volumeId: string, instanceId: string, device: string) => OpResult;
  detachVolume: (volumeId: string) => OpResult;
  deleteVolume: (volumeId: string) => OpResult;
  createSnapshot: (volumeId: string, name: string, description: string) => OpResult<string>;
  createAmiFromInstance: (instanceId: string, name: string, description: string) => OpResult<string>;
  createKeyPair: (name: string, keyType: 'rsa' | 'ed25519') => OpResult<string>;
  deleteKeyPair: (name: string) => OpResult;

  // S3
  createBucket: (name: string, encryption?: 'SSE-S3' | 'SSE-KMS' | 'NONE') => OpResult<S3Bucket>;
  deleteBucket: (name: string, force?: boolean) => OpResult;
  uploadObject: (
    bucketName: string,
    key: string,
    content: string,
    contentType?: string,
    storageClass?: 'STANDARD' | 'STANDARD_IA' | 'GLACIER'
  ) => OpResult;
  createFolder: (bucketName: string, folderName: string) => OpResult;
  deleteObject: (bucketName: string, key: string) => OpResult;
  toggleBucketVersioning: (bucketName: string, enabled: boolean) => OpResult;
  setBucketEncryption: (bucketName: string, encryption: 'SSE-S3' | 'SSE-KMS' | 'NONE') => OpResult;
  setBucketPublicAccessBlock: (bucketName: string, block: S3Bucket['blockPublicAccess']) => OpResult;
  setBucketPolicy: (bucketName: string, policyJson: string) => OpResult;
  setBucketWebsite: (bucketName: string, enabled: boolean, indexDoc?: string) => OpResult;
  addLifecycleRule: (bucketName: string, rule: Omit<S3LifecycleRule, 'id'>) => OpResult;
  removeLifecycleRule: (bucketName: string, ruleId: string) => OpResult;
  simulateS3GetObject: (bucketName: string, key: string) => OpResult<string>;

  // IAM
  createIamUser: (params: {
    userName: string;
    consoleAccess: boolean;
    programmaticAccess: boolean;
    groupIds?: string[];
  }) => OpResult<IamUser>;
  deleteIamUser: (userName: string) => OpResult;
  createIamGroup: (groupName: string) => OpResult<IamGroup>;
  addUserToGroup: (userName: string, groupId: string) => OpResult;
  attachPolicyToUser: (userName: string, policyArn: string) => OpResult;
  detachPolicyFromUser: (userName: string, policyArn: string) => OpResult;
  attachPolicyToGroup: (groupId: string, policyArn: string) => OpResult;
  detachPolicyFromGroup: (groupId: string, policyArn: string) => OpResult;
  createIamPolicy: (params: {
    name: string;
    description: string;
    document: IamPolicyDocument;
  }) => OpResult<IamPolicy>;
  updateIamPolicy: (policyArn: string, document: IamPolicyDocument) => OpResult;
  createIamRole: (params: {
    roleName: string;
    description: string;
    trustedService: string;
    attachedPolicyArns?: string[];
  }) => OpResult<IamRole>;
  attachPolicyToRole: (roleName: string, policyArn: string) => OpResult;
  detachPolicyFromRole: (roleName: string, policyArn: string) => OpResult;
  setRoleInlinePolicy: (roleName: string, document: IamPolicyDocument | undefined) => OpResult;
  deleteIamRole: (roleName: string) => OpResult;

  // Lambda
  createLambdaFunction: (params: {
    name: string;
    description: string;
    runtime: LambdaFunction['runtime'];
    roleName: string;
    memoryMb: number;
    timeoutSec: number;
    code?: string;
  }) => OpResult<LambdaFunction>;
  updateLambdaFunction: (
    name: string,
    patch: Partial<Pick<LambdaFunction, 'code' | 'memoryMb' | 'timeoutSec' | 'envVars' | 'vpcId' | 'subnetIds' | 'securityGroupIds' | 'description' | 'runtime'>>
  ) => OpResult;
  addLambdaTrigger: (name: string, type: LambdaFunction['triggers'][0]['type'], sourceArn: string) => OpResult;
  removeLambdaTrigger: (name: string, triggerId: string) => OpResult;
  invokeLambdaFunction: (name: string, payloadJson: string) => OpResult<{ status: string; response: string; logs: string[]; durationMs: number }>;
  deleteLambdaFunction: (name: string) => OpResult;

  // RDS
  createRdsInstance: (params: {
    identifier: string;
    engine: RdsEngine;
    instanceClass: string;
    allocatedStorageGb: number;
    storageEncrypted: boolean;
    multiAz: boolean;
    publiclyAccessible: boolean;
    masterUsername: string;
    dbName: string;
    vpcId: string;
    subnetIds: string[];
    securityGroupIds: string[];
  }) => OpResult<RdsInstance>;
  stopRdsInstance: (identifier: string) => OpResult;
  startRdsInstance: (identifier: string) => OpResult;
  deleteRdsInstance: (identifier: string) => OpResult;
  updateRdsSecurity: (
    identifier: string,
    patch: Partial<Pick<RdsInstance, 'publiclyAccessible' | 'storageEncrypted' | 'securityGroupIds' | 'multiAz'>>
  ) => OpResult;

  // SQS & SNS
  createSqsQueue: (params: {
    name: string;
    type: 'standard' | 'fifo';
    visibilityTimeoutSec: number;
    dlqArn: string | null;
    maxReceiveCount: number;
  }) => OpResult<SqsQueue>;
  sendSqsMessage: (queueName: string, body: string) => OpResult<string>;
  receiveSqsMessages: (queueName: string, maxMessages?: number) => OpResult<{ messageId: string; body: string; receiptHandle: string; receiveCount: number }[]>;
  deleteSqsMessage: (queueName: string, receiptHandle: string) => OpResult;
  deleteSqsQueue: (queueName: string) => OpResult;
  createSnsTopic: (name: string, displayName: string) => OpResult<SnsTopic>;
  subscribeSnsTopic: (topicName: string, protocol: 'sqs' | 'lambda' | 'email' | 'https', endpoint: string) => OpResult;
  publishSnsMessage: (topicName: string, subject: string, message: string) => OpResult<number>;
  deleteSnsTopic: (topicName: string) => OpResult;

  // Secrets Manager
  createSecret: (params: { name: string; description: string; secretString: string; rotationEnabled?: boolean }) => OpResult<SecretResource>;
  updateSecret: (name: string, secretString: string, rotationEnabled?: boolean) => OpResult;
  deleteSecret: (name: string) => OpResult;

  // CloudWatch
  createAlarm: (alarm: Omit<CloudWatchAlarm, 'id' | 'arn' | 'updatedAt' | 'region'>) => OpResult<CloudWatchAlarm>;
  deleteAlarm: (alarmId: string) => OpResult;
  setAlarmState: (alarmId: string, state: CloudWatchAlarm['state']) => OpResult;
  emitLog: (logGroup: string, logStream: string, message: string, level?: 'INFO' | 'WARN' | 'ERROR') => void;

  // Architecture Builder
  saveArchitecture: (arch: Omit<SavedArchitecture, 'id' | 'updatedAt'> & { id?: string }) => SavedArchitecture;
  deleteArchitecture: (archId: string) => void;

  // DevSecOps
  updateDevSecOpsState: (patch: Partial<CloudEnvironmentState['devSecOpsState']>) => void;
}

const seed = createSeedState();

function extractCoreState(s: CloudStore): CloudEnvironmentState {
  return {
    activeRegion: s.activeRegion,
    activePrincipal: s.activePrincipal,
    vpcs: s.vpcs,
    subnets: s.subnets,
    internetGateways: s.internetGateways,
    natGateways: s.natGateways,
    routeTables: s.routeTables,
    securityGroups: s.securityGroups,
    nacls: s.nacls,
    instances: s.instances,
    volumes: s.volumes,
    snapshots: s.snapshots,
    customAmis: s.customAmis,
    keyPairs: s.keyPairs,
    buckets: s.buckets,
    iamUsers: s.iamUsers,
    iamGroups: s.iamGroups,
    iamRoles: s.iamRoles,
    iamPolicies: s.iamPolicies,
    lambdaFunctions: s.lambdaFunctions,
    rdsInstances: s.rdsInstances,
    sqsQueues: s.sqsQueues,
    snsTopics: s.snsTopics,
    secrets: s.secrets,
    alarms: s.alarms,
    logEvents: s.logEvents,
    auditLog: s.auditLog,
    architectures: s.architectures,
    devSecOpsState: s.devSecOpsState,
  };
}

function makeAudit(
  state: CloudStore,
  service: string,
  action: string,
  resourceId: string,
  status: 'SUCCESS' | 'DENIED' | 'ERROR',
  message: string
) {
  return {
    id: genShortId('aud'),
    timestamp: nowIso(),
    service,
    action,
    resourceId,
    region: state.activeRegion,
    principal: state.activePrincipal.name,
    status,
    message,
  };
}

function maybePromptSignup(state: CloudStore): { authModalOpen?: boolean; authPromptReason?: string } {
  if (state.user || state.progress.signupPromptDismissed) return {};
  const score =
    state.progress.resourcesCreated +
    state.progress.completedLabIds.length * 3 +
    state.progress.completedChallengeIds.length * 3;
  if (score === 6 || score === 12) {
    return {
      authModalOpen: true,
      authPromptReason: 'Save your simulated cloud environments and track progress across devices.',
    };
  }
  return {};
}

export const useCloudStore = create<CloudStore>()(
  persist(
    (set, get) => {
      const recordAudit = (
        service: string,
        action: string,
        resourceId: string,
        status: 'SUCCESS' | 'DENIED' | 'ERROR',
        message: string
      ) => {
        set((s) => ({
          auditLog: [makeAudit(s, service, action, resourceId, status, message), ...s.auditLog].slice(0, 200),
          logEvents: [
            {
              id: genShortId('log'),
              logGroup: `/cloudlab/${service.toLowerCase()}`,
              logStream: action,
              timestamp: nowIso(),
              message: `[${status}] ${action} (${resourceId}): ${message}`,
              level: (status === 'SUCCESS' ? 'INFO' : status === 'DENIED' ? 'WARN' : 'ERROR') as 'INFO' | 'WARN' | 'ERROR',
            },
            ...s.logEvents,
          ].slice(0, 300),
        }));
      };

      const checkAuth = (service: string, action: string, resource: string): OpResult => {
        const s = get();
        const res = evaluateIamAccess(extractCoreState(s), {
          principal: s.activePrincipal,
          action,
          resource,
        });
        if (!res.allowed) {
          recordAudit(service, action, resource, 'DENIED', res.reason);
          return { ok: false, errorCode: 'AccessDenied', error: res.reason };
        }
        return { ok: true };
      };

      const bumpResourceCreated = () => {
        set((s) => {
          const updated: CloudStore = {
            ...s,
            progress: {
              ...s.progress,
              resourcesCreated: s.progress.resourcesCreated + 1,
            },
          };
          return {
            progress: updated.progress,
            ...maybePromptSignup(updated),
          };
        });
      };

      return {
        ...seed,
        toasts: [],
        cliDrawerOpen: false,
        user: null,
        authLoading: false,
        sessionChecked: false,
        remoteEnvironments: [],
        envLoading: false,
        envError: null,
        progress: initialProgress,
        snapshotsData: [],
        authModalOpen: false,
        authPromptReason: null,

        // UI & Auth
        setActiveRegion: (region) => set({ activeRegion: region }),
        setActivePrincipal: (principal) => {
          set({ activePrincipal: principal });
          get().pushToast('info', 'Principal Switched', `Now operating as ${principal.type}: ${principal.name}`);
        },
        setCliDrawerOpen: (open) => set({ cliDrawerOpen: open }),
        pushToast: (type, title, message) => {
          const id = genShortId('toast');
          set((s) => ({ toasts: [...s.toasts.slice(-3), { id, type, title, message }] }));
          setTimeout(() => {
            get().dismissToast(id);
          }, 4200);
        },
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
        setAuthModalOpen: (open, reason = null) => set({ authModalOpen: open, authPromptReason: reason }),

        trackServiceVisit: (serviceId) => {
          set((s) => {
            const explored = s.progress.exploredServices.includes(serviceId)
              ? s.progress.exploredServices
              : [...s.progress.exploredServices, serviceId];
            const recent = [serviceId, ...s.progress.recentlyPracticed.filter((id) => id !== serviceId)].slice(0, 6);
            return {
              progress: { ...s.progress, exploredServices: explored, recentlyPracticed: recent },
            };
          });
        },
        toggleFavoriteService: (serviceId) => {
          set((s) => {
            const current = s.progress.favoriteServiceIds ?? [];
            const exists = current.includes(serviceId);
            const next = exists ? current.filter((id) => id !== serviceId) : [...current, serviceId];
            return { progress: { ...s.progress, favoriteServiceIds: next } };
          });
        },
        trackCommandExecuted: () => {
          set((s) => ({
            progress: { ...s.progress, commandsExecuted: s.progress.commandsExecuted + 1 },
          }));
        },
        markLabCompleted: (labId) => {
          set((s) => {
            if (s.progress.completedLabIds.includes(labId)) return s;
            const nextState = {
              ...s,
              progress: { ...s.progress, completedLabIds: [...s.progress.completedLabIds, labId] },
            };
            return { progress: nextState.progress, ...maybePromptSignup(nextState) };
          });
          // Sync to PostgreSQL backend when authenticated
          if (get().user) {
            labsApi.saveProgress({ labId, score: 100 }).catch((err) => {
              if (err instanceof ApiError && err.status === 401) return;
              get().pushToast('warning', 'Lab sync pending', 'Saved locally; backend sync failed.');
            });
          }
        },
        markChallengeCompleted: (challengeId, score) => {
          set((s) => {
            const completed = s.progress.completedChallengeIds.includes(challengeId)
              ? s.progress.completedChallengeIds
              : [...s.progress.completedChallengeIds, challengeId];
            const prevScore = s.progress.challengeScores[challengeId] ?? 0;
            const nextState = {
              ...s,
              progress: {
                ...s.progress,
                completedChallengeIds: completed,
                challengeScores: { ...s.progress.challengeScores, [challengeId]: Math.max(prevScore, score) },
              },
            };
            return { progress: nextState.progress, ...maybePromptSignup(nextState) };
          });
        },
        dismissSignupPrompt: () => {
          set((s) => ({
            authModalOpen: false,
            progress: { ...s.progress, signupPromptDismissed: true },
          }));
        },
        handleSessionExpired: () => {
          if (!get().user) return;
          set({ user: null, remoteEnvironments: [], envError: null });
          get().pushToast('warning', 'Session expired', 'Please sign in again to sync with the backend.');
          set({ authModalOpen: true, authPromptReason: 'Your session expired. Sign in to continue syncing.' });
        },
        restoreSession: async () => {
          setOnUnauthorized(() => get().handleSessionExpired());
          set({ authLoading: true });
          try {
            const { user } = await authApi.me();
            set({ user: { ...user, provider: 'email' }, authLoading: false, sessionChecked: true });
            await Promise.allSettled([
              get().loadRemoteEnvironments(),
              (async () => {
                const { items } = await labsApi.listProgress();
                set((s) => ({
                  progress: {
                    ...s.progress,
                    completedLabIds: Array.from(
                      new Set([...s.progress.completedLabIds, ...items.map((i) => i.labId)])
                    ),
                  },
                }));
              })(),
            ]);
          } catch {
            // 401 or offline backend -> remain safely in anonymous local mode
            set({ user: null, remoteEnvironments: [], authLoading: false, sessionChecked: true });
          }
        },
        syncLabsToBackend: async () => {
          if (!get().user) return;
          const localIds = get().progress.completedLabIds;
          for (const labId of localIds) {
            try {
              await labsApi.saveProgress({ labId, score: 100 });
            } catch {
              // ignore individual lab sync errors
            }
          }
          try {
            const { items } = await labsApi.listProgress();
            set((s) => ({
              progress: {
                ...s.progress,
                completedLabIds: Array.from(
                  new Set([...s.progress.completedLabIds, ...items.map((i) => i.labId)])
                ),
              },
            }));
          } catch {
            // keep local labs intact
          }
        },
        registerAccount: async (name, email, password) => {
          set({ authLoading: true });
          try {
            const { user } = await authApi.register({ name, email, password });
            const authed: CloudLabUser = { ...user, provider: 'email' };
            set({ user: authed, authLoading: false, authModalOpen: false, authPromptReason: null });
            await get().syncLabsToBackend();
            await get().loadRemoteEnvironments();
            get().pushToast('success', 'Account created', `Signed in as ${authed.email} (${authed.role}).`);
            return { ok: true, data: authed };
          } catch (err) {
            set({ authLoading: false });
            const msg = err instanceof ApiError ? err.message : 'Registration failed.';
            return { ok: false, error: msg };
          }
        },
        loginAccount: async (email, password) => {
          set({ authLoading: true });
          try {
            const { user } = await authApi.login({ email, password });
            const authed: CloudLabUser = { ...user, provider: 'email' };
            set({ user: authed, authLoading: false, authModalOpen: false, authPromptReason: null });
            await get().syncLabsToBackend();
            await get().loadRemoteEnvironments();
            get().pushToast('success', 'Signed in', `Welcome back, ${authed.name}.`);
            return { ok: true, data: authed };
          } catch (err) {
            set({ authLoading: false });
            const msg = err instanceof ApiError ? err.message : 'Login failed.';
            return { ok: false, error: msg };
          }
        },
        logoutAccount: async () => {
          try {
            await authApi.logout();
          } catch {
            // still clear local auth state even if network blipped
          }
          set({ user: null, remoteEnvironments: [], envError: null });
          get().pushToast('info', 'Signed out', 'Session revoked on server. Continuing anonymously.');
        },
        loadRemoteEnvironments: async () => {
          if (!get().user) return;
          set({ envLoading: true, envError: null });
          try {
            const res = await environmentsApi.list({ page: 1, limit: 50 });
            set({ remoteEnvironments: res.items, envLoading: false });
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Failed to load environments.';
            set({ envLoading: false, envError: msg });
          }
        },
        createRemoteEnvironment: async (name) => {
          const clean = name.trim();
          if (!clean) return { ok: false, error: 'Environment name is required.' };
          const s = get();
          if (!s.user) return { ok: false, error: 'Sign in to save environments to PostgreSQL.' };
          const core = extractCoreState(s);
          const resources = [
            ...core.vpcs.slice(0, 20).map((v) => ({ service: 'vpc', resourceId: v.id, name: v.name, status: v.state })),
            ...core.instances.slice(0, 30).map((i) => ({ service: 'ec2', resourceId: i.id, name: i.name, status: i.state })),
            ...core.buckets.slice(0, 20).map((b) => ({ service: 's3', resourceId: b.name, name: b.name, status: 'available' })),
            ...core.lambdaFunctions.slice(0, 20).map((f) => ({ service: 'lambda', resourceId: f.name, name: f.name, status: 'active' })),
            ...core.rdsInstances.slice(0, 10).map((d) => ({ service: 'rds', resourceId: d.identifier, name: d.identifier, status: d.state })),
          ];
          try {
            const { environment } = await environmentsApi.create({
              name: clean,
              region: s.activeRegion,
              stateJson: core as unknown as Record<string, unknown>,
              resources,
            });
            set((st) => ({
              remoteEnvironments: [environment, ...st.remoteEnvironments],
              envError: null,
            }));
            get().pushToast('success', 'Saved to PostgreSQL', `Environment "${environment.name}" persisted.`);
            return { ok: true, data: environment };
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Failed to save environment.';
            get().pushToast('error', 'Save failed', msg);
            return { ok: false, error: msg };
          }
        },
        updateRemoteEnvironment: async (id, patch) => {
          try {
            const { environment } = await environmentsApi.update(id, patch);
            set((st) => ({
              remoteEnvironments: st.remoteEnvironments.map((e) =>
                e.id === id ? { ...e, name: environment.name, region: environment.region, updatedAt: environment.updatedAt } : e
              ),
            }));
            get().pushToast('success', 'Environment updated', `Updated "${environment.name}".`);
            return { ok: true };
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Failed to update environment.';
            get().pushToast('error', 'Update failed', msg);
            return { ok: false, error: msg };
          }
        },
        restoreRemoteEnvironment: async (id) => {
          try {
            const { environment } = await environmentsApi.get(id);
            const stateJson = environment.stateJson as Partial<CloudEnvironmentState>;
            if (stateJson && typeof stateJson === 'object' && Array.isArray(stateJson.vpcs)) {
              set((st) => ({ ...st, ...structuredClone(stateJson) }));
              get().pushToast('success', 'Environment loaded', `Loaded "${environment.name}" from PostgreSQL.`);
              return { ok: true };
            }
            return { ok: false, error: 'Saved environment contains no simulator snapshot.' };
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Failed to load environment.';
            get().pushToast('error', 'Load failed', msg);
            return { ok: false, error: msg };
          }
        },
        deleteRemoteEnvironment: async (id) => {
          try {
            await environmentsApi.remove(id);
            set((st) => ({
              remoteEnvironments: st.remoteEnvironments.filter((e) => e.id !== id),
            }));
            get().pushToast('info', 'Environment deleted', 'Removed from PostgreSQL.');
            return { ok: true };
          } catch (err) {
            const msg = err instanceof ApiError ? err.message : 'Failed to delete environment.';
            get().pushToast('error', 'Delete failed', msg);
            return { ok: false, error: msg };
          }
        },
        signIn: (name, email, provider) => {
          const user: CloudLabUser = {
            id: genShortId('usr'),
            name: name.trim() || email.split('@')[0],
            email: email.trim(),
            role: 'LEARNER',
            provider,
            createdAt: nowIso(),
          };
          set({ user, authModalOpen: false, authPromptReason: null });
        },
        signOut: () => {
          void get().logoutAccount();
        },
        saveSnapshot: (name) => {
          if (!name.trim()) return { ok: false, error: 'Snapshot name is required.' };
          const s = get();
          const core = extractCoreState(s);
          const count =
            core.vpcs.length +
            core.instances.length +
            core.buckets.length +
            core.lambdaFunctions.length +
            core.rdsInstances.length;
          const meta: SavedSnapshot = {
            id: genShortId('snap'),
            name: name.trim(),
            createdAt: nowIso(),
            resourceCount: count,
          };
          set({ snapshotsData: [{ meta, state: structuredClone(core) }, ...s.snapshotsData] });
          return { ok: true, data: meta };
        },
        restoreSnapshot: (snapshotId) => {
          const found = get().snapshotsData.find((sn) => sn.meta.id === snapshotId);
          if (!found) return { ok: false, error: 'Snapshot not found.' };
          set({ ...structuredClone(found.state) });
          return { ok: true };
        },
        deleteSnapshot: (snapshotId) => {
          set((s) => ({ snapshotsData: s.snapshotsData.filter((sn) => sn.meta.id !== snapshotId) }));
        },
        resetEnvironment: () => {
          const fresh = createSeedState();
          set({ ...fresh });
          get().pushToast('info', 'Environment Reset', 'Restored default simulated AWS sandbox state.');
        },
        applyStatePatch: (patch) => {
          set((s) => ({ ...s, ...patch }));
        },

        // --- VPC & NETWORKING ---
        createVpc: ({ name, cidrBlock, dnsHostnames = true }) => {
          const auth = checkAuth('VPC', 'ec2:CreateVpc', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          if (!isValidCidr(cidrBlock)) return { ok: false, error: 'Invalid IPv4 CIDR block (e.g., 10.1.0.0/16).' };
          const s = get();
          const id = genId('vpc');
          const vpc: VpcResource = {
            id,
            arn: genArn('ec2', s.activeRegion, `vpc/${id}`),
            name: name.trim() || id,
            cidrBlock: cidrBlock.trim(),
            region: s.activeRegion,
            state: 'available',
            isDefault: false,
            dnsHostnames,
            createdAt: nowIso(),
            tags: [],
          };
          const mainRtId = genId('rtb');
          const naclId = genId('acl');
          const sgId = genId('sg');
          set({
            vpcs: [...s.vpcs, vpc],
            routeTables: [
              ...s.routeTables,
              {
                id: mainRtId,
                arn: genArn('ec2', s.activeRegion, `route-table/${mainRtId}`),
                name: `${vpc.name}-main-rt`,
                vpcId: id,
                isMain: true,
                routes: [{ destinationCidr: vpc.cidrBlock, targetType: 'local', targetId: 'local', state: 'active' }],
                associatedSubnetIds: [],
                createdAt: nowIso(),
              },
            ],
            nacls: [
              ...s.nacls,
              {
                id: naclId,
                arn: genArn('ec2', s.activeRegion, `network-acl/${naclId}`),
                name: `${vpc.name}-default-nacl`,
                vpcId: id,
                isDefault: true,
                associatedSubnetIds: [],
                inboundRules: [{ ruleNumber: 100, protocol: '-1', fromPort: 0, toPort: 65535, cidrBlock: '0.0.0.0/0', action: 'allow' }],
                outboundRules: [{ ruleNumber: 100, protocol: '-1', fromPort: 0, toPort: 65535, cidrBlock: '0.0.0.0/0', action: 'allow' }],
                createdAt: nowIso(),
              },
            ],
            securityGroups: [
              ...s.securityGroups,
              {
                id: sgId,
                arn: genArn('ec2', s.activeRegion, `security-group/${sgId}`),
                name: 'default',
                description: `Default VPC security group for ${vpc.name}`,
                vpcId: id,
                region: s.activeRegion,
                inboundRules: [],
                outboundRules: [{ id: genShortId('sgr'), protocol: '-1', fromPort: 0, toPort: 65535, sourceCidr: '0.0.0.0/0', description: 'Allow all outbound' }],
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('VPC', 'CreateVpc', id, 'SUCCESS', `Created VPC ${vpc.name} (${vpc.cidrBlock})`);
          bumpResourceCreated();
          return { ok: true, data: vpc };
        },
        deleteVpc: (vpcId) => {
          const auth = checkAuth('VPC', 'ec2:DeleteVpc', `arn:aws:ec2:${get().activeRegion}:${SIMULATED_ACCOUNT_ID}:vpc/${vpcId}`);
          if (!auth.ok) return auth;
          const s = get();
          if (s.instances.some((i) => i.vpcId === vpcId && i.state !== 'terminated')) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete VPC: running/stopped EC2 instances exist in this VPC.' };
          }
          if (s.rdsInstances.some((r) => r.vpcId === vpcId)) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete VPC: RDS instances exist in this VPC.' };
          }
          if (s.subnets.some((sub) => sub.vpcId === vpcId)) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete VPC: delete all subnets inside this VPC first.' };
          }
          if (s.internetGateways.some((g) => g.vpcId === vpcId)) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete VPC: detach Internet Gateways first.' };
          }
          set({
            vpcs: s.vpcs.filter((v) => v.id !== vpcId),
            routeTables: s.routeTables.filter((r) => r.vpcId !== vpcId),
            nacls: s.nacls.filter((n) => n.vpcId !== vpcId),
            securityGroups: s.securityGroups.filter((sg) => sg.vpcId !== vpcId),
          });
          recordAudit('VPC', 'DeleteVpc', vpcId, 'SUCCESS', `Deleted VPC ${vpcId}`);
          return { ok: true };
        },
        createSubnet: ({ name, vpcId, cidrBlock, availabilityZone, mapPublicIpOnLaunch }) => {
          const auth = checkAuth('VPC', 'ec2:CreateSubnet', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const s = get();
          const vpc = s.vpcs.find((v) => v.id === vpcId);
          if (!vpc) return { ok: false, error: 'Selected VPC does not exist.' };
          if (!isValidCidr(cidrBlock)) return { ok: false, error: 'Invalid subnet CIDR block.' };
          const id = genId('subnet');
          const sub = {
            id,
            arn: genArn('ec2', vpc.region, `subnet/${id}`),
            name: name.trim() || id,
            vpcId,
            cidrBlock: cidrBlock.trim(),
            availabilityZone,
            mapPublicIpOnLaunch,
            state: 'available' as const,
            createdAt: nowIso(),
            tags: [],
          };
          set({ subnets: [...s.subnets, sub] });
          recordAudit('VPC', 'CreateSubnet', id, 'SUCCESS', `Created subnet ${sub.name} (${sub.cidrBlock}) in ${vpc.name}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        deleteSubnet: (subnetId) => {
          const s = get();
          if (s.instances.some((i) => i.subnetId === subnetId && i.state !== 'terminated')) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete subnet: active EC2 instances are attached.' };
          }
          if (s.natGateways.some((n) => n.subnetId === subnetId && n.state !== 'deleted')) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Cannot delete subnet: NAT Gateway resides in this subnet.' };
          }
          set({
            subnets: s.subnets.filter((sub) => sub.id !== subnetId),
            routeTables: s.routeTables.map((rt) => ({
              ...rt,
              associatedSubnetIds: rt.associatedSubnetIds.filter((id) => id !== subnetId),
            })),
          });
          recordAudit('VPC', 'DeleteSubnet', subnetId, 'SUCCESS', `Deleted subnet ${subnetId}`);
          return { ok: true };
        },
        createIgw: (name) => {
          const s = get();
          const id = genId('igw');
          set({
            internetGateways: [
              ...s.internetGateways,
              {
                id,
                arn: genArn('ec2', s.activeRegion, `internet-gateway/${id}`),
                name: name.trim() || id,
                vpcId: null,
                region: s.activeRegion,
                state: 'detached',
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('VPC', 'CreateInternetGateway', id, 'SUCCESS', `Created Internet Gateway ${name || id}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        attachIgw: (igwId, vpcId) => {
          const s = get();
          if (s.internetGateways.some((g) => g.vpcId === vpcId && g.id !== igwId)) {
            return { ok: false, error: 'VPC already has an Internet Gateway attached.' };
          }
          set({
            internetGateways: s.internetGateways.map((g) =>
              g.id === igwId ? { ...g, vpcId, state: 'attached' } : g
            ),
          });
          recordAudit('VPC', 'AttachInternetGateway', igwId, 'SUCCESS', `Attached ${igwId} to ${vpcId}`);
          return { ok: true };
        },
        detachIgw: (igwId) => {
          set((s) => ({
            internetGateways: s.internetGateways.map((g) =>
              g.id === igwId ? { ...g, vpcId: null, state: 'detached' } : g
            ),
          }));
          recordAudit('VPC', 'DetachInternetGateway', igwId, 'SUCCESS', `Detached ${igwId}`);
          return { ok: true };
        },
        createNatGateway: (name, subnetId) => {
          const s = get();
          const subnet = s.subnets.find((sub) => sub.id === subnetId);
          if (!subnet) return { ok: false, error: 'Subnet not found.' };
          if (!isSubnetPublic(extractCoreState(s), subnetId)) {
            return { ok: false, error: 'NAT Gateway must be placed in a public subnet (with a route to an IGW).' };
          }
          const id = genId('nat');
          set({
            natGateways: [
              ...s.natGateways,
              {
                id,
                arn: genArn('ec2', s.activeRegion, `natgateway/${id}`),
                name: name.trim() || id,
                vpcId: subnet.vpcId,
                subnetId,
                publicIp: genPublicIp(),
                state: 'available',
                region: s.activeRegion,
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('VPC', 'CreateNatGateway', id, 'SUCCESS', `Created NAT Gateway ${name || id} in ${subnet.name}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        createRouteTable: (name, vpcId) => {
          const s = get();
          const vpc = s.vpcs.find((v) => v.id === vpcId);
          if (!vpc) return { ok: false, error: 'VPC not found.' };
          const id = genId('rtb');
          set({
            routeTables: [
              ...s.routeTables,
              {
                id,
                arn: genArn('ec2', vpc.region, `route-table/${id}`),
                name: name.trim() || id,
                vpcId,
                isMain: false,
                routes: [{ destinationCidr: vpc.cidrBlock, targetType: 'local', targetId: 'local', state: 'active' }],
                associatedSubnetIds: [],
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('VPC', 'CreateRouteTable', id, 'SUCCESS', `Created route table ${name || id}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        addRoute: (routeTableId, route) => {
          if (!isValidCidr(route.destinationCidr)) return { ok: false, error: 'Invalid destination CIDR.' };
          set((s) => ({
            routeTables: s.routeTables.map((rt) => {
              if (rt.id !== routeTableId) return rt;
              const filtered = rt.routes.filter((r) => r.destinationCidr !== route.destinationCidr);
              return { ...rt, routes: [...filtered, route] };
            }),
          }));
          recordAudit('VPC', 'CreateRoute', routeTableId, 'SUCCESS', `Added route ${route.destinationCidr} -> ${route.targetId}`);
          return { ok: true };
        },
        removeRoute: (routeTableId, destinationCidr) => {
          set((s) => ({
            routeTables: s.routeTables.map((rt) =>
              rt.id === routeTableId
                ? { ...rt, routes: rt.routes.filter((r) => r.destinationCidr !== destinationCidr || r.targetType === 'local') }
                : rt
            ),
          }));
          return { ok: true };
        },
        associateSubnetRouteTable: (subnetId, routeTableId) => {
          set((s) => ({
            routeTables: s.routeTables.map((rt) => {
              const without = rt.associatedSubnetIds.filter((id) => id !== subnetId);
              if (rt.id === routeTableId) return { ...rt, associatedSubnetIds: [...without, subnetId] };
              return { ...rt, associatedSubnetIds: without };
            }),
          }));
          recordAudit('VPC', 'AssociateRouteTable', routeTableId, 'SUCCESS', `Associated subnet ${subnetId} with ${routeTableId}`);
          return { ok: true };
        },
        createSecurityGroup: ({ name, description, vpcId }) => {
          const auth = checkAuth('VPC', 'ec2:CreateSecurityGroup', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const s = get();
          if (!name.trim()) return { ok: false, error: 'Security group name is required.' };
          const id = genId('sg');
          set({
            securityGroups: [
              ...s.securityGroups,
              {
                id,
                arn: genArn('ec2', s.activeRegion, `security-group/${id}`),
                name: name.trim(),
                description: description.trim() || 'Custom security group',
                vpcId,
                region: s.activeRegion,
                inboundRules: [],
                outboundRules: [{ id: genShortId('sgr'), protocol: '-1', fromPort: 0, toPort: 65535, sourceCidr: '0.0.0.0/0', description: 'All outbound' }],
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('VPC', 'CreateSecurityGroup', id, 'SUCCESS', `Created security group ${name}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        addSgRule: (sgId, direction, rule) => {
          if (!isValidCidr(rule.sourceCidr)) return { ok: false, error: 'Invalid CIDR block (e.g., 0.0.0.0/0 or 10.0.0.0/16).' };
          const fullRule: SecurityGroupRule = { ...rule, id: genShortId('sgr') };
          set((s) => ({
            securityGroups: s.securityGroups.map((sg) => {
              if (sg.id !== sgId) return sg;
              return direction === 'inbound'
                ? { ...sg, inboundRules: [...sg.inboundRules, fullRule] }
                : { ...sg, outboundRules: [...sg.outboundRules, fullRule] };
            }),
          }));
          recordAudit('VPC', direction === 'inbound' ? 'AuthorizeSecurityGroupIngress' : 'AuthorizeSecurityGroupEgress', sgId, 'SUCCESS', `Added ${rule.protocol}:${rule.fromPort}-${rule.toPort} ${rule.sourceCidr}`);
          return { ok: true };
        },
        removeSgRule: (sgId, direction, ruleId) => {
          set((s) => ({
            securityGroups: s.securityGroups.map((sg) => {
              if (sg.id !== sgId) return sg;
              return direction === 'inbound'
                ? { ...sg, inboundRules: sg.inboundRules.filter((r) => r.id !== ruleId) }
                : { ...sg, outboundRules: sg.outboundRules.filter((r) => r.id !== ruleId) };
            }),
          }));
          recordAudit('VPC', 'RevokeSecurityGroupRule', sgId, 'SUCCESS', `Removed rule ${ruleId}`);
          return { ok: true };
        },
        deleteSecurityGroup: (sgId) => {
          const s = get();
          if (s.instances.some((i) => i.securityGroupIds.includes(sgId) && i.state !== 'terminated')) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Security group is attached to an active EC2 instance.' };
          }
          if (s.rdsInstances.some((r) => r.securityGroupIds.includes(sgId))) {
            return { ok: false, errorCode: 'DependencyViolation', error: 'Security group is attached to an RDS instance.' };
          }
          set({ securityGroups: s.securityGroups.filter((sg) => sg.id !== sgId) });
          return { ok: true };
        },
        updateNaclRules: (naclId, direction, rules) => {
          set((s) => ({
            nacls: s.nacls.map((n) =>
              n.id === naclId
                ? direction === 'inbound'
                  ? { ...n, inboundRules: rules }
                  : { ...n, outboundRules: rules }
                : n
            ),
          }));
          recordAudit('VPC', 'UpdateNetworkAcl', naclId, 'SUCCESS', `Updated ${direction} rules`);
          return { ok: true };
        },

        // --- EC2 ---
        launchInstance: (params) => {
          const auth = checkAuth('EC2', 'ec2:RunInstances', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const s = get();
          const subnet = s.subnets.find((sub) => sub.id === params.subnetId);
          if (!subnet) return { ok: false, error: 'Selected subnet does not exist.' };
          const ami =
            AMI_OPTIONS.find((a) => a.id === params.amiId) ??
            s.customAmis.find((a) => a.id === params.amiId);
          const amiName = ami ? ami.name : params.amiId;
          const itype = INSTANCE_TYPES.find((t) => t.type === params.instanceType) ?? INSTANCE_TYPES[0];
          const id = genId('i');
          const usedIps = s.instances.filter((i) => i.subnetId === subnet.id).map((i) => i.privateIp);
          const privateIp = genPrivateIp(subnet.cidrBlock, usedIps);
          const wantsPublic = params.assignPublicIp ?? subnet.mapPublicIpOnLaunch;
          const publicIp = wantsPublic ? genPublicIp() : null;
          const now = nowIso();
          const rootSize = params.rootVolumeSizeGb ?? 8;

          const instance: Ec2Instance = {
            id,
            arn: genArn('ec2', s.activeRegion, `instance/${id}`),
            name: params.name.trim() || id,
            amiId: params.amiId,
            amiName,
            instanceType: itype.type,
            vcpu: itype.vcpu,
            memoryGb: itype.memoryGb,
            region: s.activeRegion,
            availabilityZone: subnet.availabilityZone,
            vpcId: subnet.vpcId,
            subnetId: subnet.id,
            securityGroupIds: params.securityGroupIds,
            keyPairName: params.keyPairName,
            iamRoleName: params.iamRoleName,
            privateIp,
            publicIp,
            state: 'running',
            rootVolumeSizeGb: rootSize,
            userData: params.userData ?? '',
            launchedAt: now,
            logs: [
              { timestamp: now, message: `[    0.000000] Booting ${amiName} (${itype.type})` },
              { timestamp: now, message: `[    0.842100] Assigned private IP ${privateIp}${publicIp ? ` / public IP ${publicIp}` : ''}` },
              { timestamp: now, message: `[    1.421000] Attached root volume (${rootSize} GiB gp3)` },
              ...(params.userData ? [{ timestamp: now, message: `[    2.001200] cloud-init: Executed user-data script` }] : []),
              { timestamp: now, message: `[    2.640000] Status checks passed (2/2)` },
            ],
            tags: [],
          };

          const rootVolId = genId('vol');
          set({
            instances: [instance, ...s.instances],
            volumes: [
              ...s.volumes,
              {
                id: rootVolId,
                arn: genArn('ec2', s.activeRegion, `volume/${rootVolId}`),
                name: `${instance.name}-root`,
                region: s.activeRegion,
                availabilityZone: subnet.availabilityZone,
                sizeGb: rootSize,
                volumeType: 'gp3',
                encrypted: true,
                state: 'in-use',
                attachedInstanceId: id,
                device: '/dev/xvda',
                createdAt: now,
              },
            ],
          });
          recordAudit('EC2', 'RunInstances', id, 'SUCCESS', `Launched ${instance.name} (${itype.type}) in ${subnet.name}`);
          bumpResourceCreated();
          return { ok: true, data: instance };
        },
        startInstance: (instanceId) => {
          const auth = checkAuth('EC2', 'ec2:StartInstances', genArn('ec2', get().activeRegion, `instance/${instanceId}`));
          if (!auth.ok) return auth;
          const s = get();
          const inst = s.instances.find((i) => i.id === instanceId);
          if (!inst) return { ok: false, errorCode: 'InvalidInstanceID.NotFound', error: `The instance ID '${instanceId}' does not exist.` };
          if (inst.state === 'terminated') {
            return { ok: false, errorCode: 'IncorrectInstanceState', error: `The instance '${instanceId}' is not in a state from which it can be started (current state: terminated).` };
          }
          if (inst.state === 'running') {
            return { ok: true };
          }
          const subnet = s.subnets.find((sub) => sub.id === inst.subnetId);
          const now = nowIso();
          set({
            instances: s.instances.map((i) =>
              i.id === instanceId
                ? {
                    ...i,
                    state: 'running',
                    publicIp: i.publicIp ?? (subnet?.mapPublicIpOnLaunch ? genPublicIp() : null),
                    logs: [...i.logs, { timestamp: now, message: '[   0.000000] Instance started by user' }],
                  }
                : i
            ),
          });
          recordAudit('EC2', 'StartInstances', instanceId, 'SUCCESS', `Started instance ${inst.name}`);
          return { ok: true };
        },
        stopInstance: (instanceId) => {
          const auth = checkAuth('EC2', 'ec2:StopInstances', genArn('ec2', get().activeRegion, `instance/${instanceId}`));
          if (!auth.ok) return auth;
          const inst = get().instances.find((i) => i.id === instanceId);
          if (!inst) return { ok: false, errorCode: 'InvalidInstanceID.NotFound', error: `The instance ID '${instanceId}' does not exist.` };
          if (inst.state === 'terminated') {
            return { ok: false, errorCode: 'IncorrectInstanceState', error: `Cannot stop terminated instance '${instanceId}'.` };
          }
          set((s) => ({
            instances: s.instances.map((i) =>
              i.id === instanceId
                ? { ...i, state: 'stopped', logs: [...i.logs, { timestamp: nowIso(), message: '[   0.000000] Instance stopped cleanly' }] }
                : i
            ),
          }));
          recordAudit('EC2', 'StopInstances', instanceId, 'SUCCESS', `Stopped instance ${inst.name}`);
          return { ok: true };
        },
        rebootInstance: (instanceId) => {
          const inst = get().instances.find((i) => i.id === instanceId);
          if (!inst) return { ok: false, errorCode: 'InvalidInstanceID.NotFound', error: `Instance '${instanceId}' not found.` };
          if (inst.state !== 'running') {
            return { ok: false, errorCode: 'IncorrectInstanceState', error: `Only running instances can be rebooted (current: ${inst.state}).` };
          }
          set((s) => ({
            instances: s.instances.map((i) =>
              i.id === instanceId
                ? { ...i, logs: [...i.logs, { timestamp: nowIso(), message: '[   0.000000] System reboot completed successfully' }] }
                : i
            ),
          }));
          recordAudit('EC2', 'RebootInstances', instanceId, 'SUCCESS', `Rebooted instance ${inst.name}`);
          return { ok: true };
        },
        terminateInstance: (instanceId) => {
          const auth = checkAuth('EC2', 'ec2:TerminateInstances', genArn('ec2', get().activeRegion, `instance/${instanceId}`));
          if (!auth.ok) return auth;
          const inst = get().instances.find((i) => i.id === instanceId);
          if (!inst) return { ok: false, errorCode: 'InvalidInstanceID.NotFound', error: `Instance '${instanceId}' not found.` };
          set((s) => ({
            instances: s.instances.map((i) =>
              i.id === instanceId
                ? { ...i, state: 'terminated', publicIp: null, logs: [...i.logs, { timestamp: nowIso(), message: '[   0.000000] Instance terminated; ephemeral resources released' }] }
                : i
            ),
            volumes: s.volumes.map((v) =>
              v.attachedInstanceId === instanceId ? { ...v, state: 'available', attachedInstanceId: null, device: null } : v
            ),
          }));
          recordAudit('EC2', 'TerminateInstances', instanceId, 'SUCCESS', `Terminated instance ${inst.name}`);
          return { ok: true };
        },
        updateInstanceSecurityGroups: (instanceId, sgIds) => {
          set((s) => ({
            instances: s.instances.map((i) => (i.id === instanceId ? { ...i, securityGroupIds: sgIds } : i)),
          }));
          recordAudit('EC2', 'ModifyInstanceAttribute', instanceId, 'SUCCESS', `Updated security groups`);
          return { ok: true };
        },
        createVolume: (params) => {
          const s = get();
          const id = genId('vol');
          set({
            volumes: [
              ...s.volumes,
              {
                id,
                arn: genArn('ec2', s.activeRegion, `volume/${id}`),
                name: params.name.trim() || id,
                region: s.activeRegion,
                availabilityZone: params.availabilityZone,
                sizeGb: params.sizeGb,
                volumeType: params.volumeType,
                encrypted: params.encrypted,
                state: 'available',
                attachedInstanceId: null,
                device: null,
                createdAt: nowIso(),
              },
            ],
          });
          recordAudit('EC2', 'CreateVolume', id, 'SUCCESS', `Created ${params.sizeGb} GiB ${params.volumeType} volume`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        attachVolume: (volumeId, instanceId, device) => {
          const s = get();
          const vol = s.volumes.find((v) => v.id === volumeId);
          const inst = s.instances.find((i) => i.id === instanceId);
          if (!vol || !inst) return { ok: false, error: 'Volume or instance not found.' };
          if (vol.availabilityZone !== inst.availabilityZone) {
            return { ok: false, error: `AZ mismatch: volume is in ${vol.availabilityZone}, instance is in ${inst.availabilityZone}.` };
          }
          set({
            volumes: s.volumes.map((v) =>
              v.id === volumeId ? { ...v, state: 'in-use', attachedInstanceId: instanceId, device } : v
            ),
          });
          recordAudit('EC2', 'AttachVolume', volumeId, 'SUCCESS', `Attached ${volumeId} to ${instanceId} at ${device}`);
          return { ok: true };
        },
        detachVolume: (volumeId) => {
          set((s) => ({
            volumes: s.volumes.map((v) =>
              v.id === volumeId ? { ...v, state: 'available', attachedInstanceId: null, device: null } : v
            ),
          }));
          return { ok: true };
        },
        deleteVolume: (volumeId) => {
          const vol = get().volumes.find((v) => v.id === volumeId);
          if (vol?.state === 'in-use') return { ok: false, error: 'Cannot delete volume while attached to an instance.' };
          set((s) => ({ volumes: s.volumes.filter((v) => v.id !== volumeId) }));
          return { ok: true };
        },
        createSnapshot: (volumeId, name, description) => {
          const s = get();
          const vol = s.volumes.find((v) => v.id === volumeId);
          if (!vol) return { ok: false, error: 'Volume not found.' };
          const id = genId('snap');
          set({
            snapshots: [
              {
                id,
                arn: genArn('ec2', s.activeRegion, `snapshot/${id}`),
                name: name.trim() || `${vol.name}-snap`,
                volumeId,
                volumeSizeGb: vol.sizeGb,
                region: s.activeRegion,
                state: 'completed',
                description,
                createdAt: nowIso(),
              },
              ...s.snapshots,
            ],
          });
          recordAudit('EC2', 'CreateSnapshot', id, 'SUCCESS', `Snapshot of ${volumeId} completed`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        createAmiFromInstance: (instanceId, name, description) => {
          const s = get();
          const inst = s.instances.find((i) => i.id === instanceId);
          if (!inst) return { ok: false, error: 'Instance not found.' };
          const id = genId('ami');
          set({
            customAmis: [
              {
                id,
                arn: genArn('ec2', s.activeRegion, `image/${id}`),
                name: name.trim() || `${inst.name}-ami`,
                sourceInstanceId: instanceId,
                region: s.activeRegion,
                state: 'available',
                description,
                createdAt: nowIso(),
              },
              ...s.customAmis,
            ],
          });
          recordAudit('EC2', 'CreateImage', id, 'SUCCESS', `Created AMI ${name || id} from ${instanceId}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        createKeyPair: (name, keyType) => {
          if (!name.trim()) return { ok: false, error: 'Key pair name is required.' };
          const s = get();
          if (s.keyPairs.some((k) => k.name === name.trim())) {
            return { ok: false, error: `Key pair '${name}' already exists.` };
          }
          const id = genId('key');
          set({
            keyPairs: [
              ...s.keyPairs,
              { id, name: name.trim(), region: s.activeRegion, keyType, fingerprint: genFingerprint(), createdAt: nowIso() },
            ],
          });
          recordAudit('EC2', 'CreateKeyPair', id, 'SUCCESS', `Created ${keyType.toUpperCase()} key pair ${name}`);
          bumpResourceCreated();
          return { ok: true, data: id };
        },
        deleteKeyPair: (name) => {
          set((s) => ({ keyPairs: s.keyPairs.filter((k) => k.name !== name) }));
          return { ok: true };
        },

        // --- S3 ---
        createBucket: (name, encryption = 'SSE-S3') => {
          const auth = checkAuth('S3', 's3:CreateBucket', `arn:aws:s3:::${name}`);
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const clean = name.trim().toLowerCase();
          if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(clean)) {
            return { ok: false, error: 'Bucket name must be 3-63 chars, lowercase letters, numbers, dots, or hyphens.' };
          }
          if (get().buckets.some((b) => b.name === clean)) {
            return { ok: false, errorCode: 'BucketAlreadyExists', error: `Bucket '${clean}' already exists.` };
          }
          const bucket: S3Bucket = {
            name: clean,
            arn: `arn:aws:s3:::${clean}`,
            region: get().activeRegion,
            versioningEnabled: false,
            encryption,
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
            objects: [],
            createdAt: nowIso(),
          };
          set((s) => ({ buckets: [bucket, ...s.buckets] }));
          recordAudit('S3', 'CreateBucket', clean, 'SUCCESS', `Created bucket s3://${clean}`);
          bumpResourceCreated();
          return { ok: true, data: bucket };
        },
        deleteBucket: (name, force = false) => {
          const auth = checkAuth('S3', 's3:DeleteBucket', `arn:aws:s3:::${name}`);
          if (!auth.ok) return auth;
          const bucket = get().buckets.find((b) => b.name === name);
          if (!bucket) return { ok: false, errorCode: 'NoSuchBucket', error: `The specified bucket '${name}' does not exist.` };
          if (!force && bucket.objects.length > 0) {
            return { ok: false, errorCode: 'BucketNotEmpty', error: `The bucket '${name}' is not empty. Empty it first or pass --force.` };
          }
          set((s) => ({ buckets: s.buckets.filter((b) => b.name !== name) }));
          recordAudit('S3', 'DeleteBucket', name, 'SUCCESS', `Deleted bucket s3://${name}`);
          return { ok: true };
        },
        uploadObject: (bucketName, key, content, contentType = 'text/plain', storageClass = 'STANDARD') => {
          const auth = checkAuth('S3', 's3:PutObject', `arn:aws:s3:::${bucketName}/${key}`);
          if (!auth.ok) return auth;
          const cleanKey = key.trim().replace(/^\/+/, '');
          if (!cleanKey) return { ok: false, error: 'Object key cannot be empty.' };
          const s = get();
          const bucket = s.buckets.find((b) => b.name === bucketName);
          if (!bucket) return { ok: false, errorCode: 'NoSuchBucket', error: `Bucket '${bucketName}' not found.` };
          const newObj = {
            key: cleanKey,
            sizeBytes: new Blob([content]).size,
            contentType,
            content,
            etag: genEtag(),
            versionId: bucket.versioningEnabled ? genShortId('v') : 'null',
            lastModified: nowIso(),
            isLatest: true,
            storageClass,
          };
          set({
            buckets: s.buckets.map((b) => {
              if (b.name !== bucketName) return b;
              const existing = b.versioningEnabled
                ? b.objects.map((o) => (o.key === cleanKey ? { ...o, isLatest: false } : o))
                : b.objects.filter((o) => o.key !== cleanKey);
              return { ...b, objects: [newObj, ...existing] };
            }),
          });
          recordAudit('S3', 'PutObject', `${bucketName}/${cleanKey}`, 'SUCCESS', `Uploaded ${cleanKey} (${newObj.sizeBytes} bytes)`);
          bumpResourceCreated();
          return { ok: true };
        },
        createFolder: (bucketName, folderName) => {
          const clean = folderName.trim().replace(/^\/+|\/+$/g, '') + '/';
          if (clean === '/') return { ok: false, error: 'Folder name required.' };
          set((s) => ({
            buckets: s.buckets.map((b) =>
              b.name === bucketName
                ? {
                    ...b,
                    objects: [
                      {
                        key: clean,
                        sizeBytes: 0,
                        contentType: 'application/x-directory',
                        content: '',
                        etag: genEtag(),
                        versionId: 'null',
                        lastModified: nowIso(),
                        isFolder: true,
                        isLatest: true,
                        storageClass: 'STANDARD',
                      },
                      ...b.objects,
                    ],
                  }
                : b
            ),
          }));
          return { ok: true };
        },
        deleteObject: (bucketName, key) => {
          const auth = checkAuth('S3', 's3:DeleteObject', `arn:aws:s3:::${bucketName}/${key}`);
          if (!auth.ok) return auth;
          set((s) => ({
            buckets: s.buckets.map((b) =>
              b.name === bucketName ? { ...b, objects: b.objects.filter((o) => o.key !== key) } : b
            ),
          }));
          recordAudit('S3', 'DeleteObject', `${bucketName}/${key}`, 'SUCCESS', `Deleted object ${key}`);
          return { ok: true };
        },
        toggleBucketVersioning: (bucketName, enabled) => {
          set((s) => ({
            buckets: s.buckets.map((b) => (b.name === bucketName ? { ...b, versioningEnabled: enabled } : b)),
          }));
          recordAudit('S3', 'PutBucketVersioning', bucketName, 'SUCCESS', `Versioning ${enabled ? 'Enabled' : 'Suspended'}`);
          return { ok: true };
        },
        setBucketEncryption: (bucketName, encryption) => {
          set((s) => ({
            buckets: s.buckets.map((b) => (b.name === bucketName ? { ...b, encryption } : b)),
          }));
          return { ok: true };
        },
        setBucketPublicAccessBlock: (bucketName, blockPublicAccess) => {
          set((s) => ({
            buckets: s.buckets.map((b) => (b.name === bucketName ? { ...b, blockPublicAccess } : b)),
          }));
          recordAudit('S3', 'PutPublicAccessBlock', bucketName, 'SUCCESS', `Updated public access block settings`);
          return { ok: true };
        },
        setBucketPolicy: (bucketName, policyJson) => {
          if (policyJson.trim()) {
            try {
              JSON.parse(policyJson);
            } catch {
              return { ok: false, error: 'Invalid JSON syntax in bucket policy.' };
            }
          }
          set((s) => ({
            buckets: s.buckets.map((b) => (b.name === bucketName ? { ...b, bucketPolicy: policyJson } : b)),
          }));
          recordAudit('S3', 'PutBucketPolicy', bucketName, 'SUCCESS', `Updated bucket policy`);
          return { ok: true };
        },
        setBucketWebsite: (bucketName, enabled, indexDoc = 'index.html') => {
          set((s) => ({
            buckets: s.buckets.map((b) =>
              b.name === bucketName ? { ...b, staticWebsiteEnabled: enabled, websiteIndexDoc: indexDoc } : b
            ),
          }));
          recordAudit('S3', 'PutBucketWebsite', bucketName, 'SUCCESS', `Static website hosting ${enabled ? 'enabled' : 'disabled'}`);
          return { ok: true };
        },
        addLifecycleRule: (bucketName, rule) => {
          set((s) => ({
            buckets: s.buckets.map((b) =>
              b.name === bucketName
                ? { ...b, lifecycleRules: [...b.lifecycleRules, { ...rule, id: genShortId('lc') }] }
                : b
            ),
          }));
          return { ok: true };
        },
        removeLifecycleRule: (bucketName, ruleId) => {
          set((s) => ({
            buckets: s.buckets.map((b) =>
              b.name === bucketName ? { ...b, lifecycleRules: b.lifecycleRules.filter((r) => r.id !== ruleId) } : b
            ),
          }));
          return { ok: true };
        },
        simulateS3GetObject: (bucketName, key) => {
          const s = get();
          const bucket = s.buckets.find((b) => b.name === bucketName);
          if (!bucket) return { ok: false, errorCode: 'NoSuchBucket', error: `Bucket '${bucketName}' not found.` };
          const obj = bucket.objects.find((o) => o.key === key && o.isLatest !== false);
          if (!obj) return { ok: false, errorCode: 'NoSuchKey', error: `Object '${key}' not found in ${bucketName}.` };
          const publicRead = isBucketPubliclyReadable(bucket.bucketPolicy, bucket.blockPublicAccess.blockPublicPolicy);
          if (publicRead) {
            return { ok: true, data: obj.content };
          }
          const auth = evaluateIamAccess(extractCoreState(s), {
            principal: s.activePrincipal,
            action: 's3:GetObject',
            resource: `arn:aws:s3:::${bucketName}/${key}`,
          });
          if (!auth.allowed) {
            return { ok: false, errorCode: 'AccessDenied', error: `HTTP 403 AccessDenied: ${auth.reason}` };
          }
          return { ok: true, data: obj.content };
        },

        // --- IAM ---
        createIamUser: ({ userName, consoleAccess, programmaticAccess, groupIds = [] }) => {
          const auth = checkAuth('IAM', 'iam:CreateUser', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const clean = userName.trim();
          if (!clean) return { ok: false, error: 'User name is required.' };
          if (get().iamUsers.some((u) => u.userName === clean)) {
            return { ok: false, errorCode: 'EntityAlreadyExists', error: `IAM user '${clean}' already exists.` };
          }
          const user: IamUser = {
            id: genShortId('usr'),
            arn: genArn('iam', '', `user/${clean}`),
            userName: clean,
            consoleAccess,
            programmaticAccess,
            accessKeyId: programmaticAccess ? genAccessKeyId() : undefined,
            groupIds,
            attachedPolicyArns: [],
            createdAt: nowIso(),
          };
          set((s) => ({ iamUsers: [...s.iamUsers, user] }));
          recordAudit('IAM', 'CreateUser', clean, 'SUCCESS', `Created IAM user ${clean}`);
          bumpResourceCreated();
          return { ok: true, data: user };
        },
        deleteIamUser: (userName) => {
          set((s) => ({ iamUsers: s.iamUsers.filter((u) => u.userName !== userName) }));
          recordAudit('IAM', 'DeleteUser', userName, 'SUCCESS', `Deleted IAM user ${userName}`);
          return { ok: true };
        },
        createIamGroup: (groupName) => {
          const clean = groupName.trim();
          if (!clean) return { ok: false, error: 'Group name is required.' };
          const grp: IamGroup = {
            id: genShortId('grp'),
            arn: genArn('iam', '', `group/${clean}`),
            groupName: clean,
            attachedPolicyArns: [],
            createdAt: nowIso(),
          };
          set((s) => ({ iamGroups: [...s.iamGroups, grp] }));
          recordAudit('IAM', 'CreateGroup', clean, 'SUCCESS', `Created IAM group ${clean}`);
          bumpResourceCreated();
          return { ok: true, data: grp };
        },
        addUserToGroup: (userName, groupId) => {
          set((s) => ({
            iamUsers: s.iamUsers.map((u) =>
              u.userName === userName && !u.groupIds.includes(groupId)
                ? { ...u, groupIds: [...u.groupIds, groupId] }
                : u
            ),
          }));
          return { ok: true };
        },
        attachPolicyToUser: (userName, policyArn) => {
          set((s) => ({
            iamUsers: s.iamUsers.map((u) =>
              u.userName === userName && !u.attachedPolicyArns.includes(policyArn)
                ? { ...u, attachedPolicyArns: [...u.attachedPolicyArns, policyArn] }
                : u
            ),
          }));
          recordAudit('IAM', 'AttachUserPolicy', userName, 'SUCCESS', `Attached ${policyArn}`);
          return { ok: true };
        },
        detachPolicyFromUser: (userName, policyArn) => {
          set((s) => ({
            iamUsers: s.iamUsers.map((u) =>
              u.userName === userName
                ? { ...u, attachedPolicyArns: u.attachedPolicyArns.filter((a) => a !== policyArn) }
                : u
            ),
          }));
          return { ok: true };
        },
        attachPolicyToGroup: (groupId, policyArn) => {
          set((s) => ({
            iamGroups: s.iamGroups.map((g) =>
              g.id === groupId && !g.attachedPolicyArns.includes(policyArn)
                ? { ...g, attachedPolicyArns: [...g.attachedPolicyArns, policyArn] }
                : g
            ),
          }));
          return { ok: true };
        },
        detachPolicyFromGroup: (groupId, policyArn) => {
          set((s) => ({
            iamGroups: s.iamGroups.map((g) =>
              g.id === groupId
                ? { ...g, attachedPolicyArns: g.attachedPolicyArns.filter((a) => a !== policyArn) }
                : g
            ),
          }));
          return { ok: true };
        },
        createIamPolicy: ({ name, description, document }) => {
          if (!name.trim()) return { ok: false, error: 'Policy name required.' };
          const pol: IamPolicy = {
            id: genShortId('pol'),
            arn: genArn('iam', '', `policy/${name.trim()}`),
            name: name.trim(),
            description: description.trim() || 'Customer managed policy',
            isAwsManaged: false,
            document,
            createdAt: nowIso(),
          };
          set((s) => ({ iamPolicies: [...s.iamPolicies, pol] }));
          recordAudit('IAM', 'CreatePolicy', pol.name, 'SUCCESS', `Created policy ${pol.name}`);
          bumpResourceCreated();
          return { ok: true, data: pol };
        },
        updateIamPolicy: (policyArn, document) => {
          set((s) => ({
            iamPolicies: s.iamPolicies.map((p) => (p.arn === policyArn ? { ...p, document } : p)),
          }));
          recordAudit('IAM', 'CreatePolicyVersion', policyArn, 'SUCCESS', `Updated policy document`);
          return { ok: true };
        },
        createIamRole: ({ roleName, description, trustedService, attachedPolicyArns = [] }) => {
          if (!roleName.trim()) return { ok: false, error: 'Role name required.' };
          if (get().iamRoles.some((r) => r.roleName === roleName.trim())) {
            return { ok: false, error: `Role '${roleName}' already exists.` };
          }
          const role: IamRole = {
            id: genShortId('role'),
            arn: genArn('iam', '', `role/${roleName.trim()}`),
            roleName: roleName.trim(),
            description: description.trim() || 'Custom IAM role',
            trustedService,
            attachedPolicyArns,
            createdAt: nowIso(),
          };
          set((s) => ({ iamRoles: [...s.iamRoles, role] }));
          recordAudit('IAM', 'CreateRole', role.roleName, 'SUCCESS', `Created IAM role ${role.roleName} trusted by ${trustedService}`);
          bumpResourceCreated();
          return { ok: true, data: role };
        },
        attachPolicyToRole: (roleName, policyArn) => {
          set((s) => ({
            iamRoles: s.iamRoles.map((r) =>
              r.roleName === roleName && !r.attachedPolicyArns.includes(policyArn)
                ? { ...r, attachedPolicyArns: [...r.attachedPolicyArns, policyArn] }
                : r
            ),
          }));
          recordAudit('IAM', 'AttachRolePolicy', roleName, 'SUCCESS', `Attached ${policyArn}`);
          return { ok: true };
        },
        detachPolicyFromRole: (roleName, policyArn) => {
          set((s) => ({
            iamRoles: s.iamRoles.map((r) =>
              r.roleName === roleName
                ? { ...r, attachedPolicyArns: r.attachedPolicyArns.filter((a) => a !== policyArn) }
                : r
            ),
          }));
          recordAudit('IAM', 'DetachRolePolicy', roleName, 'SUCCESS', `Detached ${policyArn}`);
          return { ok: true };
        },
        setRoleInlinePolicy: (roleName, document) => {
          set((s) => ({
            iamRoles: s.iamRoles.map((r) => (r.roleName === roleName ? { ...r, inlinePolicy: document } : r)),
          }));
          recordAudit('IAM', 'PutRolePolicy', roleName, 'SUCCESS', `Updated inline policy on ${roleName}`);
          return { ok: true };
        },
        deleteIamRole: (roleName) => {
          set((s) => ({ iamRoles: s.iamRoles.filter((r) => r.roleName !== roleName) }));
          return { ok: true };
        },

        // --- LAMBDA ---
        createLambdaFunction: (params) => {
          const auth = checkAuth('Lambda', 'lambda:CreateFunction', '*');
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const s = get();
          if (!params.name.trim()) return { ok: false, error: 'Function name is required.' };
          if (s.lambdaFunctions.some((f) => f.name === params.name.trim())) {
            return { ok: false, error: `Function '${params.name}' already exists.` };
          }
          const isPy = params.runtime.startsWith('python');
          const defaultCode = isPy
            ? `# Simulated Python handler (returns dict preview)\nreturn {\n  "statusCode": 200,\n  "body": { "message": "Hello from ${params.name}", "event": event }\n}`
            : `console.log("Invoked ${params.name} with event:", JSON.stringify(event));\nreturn {\n  statusCode: 200,\n  body: { message: "Hello from ${params.name}!", input: event }\n};`;
          const fn: LambdaFunction = {
            id: genShortId('fn'),
            arn: genArn('lambda', s.activeRegion, `function:${params.name.trim()}`),
            name: params.name.trim(),
            description: params.description.trim(),
            runtime: params.runtime,
            handler: isPy ? 'lambda_function.lambda_handler' : 'index.handler',
            memoryMb: params.memoryMb,
            timeoutSec: params.timeoutSec,
            roleName: params.roleName,
            region: s.activeRegion,
            vpcId: null,
            subnetIds: [],
            securityGroupIds: [],
            envVars: [],
            code: params.code ?? defaultCode,
            triggers: [],
            invocations: [],
            lastModified: nowIso(),
          };
          set({ lambdaFunctions: [fn, ...s.lambdaFunctions] });
          recordAudit('Lambda', 'CreateFunction', fn.name, 'SUCCESS', `Created Lambda ${fn.name} (${fn.runtime})`);
          bumpResourceCreated();
          return { ok: true, data: fn };
        },
        updateLambdaFunction: (name, patch) => {
          set((s) => ({
            lambdaFunctions: s.lambdaFunctions.map((f) =>
              f.name === name ? { ...f, ...patch, lastModified: nowIso() } : f
            ),
          }));
          recordAudit('Lambda', 'UpdateFunctionConfiguration', name, 'SUCCESS', `Updated function ${name}`);
          return { ok: true };
        },
        addLambdaTrigger: (name, type, sourceArn) => {
          set((s) => ({
            lambdaFunctions: s.lambdaFunctions.map((f) =>
              f.name === name
                ? { ...f, triggers: [...f.triggers, { id: genShortId('trg'), type, sourceArn, enabled: true }] }
                : f
            ),
          }));
          recordAudit('Lambda', 'AddEventSourceMapping', name, 'SUCCESS', `Added ${type} trigger`);
          return { ok: true };
        },
        removeLambdaTrigger: (name, triggerId) => {
          set((s) => ({
            lambdaFunctions: s.lambdaFunctions.map((f) =>
              f.name === name ? { ...f, triggers: f.triggers.filter((t) => t.id !== triggerId) } : f
            ),
          }));
          return { ok: true };
        },
        invokeLambdaFunction: (name, payloadJson) => {
          const auth = checkAuth('Lambda', 'lambda:InvokeFunction', genArn('lambda', get().activeRegion, `function:${name}`));
          if (!auth.ok) return { ok: false, error: auth.error, errorCode: auth.errorCode };
          const s = get();
          const fn = s.lambdaFunctions.find((f) => f.name === name);
          if (!fn) return { ok: false, errorCode: 'ResourceNotFoundException', error: `Function '${name}' not found.` };

          let eventObj: Record<string, unknown> = {};
          try {
            eventObj = JSON.parse(payloadJson || '{}');
          } catch {
            return { ok: false, error: 'Test event payload must be valid JSON.' };
          }

          const envObj: Record<string, string> = {};
          fn.envVars.forEach((ev) => {
            envObj[ev.key] = ev.value;
          });

          const logs: string[] = [];
          const requestId = genUuid();
          const start = performance.now();
          let status: 'SUCCESS' | 'ERROR' | 'TIMEOUT' = 'SUCCESS';
          let response = '';

          logs.push(`START RequestId: ${requestId} Version: $LATEST`);

          try {
            if (fn.runtime.startsWith('nodejs')) {
              const fakeConsole = {
                log: (...args: unknown[]) => logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')),
                warn: (...args: unknown[]) => logs.push(`WARN: ${args.map(String).join(' ')}`),
                error: (...args: unknown[]) => logs.push(`ERROR: ${args.map(String).join(' ')}`),
              };
              const runner = new Function('event', 'env', 'console', `"use strict";\n${fn.code}`);
              const res = runner(eventObj, envObj, fakeConsole);
              response = JSON.stringify(res ?? { statusCode: 200, body: null }, null, 2);
            } else {
              // Safe simulated Python preview execution
              logs.push(`[Simulated ${fn.runtime}] Executed ${fn.handler}`);
              response = JSON.stringify(
                { statusCode: 200, body: { runtime: fn.runtime, message: `Executed ${fn.name}`, event: eventObj, env: envObj } },
                null,
                2
              );
            }
          } catch (err) {
            status = 'ERROR';
            const msg = err instanceof Error ? err.message : String(err);
            logs.push(`ERROR Invoke Error: ${msg}`);
            response = JSON.stringify({ errorType: 'FunctionError', errorMessage: msg }, null, 2);
          }

          const durationMs = Math.max(1, Math.round(performance.now() - start) + Math.floor(Math.random() * 14) + 3);
          const memoryUsedMb = Math.min(fn.memoryMb, 42 + Math.floor(Math.random() * 28));
          logs.push(`END RequestId: ${requestId}`);
          logs.push(`REPORT RequestId: ${requestId}\tDuration: ${durationMs} ms\tBilled Duration: ${durationMs + 1} ms\tMemory Size: ${fn.memoryMb} MB\tMax Memory Used: ${memoryUsedMb} MB`);

          const invocation = {
            id: genShortId('inv'),
            timestamp: nowIso(),
            requestId,
            status,
            durationMs,
            memoryUsedMb,
            event: payloadJson,
            response,
            logs,
          };

          set({
            lambdaFunctions: s.lambdaFunctions.map((f) =>
              f.name === name ? { ...f, invocations: [invocation, ...f.invocations].slice(0, 20) } : f
            ),
          });
          recordAudit('Lambda', 'Invoke', name, status === 'SUCCESS' ? 'SUCCESS' : 'ERROR', `Invoked ${name} (${durationMs}ms) -> ${status}`);
          return { ok: true, data: { status, response, logs, durationMs } };
        },
        deleteLambdaFunction: (name) => {
          set((s) => ({ lambdaFunctions: s.lambdaFunctions.filter((f) => f.name !== name) }));
          recordAudit('Lambda', 'DeleteFunction', name, 'SUCCESS', `Deleted Lambda ${name}`);
          return { ok: true };
        },

        // --- RDS ---
        createRdsInstance: (params) => {
          const s = get();
          if (!params.identifier.trim()) return { ok: false, error: 'DB instance identifier is required.' };
          if (s.rdsInstances.some((r) => r.identifier === params.identifier.trim())) {
            return { ok: false, error: `DB instance '${params.identifier}' already exists.` };
          }
          const eng = RDS_ENGINES.find((e) => e.id === params.engine) ?? RDS_ENGINES[0];
          const id = genShortId('db');
          const db: RdsInstance = {
            id,
            identifier: params.identifier.trim(),
            arn: genArn('rds', s.activeRegion, `db:${params.identifier.trim()}`),
            engine: params.engine,
            engineVersion: eng.version,
            instanceClass: params.instanceClass,
            allocatedStorageGb: params.allocatedStorageGb,
            storageEncrypted: params.storageEncrypted,
            multiAz: params.multiAz,
            publiclyAccessible: params.publiclyAccessible,
            masterUsername: params.masterUsername.trim() || 'admin',
            dbName: params.dbName.trim() || 'appdb',
            endpoint: `${params.identifier.trim()}.${genShortId('cl').slice(3)}.${s.activeRegion}.rds.amazonaws.com`,
            port: eng.port,
            region: s.activeRegion,
            vpcId: params.vpcId,
            subnetIds: params.subnetIds,
            securityGroupIds: params.securityGroupIds,
            state: 'available',
            backupRetentionDays: 7,
            createdAt: nowIso(),
          };
          set({ rdsInstances: [db, ...s.rdsInstances] });
          recordAudit('RDS', 'CreateDBInstance', db.identifier, 'SUCCESS', `Created ${db.engine} instance ${db.identifier}`);
          bumpResourceCreated();
          return { ok: true, data: db };
        },
        stopRdsInstance: (identifier) => {
          set((s) => ({
            rdsInstances: s.rdsInstances.map((r) => (r.identifier === identifier ? { ...r, state: 'stopped' } : r)),
          }));
          return { ok: true };
        },
        startRdsInstance: (identifier) => {
          set((s) => ({
            rdsInstances: s.rdsInstances.map((r) => (r.identifier === identifier ? { ...r, state: 'available' } : r)),
          }));
          return { ok: true };
        },
        deleteRdsInstance: (identifier) => {
          set((s) => ({ rdsInstances: s.rdsInstances.filter((r) => r.identifier !== identifier) }));
          recordAudit('RDS', 'DeleteDBInstance', identifier, 'SUCCESS', `Deleted RDS ${identifier}`);
          return { ok: true };
        },
        updateRdsSecurity: (identifier, patch) => {
          set((s) => ({
            rdsInstances: s.rdsInstances.map((r) => (r.identifier === identifier ? { ...r, ...patch } : r)),
          }));
          return { ok: true };
        },

        // --- SQS & SNS ---
        createSqsQueue: ({ name, type, visibilityTimeoutSec, dlqArn, maxReceiveCount }) => {
          const s = get();
          let clean = name.trim();
          if (!clean) return { ok: false, error: 'Queue name is required.' };
          if (type === 'fifo' && !clean.endsWith('.fifo')) clean += '.fifo';
          if (s.sqsQueues.some((q) => q.name === clean)) {
            return { ok: false, error: `Queue '${clean}' already exists.` };
          }
          const q: SqsQueue = {
            name: clean,
            url: `https://sqs.${s.activeRegion}.amazonaws.com/${SIMULATED_ACCOUNT_ID}/${clean}`,
            arn: genArn('sqs', s.activeRegion, clean),
            region: s.activeRegion,
            type,
            visibilityTimeoutSec,
            messageRetentionSec: 345600,
            dlqArn,
            maxReceiveCount,
            messages: [],
            createdAt: nowIso(),
          };
          set({ sqsQueues: [...s.sqsQueues, q] });
          recordAudit('SQS', 'CreateQueue', clean, 'SUCCESS', `Created ${type} queue ${clean}`);
          bumpResourceCreated();
          return { ok: true, data: q };
        },
        sendSqsMessage: (queueName, body) => {
          const msgId = genUuid();
          set((s) => ({
            sqsQueues: s.sqsQueues.map((q) =>
              q.name === queueName
                ? {
                    ...q,
                    messages: [
                      ...q.messages,
                      {
                        messageId: msgId,
                        body,
                        sentAt: nowIso(),
                        receiveCount: 0,
                        visibleAfter: 0,
                        receiptHandle: genUuid(),
                      },
                    ],
                  }
                : q
            ),
          }));
          recordAudit('SQS', 'SendMessage', queueName, 'SUCCESS', `Queued message ${msgId.slice(0, 8)}`);
          return { ok: true, data: msgId };
        },
        receiveSqsMessages: (queueName, maxMessages = 5) => {
          const s = get();
          const q = s.sqsQueues.find((x) => x.name === queueName);
          if (!q) return { ok: false, error: `Queue '${queueName}' not found.` };
          const now = Date.now();
          const visible = q.messages.filter((m) => m.visibleAfter <= now).slice(0, maxMessages);
          const movedToDlq: typeof visible = [];
          const updatedMsgs = q.messages
            .map((m) => {
              if (!visible.some((v) => v.messageId === m.messageId)) return m;
              const nextCount = m.receiveCount + 1;
              if (q.dlqArn && nextCount > q.maxReceiveCount) {
                movedToDlq.push({ ...m, receiveCount: nextCount });
                return null;
              }
              return { ...m, receiveCount: nextCount, visibleAfter: now + q.visibilityTimeoutSec * 1000 };
            })
            .filter((m): m is NonNullable<typeof m> => m !== null);

          set({
            sqsQueues: s.sqsQueues.map((queue) => {
              if (queue.name === queueName) return { ...queue, messages: updatedMsgs };
              if (q.dlqArn && queue.arn === q.dlqArn && movedToDlq.length > 0) {
                return {
                  ...queue,
                  messages: [...queue.messages, ...movedToDlq.map((m) => ({ ...m, visibleAfter: 0 }))],
                };
              }
              return queue;
            }),
          });
          return {
            ok: true,
            data: visible.map((m) => ({
              messageId: m.messageId,
              body: m.body,
              receiptHandle: m.receiptHandle,
              receiveCount: m.receiveCount + 1,
            })),
          };
        },
        deleteSqsMessage: (queueName, receiptHandle) => {
          set((s) => ({
            sqsQueues: s.sqsQueues.map((q) =>
              q.name === queueName
                ? { ...q, messages: q.messages.filter((m) => m.receiptHandle !== receiptHandle) }
                : q
            ),
          }));
          return { ok: true };
        },
        deleteSqsQueue: (queueName) => {
          set((s) => ({ sqsQueues: s.sqsQueues.filter((q) => q.name !== queueName) }));
          return { ok: true };
        },
        createSnsTopic: (name, displayName) => {
          const s = get();
          const clean = name.trim();
          if (!clean) return { ok: false, error: 'Topic name is required.' };
          if (s.snsTopics.some((t) => t.name === clean)) return { ok: false, error: `Topic '${clean}' already exists.` };
          const topic: SnsTopic = {
            name: clean,
            arn: genArn('sns', s.activeRegion, clean),
            region: s.activeRegion,
            displayName: displayName.trim() || clean,
            subscriptions: [],
            publishedCount: 0,
            createdAt: nowIso(),
          };
          set({ snsTopics: [...s.snsTopics, topic] });
          recordAudit('SNS', 'CreateTopic', clean, 'SUCCESS', `Created SNS topic ${clean}`);
          bumpResourceCreated();
          return { ok: true, data: topic };
        },
        subscribeSnsTopic: (topicName, protocol, endpoint) => {
          if (!endpoint.trim()) return { ok: false, error: 'Subscription endpoint required.' };
          set((s) => ({
            snsTopics: s.snsTopics.map((t) =>
              t.name === topicName
                ? {
                    ...t,
                    subscriptions: [
                      ...t.subscriptions,
                      { id: genShortId('sub'), protocol, endpoint: endpoint.trim(), status: 'Confirmed' },
                    ],
                  }
                : t
            ),
          }));
          recordAudit('SNS', 'Subscribe', topicName, 'SUCCESS', `Subscribed ${protocol}:${endpoint}`);
          return { ok: true };
        },
        publishSnsMessage: (topicName, subject, message) => {
          const s = get();
          const topic = s.snsTopics.find((t) => t.name === topicName);
          if (!topic) return { ok: false, error: `Topic '${topicName}' not found.` };
          let delivered = 0;
          for (const sub of topic.subscriptions) {
            delivered++;
            if (sub.protocol === 'sqs') {
              const targetQ = s.sqsQueues.find((q) => q.arn === sub.endpoint || q.name === sub.endpoint);
              if (targetQ) {
                get().sendSqsMessage(
                  targetQ.name,
                  JSON.stringify({ Type: 'Notification', TopicArn: topic.arn, Subject: subject, Message: message })
                );
              }
            } else if (sub.protocol === 'lambda') {
              const targetFn = s.lambdaFunctions.find((f) => f.arn === sub.endpoint || f.name === sub.endpoint);
              if (targetFn) {
                get().invokeLambdaFunction(
                  targetFn.name,
                  JSON.stringify({ Records: [{ Sns: { Subject: subject, Message: message, TopicArn: topic.arn } }] })
                );
              }
            }
          }
          set((st) => ({
            snsTopics: st.snsTopics.map((t) =>
              t.name === topicName ? { ...t, publishedCount: t.publishedCount + 1 } : t
            ),
          }));
          recordAudit('SNS', 'Publish', topicName, 'SUCCESS', `Published message to ${delivered} subscriber(s)`);
          return { ok: true, data: delivered };
        },
        deleteSnsTopic: (topicName) => {
          set((s) => ({ snsTopics: s.snsTopics.filter((t) => t.name !== topicName) }));
          return { ok: true };
        },

        // --- SECRETS MANAGER ---
        createSecret: ({ name, description, secretString, rotationEnabled = false }) => {
          const s = get();
          const clean = name.trim();
          if (!clean) return { ok: false, error: 'Secret name is required.' };
          if (s.secrets.some((sec) => sec.name === clean)) {
            return { ok: false, error: `Secret '${clean}' already exists.` };
          }
          const secret: SecretResource = {
            id: genShortId('sec'),
            arn: genArn('secretsmanager', s.activeRegion, `secret:${clean}-${genShortId('r').slice(2, 8)}`),
            name: clean,
            description: description.trim(),
            region: s.activeRegion,
            secretString,
            kmsKeyId: 'alias/aws/secretsmanager',
            rotationEnabled,
            lastChanged: nowIso(),
            createdAt: nowIso(),
          };
          set({ secrets: [secret, ...s.secrets] });
          recordAudit('SecretsManager', 'CreateSecret', clean, 'SUCCESS', `Stored secret ${clean} encrypted with KMS`);
          bumpResourceCreated();
          return { ok: true, data: secret };
        },
        updateSecret: (name, secretString, rotationEnabled) => {
          set((s) => ({
            secrets: s.secrets.map((sec) =>
              sec.name === name
                ? { ...sec, secretString, rotationEnabled: rotationEnabled ?? sec.rotationEnabled, lastChanged: nowIso() }
                : sec
            ),
          }));
          recordAudit('SecretsManager', 'PutSecretValue', name, 'SUCCESS', `Updated secret ${name}`);
          return { ok: true };
        },
        deleteSecret: (name) => {
          set((s) => ({ secrets: s.secrets.filter((sec) => sec.name !== name) }));
          return { ok: true };
        },

        // --- CLOUDWATCH ---
        createAlarm: (alarm) => {
          const id = genShortId('alm');
          const full: CloudWatchAlarm = {
            ...alarm,
            id,
            arn: genArn('cloudwatch', get().activeRegion, `alarm:${alarm.name}`),
            region: get().activeRegion,
            updatedAt: nowIso(),
          };
          set((s) => ({ alarms: [full, ...s.alarms] }));
          recordAudit('CloudWatch', 'PutMetricAlarm', alarm.name, 'SUCCESS', `Created alarm ${alarm.name} (${alarm.metricName})`);
          bumpResourceCreated();
          return { ok: true, data: full };
        },
        deleteAlarm: (alarmId) => {
          set((s) => ({ alarms: s.alarms.filter((a) => a.id !== alarmId) }));
          return { ok: true };
        },
        setAlarmState: (alarmId, state) => {
          set((s) => ({
            alarms: s.alarms.map((a) => (a.id === alarmId ? { ...a, state, updatedAt: nowIso() } : a)),
          }));
          return { ok: true };
        },
        emitLog: (logGroup, logStream, message, level = 'INFO') => {
          set((s) => ({
            logEvents: [
              { id: genShortId('log'), logGroup, logStream, timestamp: nowIso(), message, level },
              ...s.logEvents,
            ].slice(0, 300),
          }));
        },

        // --- ARCHITECTURES ---
        saveArchitecture: (arch) => {
          const s = get();
          const saved: SavedArchitecture = {
            id: arch.id ?? genShortId('arch'),
            name: arch.name,
            description: arch.description,
            updatedAt: nowIso(),
            nodes: arch.nodes,
            edges: arch.edges,
          };
          const exists = s.architectures.some((a) => a.id === saved.id);
          set({
            architectures: exists
              ? s.architectures.map((a) => (a.id === saved.id ? saved : a))
              : [saved, ...s.architectures],
            progress: exists
              ? s.progress
              : { ...s.progress, diagramsCreated: s.progress.diagramsCreated + 1 },
          });
          recordAudit('ArchitectureBuilder', 'SaveDiagram', saved.id, 'SUCCESS', `Saved architecture "${saved.name}"`);
          return saved;
        },
        deleteArchitecture: (archId) => {
          set((s) => ({ architectures: s.architectures.filter((a) => a.id !== archId) }));
        },

        updateDevSecOpsState: (patch) => {
          set((s) => ({ devSecOpsState: { ...s.devSecOpsState, ...patch } }));
        },
      };
    },
    {
      name: 'cloudlab-sim-state-v1',
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
          return window.localStorage;
        }
        const mem = new Map<string, string>();
        return {
          getItem: (k: string) => mem.get(k) ?? null,
          setItem: (k: string, v: string) => {
            mem.set(k, v);
          },
          removeItem: (k: string) => {
            mem.delete(k);
          },
        };
      }),
      // SECURITY: Never persist `user` or session tokens in localStorage;
      // sessions are restored strictly from the server's HttpOnly cookie via GET /api/auth/me.
      partialize: (state) => ({
        ...extractCoreState(state),
        progress: state.progress,
        snapshotsData: state.snapshotsData,
      }),
    }
  )
);
