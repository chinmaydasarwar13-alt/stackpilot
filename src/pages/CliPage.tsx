import React from 'react';
import { CliTerminal } from '../components/cli/CliTerminal';
import { SUPPORTED_CLI_COMMANDS } from '../engine/cli/registry';
import { useCloudStore } from '../engine/cloudStore';

export const CliPage: React.FC = () => {
  const activeRegion = useCloudStore((s) => s.activeRegion);
  const activePrincipal = useCloudStore((s) => s.activePrincipal);
  const commandsExecuted = useCloudStore((s) => s.progress.commandsExecuted);

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">
            AWS CLI Terminal
          </h1>
          <p className="mt-0.5 text-[12.5px] text-ink-secondary">
            Executes against live simulated state as{' '}
            <span className="font-mono text-ink">{activePrincipal.name}@{activeRegion}</span>.
          </p>
        </div>
        <div className="text-[12px] tabular-nums text-ink-muted">
          <span className="font-medium text-ink">{commandsExecuted}</span> commands executed
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <CliTerminal />
        </div>
        <aside className="card-aws p-4 h-fit max-h-[calc(100vh-10.5rem)] overflow-y-auto">
          <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
            Command Reference · {SUPPORTED_CLI_COMMANDS.length}
          </h2>
          <p className="mb-3 text-[11.5px] text-ink-muted leading-snug">
            Press <kbd className="kbd-chip">Tab</kbd> to autocomplete or <kbd className="kbd-chip">↑↓</kbd> for history.
          </p>
          <ul className="space-y-1 font-mono text-[11px] text-ink-secondary">
            {SUPPORTED_CLI_COMMANDS.map((cmd) => (
              <li
                key={cmd}
                className="rounded-[4px] border border-line/70 bg-inset px-2 py-1 truncate"
                title={cmd}
              >
                {cmd}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
};
