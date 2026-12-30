import React from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const DOT_MAP: Record<string, string> = {
  running: 'bg-[#037f0c]',
  available: 'bg-[#037f0c]',
  attached: 'bg-[#037f0c]',
  completed: 'bg-[#037f0c]',
  active: 'bg-[#037f0c]',
  ok: 'bg-[#037f0c]',
  success: 'bg-[#037f0c]',
  confirmed: 'bg-[#037f0c]',
  full: 'bg-[#037f0c]',
  interactive: 'bg-[#037f0c]',
  'in-use': 'bg-[#0972d3]',
  pending: 'bg-[#ec7211]',
  creating: 'bg-[#ec7211]',
  stopping: 'bg-[#ec7211]',
  insufficient_data: 'bg-[#ec7211]',
  warn: 'bg-[#ec7211]',
  denied: 'bg-[#ec7211]',
  medium: 'bg-[#ec7211]',
  high: 'bg-[#d97706]',
  low: 'bg-[#0972d3]',
  detached: 'bg-[#5f6b7a]',
  stopped: 'bg-[#5f6b7a]',
  overview: 'bg-[#8a94a1]',
  terminated: 'bg-[#d91515]',
  error: 'bg-[#d91515]',
  alarm: 'bg-[#d91515]',
  critical: 'bg-[#d91515]',
  timeout: 'bg-[#d91515]',
};

const TEXT_MAP: Record<string, string> = {
  running: 'text-[#037f0c] dark:text-emerald-400',
  available: 'text-[#037f0c] dark:text-emerald-400',
  success: 'text-[#037f0c] dark:text-emerald-400',
  ok: 'text-[#037f0c] dark:text-emerald-400',
  full: 'text-[#037f0c] dark:text-emerald-400',
  interactive: 'text-[#037f0c] dark:text-emerald-400',
  critical: 'text-[#d91515] dark:text-red-400',
  high: 'text-[#b45309] dark:text-amber-400',
  error: 'text-[#d91515] dark:text-red-400',
  alarm: 'text-[#d91515] dark:text-red-400',
  terminated: 'text-[#d91515] dark:text-red-400',
  overview: 'text-ink-muted',
  stopped: 'text-ink-secondary',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, size = 'sm' }) => {
  const key = status.toLowerCase();
  const dotCls = DOT_MAP[key] ?? 'bg-[#5f6b7a]';
  const textCls = TEXT_MAP[key] ?? 'text-ink';
  const label = key === 'full' ? 'Interactive' : key === 'overview' ? 'Overview' : status;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${textCls} ${
        size === 'sm' ? 'text-[12px]' : 'text-[13px]'
      }`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotCls}`} />
      <span>{label}</span>
    </span>
  );
};
