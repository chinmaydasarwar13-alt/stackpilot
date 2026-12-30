import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, CheckCircle2, XCircle, Activity } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { useCloudStore } from '../../engine/cloudStore';
import {
  isOverlyPermissiveSg,
  isSubnetPublic,
  subnetHasNatRoute,
  testNetworkConnectivity,
  ConnectivityResult,
} from '../../engine/networkEngine';
import { AWS_REGIONS } from '../../types/cloud';

export const VPCConsole: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'vpcs';
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const changeTab = (id: string) => {
    setTab(id);
    setSearchParams(id === 'vpcs' ? {} : { tab: id });
  };

  const store = useCloudStore();
  const { vpcs, subnets, routeTables, internetGateways, natGateways, securityGroups, nacls, activeRegion } = store;

  // O(1) lookup maps replacing repeated .find() scans across VPC tables
  const vpcById = useMemo(() => new Map(vpcs.map((v) => [v.id, v])), [vpcs]);

  useEffect(() => {
    store.trackServiceVisit('vpc');
  }, []);

  const regionAzs = AWS_REGIONS.find((r) => r.id === activeRegion)?.azs ?? AWS_REGIONS[0].azs;

  // Modals
  const [vpcOpen, setVpcOpen] = useState(false);
  const [vpcName, setVpcName] = useState('');
  const [vpcCidr, setVpcCidr] = useState('10.1.0.0/16');

  const [subOpen, setSubOpen] = useState(false);
  const [subName, setSubName] = useState('');
  const [subVpc, setSubVpc] = useState(vpcs[0]?.id ?? '');
  const [subCidr, setSubCidr] = useState('10.1.1.0/24');
  const [subAz, setSubAz] = useState(regionAzs[0]);
  const [subPublic, setSubPublic] = useState(false);

  const [sgOpen, setSgOpen] = useState(false);
  const [sgName, setSgName] = useState('');
  const [sgDesc, setSgDesc] = useState('');
  const [sgVpc, setSgVpc] = useState(vpcs[0]?.id ?? '');

  const [ruleTargetSg, setRuleTargetSg] = useState<string | null>(null);
  const [ruleProto, setRuleProto] = useState<'tcp' | 'udp' | 'icmp' | '-1'>('tcp');
  const [rulePort, setRulePort] = useState(443);
  const [ruleCidr, setRuleCidr] = useState('0.0.0.0/0');
  const [ruleDesc, setRuleDesc] = useState('HTTPS');

  // Route table add route state
  const [rtName, setRtName] = useState('');
  const [rtVpc, setRtVpc] = useState(vpcs[0]?.id ?? '');
  const [igwName, setIgwName] = useState('');
  const [natName, setNatName] = useState('');
  const [natSubnet, setNatSubnet] = useState(subnets[0]?.id ?? '');

  // Reachability test state
  const [reachSource, setReachSource] = useState<'internet' | 'subnet'>('internet');
  const [reachSourceSub, setReachSourceSub] = useState(subnets[0]?.id ?? '');
  const [reachTargetSub, setReachTargetSub] = useState(subnets[0]?.id ?? '');
  const [reachSgId, setReachSgId] = useState(securityGroups[0]?.id ?? '');
  const [reachPort, setReachPort] = useState(80);
  const [reachResult, setReachResult] = useState<ConnectivityResult | null>(null);

  return (
    <ConsoleLayout
      serviceName="Amazon VPC"
      serviceSubtitle="Virtual Private Cloud & Networking"
      accentColor="#8b5cf6"
      activeTab={tab}
      onTabChange={changeTab}
      navItems={[
        { id: 'vpcs', label: 'Your VPCs', badge: vpcs.length },
        { id: 'subnets', label: 'Subnets', badge: subnets.length },
        { id: 'route-tables', label: 'Route Tables', badge: routeTables.length },
        { id: 'igw', label: 'Internet Gateways', badge: internetGateways.length },
        { id: 'nat', label: 'NAT Gateways', badge: natGateways.length },
        { id: 'security-groups', label: 'Security Groups', badge: securityGroups.length },
        { id: 'nacls', label: 'Network ACLs', badge: nacls.length },
        { id: 'reachability', label: 'Reachability Test' },
      ]}
      actions={
        <button type="button" onClick={() => setVpcOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Create VPC
        </button>
      }
    >
      {/* VPCs */}
      {tab === 'vpcs' && (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>VPC ID</th>
                <th>IPv4 CIDR</th>
                <th>State</th>
                <th>Default</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {vpcs.map((v) => (
                <tr key={v.id}>
                  <td className="font-semibold text-white">{v.name}</td>
                  <td className="font-mono text-xs text-aws-orange">{v.id}</td>
                  <td className="font-mono text-xs">{v.cidrBlock}</td>
                  <td><StatusBadge status={v.state} /></td>
                  <td className="text-xs">{v.isDefault ? 'Yes' : 'No'}</td>
                  <td>
                    <button
                      onClick={() => {
                        const r = store.deleteVpc(v.id);
                        if (!r.ok) store.pushToast('error', 'Dependency Violation', r.error ?? '');
                        else store.pushToast('info', 'Deleted', `Deleted VPC ${v.name}`);
                      }}
                      className="text-xs text-red-400 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SUBNETS */}
      {tab === 'subnets' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setSubVpc(vpcs[0]?.id ?? ''); setSubOpen(true); }} className="btn-primary text-xs">
              <Plus className="h-3.5 w-3.5" /> Create Subnet
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Subnet ID</th>
                  <th>VPC</th>
                  <th>CIDR</th>
                  <th>AZ</th>
                  <th>Routing Tier</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {subnets.map((sub) => {
                  const pub = isSubnetPublic(store, sub.id);
                  const nat = subnetHasNatRoute(store, sub.id);
                  return (
                    <tr key={sub.id}>
                      <td className="font-semibold text-white">{sub.name}</td>
                      <td className="font-mono text-xs text-aws-orange">{sub.id}</td>
                      <td className="font-mono text-xs text-slate-400">{vpcById.get(sub.vpcId)?.name ?? sub.vpcId}</td>
                      <td className="font-mono text-xs">{sub.cidrBlock}</td>
                      <td className="text-xs">{sub.availabilityZone}</td>
                      <td>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            pub
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : nat
                              ? 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                              : 'border-slate-500/30 bg-slate-600/20 text-slate-300'
                          }`}
                        >
                          {pub ? 'Public (IGW)' : nat ? 'Private (NAT)' : 'Isolated Private'}
                        </span>
                      </td>
                      <td>
                        <button
                          onClick={() => {
                            const r = store.deleteSubnet(sub.id);
                            if (!r.ok) store.pushToast('error', 'Dependency Violation', r.error ?? '');
                          }}
                          className="text-xs text-red-400 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ROUTE TABLES */}
      {tab === 'route-tables' && (
        <div className="space-y-4">
          <div className="card-aws p-3 flex flex-wrap items-end gap-2">
            <div>
              <label className="label-aws">New Route Table Name</label>
              <input value={rtName} onChange={(e) => setRtName(e.target.value)} placeholder="private-app-rt" className="input-aws text-xs" />
            </div>
            <div>
              <label className="label-aws">VPC</label>
              <select value={rtVpc} onChange={(e) => setRtVpc(e.target.value)} className="input-aws text-xs">
                {vpcs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>
            <button
              onClick={() => {
                if (!rtName.trim()) return;
                store.createRouteTable(rtName, rtVpc || vpcs[0].id);
                setRtName('');
              }}
              className="btn-secondary text-xs py-1.5"
            >
              Create Route Table
            </button>
          </div>
          {routeTables.map((rt) => (
            <div key={rt.id} className="card-aws p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-white text-sm">{rt.name}</span>
                  <span className="ml-2 font-mono text-xs text-aws-orange">{rt.id}</span>
                  {rt.isMain && <span className="ml-2 rounded-[4px] border border-line bg-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">Main</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {internetGateways.filter((g) => g.vpcId === rt.vpcId).map((g) => (
                    <button
                      key={g.id}
                      onClick={() => {
                        store.addRoute(rt.id, { destinationCidr: '0.0.0.0/0', targetType: 'igw', targetId: g.id, state: 'active' });
                        store.pushToast('success', 'Route Added', `0.0.0.0/0 -> ${g.name}`);
                      }}
                      className="btn-secondary py-1 text-[11px]"
                    >
                      + 0.0.0.0/0 → {g.name}
                    </button>
                  ))}
                  {natGateways.filter((n) => n.vpcId === rt.vpcId).map((n) => (
                    <button
                      key={n.id}
                      onClick={() => {
                        store.addRoute(rt.id, { destinationCidr: '0.0.0.0/0', targetType: 'nat', targetId: n.id, state: 'active' });
                        store.pushToast('success', 'Route Added', `0.0.0.0/0 -> ${n.name}`);
                      }}
                      className="btn-secondary py-1 text-[11px]"
                    >
                      + 0.0.0.0/0 → {n.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs">
                  <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">Routes</div>
                  {rt.routes.map((r) => (
                    <div key={r.destinationCidr} className="flex items-center justify-between font-mono py-0.5">
                      <span>{r.destinationCidr} → <span className="text-emerald-300">{r.targetId}</span></span>
                      {r.targetType !== 'local' && (
                        <button onClick={() => store.removeRoute(rt.id, r.destinationCidr)} className="text-red-400 text-[10px]">remove</button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs">
                  <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">Associated Subnets</div>
                  <div className="flex flex-wrap gap-1">
                    {rt.associatedSubnetIds.map((sid) => (
                      <span key={sid} className="rounded bg-aws-surface px-1.5 py-0.5 font-mono text-[10px]">
                        {subnets.find((s) => s.id === sid)?.name ?? sid}
                      </span>
                    ))}
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          store.associateSubnetRouteTable(e.target.value, rt.id);
                          e.target.value = '';
                        }
                      }}
                      className="rounded border border-aws-border bg-aws-panel px-1.5 py-0.5 text-[10px]"
                    >
                      <option value="">+ Associate subnet</option>
                      {subnets.filter((s) => s.vpcId === rt.vpcId).map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* INTERNET GATEWAYS */}
      {tab === 'igw' && (
        <div className="space-y-3">
          <div className="card-aws p-3 flex flex-wrap items-end gap-2">
            <div>
              <label className="label-aws">IGW Name</label>
              <input value={igwName} onChange={(e) => setIgwName(e.target.value)} placeholder="prod-igw" className="input-aws text-xs" />
            </div>
            <button onClick={() => { store.createIgw(igwName); setIgwName(''); }} className="btn-primary text-xs py-1.5">Create IGW</button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead><tr><th>Name</th><th>ID</th><th>State</th><th>VPC</th><th>Actions</th></tr></thead>
              <tbody>
                {internetGateways.map((g) => (
                  <tr key={g.id}>
                    <td className="font-semibold text-white">{g.name}</td>
                    <td className="font-mono text-xs text-aws-orange">{g.id}</td>
                    <td><StatusBadge status={g.state} /></td>
                    <td className="font-mono text-xs">{g.vpcId ?? '—'}</td>
                    <td>
                      {g.vpcId ? (
                        <button onClick={() => store.detachIgw(g.id)} className="text-xs text-amber-400 hover:underline">Detach</button>
                      ) : (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              const r = store.attachIgw(g.id, e.target.value);
                              if (!r.ok) store.pushToast('error', 'Attach Failed', r.error ?? '');
                              e.target.value = '';
                            }
                          }}
                          className="rounded border border-aws-border bg-[#0c1424] px-2 py-0.5 text-xs"
                        >
                          <option value="">Attach to VPC...</option>
                          {vpcs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NAT GATEWAYS */}
      {tab === 'nat' && (
        <div className="space-y-3">
          <div className="card-aws p-3 flex flex-wrap items-end gap-2">
            <div>
              <label className="label-aws">NAT Name</label>
              <input value={natName} onChange={(e) => setNatName(e.target.value)} placeholder="prod-nat-gw" className="input-aws text-xs" />
            </div>
            <div>
              <label className="label-aws">Public Subnet</label>
              <select value={natSubnet} onChange={(e) => setNatSubnet(e.target.value)} className="input-aws text-xs">
                {subnets.map((s) => <option key={s.id} value={s.id}>{s.name} ({isSubnetPublic(store, s.id) ? 'Public' : 'Private'})</option>)}
              </select>
            </div>
            <button
              onClick={() => {
                const r = store.createNatGateway(natName, natSubnet || subnets[0]?.id);
                if (!r.ok) store.pushToast('error', 'NAT Error', r.error ?? '');
                else { store.pushToast('success', 'NAT Created', `NAT Gateway ${r.data} available.`); setNatName(''); }
              }}
              className="btn-primary text-xs py-1.5"
            >
              Create NAT Gateway
            </button>
          </div>
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead><tr><th>Name</th><th>NAT ID</th><th>Subnet</th><th>Public IP</th><th>State</th></tr></thead>
              <tbody>
                {natGateways.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-xs text-slate-500">No NAT Gateways deployed.</td></tr>
                ) : (
                  natGateways.map((n) => (
                    <tr key={n.id}>
                      <td className="font-semibold text-white">{n.name}</td>
                      <td className="font-mono text-xs text-aws-orange">{n.id}</td>
                      <td className="font-mono text-xs">{n.subnetId}</td>
                      <td className="font-mono text-xs text-emerald-300">{n.publicIp}</td>
                      <td><StatusBadge status={n.state} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECURITY GROUPS */}
      {tab === 'security-groups' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button onClick={() => { setSgVpc(vpcs[0]?.id ?? ''); setSgOpen(true); }} className="btn-primary text-xs">
              <Plus className="h-3.5 w-3.5" /> Create Security Group
            </button>
          </div>
          {securityGroups.map((sg) => {
            const risky = isOverlyPermissiveSg(sg);
            return (
              <div key={sg.id} className="card-aws p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">{sg.name}</span>
                    <span className="font-mono text-xs text-aws-orange">{sg.id}</span>
                    {risky && (
                      <span className="rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                        Open to 0.0.0.0/0
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setRuleTargetSg(sg.id)} className="btn-secondary py-1 text-xs">+ Inbound Rule</button>
                    <button
                      onClick={() => {
                        const r = store.deleteSecurityGroup(sg.id);
                        if (!r.ok) store.pushToast('error', 'Dependency Violation', r.error ?? '');
                      }}
                      className="btn-danger py-1 text-xs"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-400">{sg.description}</p>
                <div className="rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs">
                  <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">Inbound Rules</div>
                  {sg.inboundRules.length === 0 ? (
                    <div className="text-slate-500">No inbound rules (all inbound traffic denied).</div>
                  ) : (
                    sg.inboundRules.map((r) => (
                      <div key={r.id} className="flex items-center justify-between font-mono py-0.5">
                        <span>
                          <span className="text-purple-300">{r.protocol.toUpperCase()}</span> Port {r.fromPort === r.toPort ? r.fromPort : `${r.fromPort}-${r.toPort}`} ←{' '}
                          <span className={r.sourceCidr === '0.0.0.0/0' && (r.fromPort === 22 || r.fromPort === 3389 || r.protocol === '-1') ? 'text-red-300 font-bold' : 'text-emerald-300'}>
                            {r.sourceCidr}
                          </span>{' '}
                          <span className="text-slate-500 font-sans">({r.description})</span>
                        </span>
                        <button onClick={() => store.removeSgRule(sg.id, 'inbound', r.id)} className="text-red-400 text-[10px] hover:underline">Remove</button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* NACLs */}
      {tab === 'nacls' && (
        <div className="space-y-3">
          {nacls.map((n) => (
            <div key={n.id} className="card-aws p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-sm">{n.name}</span>
                <span className="font-mono text-xs text-aws-orange">{n.id}</span>
                <span className="text-[11px] text-slate-400">Stateless subnet firewall</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs font-mono">
                <div className="rounded border border-aws-border bg-[#0c1424] p-2.5">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase text-slate-400">Inbound Rules</div>
                  {n.inboundRules.map((r) => (
                    <div key={r.ruleNumber}>#{r.ruleNumber} {r.action.toUpperCase()} {r.protocol === '-1' ? 'ALL' : r.protocol} {r.cidrBlock}</div>
                  ))}
                </div>
                <div className="rounded border border-aws-border bg-[#0c1424] p-2.5">
                  <div className="mb-1 font-sans text-[10px] font-semibold uppercase text-slate-400">Outbound Rules</div>
                  {n.outboundRules.map((r) => (
                    <div key={r.ruleNumber}>#{r.ruleNumber} {r.action.toUpperCase()} {r.protocol === '-1' ? 'ALL' : r.protocol} {r.cidrBlock}</div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* REACHABILITY ANALYZER */}
      {tab === 'reachability' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card-aws p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-purple-400" /> Network Reachability Analyzer
            </h3>
            <p className="text-xs text-slate-400">
              Evaluates real Internet Gateway, Route Table, stateless NACL, and stateful Security Group rules.
            </p>
            <div>
              <label className="label-aws">Source</label>
              <select value={reachSource} onChange={(e) => setReachSource(e.target.value as 'internet')} className="input-aws">
                <option value="internet">Public Internet (203.0.113.10)</option>
                <option value="subnet">Another Subnet</option>
              </select>
            </div>
            {reachSource === 'subnet' && (
              <div>
                <label className="label-aws">Source Subnet</label>
                <select value={reachSourceSub} onChange={(e) => setReachSourceSub(e.target.value)} className="input-aws">
                  {subnets.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.cidrBlock})</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="label-aws">Target Subnet</label>
              <select value={reachTargetSub} onChange={(e) => setReachTargetSub(e.target.value)} className="input-aws">
                {subnets.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.cidrBlock})</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-aws">Target Security Group</label>
                <select value={reachSgId} onChange={(e) => setReachSgId(e.target.value)} className="input-aws">
                  {securityGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label-aws">Destination TCP Port</label>
                <input type="number" value={reachPort} onChange={(e) => setReachPort(Number(e.target.value))} className="input-aws" />
              </div>
            </div>
            <button
              onClick={() =>
                setReachResult(
                  testNetworkConnectivity(store, {
                    sourceType: reachSource,
                    sourceIpOrSubnetId: reachSourceSub,
                    targetSubnetId: reachTargetSub,
                    targetSecurityGroupIds: [reachSgId],
                    protocol: 'tcp',
                    port: reachPort,
                  })
                )
              }
              className="btn-primary"
            >
              Run Connectivity Test
            </button>
          </div>

          <div className="card-aws p-5">
            <h3 className="text-sm font-bold text-white mb-3">Hop-by-Hop Evaluation</h3>
            {!reachResult ? (
              <p className="text-xs text-slate-500">Click "Run Connectivity Test" to trace packet evaluation across your VPC layers.</p>
            ) : (
              <div className="space-y-3">
                <div className={`rounded border p-3 text-xs font-semibold ${reachResult.reachable ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'}`}>
                  {reachResult.summary}
                </div>
                <div className="space-y-2">
                  {reachResult.steps.map((st, idx) => (
                    <div key={idx} className="flex items-start gap-2 rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs">
                      {st.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" /> : <XCircle className="h-4 w-4 text-red-400 shrink-0" />}
                      <div>
                        <div className="font-semibold text-white">{st.layer}</div>
                        <div className="text-slate-400">{st.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALS */}
      <Modal open={vpcOpen} onClose={() => setVpcOpen(false)} title="Create VPC">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createVpc({ name: vpcName, cidrBlock: vpcCidr });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'VPC Created', `${r.data!.name} (${r.data!.cidrBlock}) created with main route table & default NACL.`);
              setVpcOpen(false);
              setVpcName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Name</label>
            <input value={vpcName} onChange={(e) => setVpcName(e.target.value)} placeholder="prod-vpc" className="input-aws" required />
          </div>
          <div>
            <label className="label-aws">IPv4 CIDR block</label>
            <input value={vpcCidr} onChange={(e) => setVpcCidr(e.target.value)} placeholder="10.1.0.0/16" className="input-aws font-mono" required />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVpcOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create VPC</button>
          </div>
        </form>
      </Modal>

      <Modal open={subOpen} onClose={() => setSubOpen(false)} title="Create Subnet">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createSubnet({ name: subName, vpcId: subVpc, cidrBlock: subCidr, availabilityZone: subAz, mapPublicIpOnLaunch: subPublic });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else { store.pushToast('success', 'Subnet Created', `${subName} created.`); setSubOpen(false); setSubName(''); }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">VPC</label>
            <select value={subVpc} onChange={(e) => setSubVpc(e.target.value)} className="input-aws">
              {vpcs.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.cidrBlock})</option>)}
            </select>
          </div>
          <div>
            <label className="label-aws">Subnet name</label>
            <input value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="app-private-1a" className="input-aws" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">CIDR block</label>
              <input value={subCidr} onChange={(e) => setSubCidr(e.target.value)} className="input-aws font-mono" required />
            </div>
            <div>
              <label className="label-aws">Availability Zone</label>
              <select value={subAz} onChange={(e) => setSubAz(e.target.value)} className="input-aws">
                {regionAzs.map((az) => <option key={az} value={az}>{az}</option>)}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input type="checkbox" checked={subPublic} onChange={(e) => setSubPublic(e.target.checked)} />
            Auto-assign public IPv4 address
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Subnet</button>
          </div>
        </form>
      </Modal>

      <Modal open={sgOpen} onClose={() => setSgOpen(false)} title="Create Security Group">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createSecurityGroup({ name: sgName, description: sgDesc, vpcId: sgVpc });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else { setSgOpen(false); setSgName(''); setSgDesc(''); }
          }}
          className="space-y-3"
        >
          <input value={sgName} onChange={(e) => setSgName(e.target.value)} placeholder="app-sg" className="input-aws" required />
          <input value={sgDesc} onChange={(e) => setSgDesc(e.target.value)} placeholder="Allow HTTP from ALB" className="input-aws" />
          <select value={sgVpc} onChange={(e) => setSgVpc(e.target.value)} className="input-aws">
            {vpcs.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSgOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(ruleTargetSg)} onClose={() => setRuleTargetSg(null)} title="Add Inbound Security Group Rule">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!ruleTargetSg) return;
            const r = store.addSgRule(ruleTargetSg, 'inbound', {
              protocol: ruleProto,
              fromPort: ruleProto === '-1' ? 0 : rulePort,
              toPort: ruleProto === '-1' ? 65535 : rulePort,
              sourceCidr: ruleCidr,
              description: ruleDesc,
            });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else setRuleTargetSg(null);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">Protocol</label>
              <select value={ruleProto} onChange={(e) => setRuleProto(e.target.value as 'tcp')} className="input-aws">
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
                <option value="icmp">ICMP</option>
                <option value="-1">All Traffic</option>
              </select>
            </div>
            <div>
              <label className="label-aws">Port</label>
              <input type="number" value={rulePort} onChange={(e) => setRulePort(Number(e.target.value))} className="input-aws" />
            </div>
          </div>
          <div>
            <label className="label-aws">Source CIDR</label>
            <input value={ruleCidr} onChange={(e) => setRuleCidr(e.target.value)} className="input-aws font-mono" required />
          </div>
          <div>
            <label className="label-aws">Description</label>
            <input value={ruleDesc} onChange={(e) => setRuleDesc(e.target.value)} className="input-aws" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRuleTargetSg(null)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Add Rule</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
