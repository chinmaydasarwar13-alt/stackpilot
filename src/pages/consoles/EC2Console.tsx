import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Play,
  Square,
  RotateCw,
  Trash2,
  Plus,
  Terminal,
  FileText,
  HardDrive,
  Camera,
  KeyRound,
  Search,
} from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { useCloudStore } from '../../engine/cloudStore';
import { useDebounce } from '../../hooks/useDebounce';
import { useOptimisticPending } from '../../hooks/useOptimisticAction';
import { AMI_OPTIONS, INSTANCE_TYPES } from '../../data/ec2Data';
import { AWS_REGIONS } from '../../types/cloud';
import { isOverlyPermissiveSg, isSubnetPublic } from '../../engine/networkEngine';

interface ElasticIpEntry {
  id: string;
  publicIp: string;
  instanceId: string | null;
  region: string;
}

export const EC2Console: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') || 'dashboard';

  const store = useCloudStore();
  const { isPending, runOptimistic } = useOptimisticPending();
  const {
    instances,
    volumes,
    snapshots,
    customAmis,
    keyPairs,
    subnets,
    vpcs,
    securityGroups,
    iamRoles,
    activeRegion,
  } = store;

  useEffect(() => {
    store.trackServiceVisit('ec2');
  }, []);

  const [tab, setTab] = useState(tabParam);
  useEffect(() => {
    setTab(tabParam);
  }, [tabParam]);
  const changeTab = (id: string) => {
    setTab(id);
    setSearchParams(id === 'dashboard' ? {} : { tab: id });
  };

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 180);
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(instances[0]?.id ?? null);
  const [detailTab, setDetailTab] = useState<'details' | 'security' | 'networking' | 'storage'>('details');
  const selectedInst = instances.find((i) => i.id === selectedId) ?? null;

  // Simulated Elastic IPs (local stateful management inside EC2 console)
  const [elasticIps, setElasticIps] = useState<ElasticIpEntry[]>([
    {
      id: 'eipalloc-0a1b2c3d4e5f01',
      publicIp: '54.210.44.18',
      instanceId: instances[0]?.id ?? null,
      region: activeRegion,
    },
  ]);

  // Launch modal state
  const [launchOpen, setLaunchOpen] = useState(false);
  const [instName, setInstName] = useState('');
  const [amiId, setAmiId] = useState(AMI_OPTIONS[0].id);
  const [instanceType, setInstanceType] = useState('t3.micro');
  const [subnetId, setSubnetId] = useState(subnets[0]?.id ?? '');
  const [selectedSgs, setSelectedSgs] = useState<string[]>(securityGroups[0] ? [securityGroups[0].id] : []);
  const [keyPairName, setKeyPairName] = useState<string>(keyPairs[0]?.name ?? '');
  const [iamRoleName, setIamRoleName] = useState<string>('');
  const [rootSize, setRootSize] = useState(8);
  const [userData, setUserData] = useState('#!/bin/bash\nyum install -y nginx && systemctl enable --now nginx');

  // Terminal / Logs modal
  const [termInstId, setTermInstId] = useState<string | null>(null);
  const [termInput, setTermInput] = useState('');
  const [termLines, setTermLines] = useState<string[]>([]);
  const [logsInstId, setLogsInstId] = useState<string | null>(null);

  // Volume / Attach / KeyPair modals
  const [volOpen, setVolOpen] = useState(false);
  const [volName, setVolName] = useState('');
  const [volSize, setVolSize] = useState(20);
  const [volType, setVolType] = useState<'gp3' | 'gp2' | 'io2' | 'st1'>('gp3');
  const [volAz, setVolAz] = useState(AWS_REGIONS[0].azs[0]);
  const [volEnc, setVolEnc] = useState(true);

  const [attachModalVolId, setAttachModalVolId] = useState<string | null>(null);
  const [attachTargetInst, setAttachTargetInst] = useState('');
  const [attachDevice, setAttachDevice] = useState('/dev/sdf');

  const [kpOpen, setKpOpen] = useState(false);
  const [kpName, setKpName] = useState('');
  const [kpType, setKpType] = useState<'ed25519' | 'rsa'>('ed25519');

  const regionAzs = AWS_REGIONS.find((r) => r.id === activeRegion)?.azs ?? AWS_REGIONS[0].azs;
  const activeCount = instances.filter((i) => i.state !== 'terminated').length;
  const runningCount = instances.filter((i) => i.state === 'running').length;

  const sgById = useMemo(() => new Map(securityGroups.map((g) => [g.id, g])), [securityGroups]);

  const filteredInstances = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return instances.filter((i) => {
      if (stateFilter !== 'all' && i.state !== stateFilter) return false;
      if (
        q &&
        !i.name.toLowerCase().includes(q) &&
        !i.id.toLowerCase().includes(q) &&
        !(i.privateIp ?? '').includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [instances, stateFilter, debouncedSearch]);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const res = store.launchInstance({
      name: instName || `instance-${instances.length + 1}`,
      amiId,
      instanceType,
      subnetId: subnetId || subnets[0]?.id || '',
      securityGroupIds: selectedSgs,
      keyPairName: keyPairName || null,
      iamRoleName: iamRoleName || null,
      rootVolumeSizeGb: rootSize,
      userData,
    });
    if (!res.ok) {
      store.pushToast('error', 'Launch failed', res.error ?? 'Unknown error');
      return;
    }
    store.pushToast('success', 'Instance launched', `${res.data!.name} (${res.data!.id}) is running.`);
    setSelectedId(res.data!.id);
    setLaunchOpen(false);
    setInstName('');
    changeTab('instances');
  };

  const openTerminal = (id: string) => {
    const inst = instances.find((i) => i.id === id);
    if (!inst) return;
    setTermInstId(id);
    setTermLines([
      `StackPilot EC2 Instance Connect — ${inst.name} (${inst.id})`,
      `OS: ${inst.amiName} | Private IP: ${inst.privateIp} | AZ: ${inst.availabilityZone}`,
      `Available: whoami, pwd, ls, uname -a, ip addr, df -h, cat /etc/os-release, clear`,
    ]);
  };

  const runInstanceCmd = (e: React.FormEvent) => {
    e.preventDefault();
    const inst = instances.find((i) => i.id === termInstId);
    const cmd = termInput.trim();
    if (!cmd || !inst) return;
    let out = '';
    if (cmd === 'whoami') out = inst.amiName.includes('Ubuntu') ? 'ubuntu' : 'ec2-user';
    else if (cmd === 'pwd') out = '/home/ec2-user';
    else if (cmd === 'uname -a') out = `Linux ip-${inst.privateIp.replace(/\./g, '-')} 6.1.72-al2023 #1 SMP x86_64 GNU/Linux`;
    else if (cmd === 'ls') out = 'app  config.yaml  deploy.sh  logs';
    else if (cmd === 'ip addr') out = `2: eth0: inet ${inst.privateIp}/24 brd 10.0.1.255 scope global eth0`;
    else if (cmd === 'df -h') out = `/dev/xvda1  ${inst.rootVolumeSizeGb}G  1.8G  ${inst.rootVolumeSizeGb - 1.8}G  22% /`;
    else if (cmd.startsWith('cat /etc/os-release')) out = `PRETTY_NAME="${inst.amiName}"\nID="stackpilot-linux"`;
    else if (cmd.includes('169.254.169.254')) out = `instance-id: ${inst.id}\ninstance-type: ${inst.instanceType}\nlocal-ipv4: ${inst.privateIp}\npublic-ipv4: ${inst.publicIp ?? 'none'}\niam-role: ${inst.iamRoleName ?? 'none'}`;
    else if (cmd === 'clear') {
      setTermLines([]);
      setTermInput('');
      return;
    } else out = `bash: ${cmd.split(' ')[0]}: simulated minimal shell.`;

    setTermLines((prev) => [...prev, `[ec2-user@${inst.name} ~]$ ${cmd}`, out]);
    setTermInput('');
  };

  return (
    <ConsoleLayout
      serviceName="EC2"
      serviceSubtitle="Virtual Servers in the Cloud"
      activeTab={tab}
      onTabChange={changeTab}
      navItems={[
        { id: 'dashboard', label: 'EC2 Dashboard', group: 'Overview' },
        { id: 'instances', label: 'Instances', badge: activeCount, group: 'Instances' },
        { id: 'instance-types', label: 'Instance types', badge: INSTANCE_TYPES.length, group: 'Instances' },
        { id: 'amis', label: 'AMIs', badge: AMI_OPTIONS.length + customAmis.length, group: 'Images' },
        { id: 'volumes', label: 'Volumes', badge: volumes.length, group: 'Elastic Block Store' },
        { id: 'snapshots', label: 'Snapshots', badge: snapshots.length, group: 'Elastic Block Store' },
        { id: 'security-groups', label: 'Security groups', badge: securityGroups.length, group: 'Network & Security' },
        { id: 'elastic-ips', label: 'Elastic IPs', badge: elasticIps.length, group: 'Network & Security' },
        { id: 'keypairs', label: 'Key pairs', badge: keyPairs.length, group: 'Network & Security' },
      ]}
      actions={
        <button type="button" onClick={() => setLaunchOpen(true)} className="btn-primary">
          <Plus className="h-3.5 w-3.5" />
          Launch instance
        </button>
      }
      helpContent={
        <div className="space-y-2.5">
          <p><strong className="text-ink">Amazon EC2 Simulator</strong> lets you practise instance lifecycle management, EBS volume attachments (with Availability Zone validation), AMIs, Security Groups, Key Pairs, and Elastic IPs.</p>
          <p>Use <span className="font-mono">Connect</span> on any running instance to open a simulated Instance Connect shell.</p>
          <p>CLI equivalents: <code className="font-mono text-[11px]">aws ec2 describe-instances</code>, <code className="font-mono text-[11px]">aws ec2 run-instances</code>.</p>
        </div>
      }
    >
      {/* EC2 DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4">
            <section className="card-aws">
              <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-4 py-2.5">
                <h2 className="text-[14px] font-bold text-ink">Resources</h2>
                <span className="text-[11.5px] text-ink-muted">Region: {activeRegion}</span>
              </div>
              <div className="grid grid-cols-2 divide-y sm:divide-y-0 divide-x divide-line sm:grid-cols-4">
                {[
                  { label: 'Instances (running)', val: runningCount, to: 'instances' },
                  { label: 'Volumes', val: volumes.length, to: 'volumes' },
                  { label: 'Key pairs', val: keyPairs.length, to: 'keypairs' },
                  { label: 'Security groups', val: securityGroups.length, to: 'security-groups' },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => changeTab(item.to)}
                    className="p-4 text-left hover:bg-elevated/60 transition-colors"
                  >
                    <div className="text-[12px] text-ink-secondary">{item.label}</div>
                    <div className="mt-1 text-[22px] font-bold tabular-nums text-link-blue">
                      {item.val}
                    </div>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 border-t border-line divide-x divide-line sm:grid-cols-4">
                {[
                  { label: 'Total instances', val: activeCount, to: 'instances' },
                  { label: 'Snapshots', val: snapshots.length, to: 'snapshots' },
                  { label: 'Elastic IPs', val: elasticIps.length, to: 'elastic-ips' },
                  { label: 'Custom AMIs', val: customAmis.length, to: 'amis' },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => changeTab(item.to)}
                    className="px-4 py-3 text-left hover:bg-elevated/60 transition-colors"
                  >
                    <div className="text-[12px] text-ink-secondary">{item.label}</div>
                    <div className="mt-0.5 text-[17px] font-bold tabular-nums text-link-blue">
                      {item.val}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Recent Instances quick table */}
            <section className="card-aws overflow-hidden">
              <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-4 py-2.5">
                <h2 className="text-[14px] font-bold text-ink">Active instances</h2>
                <button type="button" onClick={() => changeTab('instances')} className="aws-link text-[12px]">
                  View all instances →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="console-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Instance ID</th>
                      <th>State</th>
                      <th>Type</th>
                      <th>Public IPv4</th>
                    </tr>
                  </thead>
                  <tbody>
                    {instances.slice(0, 5).map((inst) => (
                      <tr key={inst.id}>
                        <td className="font-medium text-ink">{inst.name}</td>
                        <td>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(inst.id);
                              changeTab('instances');
                            }}
                            className="font-mono text-[12px] aws-link"
                          >
                            {inst.id}
                          </button>
                        </td>
                        <td><StatusBadge status={inst.state} /></td>
                        <td className="font-mono text-[12px]">{inst.instanceType}</td>
                        <td className="font-mono text-[12px] text-ink-secondary">{inst.publicIp ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Right Launch & Health Panel */}
          <div className="space-y-4">
            <section className="card-aws p-4 space-y-3">
              <h2 className="text-[14px] font-bold text-ink">Launch instance</h2>
              <p className="text-[12.5px] text-ink-secondary leading-relaxed">
                Provision a simulated virtual machine in minutes with AMIs, EBS root storage, VPC subnets, and IAM roles.
              </p>
              <button type="button" onClick={() => setLaunchOpen(true)} className="btn-primary w-full">
                Launch instance
              </button>
            </section>

            <section className="card-aws p-4 space-y-2.5">
              <h2 className="text-[14px] font-bold text-ink">Service health</h2>
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="text-ink-secondary">Availability ({activeRegion})</span>
                <StatusBadge status="ok" />
              </div>
              <div className="border-t border-line pt-2.5 flex items-center justify-between text-[12px]">
                <span className="text-ink-muted">VPC Subnets available</span>
                <span className="tabular-nums font-medium text-ink">{subnets.length}</span>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-ink-muted">IAM Roles available</span>
                <span className="tabular-nums font-medium text-ink">{iamRoles.length}</span>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* INSTANCES TAB */}
      {tab === 'instances' && (
        <div className="space-y-4">
          <div className="card-aws p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 max-w-sm">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find instances by name, ID, or IP"
                  className="input-aws pl-8"
                />
              </div>
              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="input-aws w-auto text-[12.5px]"
              >
                <option value="all">All states</option>
                <option value="running">Running</option>
                <option value="stopped">Stopped</option>
                <option value="terminated">Terminated</option>
              </select>
            </div>
            {selectedInst && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedInst.state !== 'stopped' || isPending(selectedInst.id)}
                  onClick={() => {
                    const r = runOptimistic(
                      selectedInst.id,
                      () => store.startInstance(selectedInst.id),
                      (err) => store.pushToast('error', 'Start failed', err)
                    );
                    if (r.ok) store.pushToast('success', 'Started', `${selectedInst.name} is running.`);
                  }}
                  className="btn-secondary"
                >
                  <Play className="h-3.5 w-3.5 text-[#037f0c]" /> {isPending(selectedInst.id) ? 'Updating…' : 'Start'}
                </button>
                <button
                  type="button"
                  disabled={selectedInst.state !== 'running' || isPending(selectedInst.id)}
                  onClick={() => {
                    const r = runOptimistic(
                      selectedInst.id,
                      () => store.stopInstance(selectedInst.id),
                      (err) => store.pushToast('error', 'Stop failed', err)
                    );
                    if (r.ok) store.pushToast('info', 'Stopped', `${selectedInst.name} stopped.`);
                  }}
                  className="btn-secondary"
                >
                  <Square className="h-3.5 w-3.5 text-ink-secondary" /> Stop
                </button>
                <button
                  type="button"
                  disabled={selectedInst.state !== 'running'}
                  onClick={() => {
                    const r = store.rebootInstance(selectedInst.id);
                    if (!r.ok) store.pushToast('error', 'Reboot failed', r.error ?? '');
                    else store.pushToast('info', 'Rebooted', `${selectedInst.name} rebooted.`);
                  }}
                  className="btn-secondary"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Reboot
                </button>
                <button
                  type="button"
                  disabled={selectedInst.state !== 'running'}
                  onClick={() => openTerminal(selectedInst.id)}
                  className="btn-secondary"
                >
                  <Terminal className="h-3.5 w-3.5" /> Connect
                </button>
                <button
                  type="button"
                  onClick={() => setLogsInstId(selectedInst.id)}
                  className="btn-secondary"
                >
                  <FileText className="h-3.5 w-3.5" /> Logs
                </button>
                <button
                  type="button"
                  disabled={selectedInst.state === 'terminated'}
                  onClick={() => {
                    const r = store.createAmiFromInstance(
                      selectedInst.id,
                      `${selectedInst.name}-ami-${Date.now().toString().slice(-4)}`,
                      `AMI created from ${selectedInst.id}`
                    );
                    if (r.ok) store.pushToast('success', 'AMI created', `Created ${r.data}`);
                  }}
                  className="btn-secondary"
                >
                  Create image
                </button>
                <button
                  type="button"
                  disabled={selectedInst.state === 'terminated'}
                  onClick={() => {
                    const r = store.terminateInstance(selectedInst.id);
                    if (!r.ok) store.pushToast('error', 'Terminate failed', r.error ?? '');
                    else store.pushToast('warning', 'Terminated', `${selectedInst.name} terminated.`);
                  }}
                  className="btn-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Terminate
                </button>
              </div>
            )}
          </div>

          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th className="w-8"></th>
                  <th>Name</th>
                  <th>Instance ID</th>
                  <th>Instance state</th>
                  <th>Instance type</th>
                  <th>Availability Zone</th>
                  <th>Public IPv4</th>
                  <th>Private IPv4</th>
                </tr>
              </thead>
              <tbody>
                {filteredInstances.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-0">
                      <EmptyState
                        compact
                        icon={<Search className="h-5 w-5" />}
                        title="No instances found"
                        description="No EC2 instances match your search or state filter."
                        action={
                          <button type="button" onClick={() => setLaunchOpen(true)} className="btn-primary">
                            Launch instance
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredInstances.map((inst) => (
                    <tr
                      key={inst.id}
                      onClick={() => setSelectedId(inst.id)}
                      className={`cursor-pointer ${selectedId === inst.id ? 'bg-active' : ''}`}
                    >
                      <td>
                        <input
                          type="radio"
                          checked={selectedId === inst.id}
                          onChange={() => setSelectedId(inst.id)}
                          aria-label={`Select ${inst.name}`}
                        />
                      </td>
                      <td className="font-semibold text-ink">{inst.name}</td>
                      <td className="font-mono text-[12px] text-link-blue">{inst.id}</td>
                      <td><StatusBadge status={inst.state} /></td>
                      <td className="font-mono text-[12px]">{inst.instanceType}</td>
                      <td className="text-[12.5px] text-ink-secondary">{inst.availabilityZone}</td>
                      <td className="font-mono text-[12px]">{inst.publicIp ?? '—'}</td>
                      <td className="font-mono text-[12px] text-ink-secondary">{inst.privateIp}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Lower Split-Pane Tabbed Instance Inspector (Authentic AWS EC2) */}
          {selectedInst && (
            <div className="card-aws">
              <div className="flex items-center justify-between border-b border-line bg-elevated/60 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[13px] font-bold text-ink">{selectedInst.id}</span>
                  <span className="text-[12.5px] text-ink-muted">({selectedInst.name})</span>
                  <StatusBadge status={selectedInst.state} />
                </div>
              </div>
              <div className="flex gap-1 overflow-x-auto border-b border-line px-4">
                {(['details', 'security', 'networking', 'storage'] as const).map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setDetailTab(dt)}
                    className={`border-b-2 px-3 py-2 text-[12.5px] font-medium capitalize ${
                      detailTab === dt
                        ? 'border-accent text-ink font-semibold'
                        : 'border-transparent text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {dt}
                  </button>
                ))}
              </div>
              <div className="p-4 text-[12.5px]">
                {detailTab === 'details' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <div className="text-[11.5px] text-ink-muted">Instance ARN</div>
                      <div className="mt-0.5 font-mono text-[11.5px] break-all text-ink">{selectedInst.arn}</div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">AMI</div>
                      <div className="mt-0.5 text-ink">{selectedInst.amiName}</div>
                      <div className="font-mono text-[11px] text-ink-muted">{selectedInst.amiId}</div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">Instance type / capacity</div>
                      <div className="mt-0.5 font-mono text-ink">{selectedInst.instanceType} ({selectedInst.vcpu} vCPU, {selectedInst.memoryGb} GiB)</div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">Key pair</div>
                      <div className="mt-0.5 text-ink">{selectedInst.keyPairName ?? '—'}</div>
                    </div>
                  </div>
                )}
                {detailTab === 'security' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="text-[11.5px] text-ink-muted">IAM Role</div>
                      <div className="mt-0.5 font-mono text-ink">{selectedInst.iamRoleName ?? 'None attached'}</div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">Security groups</div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {selectedInst.securityGroupIds.map((sgId) => {
                          const sg = sgById.get(sgId);
                          return (
                            <span key={sgId} className="rounded-[2px] border border-line bg-elevated px-2 py-0.5 font-mono text-[11.5px] text-ink">
                              {sg ? `${sg.name} (${sg.id})` : sgId}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
                {detailTab === 'networking' && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <div className="text-[11.5px] text-ink-muted">VPC ID</div>
                      <div className="mt-0.5 font-mono text-link-blue">{selectedInst.vpcId}</div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">Subnet ID</div>
                      <div className="mt-0.5 font-mono text-ink">
                        {selectedInst.subnetId} ({isSubnetPublic(store, selectedInst.subnetId) ? 'Public' : 'Private'})
                      </div>
                    </div>
                    <div>
                      <div className="text-[11.5px] text-ink-muted">IPv4 addresses</div>
                      <div className="mt-0.5 font-mono text-ink">
                        Public: {selectedInst.publicIp ?? '—'} · Private: {selectedInst.privateIp}
                      </div>
                    </div>
                  </div>
                )}
                {detailTab === 'storage' && (
                  <div className="space-y-1.5">
                    {volumes
                      .filter((v) => v.attachedInstanceId === selectedInst.id)
                      .map((v) => (
                        <div key={v.id} className="flex items-center justify-between border-b border-line pb-1.5 last:border-0 font-mono text-[12px]">
                          <span className="text-link-blue">{v.id}</span>
                          <span>{v.device} · {v.sizeGb} GiB {v.volumeType}</span>
                          <span>{v.encrypted ? 'Encrypted' : 'Unencrypted'}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* INSTANCE TYPES TAB */}
      {tab === 'instance-types' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Instance type</th>
                <th>Family</th>
                <th>vCPU</th>
                <th>Memory</th>
                <th>Network</th>
                <th>Est. on-demand (simulated)</th>
              </tr>
            </thead>
            <tbody>
              {INSTANCE_TYPES.map((t) => (
                <tr key={t.type}>
                  <td className="font-mono font-semibold text-link-blue">{t.type}</td>
                  <td>{t.family}</td>
                  <td className="tabular-nums">{t.vcpu}</td>
                  <td className="tabular-nums">{t.memoryGb} GiB</td>
                  <td className="text-ink-secondary">{t.network}</td>
                  <td className="font-mono text-[12px] text-ink-secondary">
                    {t.hourlyUsdEst} {t.freeTier && <span className="ml-1 text-[#037f0c]">(Free tier)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SECURITY GROUPS SHORTCUT TAB */}
      {tab === 'security-groups' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] text-ink-secondary">
              Security groups act as virtual firewalls for your instances. Edit rules here or inside the full VPC console.
            </p>
            <Link to="/console/vpc?tab=security-groups" className="btn-secondary">
              Manage rules in VPC Console
            </Link>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Group ID</th>
                  <th>VPC</th>
                  <th>Inbound rules</th>
                  <th>Posture</th>
                </tr>
              </thead>
              <tbody>
                {securityGroups.map((sg) => {
                  const risky = isOverlyPermissiveSg(sg);
                  return (
                    <tr key={sg.id}>
                      <td className="font-semibold text-ink">{sg.name}</td>
                      <td className="font-mono text-[12px] text-link-blue">{sg.id}</td>
                      <td className="font-mono text-[12px] text-ink-secondary">{sg.vpcId}</td>
                      <td className="tabular-nums">{sg.inboundRules.length}</td>
                      <td>
                        <StatusBadge status={risky ? 'high' : 'ok'} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ELASTIC IPs TAB */}
      {tab === 'elastic-ips' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] text-ink-secondary">
              Allocate static IPv4 addresses and associate them with running EC2 instances.
            </p>
            <button
              type="button"
              onClick={() => {
                const ip = `54.${Math.floor(Math.random() * 180) + 40}.${Math.floor(Math.random() * 240)}.${Math.floor(Math.random() * 240) + 1}`;
                const entry: ElasticIpEntry = {
                  id: `eipalloc-${Math.random().toString(16).slice(2, 14)}`,
                  publicIp: ip,
                  instanceId: null,
                  region: activeRegion,
                };
                setElasticIps((prev) => [entry, ...prev]);
                store.pushToast('success', 'Elastic IP allocated', `${ip} (${entry.id}) allocated.`);
              }}
              className="btn-primary"
            >
              Allocate Elastic IP address
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Allocation ID</th>
                  <th>Public IPv4</th>
                  <th>Region</th>
                  <th>Associated instance</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {elasticIps.map((eip) => (
                  <tr key={eip.id}>
                    <td className="font-mono text-[12px] text-link-blue">{eip.id}</td>
                    <td className="font-mono font-semibold text-ink">{eip.publicIp}</td>
                    <td className="text-[12.5px] text-ink-secondary">{eip.region}</td>
                    <td className="font-mono text-[12px]">
                      {eip.instanceId ?? (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            setElasticIps((prev) =>
                              prev.map((x) => (x.id === eip.id ? { ...x, instanceId: e.target.value } : x))
                            );
                            store.pushToast('success', 'Associated', `${eip.publicIp} associated with ${e.target.value}`);
                          }}
                          className="input-aws py-1 text-[11.5px] w-44"
                        >
                          <option value="">Associate instance…</option>
                          {instances.filter((i) => i.state !== 'terminated').map((i) => (
                            <option key={i.id} value={i.id}>{i.name} ({i.id})</option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setElasticIps((prev) => prev.filter((x) => x.id !== eip.id))}
                        className="text-[12px] text-[#d91515] hover:underline"
                      >
                        Release
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VOLUMES TAB */}
      {tab === 'volumes' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button type="button" onClick={() => setVolOpen(true)} className="btn-secondary">
              <HardDrive className="h-3.5 w-3.5" />
              Create volume
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Volume ID</th>
                  <th>Size</th>
                  <th>Type</th>
                  <th>AZ</th>
                  <th>State</th>
                  <th>Attached to</th>
                  <th>Encrypted</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {volumes.map((v) => (
                  <tr key={v.id}>
                    <td className="font-medium text-ink">{v.name}</td>
                    <td className="font-mono text-[12px] text-link-blue">{v.id}</td>
                    <td className="tabular-nums">{v.sizeGb} GiB</td>
                    <td className="font-mono text-[12px]">{v.volumeType}</td>
                    <td className="text-[12px]">{v.availabilityZone}</td>
                    <td><StatusBadge status={v.state} /></td>
                    <td className="font-mono text-[12px]">{v.attachedInstanceId ? `${v.attachedInstanceId} (${v.device})` : '—'}</td>
                    <td className="text-[12px]">{v.encrypted ? 'Yes (KMS)' : 'No'}</td>
                    <td className="space-x-2 whitespace-nowrap">
                      {v.state === 'available' ? (
                        <button
                          onClick={() => {
                            setAttachModalVolId(v.id);
                            setAttachTargetInst(instances.find((i) => i.state !== 'terminated')?.id ?? '');
                          }}
                          className="aws-link text-[12px]"
                        >
                          Attach
                        </button>
                      ) : (
                        <button onClick={() => store.detachVolume(v.id)} className="aws-link text-[12px]">
                          Detach
                        </button>
                      )}
                      <button
                        onClick={() => {
                          const r = store.createSnapshot(v.id, `${v.name}-snap`, 'Manual snapshot');
                          if (r.ok) store.pushToast('success', 'Snapshot created', `Created ${r.data}`);
                        }}
                        className="aws-link text-[12px]"
                      >
                        Snapshot
                      </button>
                      {v.state === 'available' && (
                        <button onClick={() => store.deleteVolume(v.id)} className="text-[12px] text-[#d91515] hover:underline">
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SNAPSHOTS TAB */}
      {tab === 'snapshots' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Snapshot ID</th>
                <th>Volume ID</th>
                <th>Size</th>
                <th>Status</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-0">
                    <EmptyState
                      compact
                      icon={<Camera className="h-5 w-5" />}
                      title="No EBS snapshots"
                      description="Create point-in-time volume backups from the Volumes tab."
                      action={
                        <button type="button" onClick={() => changeTab('volumes')} className="btn-secondary">
                          Go to Volumes
                        </button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                snapshots.map((sn) => (
                  <tr key={sn.id}>
                    <td className="font-medium text-ink">{sn.name}</td>
                    <td className="font-mono text-[12px] text-link-blue">{sn.id}</td>
                    <td className="font-mono text-[12px]">{sn.volumeId}</td>
                    <td className="tabular-nums">{sn.volumeSizeGb} GiB</td>
                    <td><StatusBadge status={sn.state} /></td>
                    <td className="text-[12px] tabular-nums text-ink-muted">{sn.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* AMIs TAB */}
      {tab === 'amis' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>AMI Name</th>
                <th>AMI ID</th>
                <th>Source</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {customAmis.map((a) => (
                <tr key={a.id}>
                  <td className="font-semibold text-ink">{a.name}</td>
                  <td className="font-mono text-[12px] text-link-blue">{a.id}</td>
                  <td className="text-[12px]">Custom ({a.sourceInstanceId})</td>
                  <td><StatusBadge status="available" /></td>
                </tr>
              ))}
              {AMI_OPTIONS.map((a) => (
                <tr key={a.id}>
                  <td className="font-medium text-ink">{a.name}</td>
                  <td className="font-mono text-[12px] text-ink-secondary">{a.id}</td>
                  <td className="text-[12px] text-ink-muted">Quick Start ({a.arch})</td>
                  <td><StatusBadge status="available" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* KEY PAIRS TAB */}
      {tab === 'keypairs' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button type="button" onClick={() => setKpOpen(true)} className="btn-secondary">
              <KeyRound className="h-3.5 w-3.5" />
              Create key pair
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Fingerprint</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {keyPairs.map((kp) => (
                  <tr key={kp.id}>
                    <td className="font-semibold text-ink">{kp.name}</td>
                    <td className="uppercase text-[12px]">{kp.keyType}</td>
                    <td className="font-mono text-[11.5px] text-ink-muted">{kp.fingerprint}</td>
                    <td>
                      <button onClick={() => store.deleteKeyPair(kp.name)} className="text-[12px] text-[#d91515] hover:underline">
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LAUNCH INSTANCE MODAL */}
      <Modal open={launchOpen} onClose={() => setLaunchOpen(false)} title="Launch an instance" subtitle={`Region: ${activeRegion} · Simulated EC2 provisioning`} maxWidth="max-w-2xl">
        <form onSubmit={handleLaunch} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-aws">Name tag</label>
              <input value={instName} onChange={(e) => setInstName(e.target.value)} placeholder="e.g., my-web-server" className="input-aws" />
            </div>
            <div>
              <label className="label-aws">Instance type</label>
              <select value={instanceType} onChange={(e) => setInstanceType(e.target.value)} className="input-aws">
                {INSTANCE_TYPES.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.type} — {t.vcpu} vCPU, {t.memoryGb} GiB ({t.hourlyUsdEst})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-aws">Application and OS Images (AMI)</label>
            <select value={amiId} onChange={(e) => setAmiId(e.target.value)} className="input-aws">
              {customAmis.map((a) => (
                <option key={a.id} value={a.id}>[Custom] {a.name} ({a.id})</option>
              ))}
              {AMI_OPTIONS.map((a) => (
                <option key={a.id} value={a.id}>{a.name} — {a.arch} ({a.id})</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-aws">Subnet (VPC)</label>
              <select value={subnetId} onChange={(e) => setSubnetId(e.target.value)} className="input-aws">
                {subnets.map((sub) => {
                  const vpc = vpcs.find((v) => v.id === sub.vpcId);
                  return (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.cidrBlock}) — {vpc?.name ?? sub.vpcId} [{isSubnetPublic(store, sub.id) ? 'Public' : 'Private'}]
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="label-aws">Key pair</label>
              <select value={keyPairName} onChange={(e) => setKeyPairName(e.target.value)} className="input-aws">
                <option value="">Proceed without a key pair</option>
                {keyPairs.map((k) => (
                  <option key={k.id} value={k.name}>{k.name} ({k.keyType})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-aws">IAM instance profile (Role)</label>
              <select value={iamRoleName} onChange={(e) => setIamRoleName(e.target.value)} className="input-aws">
                <option value="">None</option>
                {iamRoles.map((r) => (
                  <option key={r.id} value={r.roleName}>{r.roleName}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-aws">Root EBS Volume (GiB gp3)</label>
              <input type="number" min={8} max={500} value={rootSize} onChange={(e) => setRootSize(Number(e.target.value))} className="input-aws" />
            </div>
          </div>

          <div>
            <label className="label-aws">Security groups</label>
            <div className="flex flex-wrap gap-3 rounded-[2px] border border-line bg-inset p-2.5">
              {securityGroups.map((sg) => {
                const checked = selectedSgs.includes(sg.id);
                return (
                  <label key={sg.id} className="inline-flex items-center gap-1.5 text-[12.5px] text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedSgs((prev) =>
                          checked ? prev.filter((id) => id !== sg.id) : [...prev, sg.id]
                        )
                      }
                    />
                    {sg.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="label-aws">User data (optional bootstrap script)</label>
            <textarea rows={3} value={userData} onChange={(e) => setUserData(e.target.value)} className="input-aws font-mono text-[12px]" />
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <button type="button" onClick={() => setLaunchOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Launch instance</button>
          </div>
        </form>
      </Modal>

      {/* INSTANCE TERMINAL MODAL */}
      <Modal open={Boolean(termInstId)} onClose={() => setTermInstId(null)} title="EC2 Instance Connect (Simulated SSH)" maxWidth="max-w-2xl">
        <div className="rounded-[2px] border border-[#303a48] bg-[#16191f] p-3 font-mono text-[12px] text-[#e9ebed]">
          <div className="h-64 overflow-y-auto space-y-1 whitespace-pre-wrap">
            {termLines.map((l, idx) => (
              <div key={idx} className={l.startsWith('[ec2-user@') ? 'text-white font-semibold mt-2' : 'text-slate-300'}>
                {l}
              </div>
            ))}
          </div>
          <form onSubmit={runInstanceCmd} className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2">
            <span className="text-[#ec7211]">$</span>
            <input
              value={termInput}
              onChange={(e) => setTermInput(e.target.value)}
              placeholder="whoami, ip addr, df -h, uname -a..."
              className="flex-1 bg-transparent text-white focus:outline-none"
              autoFocus
            />
          </form>
        </div>
      </Modal>

      {/* LOGS MODAL */}
      <Modal open={Boolean(logsInstId)} onClose={() => setLogsInstId(null)} title="System console logs" maxWidth="max-w-2xl">
        <div className="max-h-72 overflow-y-auto rounded-[2px] border border-[#303a48] bg-[#16191f] p-3 font-mono text-[11.5px] text-slate-300 space-y-1">
          {instances.find((i) => i.id === logsInstId)?.logs.map((l, idx) => (
            <div key={idx}>
              <span className="text-slate-500 mr-2">{l.timestamp.slice(11, 19)}</span>
              {l.message}
            </div>
          ))}
        </div>
      </Modal>

      {/* CREATE VOLUME MODAL */}
      <Modal open={volOpen} onClose={() => setVolOpen(false)} title="Create EBS volume">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createVolume({ name: volName || 'data-vol', availabilityZone: volAz, sizeGb: volSize, volumeType: volType, encrypted: volEnc });
            if (r.ok) {
              store.pushToast('success', 'Volume created', `Created ${r.data}`);
              setVolOpen(false);
              setVolName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Name</label>
            <input value={volName} onChange={(e) => setVolName(e.target.value)} placeholder="app-data-vol" className="input-aws" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">Size (GiB)</label>
              <input type="number" min={1} max={1000} value={volSize} onChange={(e) => setVolSize(Number(e.target.value))} className="input-aws" />
            </div>
            <div>
              <label className="label-aws">Type</label>
              <select value={volType} onChange={(e) => setVolType(e.target.value as 'gp3')} className="input-aws">
                <option value="gp3">gp3 (General Purpose SSD)</option>
                <option value="gp2">gp2</option>
                <option value="io2">io2 (Provisioned IOPS)</option>
                <option value="st1">st1 (Throughput HDD)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label-aws">Availability Zone</label>
            <select value={volAz} onChange={(e) => setVolAz(e.target.value)} className="input-aws">
              {regionAzs.map((az) => (
                <option key={az} value={az}>{az}</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-[12.5px] text-ink">
            <input type="checkbox" checked={volEnc} onChange={(e) => setVolEnc(e.target.checked)} />
            Encrypt this volume (KMS)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button type="button" onClick={() => setVolOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create volume</button>
          </div>
        </form>
      </Modal>

      {/* ATTACH VOLUME MODAL */}
      <Modal open={Boolean(attachModalVolId)} onClose={() => setAttachModalVolId(null)} title="Attach volume">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!attachModalVolId) return;
            const r = store.attachVolume(attachModalVolId, attachTargetInst, attachDevice);
            if (!r.ok) store.pushToast('error', 'Attach failed', r.error ?? '');
            else {
              store.pushToast('success', 'Attached', `Volume attached to ${attachTargetInst}`);
              setAttachModalVolId(null);
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Instance</label>
            <select value={attachTargetInst} onChange={(e) => setAttachTargetInst(e.target.value)} className="input-aws">
              {instances.filter((i) => i.state !== 'terminated').map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.id}) — {i.availabilityZone}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-aws">Device name</label>
            <input value={attachDevice} onChange={(e) => setAttachDevice(e.target.value)} className="input-aws font-mono" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button type="button" onClick={() => setAttachModalVolId(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Attach volume</button>
          </div>
        </form>
      </Modal>

      {/* KEY PAIR MODAL */}
      <Modal open={kpOpen} onClose={() => setKpOpen(false)} title="Create key pair">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createKeyPair(kpName, kpType);
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'Key pair created', `${kpName} (${kpType}) generated.`);
              setKpOpen(false);
              setKpName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Key pair name</label>
            <input value={kpName} onChange={(e) => setKpName(e.target.value)} placeholder="my-ssh-key" className="input-aws" required />
          </div>
          <div>
            <label className="label-aws">Key pair type</label>
            <select value={kpType} onChange={(e) => setKpType(e.target.value as 'ed25519')} className="input-aws">
              <option value="ed25519">ED25519</option>
              <option value="rsa">RSA</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-line">
            <button type="button" onClick={() => setKpOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create key pair</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
