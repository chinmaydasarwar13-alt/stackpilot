import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Save,
  RotateCcw,
  Trash2,
  LogOut,
  CheckCircle2,
  ArrowUpRight,
  Database,
  RefreshCw,
  Pencil,
  Check,
  X,
  AlertCircle,
  Loader2,
  Shield,
} from 'lucide-react';
import { useCloudStore } from '../engine/cloudStore';
import { adminApi, ApiError } from '../lib/apiClient';
import { UserRole } from '../types/auth';
import { PRACTICE_LABS } from '../data/labsData';
import { SECURITY_CHALLENGES } from '../data/securityChallenges';
import { SERVICE_CATALOG } from '../data/serviceCatalog';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState } from '../components/common/EmptyState';
import { Skeleton } from '../components/common/Skeleton';

const ALL_ROLES: UserRole[] = ['VIEWER', 'LEARNER', 'INSTRUCTOR', 'ADMIN'];

type AuditItem = Awaited<ReturnType<typeof adminApi.listAudit>>['items'][number];
type AdminUserItem = Awaited<ReturnType<typeof adminApi.listUsers>>['items'][number];

export const DashboardPage: React.FC = () => {
  const store = useCloudStore();
  const {
    user,
    authLoading,
    progress,
    snapshotsData,
    architectures,
    auditLog,
    remoteEnvironments,
    envLoading,
    envError,
  } = store;

  const [snapName, setSnapName] = useState('');
  const [remoteName, setRemoteName] = useState('');
  const [savingRemote, setSavingRemote] = useState(false);
  const [editingEnvId, setEditingEnvId] = useState<string | null>(null);
  const [editingEnvName, setEditingEnvName] = useState('');
  const [busyEnvId, setBusyEnvId] = useState<string | null>(null);

  // Role-gated Admin panel state
  const canViewAudit = user?.role === 'ADMIN' || user?.role === 'INSTRUCTOR';
  const isAdmin = user?.role === 'ADMIN';
  const [adminTab, setAdminTab] = useState<'audit' | 'users'>('audit');
  const [adminAudit, setAdminAudit] = useState<AuditItem[]>([]);
  const [adminAuditPage, setAdminAuditPage] = useState(1);
  const [adminAuditTotalPages, setAdminAuditTotalPages] = useState(1);
  const [adminUsers, setAdminUsers] = useState<AdminUserItem[]>([]);
  const [adminUsersPage, setAdminUsersPage] = useState(1);
  const [adminUsersTotalPages, setAdminUsersTotalPages] = useState(1);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

  const loadAdminAudit = useCallback(async (page: number) => {
    setAdminLoading(true);
    setAdminError(null);
    try {
      const res = await adminApi.listAudit(page, 10);
      setAdminAudit(res.items);
      setAdminAuditPage(res.page);
      setAdminAuditTotalPages(Math.max(1, res.totalPages));
    } catch (err) {
      setAdminError(err instanceof ApiError ? err.message : 'Failed to load backend audit logs.');
    } finally {
      setAdminLoading(false);
    }
  }, []);

  const loadAdminUsers = useCallback(async (page: number) => {
    setAdminLoading(true);
    setAdminError(null);
    try {
      const res = await adminApi.listUsers(page, 10);
      setAdminUsers(res.items);
      setAdminUsersPage(res.page);
      setAdminUsersTotalPages(Math.max(1, res.totalPages));
    } catch (err) {
      setAdminError(err instanceof ApiError ? err.message : 'Failed to load users.');
    } finally {
      setAdminLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canViewAudit && adminTab === 'audit') {
      void loadAdminAudit(adminAuditPage);
    } else if (isAdmin && adminTab === 'users') {
      void loadAdminUsers(adminUsersPage);
    }
  }, [canViewAudit, isAdmin, adminTab, adminAuditPage, adminUsersPage, loadAdminAudit, loadAdminUsers]);

  const handleSaveRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = remoteName.trim();
    if (!clean) return;
    setSavingRemote(true);
    const res = await store.createRemoteEnvironment(clean);
    setSavingRemote(false);
    if (res.ok) setRemoteName('');
  };

  const handleRenameSubmit = async (id: string) => {
    const clean = editingEnvName.trim();
    if (!clean) return;
    setBusyEnvId(id);
    const res = await store.updateRemoteEnvironment(id, { name: clean });
    setBusyEnvId(null);
    if (res.ok) {
      setEditingEnvId(null);
      setEditingEnvName('');
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setUpdatingRoleId(userId);
    setAdminError(null);
    try {
      const { user: updated } = await adminApi.updateRole(userId, role);
      setAdminUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role: updated.role } : u)));
      store.pushToast('success', 'Role updated', `${updated.email} is now ${updated.role}.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update role.';
      setAdminError(msg);
      store.pushToast('error', 'Role update denied', msg);
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const achievements = [
    { id: 'first-res', title: 'Cloud Builder', desc: 'Created a simulated resource', unlocked: progress.resourcesCreated >= 1 },
    { id: 'cli-pro', title: 'CLI Operator', desc: 'Executed 5+ CLI commands', unlocked: progress.commandsExecuted >= 5 },
    { id: 'lab-done', title: 'Lab Graduate', desc: 'Completed 1+ practice lab', unlocked: progress.completedLabIds.length >= 1 },
    { id: 'sec-hero', title: 'SecOps Defender', desc: 'Resolved a security challenge', unlocked: progress.completedChallengeIds.length >= 1 },
    { id: 'architect', title: 'Solutions Architect', desc: 'Saved a diagram', unlocked: progress.diagramsCreated >= 1 },
    { id: 'explorer', title: 'AWS Explorer', desc: 'Visited 5+ consoles', unlocked: progress.exploredServices.length >= 5 },
  ];

  const totalPct = Math.round(
    ((progress.completedLabIds.length + progress.completedChallengeIds.length) /
      (PRACTICE_LABS.length + SECURITY_CHALLENGES.length)) *
      100
  );

  const metrics = [
    { label: 'Mastery', value: `${totalPct}%` },
    { label: 'Explored', value: `${progress.exploredServices.length}/${SERVICE_CATALOG.length}` },
    { label: 'Resources', value: String(progress.resourcesCreated) },
    { label: 'CLI Runs', value: String(progress.commandsExecuted) },
    { label: 'Labs Done', value: `${progress.completedLabIds.length}/${PRACTICE_LABS.length}` },
    { label: 'Challenges', value: `${progress.completedChallengeIds.length}/${SECURITY_CHALLENGES.length}` },
  ];

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">
              {user ? user.name : 'Workspace Progress'}
            </h1>
            {user && (
              <span className="rounded-[2px] border border-line-strong bg-elevated px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide text-accent">
                {user.role}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[12.5px] text-ink-secondary">
            {user
              ? `${user.email} · Authenticated via HttpOnly cookie · Synced to PostgreSQL`
              : `Anonymous local session · ${progress.streakDays} day streak`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {user ? (
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void store.logoutAccount()}
              className="btn-secondary"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                store.setAuthModalOpen(true, 'Sign in to save environments and sync lab progress to PostgreSQL.')
              }
              className="btn-primary"
            >
              Sign in / Create account
            </button>
          )}
        </div>
      </div>

      {/* Unified hairline KPI bar */}
      <div className="grid grid-cols-2 overflow-hidden rounded-[4px] border border-line bg-line gap-px sm:grid-cols-3 lg:grid-cols-6">
        {metrics.map((m) => (
          <div key={m.label} className="bg-panel px-4 py-3.5">
            <div className="text-[11px] font-medium text-ink-muted">{m.label}</div>
            <div className="mt-1 text-[20px] font-semibold tracking-[-0.02em] tabular-nums text-ink">
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* PostgreSQL Saved Environments (Backend Sync) */}
      <section className="card-aws overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-elevated px-4 py-3">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-accent" />
            <div>
              <h2 className="text-[13px] font-semibold text-ink">
                PostgreSQL Cloud Environments
              </h2>
              <p className="text-[11.5px] text-ink-muted">
                Persistent server-side snapshots stored in your StackPilot account.
              </p>
            </div>
          </div>
          {user && (
            <button
              type="button"
              disabled={envLoading}
              onClick={() => void store.loadRemoteEnvironments()}
              className="btn-secondary py-1 text-[12px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${envLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        <div className="p-4 space-y-4">
          {!user ? (
            <EmptyState
              compact
              icon={<Database className="h-5 w-5" />}
              title="Sign in to save environments to PostgreSQL"
              description="Keep practicing anonymously with browser snapshots below, or create a free account to persist your simulated infrastructure in PostgreSQL."
              action={
                <button
                  type="button"
                  onClick={() =>
                    store.setAuthModalOpen(true, 'Sign in or create an account to enable PostgreSQL environment sync.')
                  }
                  className="btn-primary"
                >
                  Sign in / Create account
                </button>
              }
            />
          ) : (
            <>
              <form onSubmit={handleSaveRemote} className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={remoteName}
                  onChange={(e) => setRemoteName(e.target.value)}
                  placeholder="e.g. prod-vpc-baseline"
                  className="input-aws flex-1"
                  disabled={savingRemote}
                  aria-label="Remote environment name"
                />
                <button
                  type="submit"
                  disabled={savingRemote || !remoteName.trim()}
                  className="btn-primary shrink-0 justify-center"
                >
                  {savingRemote ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save current workspace
                </button>
              </form>

              {envError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[3px] border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{envError}</span>
                </div>
              )}

              {envLoading && remoteEnvironments.length === 0 ? (
                <div className="space-y-2 py-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : remoteEnvironments.length === 0 ? (
                <EmptyState
                  compact
                  title="No saved environments yet"
                  description="Save your current simulated VPC, EC2, S3, Lambda, and RDS state to PostgreSQL so you can restore it anytime."
                />
              ) : (
                <div className="overflow-x-auto border border-line rounded-[2px]">
                  <table className="console-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Region</th>
                        <th>Resources</th>
                        <th>Updated</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {remoteEnvironments.map((env) => {
                        const isEditing = editingEnvId === env.id;
                        const isBusy = busyEnvId === env.id;
                        return (
                          <tr key={env.id}>
                            <td className="font-medium text-ink">
                              {isEditing ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    value={editingEnvName}
                                    onChange={(e) => setEditingEnvName(e.target.value)}
                                    className="input-aws py-1 text-[12px] max-w-[220px]"
                                    aria-label="Edit environment name"
                                    autoFocus
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleRenameSubmit(env.id);
                                      if (e.key === 'Escape') setEditingEnvId(null);
                                    }}
                                  />
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleRenameSubmit(env.id)}
                                    className="text-emerald-600 hover:text-emerald-700"
                                    aria-label="Confirm rename"
                                  >
                                    <Check className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingEnvId(null)}
                                    className="text-ink-muted hover:text-ink"
                                    aria-label="Cancel rename"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              ) : (
                                env.name
                              )}
                            </td>
                            <td className="font-mono text-[11.5px] text-ink-secondary">{env.region}</td>
                            <td className="tabular-nums text-[12px] text-ink-secondary">
                              {env._count?.resources ?? 0}
                            </td>
                            <td className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                              {env.updatedAt.slice(0, 16).replace('T', ' ')}
                            </td>
                            <td className="text-right">
                              <div className="inline-flex items-center gap-2.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    setBusyEnvId(env.id);
                                    await store.restoreRemoteEnvironment(env.id);
                                    setBusyEnvId(null);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11.5px] text-accent hover:underline disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3 w-3" /> Load
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingEnvId(env.id);
                                    setEditingEnvName(env.name);
                                  }}
                                  className="text-ink-muted hover:text-ink disabled:opacity-50"
                                  aria-label={`Rename ${env.name}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={async () => {
                                    if (!window.confirm(`Delete environment "${env.name}" from PostgreSQL?`)) return;
                                    setBusyEnvId(env.id);
                                    await store.deleteRemoteEnvironment(env.id);
                                    setBusyEnvId(null);
                                  }}
                                  className="text-ink-muted hover:text-red-500 disabled:opacity-50"
                                  aria-label={`Delete ${env.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* 3-Column Utility Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Local Browser Snapshots */}
        <section className="card-aws p-4 space-y-3">
          <h2 className="text-[12px] font-semibold tracking-[0.02em] text-ink">
            Local Browser Snapshots
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const r = store.saveSnapshot(snapName);
              if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
              else {
                store.pushToast('success', 'Snapshot saved', `Saved "${r.data!.name}".`);
                setSnapName('');
              }
            }}
            className="flex gap-2"
          >
            <input
              value={snapName}
              onChange={(e) => setSnapName(e.target.value)}
              placeholder="vpc-checkpoint"
              className="input-aws"
            />
            <button type="submit" className="btn-primary shrink-0">
              <Save className="h-3.5 w-3.5" /> Save
            </button>
          </form>
          <div className="divide-y divide-line max-h-56 overflow-y-auto">
            {snapshotsData.length === 0 ? (
              <p className="py-4 text-[12px] text-ink-muted">No local snapshots saved yet.</p>
            ) : (
              snapshotsData.map(({ meta }) => (
                <div key={meta.id} className="flex items-center justify-between py-2.5 text-[12px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{meta.name}</div>
                    <div className="text-[11px] tabular-nums text-ink-muted">
                      {meta.resourceCount} resources · {meta.createdAt.slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => {
                        const r = store.restoreSnapshot(meta.id);
                        if (r.ok) store.pushToast('success', 'Restored', `Loaded "${meta.name}".`);
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] text-accent hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Load
                    </button>
                    <button
                      onClick={() => store.deleteSnapshot(meta.id)}
                      className="text-ink-muted hover:text-red-500"
                      aria-label="Delete snapshot"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Achievements */}
        <section className="card-aws p-4 space-y-3">
          <h2 className="text-[12px] font-semibold tracking-[0.02em] text-ink">
            Milestones
          </h2>
          <div className="overflow-hidden rounded-[4px] border border-line bg-line grid grid-cols-1 sm:grid-cols-2 gap-px">
            {achievements.map((a) => (
              <div
                key={a.id}
                className={`bg-inset p-3 text-[12px] ${a.unlocked ? '' : 'opacity-50'}`}
              >
                <div className="flex items-center gap-1.5 font-medium text-ink">
                  {a.unlocked ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <span className="h-3 w-3 rounded-full border border-line-strong shrink-0" />
                  )}
                  <span className="truncate">{a.title}</span>
                </div>
                <div className="mt-1 text-[11px] text-ink-muted">{a.desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Saved Architectures */}
        <section className="card-aws p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold tracking-[0.02em] text-ink">
              Saved Diagrams
            </h2>
            <Link
              to="/architecture"
              className="inline-flex items-center gap-1 text-[11.5px] text-ink-muted hover:text-ink transition-colors"
            >
              Builder <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
          {architectures.length === 0 ? (
            <p className="py-4 text-[12px] text-ink-muted">
              Save a diagram in the Architecture Builder to list it here.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {architectures.map((arch) => (
                <div key={arch.id} className="flex items-center justify-between py-2.5 text-[12px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{arch.name}</div>
                    <div className="text-[11px] tabular-nums text-ink-muted">
                      {arch.nodes.length} nodes · {arch.edges.length} edges
                    </div>
                  </div>
                  <button
                    onClick={() => store.deleteArchitecture(arch.id)}
                    className="text-ink-muted hover:text-red-500"
                    aria-label="Delete diagram"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Role-Gated Admin Console (INSTRUCTOR / ADMIN only) */}
      {canViewAudit && (
        <section className="card-aws overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-elevated px-4 py-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-accent" />
              <h2 className="text-[13px] font-semibold text-ink">
                Administration Console
              </h2>
              <span className="rounded-[2px] border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                RBAC enforced on API
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAdminTab('audit')}
                className={adminTab === 'audit' ? 'btn-primary py-1 text-[12px]' : 'btn-secondary py-1 text-[12px]'}
              >
                Backend Audit Log
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminTab('users')}
                  className={adminTab === 'users' ? 'btn-primary py-1 text-[12px]' : 'btn-secondary py-1 text-[12px]'}
                >
                  Users &amp; Roles
                </button>
              )}
            </div>
          </div>

          <div className="p-4 space-y-3">
            {adminError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-[3px] border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{adminError}</span>
              </div>
            )}

            {adminTab === 'audit' ? (
              <>
                <div className="overflow-x-auto border border-line rounded-[2px]">
                  <table className="console-table">
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Action</th>
                        <th>User</th>
                        <th>Status</th>
                        <th>Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminLoading ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-[12px] text-ink-muted">
                            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                          </td>
                        </tr>
                      ) : adminAudit.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-[12px] text-ink-muted">
                            No backend audit events recorded yet.
                          </td>
                        </tr>
                      ) : (
                        adminAudit.map((row) => (
                          <tr key={row.id}>
                            <td className="font-mono text-[11px] tabular-nums text-ink-muted">
                              {row.createdAt.slice(0, 19).replace('T', ' ')}
                            </td>
                            <td className="font-mono text-[11.5px] text-accent">{row.action}</td>
                            <td className="text-[12px] text-ink-secondary">
                              {row.user ? `${row.user.email} (${row.user.role})` : 'anonymous'}
                            </td>
                            <td><StatusBadge status={row.status} /></td>
                            <td className="text-[12px] text-ink-secondary max-w-sm truncate">
                              {row.detail ?? '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between text-[12px] text-ink-muted">
                  <span>Page {adminAuditPage} of {adminAuditTotalPages}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={adminAuditPage <= 1 || adminLoading}
                      onClick={() => setAdminAuditPage((p) => Math.max(1, p - 1))}
                      className="btn-secondary py-1 text-[11.5px]"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={adminAuditPage >= adminAuditTotalPages || adminLoading}
                      onClick={() => setAdminAuditPage((p) => p + 1)}
                      className="btn-secondary py-1 text-[11.5px]"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="overflow-x-auto border border-line rounded-[2px]">
                  <table className="console-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Envs</th>
                        <th>Labs</th>
                        <th>Role</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminLoading ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-[12px] text-ink-muted">
                            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
                          </td>
                        </tr>
                      ) : (
                        adminUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="font-medium text-ink">{u.name}</td>
                            <td className="font-mono text-[11.5px] text-ink-secondary">{u.email}</td>
                            <td className="tabular-nums text-[12px]">{u._count.environments}</td>
                            <td className="tabular-nums text-[12px]">{u._count.labProgress}</td>
                            <td>
                              <select
                                value={u.role}
                                disabled={updatingRoleId === u.id}
                                onChange={(e) => void handleRoleChange(u.id, e.target.value as UserRole)}
                                aria-label={`Role for ${u.email}`}
                                className="input-aws py-1 text-[11.5px] font-mono w-32"
                              >
                                {ALL_ROLES.map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between text-[12px] text-ink-muted">
                  <span>Page {adminUsersPage} of {adminUsersTotalPages}</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={adminUsersPage <= 1 || adminLoading}
                      onClick={() => setAdminUsersPage((p) => Math.max(1, p - 1))}
                      className="btn-secondary py-1 text-[11.5px]"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={adminUsersPage >= adminUsersTotalPages || adminLoading}
                      onClick={() => setAdminUsersPage((p) => p + 1)}
                      className="btn-secondary py-1 text-[11.5px]"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* Local Simulator Audit Activity Table */}
      <section className="card-aws overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[12px] font-semibold tracking-[0.02em] text-ink">
            Simulated CloudTrail Activity
          </h2>
          <Link
            to="/console/cloudwatch?tab=audit"
            className="text-[11.5px] text-ink-muted hover:text-ink transition-colors"
          >
            View CloudTrail →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Service</th>
                <th>Action</th>
                <th>Principal</th>
                <th>Status</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {auditLog.slice(0, 8).map((ev) => (
                <tr key={ev.id}>
                  <td className="font-mono text-[11.5px] tabular-nums text-ink-muted">
                    {ev.timestamp.slice(11, 19)}
                  </td>
                  <td className="font-medium text-ink">{ev.service}</td>
                  <td className="font-mono text-[11.5px] text-accent">{ev.action}</td>
                  <td className="text-[12px] text-ink-secondary">{ev.principal}</td>
                  <td><StatusBadge status={ev.status} /></td>
                  <td className="text-[12px] text-ink-secondary max-w-md truncate">{ev.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
