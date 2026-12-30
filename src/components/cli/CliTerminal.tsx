import React, { useEffect, useRef, useState } from 'react';
import { Copy, Check, Trash2, CornerDownLeft } from 'lucide-react';
import { executeCliCommand, SUPPORTED_CLI_COMMANDS } from '../../engine/cli/registry';
import { useCloudStore } from '../../engine/cloudStore';

interface HistoryEntry {
  id: string;
  cmd: string;
  output: string;
  isError?: boolean;
  isJson?: boolean;
  ts: string;
}

const QUICK_COMMANDS = [
  'aws sts get-caller-identity',
  'aws ec2 describe-instances',
  'aws s3 ls',
  'aws iam list-users',
  'aws lambda list-functions',
  'help',
];

function highlightJson(text: string): React.ReactNode {
  return text.split('\n').map((line, i) => {
    const keyMatch = /^(\s*)"([^"]+)":\s*(.*)$/.exec(line);
    if (keyMatch) {
      const [, indent, key, rest] = keyMatch;
      const isStr = rest.startsWith('"');
      const isNum = /^-?\d/.test(rest);
      const isBool = /^(true|false|null)/.test(rest);
      return (
        <div key={i}>
          {indent}
          <span className="text-[#7dd3fc]">"{key}"</span>
          <span className="text-[#8a94a1]">: </span>
          <span
            className={
              isStr
                ? 'text-[#6ee7b7]'
                : isNum
                ? 'text-[#fcd34d]'
                : isBool
                ? 'text-[#c4b5fd]'
                : 'text-[#e9ebed]'
            }
          >
            {rest}
          </span>
        </div>
      );
    }
    return <div key={i}>{line}</div>;
  });
}

interface CliTerminalProps {
  compact?: boolean;
}

export const CliTerminal: React.FC<CliTerminalProps> = ({ compact = false }) => {
  const activeRegion = useCloudStore((s) => s.activeRegion);
  const activePrincipal = useCloudStore((s) => s.activePrincipal);

  const [entries, setEntries] = useState<HistoryEntry[]>([
    {
      id: 'welcome',
      cmd: '',
      output: `StackPilot AWS CLI Simulator · account 123456789012 (${activeRegion})\nType 'help' or press Tab to autocomplete. All commands run against local state.`,
      ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries]);

  const run = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const res = executeCliCommand(trimmed);
    setCmdHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 50));
    setHistIdx(-1);
    setInput('');
    if (res.clear) {
      setEntries([]);
      return;
    }
    setEntries((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        cmd: trimmed,
        output: res.output,
        isError: res.isError,
        isJson: res.isJson,
        ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      run(input);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length === 0) return;
      const next = Math.min(cmdHistory.length - 1, histIdx + 1);
      setHistIdx(next);
      setInput(cmdHistory[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx <= 0) {
        setHistIdx(-1);
        setInput('');
      } else {
        const next = histIdx - 1;
        setHistIdx(next);
        setInput(cmdHistory[next]);
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const q = input.trim().toLowerCase();
      if (!q) {
        setInput('aws ');
        return;
      }
      const matches = SUPPORTED_CLI_COMMANDS.filter((c) => c.startsWith(q));
      if (matches.length === 1) {
        setInput(matches[0]);
      } else if (matches.length > 1) {
        setEntries((prev) => [
          ...prev,
          {
            id: `tab-${Date.now()}`,
            cmd: input,
            output: matches.join('   '),
            ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    }
  };

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div
      className={`flex flex-col bg-[#16191f] text-[#e9ebed] font-mono text-[12px] ${
        compact ? 'h-full' : 'h-[calc(100vh-11rem)] min-h-[420px] rounded-[2px] border border-line-strong overflow-hidden'
      }`}
      onClick={() => inputRef.current?.focus()}
    >
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#232f3e] px-3 py-2">
          <div className="flex items-center gap-2 text-[11.5px] text-slate-200">
            <span className="h-2 w-2 rounded-full bg-[#10b981]" />
            <span className="font-medium text-white">{activePrincipal.name}@{activeRegion}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {QUICK_COMMANDS.slice(0, 5).map((qc) => (
              <button
                key={qc}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  run(qc);
                }}
                className="rounded-[2px] border border-white/20 bg-[#161e2d] px-2 py-0.5 text-[10.5px] text-slate-200 hover:border-[#ec7211] hover:text-white"
              >
                {qc}
              </button>
            ))}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEntries([]);
              }}
              className="ml-1 rounded-[2px] p-1 text-slate-300 hover:bg-[#161e2d] hover:text-white"
              title="Clear output"
              aria-label="Clear terminal"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Output Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-3 leading-[1.55]">
        {entries.map((entry) => (
          <div key={entry.id} className="group mb-3 last:mb-1">
            {entry.cmd && (
              <div className="flex items-center gap-2 text-[#ffffff]">
                <span className="select-none text-[#ec7211] font-semibold">$</span>
                <span className="font-medium">{entry.cmd}</span>
                <span className="ml-auto tabular-nums text-[10px] text-[#8a94a1]">{entry.ts}</span>
              </div>
            )}
            {entry.output && (
              <div className="relative mt-1 pl-4">
                <pre
                  className={`whitespace-pre-wrap break-words ${
                    entry.isError ? 'text-[#f87171]' : 'text-[#d1d5db]'
                  }`}
                >
                  {entry.isJson && !entry.isError ? highlightJson(entry.output) : entry.output}
                </pre>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    copyText(entry.id, entry.output);
                  }}
                  className="absolute right-1 top-0 hidden rounded-[2px] border border-white/15 bg-[#232f3e] p-1 text-slate-300 hover:text-white group-hover:block"
                  title="Copy output"
                >
                  {copiedId === entry.id ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Command Input */}
      <div className="flex items-center gap-2 border-t border-white/10 bg-[#0f141a] px-4 py-2">
        <span className="select-none font-semibold text-[#ec7211]">$</span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="aws ec2 describe-instances"
          className="flex-1 bg-transparent text-white placeholder-slate-500 focus:outline-none"
          autoComplete="off"
          spellCheck={false}
          aria-label="AWS CLI command input"
        />
        <button
          type="button"
          onClick={() => run(input)}
          className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-elevated px-2 py-1 text-[10.5px] font-medium text-ink-secondary hover:border-line-strong hover:text-ink transition-colors"
        >
          Run <CornerDownLeft className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
};
