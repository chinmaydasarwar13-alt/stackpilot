import React, { useEffect, useState } from 'react';
import { Plus, Lock, Eye, EyeOff, Trash2 } from 'lucide-react';
import { ConsoleLayout } from '../../components/layout/ConsoleLayout';
import { Modal } from '../../components/common/Modal';
import { EmptyState } from '../../components/common/EmptyState';
import { useCloudStore } from '../../engine/cloudStore';

export const SecretsManagerConsole: React.FC = () => {
  const store = useCloudStore();
  const { secrets } = store;

  useEffect(() => {
    store.trackServiceVisit('secrets-manager');
  }, []);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [value, setValue] = useState('{"username":"dbadmin","password":"replace-with-strong-secret"}');
  const [rotation, setRotation] = useState(true);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  return (
    <ConsoleLayout
      serviceName="Secrets Manager"
      serviceSubtitle="Encrypted Credentials & Rotation"
      accentColor="#ef4444"
      activeTab="secrets"
      onTabChange={() => {}}
      navItems={[{ id: 'secrets', label: 'Secrets', badge: secrets.length }]}
      actions={
        <button onClick={() => setOpen(true)} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" /> Store a new secret
        </button>
      }
    >
      <div className="card-aws overflow-x-auto">
        <table className="console-table">
          <thead>
            <tr>
              <th>Secret name</th>
              <th>Secret value</th>
              <th>KMS Key</th>
              <th>Rotation</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {secrets.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-0">
                  <EmptyState
                    compact
                    icon={<Lock className="h-5 w-5" />}
                    title="No secrets stored"
                    description="Store encrypted database credentials, API keys, and tokens with automatic rotation flags."
                    action={
                      <button type="button" onClick={() => setOpen(true)} className="btn-primary">
                        Store a new secret
                      </button>
                    }
                  />
                </td>
              </tr>
            ) : (
              secrets.map((sec) => {
                const show = Boolean(revealed[sec.id]);
                return (
                  <tr key={sec.id}>
                    <td>
                      <div className="font-semibold text-white">{sec.name}</div>
                      <div className="text-[11px] text-slate-400">{sec.description}</div>
                    </td>
                    <td className="font-mono text-xs max-w-xs truncate">
                      {show ? <span className="text-emerald-300">{sec.secretString}</span> : '••••••••••••••••••••'}
                    </td>
                    <td className="font-mono text-xs text-slate-400">{sec.kmsKeyId}</td>
                    <td className="text-xs">{sec.rotationEnabled ? <span className="text-emerald-300">Enabled</span> : <span className="text-amber-300">Disabled</span>}</td>
                    <td className="flex items-center gap-2">
                      <button
                        onClick={() => setRevealed((p) => ({ ...p, [sec.id]: !show }))}
                        className="text-sky-400 hover:text-sky-300"
                        title={show ? 'Hide secret' : 'Reveal secret'}
                      >
                        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                      <button onClick={() => store.deleteSecret(sec.name)} className="text-red-400 hover:text-red-300">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Store a New Secret">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const r = store.createSecret({ name, description: desc, secretString: value, rotationEnabled: rotation });
            if (!r.ok) store.pushToast('error', 'Error', r.error ?? '');
            else {
              store.pushToast('success', 'Secret Stored', `${name} encrypted with KMS.`);
              setOpen(false);
              setName('');
              setDesc('');
            }
          }}
          className="space-y-3"
        >
          <div>
            <label className="label-aws">Secret name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="prod/db/credentials" className="input-aws font-mono" required />
          </div>
          <div>
            <label className="label-aws">Description</label>
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Production PostgreSQL credentials" className="input-aws" />
          </div>
          <div>
            <label className="label-aws">Secret value (plaintext or JSON)</label>
            <textarea rows={4} value={value} onChange={(e) => setValue(e.target.value)} className="input-aws font-mono text-xs" required />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input type="checkbox" checked={rotation} onChange={(e) => setRotation(e.target.checked)} />
            Enable automatic secret rotation
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Store secret</button>
          </div>
        </form>
      </Modal>
    </ConsoleLayout>
  );
};
