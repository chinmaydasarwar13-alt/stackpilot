import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Terminal,
  Network,
  FlaskConical,
  ShieldAlert,
  LayoutDashboard,
  Sun,
  Moon,
  RotateCcw,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { SERVICE_CATALOG } from '../../data/serviceCatalog';
import { ServiceIcon } from '../layout/ServiceIcon';
import { useDebounce } from '../../hooks/useDebounce';
import { useCloudStore } from '../../engine/cloudStore';

interface CommandItem {
  id: string;
  group: 'Navigation' | 'Actions' | 'Services';
  label: string;
  hint?: string;
  keywords?: string;
  icon?: React.ReactNode;
  badge?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onToggleTheme: () => void;
  theme: 'dark' | 'light';
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onToggleTheme,
  theme,
}) => {
  const navigate = useNavigate();
  const setCliDrawerOpen = useCloudStore((s) => s.setCliDrawerOpen);
  const cliDrawerOpen = useCloudStore((s) => s.cliDrawerOpen);
  const resetEnvironment = useCloudStore((s) => s.resetEnvironment);

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 120);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo<CommandItem[]>(() => {
    const nav: CommandItem[] = [
      { id: 'nav-services', group: 'Navigation', label: 'All AWS Services', hint: 'Directory', icon: <Layers className="h-3.5 w-3.5" />, run: () => navigate('/') },
      { id: 'nav-arch', group: 'Navigation', label: 'Architecture Builder', hint: 'Visual Canvas', icon: <Network className="h-3.5 w-3.5" />, run: () => navigate('/architecture') },
      { id: 'nav-cli', group: 'Navigation', label: 'AWS CLI Terminal', hint: 'Full Screen', icon: <Terminal className="h-3.5 w-3.5" />, run: () => navigate('/cli') },
      { id: 'nav-labs', group: 'Navigation', label: 'DevOps Practice Labs', hint: 'Guided Scenarios', icon: <FlaskConical className="h-3.5 w-3.5" />, run: () => navigate('/labs') },
      { id: 'nav-sec', group: 'Navigation', label: 'DevSecOps Challenges', hint: 'Security Mode', icon: <ShieldAlert className="h-3.5 w-3.5" />, run: () => navigate('/devsecops') },
      { id: 'nav-dash', group: 'Navigation', label: 'Progress & Snapshots', hint: 'Dashboard', icon: <LayoutDashboard className="h-3.5 w-3.5" />, run: () => navigate('/dashboard') },
    ];

    const actions: CommandItem[] = [
      {
        id: 'act-shell',
        group: 'Actions',
        label: cliDrawerOpen ? 'Hide CloudShell Drawer' : 'Open CloudShell Drawer',
        hint: 'Bottom Terminal',
        icon: <Terminal className="h-3.5 w-3.5" />,
        run: () => setCliDrawerOpen(!cliDrawerOpen),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`,
        hint: 'Appearance',
        icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: onToggleTheme,
      },
      {
        id: 'act-reset',
        group: 'Actions',
        label: 'Reset Simulated Sandbox',
        hint: 'Restore seed state',
        icon: <RotateCcw className="h-3.5 w-3.5" />,
        run: () => {
          if (window.confirm('Reset the simulated AWS environment back to default starter state?')) {
            resetEnvironment();
          }
        },
      },
    ];

    const services: CommandItem[] = SERVICE_CATALOG.map((svc) => ({
      id: `svc-${svc.id}`,
      group: 'Services',
      label: svc.name,
      hint: svc.category,
      keywords: `${svc.shortName} ${svc.description} ${svc.category}`,
      icon: <ServiceIcon id={svc.id} className="h-3.5 w-3.5 text-ink-secondary" />,
      badge: svc.status === 'full' ? 'Interactive' : 'Overview',
      run: () => navigate(svc.consolePath),
    }));

    return [...nav, ...actions, ...services];
  }, [navigate, cliDrawerOpen, setCliDrawerOpen, theme, onToggleTheme, resetEnvironment]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) {
      // Show navigation, actions, and top interactive services by default
      return allItems.filter((it) => it.group !== 'Services' || it.badge === 'Interactive').slice(0, 18);
    }
    return allItems
      .filter((it) =>
        `${it.label} ${it.hint ?? ''} ${it.keywords ?? ''}`.toLowerCase().includes(q)
      )
      .slice(0, 18);
  }, [allItems, debouncedQuery]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIdx, onClose]);

  if (!open) return null;

  const groups = ['Navigation', 'Actions', 'Services'] as const;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[13vh] px-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-[8px] border border-line-strong bg-panel shadow-overlay">
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a service, console, lab, or action…"
            className="flex-1 bg-transparent text-[13px] text-ink placeholder-ink-muted focus:outline-none"
          />
          <kbd className="kbd-chip">ESC</kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-ink-muted">
              No matching commands or services for "{query}".
            </div>
          ) : (
            groups.map((grp) => {
              const items = filtered.filter((it) => it.group === grp);
              if (items.length === 0) return null;
              return (
                <div key={grp} className="mb-1.5 last:mb-0">
                  <div className="px-2.5 py-1 text-[10.5px] font-medium tracking-wider uppercase text-ink-muted">
                    {grp}
                  </div>
                  {items.map((item) => {
                    const flatIdx = filtered.indexOf(item);
                    const active = flatIdx === selectedIdx;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setSelectedIdx(flatIdx)}
                        onClick={() => {
                          item.run();
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-[5px] px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                          active ? 'bg-elevated text-ink' : 'text-ink-secondary hover:bg-elevated/60'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={active ? 'text-accent' : 'text-ink-muted'}>{item.icon}</span>
                          <span className="truncate font-medium">{item.label}</span>
                          {item.hint && (
                            <span className="hidden sm:inline truncate text-[11px] text-ink-muted">
                              {item.hint}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {item.badge && (
                            <span className="flex items-center gap-1 text-[10.5px] text-ink-muted">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  item.badge === 'Interactive' ? 'bg-emerald-500' : 'bg-zinc-500/60'
                                }`}
                              />
                              {item.badge}
                            </span>
                          )}
                          {active && <ArrowRight className="h-3 w-3 text-ink-muted" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-chrome/60 px-3.5 py-1.5 text-[11px] text-ink-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><kbd className="kbd-chip">↑↓</kbd> Navigate</span>
            <span className="inline-flex items-center gap-1"><kbd className="kbd-chip">↵</kbd> Open</span>
          </div>
          <span>StackPilot · Local Simulation</span>
        </div>
      </div>
    </div>
  );
};
