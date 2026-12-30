import React, { useEffect, useState } from 'react';
import { Plus, Play, Trash2, ArrowLeft, Zap, Save } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useCloudStore } from '../../engine/cloudStore';
import { LambdaFunction } from '../../types/cloud';

export const LambdaConsole: React.FC = () => {
  const store = useCloudStore();
  const { lambdaFunctions, iamRoles } = store;

  useEffect(() => {
    store.trackServiceVisit('lambda');
  }, []);

  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'code' | 'test' | 'config' | 'triggers' | 'logs'>('code');
  const [createOpen, setCreateOpen] = useState(false);

  const [newName, setNewName] = useState('');
  const [newRuntime, setNewRuntime] = useState<LambdaFunction['runtime']>('nodejs20.x');
  const [newRole, setNewRole] = useState(iamRoles[0]?.roleName ?? 'LambdaExecutionRole');
  const [newMemory, setNewMemory] = useState(128);
  const [newTimeout, setNewTimeout] = useState(10);

  const selected = lambdaFunctions.find((f) => f.name === selectedName) ?? null;

  const [codeDraft, setCodeDraft] = useState('');
  const [eventPayload, setEventPayload] = useState('{\n  "name": "DevOps Engineer"\n}');
  const [envKey, setEnvKey] = useState('');
  const [envVal, setEnvVal] = useState('');
  const [triggerType, setTriggerType] = useState<LambdaFunction['triggers'][0]['type']>('SQS');
  const [triggerSource, setTriggerSource] = useState('arn:aws:sqs:us-east-1:123456789012:orders-queue');

  useEffect(() => {
    if (selected) setCodeDraft(selected.code);
  }, [selected?.name]);

  const handleInvoke = () => {
    if (!selected) return;
    store.updateLambdaFunction(selected.name, { code: codeDraft });
    const r = store.invokeLambdaFunction(selected.name, eventPayload);
    if (!r.ok) store.pushToast('error', 'Invoke Failed', r.error ?? '');
    else {
      store.pushToast(
        r.data?.status === 'SUCCESS' ? 'success' : 'error',
        `Invocation ${r.data?.status}`,
        `Completed in ${r.data?.durationMs} ms`
      );
      setSubTab('test');
    }
  };

  return (
    <ConsoleLayout
      serviceName="AWS Lambda"
      serviceSubtitle="Serverless Compute Functions"
      accentColor="#ff9900"
      activeTab="functions"
      onTabChange={() => setSelectedName(null)}
      navItems={[{ id: 'functions', label: 'Functions', badge: lambdaFunctions.length }]}
      actions={
        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Create function
        </button>
      }
    >
      {!selected ? (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Function name</th>
                <th>Runtime</th>
                <th>Memory / Timeout</th>
                <th>Triggers</th>
                <th>Invocations</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {lambdaFunctions.map((fn) => (
                <tr key={fn.id}>
                  <td>
                    <button
                      onClick={() => { setSelectedName(fn.name); setSubTab('code'); }}
                      className="font-semibold text-aws-orange hover:underline inline-flex items-center gap-1.5"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {fn.name}
                    </button>
                  </td>
                  <td className="font-mono text-xs">{fn.runtime}</td>
                  <td className="text-xs text-slate-300">{fn.memoryMb} MB · {fn.timeoutSec}s</td>
                  <td className="text-xs">{fn.triggers.length}</td>
                  <td className="text-xs">{fn.invocations.length}</td>
                  <td>
                    <button onClick={() => store.deleteLambdaFunction(fn.name)} className="text-xs text-red-400 hover:underline">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <button onClick={() => setSelectedName(null)} className="btn-secondary py-1 px-2 text-xs">
                <ArrowLeft className="h-3.5 w-3.5" /> Functions
              </button>
              <div>
                <h2 className="text-base font-bold text-white">{selected.name}</h2>
                <p className="font-mono text-[11px] text-slate-400">{selected.arn}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['code', 'test', 'config', 'triggers', 'logs'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setSubTab(t)}
                  className={`rounded px-3 py-1.5 text-xs font-medium capitalize ${
                    subTab === t
                      ? 'bg-elevated text-ink border border-line-strong'
                      : 'bg-aws-panel text-slate-300 border border-aws-border hover:bg-aws-hover'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {subTab === 'code' && (
            <div className="card-aws p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-400">
                  Runtime: <span className="font-mono text-white">{selected.runtime}</span> · Handler: <span className="font-mono text-white">{selected.handler}</span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      store.updateLambdaFunction(selected.name, { code: codeDraft });
                      store.pushToast('success', 'Deployed', `Saved code for ${selected.name}`);
                    }}
                    className="btn-secondary text-xs py-1"
                  >
                    <Save className="h-3.5 w-3.5" /> Deploy
                  </button>
                  <button onClick={handleInvoke} className="btn-primary text-xs py-1">
                    <Play className="h-3.5 w-3.5" /> Deploy & Test
                  </button>
                </div>
              </div>
              <textarea
                rows={14}
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                className="input-aws font-mono text-xs bg-[#060c17] leading-relaxed"
                spellCheck={false}
              />
            </div>
          )}

          {subTab === 'test' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">Test Event JSON</h3>
                <textarea rows={8} value={eventPayload} onChange={(e) => setEventPayload(e.target.value)} className="input-aws font-mono text-xs bg-[#060c17]" />
                <button onClick={handleInvoke} className="btn-primary text-xs">
                  <Play className="h-3.5 w-3.5" /> Invoke Function
                </button>
              </div>
              <div className="card-aws p-4 space-y-2">
                <h3 className="text-sm font-bold text-white">Latest Execution Result</h3>
                {selected.invocations.length === 0 ? (
                  <p className="text-xs text-slate-500">Invoke the function to see response & CloudWatch logs.</p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs">
                      <StatusBadge status={selected.invocations[0].status} />
                      <span className="text-slate-400">{selected.invocations[0].durationMs} ms · {selected.invocations[0].memoryUsedMb} MB</span>
                    </div>
                    <pre className="max-h-48 overflow-auto rounded bg-[#060c17] p-2.5 font-mono text-xs text-emerald-300 border border-aws-border">
                      {selected.invocations[0].response}
                    </pre>
                    <pre className="max-h-36 overflow-auto rounded bg-[#060c17] p-2.5 font-mono text-[11px] text-slate-400 border border-aws-border">
                      {selected.invocations[0].logs.join('\n')}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === 'config' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">General Configuration</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label-aws">Memory (MB)</label>
                    <input
                      type="number"
                      min={128}
                      max={10240}
                      step={64}
                      value={selected.memoryMb}
                      onChange={(e) => store.updateLambdaFunction(selected.name, { memoryMb: Number(e.target.value) })}
                      className="input-aws text-xs"
                    />
                  </div>
                  <div>
                    <label className="label-aws">Timeout (sec)</label>
                    <input
                      type="number"
                      min={1}
                      max={900}
                      value={selected.timeoutSec}
                      onChange={(e) => store.updateLambdaFunction(selected.name, { timeoutSec: Number(e.target.value) })}
                      className="input-aws text-xs"
                    />
                  </div>
                </div>
                <div className="text-xs text-slate-400">
                  Execution Role: <span className="font-mono text-white">{selected.roleName}</span>
                </div>
              </div>

              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">Environment Variables</h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!envKey.trim()) return;
                    store.updateLambdaFunction(selected.name, {
                      envVars: [...selected.envVars.filter((x) => x.key !== envKey.trim()), { key: envKey.trim(), value: envVal }],
                    });
                    setEnvKey('');
                    setEnvVal('');
                  }}
                  className="flex gap-2"
                >
                  <input value={envKey} onChange={(e) => setEnvKey(e.target.value)} placeholder="KEY" className="input-aws text-xs font-mono" />
                  <input value={envVal} onChange={(e) => setEnvVal(e.target.value)} placeholder="value" className="input-aws text-xs font-mono" />
                  <button type="submit" className="btn-secondary text-xs">Add</button>
                </form>
                <div className="space-y-1">
                  {selected.envVars.map((ev) => (
                    <div key={ev.key} className="flex items-center justify-between rounded bg-[#0c1424] px-2.5 py-1.5 font-mono text-xs">
                      <span><span className="text-sky-300">{ev.key}</span> = <span className="text-emerald-300">{ev.value}</span></span>
                      <button
                        onClick={() => store.updateLambdaFunction(selected.name, { envVars: selected.envVars.filter((x) => x.key !== ev.key) })}
                        className="text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subTab === 'triggers' && (
            <div className="card-aws p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Event Source Triggers</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  store.addLambdaTrigger(selected.name, triggerType, triggerSource);
                  store.pushToast('success', 'Trigger Added', `Connected ${triggerType} to ${selected.name}`);
                }}
                className="flex flex-wrap gap-2"
              >
                <select value={triggerType} onChange={(e) => setTriggerType(e.target.value as 'SQS')} className="input-aws w-auto text-xs">
                  <option>API Gateway</option>
                  <option>S3</option>
                  <option>SQS</option>
                  <option>SNS</option>
                  <option>EventBridge</option>
                </select>
                <input value={triggerSource} onChange={(e) => setTriggerSource(e.target.value)} className="input-aws flex-1 text-xs font-mono" />
                <button type="submit" className="btn-primary text-xs">Add Trigger</button>
              </form>
              <div className="space-y-2">
                {selected.triggers.map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded border border-aws-border bg-[#0c1424] px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-aws-orange mr-2">{t.type}</span>
                      <span className="font-mono text-slate-300">{t.sourceArn}</span>
                    </div>
                    <button onClick={() => store.removeLambdaTrigger(selected.name, t.id)} className="text-red-400 hover:underline">Remove</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'logs' && (
            <div className="space-y-2">
              {selected.invocations.length === 0 ? (
                <div className="card-aws p-6 text-center text-xs text-slate-500">No invocations recorded yet.</div>
              ) : (
                selected.invocations.map((inv) => (
                  <div key={inv.id} className="card-aws p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={inv.status} />
                        <span className="font-mono text-slate-400">{inv.requestId}</span>
                      </div>
                      <span className="text-slate-500">{inv.timestamp.slice(11, 19)} · {inv.durationMs}ms</span>
                    </div>
                    <pre className="rounded bg-[#060c17] p-2 font-mono text-[11px] text-slate-300 overflow-x-auto">
                      {inv.logs.join('\n')}
                    </pre>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Lambda Function">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createLambdaFunction({
              name: newName,
              description: 'Created in CloudLab Lambda console',
              runtime: newRuntime,
              roleName: newRole,
              memoryMb: newMemory,
              timeoutSec: newTimeout,
            });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'Function Created', `Created ${r.data!.name}`);
              setSelectedName(r.data!.name);
              setCreateOpen(false);
              setNewName('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Function name</label>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="process-order" className="input-aws" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">Runtime</label>
              <select value={newRuntime} onChange={(e) => setNewRuntime(e.target.value as LambdaFunction['runtime'])} className="input-aws">
                <option value="nodejs20.x">Node.js 20.x</option>
                <option value="nodejs18.x">Node.js 18.x</option>
                <option value="python3.12">Python 3.12 (preview)</option>
                <option value="python3.11">Python 3.11 (preview)</option>
              </select>
            </div>
            <div>
              <label className="label-aws">Execution Role</label>
              <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="input-aws">
                {iamRoles.map((r) => <option key={r.id} value={r.roleName}>{r.roleName}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">Memory (MB)</label>
              <input type="number" min={128} value={newMemory} onChange={(e) => setNewMemory(Number(e.target.value))} className="input-aws" />
            </div>
            <div>
              <label className="label-aws">Timeout (sec)</label>
              <input type="number" min={1} value={newTimeout} onChange={(e) => setNewTimeout(Number(e.target.value))} className="input-aws" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create function</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
