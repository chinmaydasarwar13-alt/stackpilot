import React, { useEffect, useMemo, useState } from 'react';
import { Plus, ShieldCheck, ShieldX, Trash2, UserCheck, Play } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { useCloudStore } from '../../engine/cloudStore';
import { evaluateIamAccess, IamEvalResult, isPolicyOverprivileged } from '../../engine/iamEvaluator';
import { IamPolicyDocument } from '../../types/cloud';

export const IAMConsole: React.FC = () => {
  const store = useCloudStore();
  const { iamUsers, iamGroups, iamRoles, iamPolicies, activePrincipal } = store;

  // O(1) lookup maps to avoid repeated linear .find()/.filter() scans per row
  const policyByArn = useMemo(() => new Map(iamPolicies.map((p) => [p.arn, p])), [iamPolicies]);
  const groupById = useMemo(() => new Map(iamGroups.map((g) => [g.id, g])), [iamGroups]);
  const memberCountByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const u of iamUsers) {
      for (const gid of u.groupIds) counts.set(gid, (counts.get(gid) ?? 0) + 1);
    }
    return counts;
  }, [iamUsers]);

  useEffect(() => {
    store.trackServiceVisit('iam');
  }, []);

  const [tab, setTab] = useState('users');

  // Create User
  const [userModal, setUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserProg, setNewUserProg] = useState(true);

  // Create Role
  const [roleModal, setRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleTrust, setNewRoleTrust] = useState('ec2.amazonaws.com');

  // Create / Edit Policy
  const [polModal, setPolModal] = useState(false);
  const [polName, setPolName] = useState('');
  const [polDesc, setPolDesc] = useState('');
  const [polJson, setPolJson] = useState(
    JSON.stringify(
      {
        Version: '2012-10-17',
        Statement: [{ Sid: 'AllowS3Read', Effect: 'Allow', Action: ['s3:ListBucket', 's3:GetObject'], Resource: '*' }],
      },
      null,
      2
    )
  );
  const [editingPolicyArn, setEditingPolicyArn] = useState<string | null>(null);

  // Policy Simulator
  const [simPrincipal, setSimPrincipal] = useState(iamUsers[0] ? `user:${iamUsers[0].userName}` : 'root:root');
  const [simAction, setSimAction] = useState('s3:DeleteObject');
  const [simResource, setSimResource] = useState('arn:aws:s3:::cloudlab-assets-sandbox/*');
  const [simResult, setSimResult] = useState<IamEvalResult | null>(null);

  const runSimulation = (e: React.FormEvent) => {
    e.preventDefault();
    const [type, name] = simPrincipal.split(':');
    const principal =
      type === 'user'
        ? { type: 'user' as const, name, arn: iamUsers.find((u) => u.userName === name)?.arn ?? '' }
        : type === 'role'
        ? { type: 'role' as const, name, arn: iamRoles.find((r) => r.roleName === name)?.arn ?? '' }
        : { type: 'root' as const, name: 'root', arn: 'arn:aws:iam::123456789012:root' };

    setSimResult(evaluateIamAccess(store, { principal, action: simAction.trim(), resource: simResource.trim() || '*' }));
  };

  return (
    <ConsoleLayout
      serviceName="AWS IAM"
      serviceSubtitle="Identity & Access Management"
      accentColor="#ef4444"
      activeTab={tab}
      onTabChange={setTab}
      navItems={[
        { id: 'users', label: 'Users', badge: iamUsers.length },
        { id: 'groups', label: 'User Groups', badge: iamGroups.length },
        { id: 'roles', label: 'Roles', badge: iamRoles.length },
        { id: 'policies', label: 'Policies', badge: iamPolicies.length },
        { id: 'simulator', label: 'Policy Simulator' },
      ]}
      actions={
        <div className="flex gap-2">
          <button type="button" onClick={() => setUserModal(true)} className="btn-secondary text-xs">
            <Plus className="h-3.5 w-3.5" /> Add User
          </button>
          <button type="button" onClick={() => setRoleModal(true)} className="btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" /> Create Role
          </button>
        </div>
      }
    >
      {/* USERS */}
      {tab === 'users' && (
        <div className="space-y-3">
          <div className="rounded border border-aws-border bg-aws-nav px-3 py-2 text-xs text-slate-300 flex items-center justify-between">
            <span>
              Active session principal: <strong className="text-aws-orange">{activePrincipal.type}: {activePrincipal.name}</strong>
            </span>
            {activePrincipal.type !== 'root' && (
              <button
                onClick={() => store.setActivePrincipal({ type: 'root', name: 'root', arn: 'arn:aws:iam::123456789012:root' })}
                className="text-xs text-sky-400 hover:underline"
              >
                Switch back to root
              </button>
            )}
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>User name</th>
                  <th>Groups</th>
                  <th>Attached Policies</th>
                  <th>Access Key</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {iamUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="font-semibold text-white">{u.userName}</td>
                    <td className="text-xs text-slate-300">
                      {u.groupIds.map((gid) => groupById.get(gid)?.groupName).filter(Boolean).join(', ') || '—'}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {u.attachedPolicyArns.map((arn) => {
                          const p = policyByArn.get(arn);
                          return (
                            <span key={arn} className="inline-flex items-center gap-1 rounded bg-aws-surface border border-aws-border px-1.5 py-0.5 text-[10px] text-slate-200">
                              {p?.name ?? arn.split('/').pop()}
                              <button onClick={() => store.detachPolicyFromUser(u.userName, arn)} className="text-slate-500 hover:text-red-400">×</button>
                            </span>
                          );
                        })}
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              store.attachPolicyToUser(u.userName, e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="rounded border border-aws-border bg-[#0c1424] px-1.5 py-0.5 text-[10px] text-slate-300"
                        >
                          <option value="">+ Attach</option>
                          {iamPolicies.map((p) => (
                            <option key={p.arn} value={p.arn}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="font-mono text-[11px] text-slate-400">{u.accessKeyId ?? 'None'}</td>
                    <td className="flex items-center gap-2">
                      <button
                        onClick={() => store.setActivePrincipal({ type: 'user', name: u.userName, arn: u.arn })}
                        className="text-xs text-emerald-400 hover:underline inline-flex items-center gap-1"
                      >
                        <UserCheck className="h-3 w-3" /> Act as
                      </button>
                      <button onClick={() => store.deleteIamUser(u.userName)} className="text-xs text-red-400 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GROUPS */}
      {tab === 'groups' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Group name</th>
                <th>Members</th>
                <th>Attached Policies</th>
              </tr>
            </thead>
            <tbody>
              {iamGroups.map((g) => (
                <tr key={g.id}>
                  <td className="font-semibold text-white">{g.groupName}</td>
                  <td className="text-xs">{memberCountByGroup.get(g.id) ?? 0}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {g.attachedPolicyArns.map((arn) => (
                        <span key={arn} className="inline-flex items-center gap-1 rounded bg-aws-surface border border-aws-border px-1.5 py-0.5 text-[10px]">
                          {policyByArn.get(arn)?.name ?? arn.split('/').pop()}
                          <button onClick={() => store.detachPolicyFromGroup(g.id, arn)} className="text-slate-500 hover:text-red-400">×</button>
                        </span>
                      ))}
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            store.attachPolicyToGroup(g.id, e.target.value);
                            e.target.value = '';
                          }
                        }}
                        className="rounded border border-aws-border bg-[#0c1424] px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="">+ Attach</option>
                        {iamPolicies.map((p) => (
                          <option key={p.arn} value={p.arn}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ROLES */}
      {tab === 'roles' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Role name</th>
                <th>Trusted entity</th>
                <th>Attached Policies</th>
                <th>Risk</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {iamRoles.map((r) => {
                const overpriv = r.attachedPolicyArns.some((arn) => {
                  const p = policyByArn.get(arn);
                  return p ? isPolicyOverprivileged(p.document) : false;
                }) || (r.inlinePolicy ? isPolicyOverprivileged(r.inlinePolicy) : false);
                return (
                  <tr key={r.id}>
                    <td className="font-semibold text-white">{r.roleName}</td>
                    <td className="font-mono text-xs text-slate-400">{r.trustedService}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {r.attachedPolicyArns.map((arn) => (
                          <span key={arn} className="inline-flex items-center gap-1 rounded bg-aws-surface border border-aws-border px-1.5 py-0.5 text-[10px]">
                            {iamPolicies.find((p) => p.arn === arn)?.name ?? arn.split('/').pop()}
                            <button onClick={() => store.detachPolicyFromRole(r.roleName, arn)} className="text-slate-500 hover:text-red-400">×</button>
                          </span>
                        ))}
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              store.attachPolicyToRole(r.roleName, e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="rounded border border-aws-border bg-[#0c1424] px-1.5 py-0.5 text-[10px]"
                        >
                          <option value="">+ Attach</option>
                          {iamPolicies.map((p) => (
                            <option key={p.arn} value={p.arn}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td>
                      {overpriv ? (
                        <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                          Overprivileged
                        </span>
                      ) : (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                          Scoped
                        </span>
                      )}
                    </td>
                    <td className="flex items-center gap-2">
                      <button
                        onClick={() => store.setActivePrincipal({ type: 'role', name: r.roleName, arn: r.arn })}
                        className="text-xs text-sky-400 hover:underline"
                      >
                        AssumeRole
                      </button>
                      <button onClick={() => store.deleteIamRole(r.roleName)} className="text-xs text-red-400 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* POLICIES */}
      {tab === 'policies' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setEditingPolicyArn(null);
                setPolName('');
                setPolDesc('');
                setPolModal(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Create Policy
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Policy name</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {iamPolicies.map((p) => (
                  <tr key={p.arn}>
                    <td className="font-semibold text-white">{p.name}</td>
                    <td className="text-xs text-slate-400">{p.isAwsManaged ? 'AWS Managed' : 'Customer Managed'}</td>
                    <td className="text-xs text-slate-300">{p.description}</td>
                    <td>
                      <button
                        onClick={() => {
                          setEditingPolicyArn(p.arn);
                          setPolName(p.name);
                          setPolDesc(p.description);
                          setPolJson(JSON.stringify(p.document, null, 2));
                          setPolModal(true);
                        }}
                        className="text-xs text-aws-orange hover:underline"
                      >
                        {p.isAwsManaged ? 'View JSON' : 'Edit JSON'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* POLICY SIMULATOR */}
      {tab === 'simulator' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form onSubmit={runSimulation} className="card-aws p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">IAM Policy Evaluation Simulator</h3>
            <p className="text-xs text-slate-400">
              Tests real AWS evaluation precedence: <strong className="text-red-300">Explicit Deny</strong> &gt; <strong className="text-emerald-300">Allow</strong> &gt; <strong className="text-slate-300">Implicit Deny</strong>.
            </p>
            <div>
              <label className="label-aws">Principal (User or Role)</label>
              <select value={simPrincipal} onChange={(e) => setSimPrincipal(e.target.value)} className="input-aws">
                <option value="root:root">Root Account</option>
                {iamUsers.map((u) => (
                  <option key={u.id} value={`user:${u.userName}`}>User: {u.userName}</option>
                ))}
                {iamRoles.map((r) => (
                  <option key={r.id} value={`role:${r.roleName}`}>Role: {r.roleName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-aws">Action</label>
              <input value={simAction} onChange={(e) => setSimAction(e.target.value)} placeholder="s3:DeleteObject" className="input-aws font-mono" />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {['s3:GetObject', 's3:DeleteObject', 'ec2:DescribeInstances', 'ec2:TerminateInstances', 'lambda:InvokeFunction'].map((a) => (
                  <button key={a} type="button" onClick={() => setSimAction(a)} className="rounded bg-aws-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:text-aws-orange">
                    {a}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label-aws">Resource ARN</label>
              <input value={simResource} onChange={(e) => setSimResource(e.target.value)} className="input-aws font-mono" />
            </div>
            <button type="submit" className="btn-primary">
              <Play className="h-3.5 w-3.5" /> Run Simulation
            </button>
          </form>

          <div className="card-aws p-5">
            <h3 className="text-sm font-bold text-white mb-3">Evaluation Result & Trace</h3>
            {!simResult ? (
              <p className="text-xs text-slate-500">Run a simulation to inspect the exact policy evaluation trace.</p>
            ) : (
              <div className="space-y-3">
                <div
                  className={`flex items-start gap-2.5 rounded-md border p-3.5 ${
                    simResult.allowed
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/40 bg-red-500/10 text-red-200'
                  }`}
                >
                  {simResult.allowed ? <ShieldCheck className="h-5 w-5 shrink-0" /> : <ShieldX className="h-5 w-5 shrink-0" />}
                  <div>
                    <div className="text-sm font-bold">{simResult.decision}</div>
                    <div className="mt-0.5 text-xs">{simResult.reason}</div>
                  </div>
                </div>
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {simResult.trace.map((tr, i) => (
                    <div key={i} className="rounded border border-aws-border bg-[#0c1424] p-2 text-[11px] font-mono">
                      <span className={tr.effect === 'Deny' ? 'text-red-400' : 'text-emerald-400'}>[{tr.effect}]</span>{' '}
                      <span className="text-white">{tr.policyName}</span>{' '}
                      <span className={tr.matched ? 'text-aws-orange font-bold' : 'text-slate-500'}>
                        {tr.matched ? '→ MATCH' : '→ no match'}
                      </span>
                      <div className="text-slate-400 text-[10px]">{tr.reason}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CREATE USER MODAL */}
      <Modal open={userModal} onClose={() => setUserModal(false)} title="Create IAM User">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createIamUser({ userName: newUserName, consoleAccess: true, programmaticAccess: newUserProg });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'User Created', `Created ${newUserName}`);
              setUserModal(false);
              setNewUserName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">User name</label>
            <input value={newUserName} onChange={(e) => setNewUserName(e.target.value)} placeholder="devops-bob" className="input-aws" required />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input type="checkbox" checked={newUserProg} onChange={(e) => setNewUserProg(e.target.checked)} />
            Generate simulated Access Key ID
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUserModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create user</button>
          </div>
        </form>
      </Modal>

      {/* CREATE ROLE MODAL */}
      <Modal open={roleModal} onClose={() => setRoleModal(false)} title="Create IAM Role">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createIamRole({ roleName: newRoleName, description: 'Custom service role', trustedService: newRoleTrust });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'Role Created', `Created ${newRoleName}`);
              setRoleModal(false);
              setNewRoleName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Role name</label>
            <input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="AppEC2Role" className="input-aws" required />
          </div>
          <div>
            <label className="label-aws">Trusted AWS service</label>
            <select value={newRoleTrust} onChange={(e) => setNewRoleTrust(e.target.value)} className="input-aws">
              <option value="ec2.amazonaws.com">ec2.amazonaws.com</option>
              <option value="lambda.amazonaws.com">lambda.amazonaws.com</option>
              <option value="ecs-tasks.amazonaws.com">ecs-tasks.amazonaws.com</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoleModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create role</button>
          </div>
        </form>
      </Modal>

      {/* POLICY JSON MODAL */}
      <Modal open={polModal} onClose={() => setPolModal(false)} title={editingPolicyArn ? `Policy: ${polName}` : 'Create Custom IAM Policy'} maxWidth="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            let doc: IamPolicyDocument;
            try {
              doc = JSON.parse(polJson) as IamPolicyDocument;
            } catch {
              store.pushToast('error', 'Invalid JSON', 'Policy document must be valid JSON.');
              return;
            }
            if (editingPolicyArn) {
              store.updateIamPolicy(editingPolicyArn, doc);
              store.pushToast('success', 'Policy Updated', `Saved ${polName}`);
            } else {
              store.createIamPolicy({ name: polName, description: polDesc, document: doc });
              store.pushToast('success', 'Policy Created', `Created ${polName}`);
            }
            setPolModal(false);
          }}
          className="space-y-3"
        >
          {!editingPolicyArn && (
            <>
              <div>
                <label className="label-aws">Policy name</label>
                <input value={polName} onChange={(e) => setPolName(e.target.value)} placeholder="LeastPrivilegeS3" className="input-aws" required />
              </div>
              <div>
                <label className="label-aws">Description</label>
                <input value={polDesc} onChange={(e) => setPolDesc(e.target.value)} placeholder="Allows reading only from specific bucket" className="input-aws" />
              </div>
            </>
          )}
          <div>
            <label className="label-aws">Policy JSON Document</label>
            <textarea rows={12} value={polJson} onChange={(e) => setPolJson(e.target.value)} className="input-aws font-mono text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPolModal(false)} className="btn-secondary">Close</button>
            <button type="submit" className="btn-primary">Save Policy</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
