import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Activity, BellRing } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { Pagination } from '../../components/common/Pagination';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useDebounce } from '../../hooks/useDebounce';
import { useCloudStore } from '../../engine/cloudStore';

export const CloudWatchConsole: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'alarms';
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const changeTab = (t: string) => {
    setTab(t);
    setSearchParams(t === 'alarms' ? {} : { tab: t });
  };

  const store = useCloudStore();
  const { alarms, logEvents, auditLog, instances, snsTopics } = store;

  useEffect(() => {
    store.trackServiceVisit('cloudwatch');
  }, []);

  const [alarmOpen, setAlarmOpen] = useState(false);
  const [aName, setAName] = useState('HighCPU-Alert');
  const [aMetric, setAMetric] = useState('CPUUtilization');
  const [aRes, setARes] = useState(instances[0]?.id ?? 'all-instances');
  const [aThreshold, setAThreshold] = useState(80);
  const [aSns, setASns] = useState(snsTopics[0]?.arn ?? '');
  const [auditFilter, setAuditFilter] = useState('');
  const debouncedAuditFilter = useDebounce(auditFilter, 180);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(10);

  useEffect(() => {
    setAuditPage(1);
  }, [debouncedAuditFilter]);

  const filteredAudit = useMemo(() => {
    const q = debouncedAuditFilter.trim().toLowerCase();
    return q
      ? auditLog.filter(
          (a) =>
            a.service.toLowerCase().includes(q) ||
            a.action.toLowerCase().includes(q) ||
            a.status.toLowerCase().includes(q)
        )
      : auditLog;
  }, [auditLog, debouncedAuditFilter]);

  const paginatedAudit = useMemo(
    () => filteredAudit.slice((auditPage - 1) * auditPageSize, auditPage * auditPageSize),
    [filteredAudit, auditPage, auditPageSize]
  );

  return (
    <ConsoleLayout
      serviceName="CloudWatch & Trail"
      serviceSubtitle="Monitoring, Alarms & Audit Trail"
      accentColor="#ec4899"
      activeTab={tab}
      onTabChange={changeTab}
      navItems={[
        { id: 'alarms', label: 'Alarms', badge: alarms.length },
        { id: 'logs', label: 'Log Events', badge: logEvents.length },
        { id: 'audit', label: 'CloudTrail Audit', badge: auditLog.length },
      ]}
      actions={
        <button onClick={() => setAlarmOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Create Alarm
        </button>
      }
    >
      {tab === 'alarms' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card-aws p-3">
              <div className="text-[11px] text-slate-400">Active Alarms</div>
              <div className="mt-1 text-2xl font-bold text-white">{alarms.length}</div>
            </div>
            <div className="card-aws p-3">
              <div className="text-[11px] text-slate-400">In ALARM State</div>
              <div className="mt-1 text-2xl font-bold text-red-400">{alarms.filter((a) => a.state === 'ALARM').length}</div>
            </div>
            <div className="card-aws p-3">
              <div className="text-[11px] text-slate-400">Running EC2</div>
              <div className="mt-1 text-2xl font-bold text-emerald-400">{instances.filter((i) => i.state === 'running').length}</div>
            </div>
            <div className="card-aws p-3">
              <div className="text-[11px] text-slate-400">Denied API Events</div>
              <div className="mt-1 text-2xl font-bold text-amber-400">{auditLog.filter((a) => a.status === 'DENIED').length}</div>
            </div>
          </div>

          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead><tr><th>Alarm Name</th><th>Metric</th><th>Condition</th><th>State</th><th>SNS Target</th><th>Actions</th></tr></thead>
              <tbody>
                {alarms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-0">
                      <EmptyState
                        compact
                        icon={<BellRing className="h-5 w-5" />}
                        title="No CloudWatch alarms"
                        description="Create a metric alarm to monitor CPU utilization, errors, or latency and notify an SNS topic."
                        action={
                          <button type="button" onClick={() => setAlarmOpen(true)} className="btn-primary">
                            Create alarm
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  alarms.map((a) => (
                    <tr key={a.id}>
                      <td className="font-semibold text-white">{a.name}</td>
                      <td className="font-mono text-xs">{a.namespace}/{a.metricName}</td>
                      <td className="text-xs">&gt; {a.threshold} ({a.evaluationPeriods}p)</td>
                      <td><StatusBadge status={a.state} /></td>
                      <td className="font-mono text-[11px] text-slate-400">{a.snsTopicArn?.split(':').pop() ?? 'None'}</td>
                      <td className="flex gap-2">
                        <button
                          onClick={() => {
                            const next = a.state === 'ALARM' ? 'OK' : 'ALARM';
                            store.setAlarmState(a.id, next);
                            if (next === 'ALARM' && a.snsTopicArn) {
                              const tName = a.snsTopicArn.split(':').pop();
                              if (tName) store.publishSnsMessage(tName, `ALARM: ${a.name}`, `${a.metricName} breached threshold ${a.threshold}`);
                            }
                          }}
                          className="text-xs text-amber-400 hover:underline"
                        >
                          Toggle State
                        </button>
                        <button onClick={() => store.deleteAlarm(a.id)} className="text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card-aws p-3 font-mono text-[11px] space-y-1 max-h-[65vh] overflow-y-auto bg-[#060c17]">
          {logEvents.map((l) => (
            <div key={l.id} className="flex gap-2 border-b border-aws-border/40 py-1">
              <span className="shrink-0 text-slate-500">{l.timestamp.slice(11, 19)}</span>
              <span className={`shrink-0 font-semibold ${l.level === 'ERROR' ? 'text-red-400' : l.level === 'WARN' ? 'text-amber-400' : 'text-emerald-400'}`}>
                [{l.level}]
              </span>
              <span className="shrink-0 text-sky-400">{l.logGroup}</span>
              <span className="text-slate-200">{l.message}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-3">
          <input value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} placeholder="Filter by service, action, or status (SUCCESS/DENIED/ERROR)..." className="input-aws max-w-md text-xs" />
          <div className="card-aws overflow-x-auto">
            <table className="console-table">
              <thead><tr><th>Time</th><th>Service</th><th>Action</th><th>Principal</th><th>Status</th><th>Detail</th></tr></thead>
              <tbody>
                {paginatedAudit.map((a) => (
                  <tr key={a.id}>
                    <td className="font-mono text-[11px] text-slate-400">{a.timestamp.slice(11, 19)}</td>
                    <td className="font-semibold text-white text-xs">{a.service}</td>
                    <td className="font-mono text-xs text-aws-orange">{a.action}</td>
                    <td className="text-xs text-slate-300">{a.principal}</td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="text-xs text-slate-400 max-w-xs truncate" title={a.message}>{a.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              page={auditPage}
              pageSize={auditPageSize}
              totalItems={filteredAudit.length}
              onPageChange={setAuditPage}
              onPageSizeChange={setAuditPageSize}
              pageSizeOptions={[10, 25, 50]}
            />
          </div>
        </div>
      )}

      <Modal open={alarmOpen} onClose={() => setAlarmOpen(false)} title="Create CloudWatch Metric Alarm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            store.createAlarm({
              name: aName,
              namespace: 'AWS/EC2',
              metricName: aMetric,
              resourceId: aRes,
              comparisonOperator: 'GreaterThanThreshold',
              threshold: aThreshold,
              evaluationPeriods: 2,
              state: 'OK',
              snsTopicArn: aSns || null,
            });
            store.pushToast('success', 'Alarm Created', `${aName} active.`);
            setAlarmOpen(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Alarm Name</label>
            <input value={aName} onChange={(e) => setAName(e.target.value)} className="input-aws" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-aws">Metric</label>
              <select value={aMetric} onChange={(e) => setAMetric(e.target.value)} className="input-aws">
                <option>CPUUtilization</option>
                <option>StatusCheckFailed</option>
                <option>Errors</option>
                <option>Duration</option>
                <option>HTTPCode_ELB_5XX_Count</option>
              </select>
            </div>
            <div>
              <label className="label-aws">Threshold</label>
              <input type="number" value={aThreshold} onChange={(e) => setAThreshold(Number(e.target.value))} className="input-aws" />
            </div>
          </div>
          <div>
            <label className="label-aws">Target Resource</label>
            <input value={aRes} onChange={(e) => setARes(e.target.value)} className="input-aws font-mono text-xs" />
          </div>
          <div>
            <label className="label-aws">Notify SNS Topic</label>
            <select value={aSns} onChange={(e) => setASns(e.target.value)} className="input-aws">
              <option value="">None</option>
              {snsTopics.map((t) => <option key={t.arn} value={t.arn}>{t.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAlarmOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Alarm</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
