import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ArrowLeft, HelpCircle, X } from 'lucide-react';

export interface ConsoleNavItem {
  id: string;
  label: string;
  badge?: number | string;
  group?: string;
}

interface ConsoleLayoutProps {
  serviceName: string;
  serviceSubtitle: string;
  serviceBadge?: string;
  accentColor?: string;
  navItems: ConsoleNavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  actions?: React.ReactNode;
  helpContent?: React.ReactNode;
  children: React.ReactNode;
}

export const ConsoleLayout: React.FC<ConsoleLayoutProps> = ({
  serviceName,
  serviceSubtitle,
  serviceBadge = 'Simulated',
  navItems,
  activeTab,
  onTabChange,
  actions,
  helpContent,
  children,
}) => {
  const activeLabel = navItems.find((n) => n.id === activeTab)?.label ?? activeTab;
  const [helpOpen, setHelpOpen] = useState(false);

  // Preserve group order for realistic AWS left sidebar navigation
  const groups: { name: string; items: ConsoleNavItem[] }[] = [];
  for (const item of navItems) {
    const gName = item.group ?? 'Resources';
    let grp = groups.find((g) => g.name === gName);
    if (!grp) {
      grp = { name: gName, items: [] };
      groups.push(grp);
    }
    grp.items.push(item);
  }

  return (
    <div className="flex min-h-[calc(100vh-3rem)] flex-col lg:flex-row">
      {/* Classic AWS Left Console Navigation Sidebar */}
      <aside className="w-full shrink-0 border-b border-line bg-chrome lg:w-[220px] lg:border-b-0 lg:border-r">
        <div className="border-b border-line px-4 py-3">
          <Link
            to="/"
            className="mb-1.5 inline-flex items-center gap-1 text-[11.5px] aws-link font-normal"
          >
            <ArrowLeft className="h-3 w-3" />
            All services
          </Link>
          <div className="text-[15px] font-bold leading-tight text-ink">{serviceName}</div>
          <div className="mt-0.5 text-[11.5px] text-ink-muted">{serviceSubtitle}</div>
        </div>

        <nav
          className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:gap-0 lg:overflow-x-visible lg:py-2"
          aria-label={`${serviceName} navigation`}
        >
          {groups.map((grp) => (
            <div key={grp.name} className="flex gap-1 lg:block lg:mb-3 last:mb-0">
              {groups.length > 1 && (
                <div className="hidden lg:block px-2.5 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                  {grp.name}
                </div>
              )}
              {grp.items.map((item) => {
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onTabChange(item.id)}
                    className={`flex w-auto lg:w-full shrink-0 items-center justify-between rounded-[2px] border-l-2 px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                      active
                        ? 'border-l-accent bg-active font-semibold text-link-blue'
                        : 'border-l-transparent text-ink-secondary hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    {item.badge !== undefined && (
                      <span className="ml-2 tabular-nums text-[11px] text-ink-muted">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Console Content Column */}
      <div className="flex-1 min-w-0">
        {/* Compact Breadcrumb + Page Header Bar */}
        <div className="border-b border-line bg-panel px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
            <Link to="/" className="aws-link font-normal">
              Cloud services
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-ink-secondary">{serviceName}</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-ink">{activeLabel}</span>
            <span className="ml-2 rounded-[2px] border border-line bg-elevated px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              {serviceBadge}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-[19px] font-bold tracking-[-0.015em] text-ink">
              {activeLabel}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {actions}
              <button
                type="button"
                onClick={() => setHelpOpen(!helpOpen)}
                className={`btn-secondary py-1.5 px-2.5 text-[12px] ${helpOpen ? 'bg-active border-link-blue text-link-blue' : ''}`}
                title="Contextual help"
                aria-label="Toggle contextual help"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Info
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">{children}</div>
      </div>

      {/* Optional AWS-Style Right Contextual Help Panel */}
      {helpOpen && (
        <aside className="w-full shrink-0 border-t border-line bg-panel lg:w-[270px] lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-line bg-elevated px-4 py-2.5">
            <span className="text-[12.5px] font-bold text-ink">Contextual Help</span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="text-ink-muted hover:text-ink"
              aria-label="Close help"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-4 space-y-3 text-[12.5px] leading-relaxed text-ink-secondary">
            {helpContent ?? (
              <>
                <p>
                  You are working inside the simulated <strong className="text-ink">{serviceName}</strong> console. All resources interact through the shared StackPilot simulation engine.
                </p>
                <ul className="list-disc list-inside space-y-1 text-[12px]">
                  <li>Changes persist locally in your browser.</li>
                  <li>IAM policies and VPC routing apply live across consoles and the CLI.</li>
                  <li>Open CloudShell (<span className="font-mono">Shell</span>) to inspect resources with AWS CLI commands.</li>
                </ul>
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
