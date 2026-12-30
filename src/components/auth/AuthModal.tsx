import React, { useState } from 'react';
import { Loader2, AlertCircle, ShieldCheck } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useCloudStore } from '../../engine/cloudStore';

export const AuthModal: React.FC = () => {
  const open = useCloudStore((s) => s.authModalOpen);
  const reason = useCloudStore((s) => s.authPromptReason);
  const progress = useCloudStore((s) => s.progress);
  const authLoading = useCloudStore((s) => s.authLoading);
  const setAuthModalOpen = useCloudStore((s) => s.setAuthModalOpen);
  const dismissSignupPrompt = useCloudStore((s) => s.dismissSignupPrompt);
  const registerAccount = useCloudStore((s) => s.registerAccount);
  const loginAccount = useCloudStore((s) => s.loginAccount);

  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setError('Enter your name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      setError('');
      const res = await registerAccount(name.trim(), cleanEmail, password);
      if (!res.ok) {
        setError(res.error ?? 'Could not create account.');
      } else {
        setPassword('');
      }
    } else {
      if (password.length < 1) {
        setError('Enter your password.');
        return;
      }
      setError('');
      const res = await loginAccount(cleanEmail, password);
      if (!res.ok) {
        setError(res.error ?? 'Invalid email or password.');
      } else {
        setPassword('');
      }
    }
  };

  const switchMode = () => {
    setMode(mode === 'signup' ? 'login' : 'signup');
    setError('');
  };

  return (
    <Modal
      open={open}
      onClose={() => setAuthModalOpen(false)}
      title={mode === 'signup' ? 'Create your StackPilot account' : 'Sign in to StackPilot'}
      subtitle={reason ?? 'Sync simulated environments and lab progress with PostgreSQL.'}
      maxWidth="max-w-sm"
    >
      <div className="mb-4 grid grid-cols-3 divide-x divide-line rounded-[4px] border border-line bg-inset py-2.5 text-center tabular-nums">
        <div>
          <div className="text-[14px] font-semibold text-ink">{progress.resourcesCreated}</div>
          <div className="text-[10.5px] text-ink-muted">Resources</div>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-ink">{progress.completedLabIds.length}</div>
          <div className="text-[10.5px] text-ink-muted">Labs</div>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-ink">{progress.completedChallengeIds.length}</div>
          <div className="text-[10.5px] text-ink-muted">Challenges</div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="label-aws">Name</label>
            <input
              id="auth-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Rivera"
              className="input-aws"
              autoComplete="name"
              disabled={authLoading}
              required
            />
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="label-aws">Email</label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="input-aws"
            autoComplete="email"
            disabled={authLoading}
            required
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="label-aws">
            Password {mode === 'signup' && <span className="font-normal text-ink-muted">(min 8 chars)</span>}
          </label>
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="input-aws"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            disabled={authLoading}
            required
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[3px] border border-red-300 bg-red-50 px-2.5 py-2 text-[11.5px] text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button type="submit" disabled={authLoading} className="btn-primary w-full justify-center py-2">
          {authLoading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {mode === 'signup' ? 'Creating account…' : 'Signing in…'}
            </>
          ) : mode === 'signup' ? (
            'Create account & sync progress'
          ) : (
            'Sign in & sync'
          )}
        </button>
      </form>

      <div className="mt-3 flex items-start gap-2 rounded-[3px] border border-line bg-inset px-2.5 py-2 text-[11px] leading-relaxed text-ink-muted">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
        <span>
          Secured with Argon2id password hashing and <code className="font-mono">HttpOnly</code> session cookies. No tokens are stored in <code className="font-mono">localStorage</code>.
        </span>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[12px]">
        <button
          type="button"
          onClick={switchMode}
          disabled={authLoading}
          className="text-accent hover:underline"
        >
          {mode === 'signup' ? 'Have an account? Sign in' : 'Need an account? Sign up'}
        </button>
        <button
          type="button"
          onClick={dismissSignupPrompt}
          disabled={authLoading}
          className="text-ink-muted hover:text-ink transition-colors"
        >
          Continue anonymous
        </button>
      </div>
    </Modal>
  );
};
