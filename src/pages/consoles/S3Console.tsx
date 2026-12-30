import React, { useEffect, useState } from 'react';
import {
  Plus,
  Upload,
  FolderPlus,
  Trash2,
  ShieldAlert,
  ShieldCheck,
  ArrowLeft,
  Lock,
  Globe,
  PlayCircle,
} from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { useCloudStore } from '../../engine/cloudStore';
import { formatBytes } from '../../engine/ids';
import { isBucketPubliclyReadable } from '../../engine/iamEvaluator';

export const S3Console: React.FC = () => {
  const store = useCloudStore();
  const { buckets } = store;

  useEffect(() => {
    store.trackServiceVisit('s3');
  }, []);

  const [selectedBucketName, setSelectedBucketName] = useState<string | null>(null);
  const [bucketTab, setBucketTab] = useState<'objects' | 'properties' | 'permissions' | 'management'>('objects');
  const [createOpen, setCreateOpen] = useState(false);
  const [newBucketName, setNewBucketName] = useState('');
  const [newBucketEnc, setNewBucketEnc] = useState<'SSE-S3' | 'SSE-KMS' | 'NONE'>('SSE-S3');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [objKey, setObjKey] = useState('');
  const [objContent, setObjContent] = useState('');
  const [objType, setObjType] = useState('text/plain');

  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');

  const [policyDraft, setPolicyDraft] = useState('');
  const [accessTestResult, setAccessTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [lcPrefix, setLcPrefix] = useState('logs/');
  const [lcDays, setLcDays] = useState(90);

  const selectedBucket = buckets.find((b) => b.name === selectedBucketName) ?? null;

  useEffect(() => {
    if (selectedBucket) {
      setPolicyDraft(selectedBucket.bucketPolicy);
      setAccessTestResult(null);
    }
  }, [selectedBucketName, selectedBucket?.bucketPolicy]);

  const handleCreateBucket = (e: React.FormEvent) => {
    e.preventDefault();
    const res = store.createBucket(newBucketName, newBucketEnc);
    if (!res.ok) {
      store.pushToast('error', 'Create Bucket Failed', res.error ?? '');
      return;
    }
    store.pushToast('success', 'Bucket Created', `s3://${res.data!.name} created.`);
    setCreateOpen(false);
    setNewBucketName('');
    setSelectedBucketName(res.data!.name);
  };

  return (
    <ConsoleLayout
      serviceName="Amazon S3"
      serviceSubtitle="Simple Storage Service"
      accentColor="#10b981"
      activeTab="buckets"
      onTabChange={() => setSelectedBucketName(null)}
      navItems={[{ id: 'buckets', label: 'Buckets', badge: buckets.length }]}
      actions={
        <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" />
          Create bucket
        </button>
      }
    >
      {!selectedBucket ? (
        <div className="card-aws overflow-x-auto">
          <table className="console-table">
            <thead>
              <tr>
                <th>Bucket name</th>
                <th>AWS Region</th>
                <th>Access</th>
                <th>Versioning</th>
                <th>Encryption</th>
                <th>Objects</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {buckets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    No S3 buckets yet. Create your first bucket to get started.
                  </td>
                </tr>
              ) : (
                buckets.map((b) => {
                  const isPub = isBucketPubliclyReadable(b.bucketPolicy, b.blockPublicAccess.blockPublicPolicy);
                  return (
                    <tr key={b.name}>
                      <td>
                        <button
                          onClick={() => {
                            setSelectedBucketName(b.name);
                            setBucketTab('objects');
                          }}
                          className="font-semibold text-aws-orange hover:underline"
                        >
                          {b.name}
                        </button>
                      </td>
                      <td className="text-xs text-slate-400">{b.region}</td>
                      <td>
                        {isPub ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-300">
                            <ShieldAlert className="h-3 w-3" /> Public
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                            <ShieldCheck className="h-3 w-3" /> Private
                          </span>
                        )}
                      </td>
                      <td className="text-xs">{b.versioningEnabled ? 'Enabled' : 'Disabled'}</td>
                      <td className="text-xs">{b.encryption}</td>
                      <td className="text-xs">{b.objects.filter((o) => o.isLatest !== false).length}</td>
                      <td>
                        <button
                          onClick={() => {
                            const r = store.deleteBucket(b.name, false);
                            if (!r.ok) store.pushToast('error', 'Delete Denied', r.error ?? '');
                            else store.pushToast('info', 'Deleted', `Deleted ${b.name}`);
                          }}
                          className="text-xs text-red-400 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedBucketName(null)}
                className="btn-secondary py-1 px-2 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Buckets
              </button>
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  s3://{selectedBucket.name}
                  {isBucketPubliclyReadable(selectedBucket.bucketPolicy, selectedBucket.blockPublicAccess.blockPublicPolicy) && (
                    <span className="rounded bg-red-500/20 border border-red-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                      PUBLICLY READABLE
                    </span>
                  )}
                </h2>
                <p className="font-mono text-[11px] text-slate-400">{selectedBucket.arn}</p>
              </div>
            </div>

            <div className="flex gap-1.5">
              {(['objects', 'properties', 'permissions', 'management'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setBucketTab(t)}
                  className={`rounded px-3 py-1.5 text-xs font-medium capitalize transition ${
                    bucketTab === t
                      ? 'bg-elevated text-ink border border-line-strong'
                      : 'bg-aws-panel text-slate-300 border border-aws-border hover:bg-aws-hover'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* OBJECTS TAB */}
          {bucketTab === 'objects' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setUploadOpen(true)} className="btn-primary text-xs py-1.5">
                  <Upload className="h-3.5 w-3.5" /> Upload
                </button>
                <button onClick={() => setFolderOpen(true)} className="btn-secondary text-xs py-1.5">
                  <FolderPlus className="h-3.5 w-3.5" /> Create folder
                </button>
              </div>
              <div className="card-aws overflow-x-auto">
                <table className="console-table">
                  <thead>
                    <tr>
                      <th>Key</th>
                      <th>Type</th>
                      <th>Size</th>
                      <th>Version</th>
                      <th>Class</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBucket.objects.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          This bucket is empty. Click Upload to add objects (e.g., index.html).
                        </td>
                      </tr>
                    ) : (
                      selectedBucket.objects.map((o, idx) => (
                        <tr key={`${o.key}-${o.versionId}-${idx}`}>
                          <td className="font-mono text-xs text-white">
                            {o.key}
                            {o.isLatest === false && <span className="ml-2 text-[10px] text-slate-500">(old version)</span>}
                          </td>
                          <td className="text-xs text-slate-400">{o.isFolder ? 'Folder' : o.contentType}</td>
                          <td className="text-xs">{o.isFolder ? '—' : formatBytes(o.sizeBytes)}</td>
                          <td className="font-mono text-[11px] text-slate-400">{o.versionId}</td>
                          <td className="text-xs">{o.storageClass}</td>
                          <td className="flex items-center gap-2">
                            {!o.isFolder && (
                              <button
                                onClick={() => {
                                  const r = store.simulateS3GetObject(selectedBucket.name, o.key);
                                  setAccessTestResult({
                                    ok: r.ok,
                                    msg: r.ok ? `GET 200 OK — Content preview: "${(r.data ?? '').slice(0, 120)}"` : r.error ?? 'AccessDenied',
                                  });
                                }}
                                className="text-xs text-emerald-400 hover:underline inline-flex items-center gap-1"
                              >
                                <PlayCircle className="h-3 w-3" /> Test GET
                              </button>
                            )}
                            <button
                              onClick={() => {
                                const r = store.deleteObject(selectedBucket.name, o.key);
                                if (!r.ok) store.pushToast('error', 'Delete Denied', r.error ?? '');
                                else store.pushToast('info', 'Deleted', `Removed ${o.key}`);
                              }}
                              className="text-xs text-red-400 hover:underline"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {accessTestResult && (
                <div
                  className={`rounded border p-3 text-xs font-mono ${
                    accessTestResult.ok
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/40 bg-red-500/10 text-red-200'
                  }`}
                >
                  {accessTestResult.msg}
                </div>
              )}
            </div>
          )}

          {/* PROPERTIES TAB */}
          {bucketTab === 'properties' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white">Bucket Versioning</h3>
                <p className="text-xs text-slate-400">Keep multiple versions of an object in the same bucket to protect against accidental overwrites.</p>
                <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedBucket.versioningEnabled}
                    onChange={(e) => store.toggleBucketVersioning(selectedBucket.name, e.target.checked)}
                  />
                  Enable Versioning
                </label>
              </div>

              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-emerald-400" /> Default Encryption
                </h3>
                <select
                  value={selectedBucket.encryption}
                  onChange={(e) => store.setBucketEncryption(selectedBucket.name, e.target.value as 'SSE-S3')}
                  className="input-aws text-xs"
                >
                  <option value="SSE-S3">SSE-S3 (Amazon S3 managed keys)</option>
                  <option value="SSE-KMS">SSE-KMS (AWS Key Management Service)</option>
                  <option value="NONE">None (Not recommended)</option>
                </select>
              </div>

              <div className="card-aws p-4 space-y-3 md:col-span-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                  <Globe className="h-4 w-4 text-sky-400" /> Static Website Hosting
                </h3>
                <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedBucket.staticWebsiteEnabled}
                    onChange={(e) => store.setBucketWebsite(selectedBucket.name, e.target.checked, selectedBucket.websiteIndexDoc)}
                  />
                  Enable static website hosting
                </label>
                {selectedBucket.staticWebsiteEnabled && (
                  <div className="rounded bg-[#0c1424] border border-aws-border p-3 font-mono text-xs text-emerald-300">
                    Simulated Endpoint: http://{selectedBucket.name}.s3-website-{selectedBucket.region}.amazonaws.com/{selectedBucket.websiteIndexDoc}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PERMISSIONS TAB */}
          {bucketTab === 'permissions' && (
            <div className="space-y-4">
              <div className="card-aws p-4 space-y-3">
                <h3 className="text-sm font-semibold text-white">Block Public Access (bucket settings)</h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['blockPublicAcls', 'Block public ACLs'],
                      ['ignorePublicAcls', 'Ignore public ACLs'],
                      ['blockPublicPolicy', 'Block public bucket policies'],
                      ['restrictPublicBuckets', 'Restrict public buckets'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 rounded border border-aws-border bg-[#0c1424] p-2.5 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedBucket.blockPublicAccess[key]}
                        onChange={(e) =>
                          store.setBucketPublicAccessBlock(selectedBucket.name, {
                            ...selectedBucket.blockPublicAccess,
                            [key]: e.target.checked,
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="card-aws p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Bucket Policy (JSON)</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setPolicyDraft(
                        JSON.stringify(
                          {
                            Version: '2012-10-17',
                            Statement: [
                              {
                                Sid: 'PublicReadGetObject',
                                Effect: 'Allow',
                                Principal: '*',
                                Action: 's3:GetObject',
                                Resource: `arn:aws:s3:::${selectedBucket.name}/*`,
                              },
                            ],
                          },
                          null,
                          2
                        )
                      )
                    }
                    className="text-xs text-aws-orange hover:underline"
                  >
                    Insert public-read example
                  </button>
                </div>
                <textarea
                  rows={9}
                  value={policyDraft}
                  onChange={(e) => setPolicyDraft(e.target.value)}
                  placeholder='{"Version":"2012-10-17","Statement":[]}'
                  className="input-aws font-mono text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPolicyDraft('');
                      store.setBucketPolicy(selectedBucket.name, '');
                      store.pushToast('info', 'Policy Cleared', 'Removed bucket policy.');
                    }}
                    className="btn-secondary text-xs"
                  >
                    Clear Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const r = store.setBucketPolicy(selectedBucket.name, policyDraft);
                      if (!r.ok) store.pushToast('error', 'Invalid Policy', r.error ?? '');
                      else store.pushToast('success', 'Policy Saved', 'Bucket policy updated.');
                    }}
                    className="btn-primary text-xs"
                  >
                    Save Policy
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MANAGEMENT TAB */}
          {bucketTab === 'management' && (
            <div className="card-aws p-4 space-y-4">
              <h3 className="text-sm font-semibold text-white">Lifecycle Rules</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  store.addLifecycleRule(selectedBucket.name, {
                    prefix: lcPrefix,
                    enabled: true,
                    transitionDays: lcDays,
                    transitionClass: 'GLACIER',
                  });
                  store.pushToast('success', 'Lifecycle Rule Added', `Transition ${lcPrefix} to GLACIER after ${lcDays}d.`);
                }}
                className="flex flex-wrap items-end gap-2"
              >
                <div>
                  <label className="label-aws">Prefix</label>
                  <input value={lcPrefix} onChange={(e) => setLcPrefix(e.target.value)} className="input-aws text-xs" />
                </div>
                <div>
                  <label className="label-aws">Transition to Glacier (days)</label>
                  <input type="number" min={1} value={lcDays} onChange={(e) => setLcDays(Number(e.target.value))} className="input-aws text-xs w-28" />
                </div>
                <button type="submit" className="btn-primary text-xs py-1.5">Add Rule</button>
              </form>
              <div className="space-y-2">
                {selectedBucket.lifecycleRules.map((lr) => (
                  <div key={lr.id} className="flex items-center justify-between rounded border border-aws-border bg-[#0c1424] px-3 py-2 text-xs">
                    <span>
                      Prefix <code className="text-aws-orange">{lr.prefix}</code> → {lr.transitionClass} after {lr.transitionDays} days
                    </span>
                    <button onClick={() => store.removeLifecycleRule(selectedBucket.name, lr.id)} className="text-red-400 hover:underline">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE BUCKET MODAL */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create S3 Bucket">
        <form onSubmit={handleCreateBucket} className="space-y-3">
          <div>
            <label className="label-aws">Bucket name (globally unique, lowercase)</label>
            <input value={newBucketName} onChange={(e) => setNewBucketName(e.target.value)} placeholder="my-static-site-2026" className="input-aws font-mono" required />
          </div>
          <div>
            <label className="label-aws">Default Encryption</label>
            <select value={newBucketEnc} onChange={(e) => setNewBucketEnc(e.target.value as 'SSE-S3')} className="input-aws">
              <option value="SSE-S3">SSE-S3</option>
              <option value="SSE-KMS">SSE-KMS</option>
              <option value="NONE">None</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create bucket</button>
          </div>
        </form>
      </Modal>

      {/* UPLOAD OBJECT MODAL */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Object">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedBucket) return;
            const r = store.uploadObject(selectedBucket.name, objKey, objContent, objType);
            if (!r.ok) store.pushToast('error', 'Upload Failed', r.error ?? '');
            else {
              store.pushToast('success', 'Uploaded', `Uploaded ${objKey} to s3://${selectedBucket.name}`);
              setUploadOpen(false);
              setObjKey('');
              setObjContent('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Object key (filename)</label>
            <input value={objKey} onChange={(e) => setObjKey(e.target.value)} placeholder="index.html" className="input-aws font-mono" required />
          </div>
          <div>
            <label className="label-aws">Content-Type</label>
            <select value={objType} onChange={(e) => setObjType(e.target.value)} className="input-aws">
              <option value="text/plain">text/plain</option>
              <option value="text/html">text/html</option>
              <option value="application/json">application/json</option>
              <option value="text/css">text/css</option>
            </select>
          </div>
          <div>
            <label className="label-aws">Content</label>
            <textarea rows={5} value={objContent} onChange={(e) => setObjContent(e.target.value)} placeholder="<h1>Hello CloudLab!</h1>" className="input-aws font-mono text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Upload</button>
          </div>
        </form>
      </Modal>

      {/* CREATE FOLDER MODAL */}
      <Modal open={folderOpen} onClose={() => setFolderOpen(false)} title="Create Folder">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedBucket) return;
            store.createFolder(selectedBucket.name, folderName);
            setFolderOpen(false);
            setFolderName('');
          }}
          className="space-y-3"
        >
          <input value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="assets" className="input-aws" required />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFolderOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
