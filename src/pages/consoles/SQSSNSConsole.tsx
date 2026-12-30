import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Send, Inbox, Trash2, Plus, Bell } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { useCloudStore } from '../../engine/cloudStore';

export const SQSSNSConsole: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'sns' ? 'sns' : 'sqs';
  const [tab, setTab] = useState(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const changeTab = (t: string) => {
    setTab(t);
    setSearchParams({ tab: t });
  };

  const store = useCloudStore();
  const { sqsQueues, snsTopics, lambdaFunctions } = store;

  useEffect(() => {
    store.trackServiceVisit(tab === 'sns' ? 'sns' : 'sqs');
  }, [tab]);

  // SQS form
  const [qName, setQName] = useState('');
  const [qType, setQType] = useState<'standard' | 'fifo'>('standard');
  const [qVis, setQVis] = useState(30);
  const [qDlq, setQDlq] = useState('');
  const [msgBody, setMsgBody] = useState('{"orderId": "ORD-1001", "amount": 49.99}');
  const [activeQ, setActiveQ] = useState(sqsQueues[0]?.name ?? '');
  const [polled, setPolled] = useState<{ messageId: string; body: string; receiptHandle: string; receiveCount: number }[]>([]);

  // SNS form
  const [tName, setTName] = useState('');
  const [activeTopic, setActiveTopic] = useState(snsTopics[0]?.name ?? '');
  const [subProto, setSubProto] = useState<'sqs' | 'lambda' | 'email' | 'https'>('sqs');
  const [subEndpoint, setSubEndpoint] = useState(sqsQueues[0]?.arn ?? '');
  const [pubSubject, setPubSubject] = useState('Order Created');
  const [pubMsg, setPubMsg] = useState('{"orderId": "ORD-2026"}');

  return (
    <ConsoleLayout
      serviceName="SQS & SNS"
      serviceSubtitle="Application Integration & Messaging"
      accentColor="#f43f5e"
      activeTab={tab}
      onTabChange={changeTab}
      navItems={[
        { id: 'sqs', label: 'SQS Queues', badge: sqsQueues.length },
        { id: 'sns', label: 'SNS Topics', badge: snsTopics.length },
      ]}
    >
      {tab === 'sqs' && (
        <div className="space-y-4">
          <div className="card-aws p-4 flex flex-wrap items-end gap-2">
            <div>
              <label className="label-aws">Queue Name</label>
              <input value={qName} onChange={(e) => setQName(e.target.value)} placeholder="payments-queue" className="input-aws text-xs" />
            </div>
            <div>
              <label className="label-aws">Type</label>
              <select value={qType} onChange={(e) => setQType(e.target.value as 'standard')} className="input-aws text-xs">
                <option value="standard">Standard</option>
                <option value="fifo">FIFO</option>
              </select>
            </div>
            <div>
              <label className="label-aws">Visibility Timeout (s)</label>
              <input type="number" min={0} value={qVis} onChange={(e) => setQVis(Number(e.target.value))} className="input-aws text-xs w-28" />
            </div>
            <div>
              <label className="label-aws">Dead-Letter Queue (optional)</label>
              <select value={qDlq} onChange={(e) => setQDlq(e.target.value)} className="input-aws text-xs">
                <option value="">None</option>
                {sqsQueues.map((q) => <option key={q.arn} value={q.arn}>{q.name}</option>)}
              </select>
            </div>
            <button
              onClick={() => {
                const r = store.createSqsQueue({ name: qName, type: qType, visibilityTimeoutSec: qVis, dlqArn: qDlq || null, maxReceiveCount: 2 });
                if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
                else { setActiveQ(r.data!.name); setQName(''); store.pushToast('success', 'Queue Created', r.data!.name); }
              }}
              className="btn-primary text-xs py-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Create Queue
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card-aws overflow-x-auto">
              <table className="console-table">
                <thead><tr><th>Queue</th><th>Type</th><th>Messages</th><th>Vis Timeout</th><th></th></tr></thead>
                <tbody>
                  {sqsQueues.map((q) => (
                    <tr
                      key={q.name}
                      onClick={() => { setActiveQ(q.name); setPolled([]); }}
                      className={`cursor-pointer ${activeQ === q.name ? 'bg-elevated' : ''}`}
                    >
                      <td className="font-semibold text-white">{q.name}</td>
                      <td className="uppercase text-[11px]">{q.type}</td>
                      <td className="font-mono text-xs text-emerald-300">{q.messages.length}</td>
                      <td className="text-xs">{q.visibilityTimeoutSec}s</td>
                      <td>
                        <button onClick={(e) => { e.stopPropagation(); store.deleteSqsQueue(q.name); }} className="text-red-400">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card-aws p-4 space-y-3">
              <h3 className="text-sm font-bold text-white">Send & Poll: <span className="text-aws-orange">{activeQ || 'select queue'}</span></h3>
              <textarea rows={3} value={msgBody} onChange={(e) => setMsgBody(e.target.value)} className="input-aws font-mono text-xs" />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (!activeQ) return;
                    store.sendSqsMessage(activeQ, msgBody);
                    store.pushToast('success', 'Message Sent', `Sent to ${activeQ}`);
                  }}
                  className="btn-primary text-xs"
                >
                  <Send className="h-3.5 w-3.5" /> Send Message
                </button>
                <button
                  onClick={() => {
                    if (!activeQ) return;
                    const r = store.receiveSqsMessages(activeQ, 5);
                    if (r.ok) setPolled(r.data ?? []);
                  }}
                  className="btn-secondary text-xs"
                >
                  <Inbox className="h-3.5 w-3.5" /> Poll Messages
                </button>
              </div>
              {polled.length > 0 && (
                <div className="space-y-2 pt-2">
                  {polled.map((m) => (
                    <div key={m.receiptHandle} className="rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs font-mono">
                      <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                        <span>ID: {m.messageId.slice(0, 8)} (receives: {m.receiveCount})</span>
                        <button
                          onClick={() => {
                            store.deleteSqsMessage(activeQ, m.receiptHandle);
                            setPolled((prev) => prev.filter((x) => x.receiptHandle !== m.receiptHandle));
                          }}
                          className="text-red-400 hover:underline"
                        >
                          Ack/Delete
                        </button>
                      </div>
                      <div className="text-emerald-300 break-all">{m.body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'sns' && (
        <div className="space-y-4">
          <div className="card-aws p-4 flex flex-wrap items-end gap-2">
            <div>
              <label className="label-aws">Topic Name</label>
              <input value={tName} onChange={(e) => setTName(e.target.value)} placeholder="order-events" className="input-aws text-xs" />
            </div>
            <button
              onClick={() => {
                const r = store.createSnsTopic(tName, tName);
                if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
                else { setActiveTopic(r.data!.name); setTName(''); }
              }}
              className="btn-primary text-xs py-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Create Topic
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="card-aws p-4 space-y-2">
              {snsTopics.map((t) => (
                <div
                  key={t.name}
                  onClick={() => setActiveTopic(t.name)}
                  className={`cursor-pointer rounded-[6px] border p-3 transition-colors ${activeTopic === t.name ? 'border-accent/60 bg-elevated' : 'border-line bg-inset hover:bg-elevated/50'}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-sm flex items-center gap-1.5"><Bell className="h-3.5 w-3.5 text-rose-400" />{t.name}</span>
                    <span className="text-[11px] text-slate-400">{t.subscriptions.length} subs · {t.publishedCount} published</span>
                  </div>
                  <div className="mt-1.5 space-y-1 text-[11px] font-mono text-slate-400">
                    {t.subscriptions.map((s) => (
                      <div key={s.id}>• [{s.protocol}] {s.endpoint}</div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="card-aws p-4 space-y-4">
              <div className="space-y-2 border-b border-aws-border pb-4">
                <h3 className="text-sm font-bold text-white">Add Subscription to <span className="text-aws-orange">{activeTopic}</span></h3>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={subProto}
                    onChange={(e) => {
                      const p = e.target.value as 'sqs' | 'lambda' | 'email' | 'https';
                      setSubProto(p);
                      if (p === 'sqs' && sqsQueues[0]) setSubEndpoint(sqsQueues[0].arn);
                      if (p === 'lambda' && lambdaFunctions[0]) setSubEndpoint(lambdaFunctions[0].arn);
                    }}
                    className="input-aws w-auto text-xs"
                  >
                    <option value="sqs">SQS</option>
                    <option value="lambda">Lambda</option>
                    <option value="email">Email</option>
                    <option value="https">HTTPS</option>
                  </select>
                  <input value={subEndpoint} onChange={(e) => setSubEndpoint(e.target.value)} className="input-aws flex-1 text-xs font-mono" placeholder="Queue ARN, Lambda ARN, or email" />
                  <button
                    onClick={() => {
                      if (!activeTopic) return;
                      store.subscribeSnsTopic(activeTopic, subProto, subEndpoint);
                      store.pushToast('success', 'Subscribed', `${subProto} endpoint confirmed.`);
                    }}
                    className="btn-secondary text-xs"
                  >
                    Subscribe
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-bold text-white">Publish Message (Live Fan-out)</h3>
                <input value={pubSubject} onChange={(e) => setPubSubject(e.target.value)} className="input-aws text-xs" placeholder="Subject" />
                <textarea rows={3} value={pubMsg} onChange={(e) => setPubMsg(e.target.value)} className="input-aws font-mono text-xs" />
                <button
                  onClick={() => {
                    if (!activeTopic) return;
                    const r = store.publishSnsMessage(activeTopic, pubSubject, pubMsg);
                    if (r.ok) store.pushToast('success', 'Published!', `Delivered to ${r.data} subscriber(s) (SQS/Lambda invoked live).`);
                  }}
                  className="btn-primary text-xs"
                >
                  <Send className="h-3.5 w-3.5" /> Publish to Topic
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConsoleLayout>
  );
};
