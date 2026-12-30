import React, { useEffect, useState } from 'react';
import { Plus, Database, PlayCircle, Square, Play, Trash2 } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useCloudStore } from '../../engine/cloudStore';
import { RDS_CLASSES, RDS_ENGINES } from '../../data/ec2Data';
import { RdsEngine } from '../../types/cloud';
import { testNetworkConnectivity } from '../../engine/networkEngine';

export const RDSConsole: React.FC = () => {
  const store = useCloudStore();
  const { rdsInstances, vpcs, subnets, securityGroups } = store;

  useEffect(() => {
    store.trackServiceVisit('rds');
  }, []);

  const [createOpen, setCreateOpen] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [engine, setEngine] = useState<RdsEngine>('postgres');
  const [instanceClass, setInstanceClass] = useState(RDS_CLASSES[0]);
  const [storageGb, setStorageGb] = useState(20);
  const [encrypted, setEncrypted] = useState(true);
  const [multiAz, setMultiAz] = useState(false);
  const [publicAccess, setPublicAccess] = useState(false);
  const [masterUser, setMasterUser] = useState('dbadmin');
  const [dbName, setDbName] = useState('appdb');
  const [vpcId, setVpcId] = useState(vpcs[0]?.id ?? '');
  const [subnetId, setSubnetId] = useState(subnets.find((s) => !s.mapPublicIpOnLaunch)?.id ?? subnets[0]?.id ?? '');
  const [sgId, setSgId] = useState(securityGroups[0]?.id ?? '');

  const [connMsg, setConnMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <ConsoleLayout
      serviceName="Amazon RDS"
      serviceSubtitle="Managed Relational Databases"
      accentColor="#3b82f6"
      activeTab="databases"
      onTabChange={() => {}}
      navItems={[{ id: 'databases', label: 'Databases', badge: rdsInstances.length }]}
      actions={
        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Create database
        </button>
      }
    >
      <div className="space-y-4">
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>DB Identifier</th>
                <th>Engine</th>
                <th>Status</th>
                <th>Class</th>
                <th>Endpoint</th>
                <th>Encrypted / Public</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rdsInstances.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-0">
                    <EmptyState
                      compact
                      icon={<Database className="h-5 w-5" />}
                      title="No database instances"
                      description="Provision a simulated PostgreSQL, MySQL, MariaDB, or Aurora instance with encryption and VPC isolation."
                      action={
                        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                          Create database
                        </button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                rdsInstances.map((db) => (
                  <tr key={db.id}>
                    <td className="font-semibold text-white">{db.identifier}</td>
                    <td className="text-xs">{db.engine} {db.engineVersion}</td>
                    <td><StatusBadge status={db.state} /></td>
                    <td className="font-mono text-xs">{db.instanceClass}</td>
                    <td className="font-mono text-[11px] text-sky-300">{db.endpoint}:{db.port}</td>
                    <td className="text-xs">
                      <span className={db.storageEncrypted ? 'text-emerald-300' : 'text-red-300'}>
                        {db.storageEncrypted ? 'Encrypted' : 'Unencrypted'}
                      </span>{' '}
                      ·{' '}
                      <span className={db.publiclyAccessible ? 'text-amber-300' : 'text-emerald-300'}>
                        {db.publiclyAccessible ? 'Public' : 'Private'}
                      </span>
                    </td>
                    <td className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          if (db.state !== 'available') {
                            setConnMsg({ ok: false, text: `Connection refused: DB ${db.identifier} is ${db.state}.` });
                            return;
                          }
                          const res = testNetworkConnectivity(store, {
                            sourceType: db.publiclyAccessible ? 'internet' : 'subnet',
                            sourceIpOrSubnetId: subnets[0]?.id ?? '',
                            targetSubnetId: db.subnetIds[0] ?? '',
                            targetSecurityGroupIds: db.securityGroupIds,
                            protocol: 'tcp',
                            port: db.port,
                            targetHasPublicIp: db.publiclyAccessible,
                          });
                          setConnMsg({ ok: res.reachable, text: `${db.identifier}:${db.port} → ${res.summary}` });
                        }}
                        className="text-xs text-sky-400 hover:underline inline-flex items-center gap-1"
                      >
                        <PlayCircle className="h-3 w-3" /> Test
                      </button>
                      {db.state === 'available' ? (
                        <button onClick={() => store.stopRdsInstance(db.identifier)} className="text-xs text-amber-400 hover:underline"><Square className="h-3 w-3 inline" /></button>
                      ) : (
                        <button onClick={() => store.startRdsInstance(db.identifier)} className="text-xs text-emerald-400 hover:underline"><Play className="h-3 w-3 inline" /></button>
                      )}
                      <button onClick={() => store.deleteRdsInstance(db.identifier)} className="text-xs text-red-400 hover:underline"><Trash2 className="h-3 w-3 inline" /></button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {connMsg && (
          <div className={`rounded border p-3 text-xs font-mono ${connMsg.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'}`}>
            {connMsg.text}
          </div>
        )}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create RDS Database" maxWidth="max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createRdsInstance({
              identifier,
              engine,
              instanceClass,
              allocatedStorageGb: storageGb,
              storageEncrypted: encrypted,
              multiAz,
              publiclyAccessible: publicAccess,
              masterUsername: masterUser,
              dbName,
              vpcId: vpcId || vpcs[0]?.id || '',
              subnetIds: subnetId ? [subnetId] : [],
              securityGroupIds: sgId ? [sgId] : [],
            });
            if (!r.ok) store.pushToast('error', 'Create Failed', r.error ?? '');
            else {
              store.pushToast('success', 'RDS Created', `Database ${r.data!.identifier} is now available.`);
              setCreateOpen(false);
              setIdentifier('');
            }
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">DB instance identifier</label>
              <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="prod-postgres-db" className="input-aws" required />
            </div>
            <div>
              <label className="label-aws">Engine</label>
              <select value={engine} onChange={(e) => setEngine(e.target.value as RdsEngine)} className="input-aws">
                {RDS_ENGINES.map((eng) => <option key={eng.id} value={eng.id}>{eng.name} ({eng.version})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-aws">Instance class</label>
              <select value={instanceClass} onChange={(e) => setInstanceClass(e.target.value)} className="input-aws">
                {RDS_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label-aws">Storage (GiB)</label>
              <input type="number" min={20} value={storageGb} onChange={(e) => setStorageGb(Number(e.target.value))} className="input-aws" />
            </div>
            <div>
              <label className="label-aws">DB Name</label>
              <input value={dbName} onChange={(e) => setDbName(e.target.value)} className="input-aws" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-aws">VPC</label>
              <select value={vpcId} onChange={(e) => setVpcId(e.target.value)} className="input-aws">
                {vpcs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-aws">Subnet</label>
              <select value={subnetId} onChange={(e) => setSubnetId(e.target.value)} className="input-aws">
                {subnets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label-aws">Security Group</label>
              <select value={sgId} onChange={(e) => setSgId(e.target.value)} className="input-aws">
                {securityGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-200">
            <label className="flex items-center gap-2"><input type="checkbox" checked={encrypted} onChange={(e) => setEncrypted(e.target.checked)} /> Encrypt storage</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={multiAz} onChange={(e) => setMultiAz(e.target.checked)} /> Multi-AZ standby</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={publicAccess} onChange={(e) => setPublicAccess(e.target.checked)} /> Publicly accessible</label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create database</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
