import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, XCircle, Lightbulb, ArrowUpRight, Clock } from 'lucide-react';
import { PRACTICE_LABS } from '../data/labsData';
import { LabDifficulty, LabValidationResult } from '../types/labs';
import { useCloudStore } from '../engine/cloudStore';

export const LabsPage: React.FC = () => {
  const store = useCloudStore();
  const completedIds = store.progress.completedLabIds;

  const [diffFilter, setDiffFilter] = useState<LabDifficulty | 'All'>('All');
  const [selectedId, setSelectedId] = useState(PRACTICE_LABS[0].id);
  const [showHints, setShowHints] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [validation, setValidation] = useState<LabValidationResult | null>(null);

  const labs = PRACTICE_LABS.filter((l) => diffFilter === 'All' || l.difficulty === diffFilter);
  const activeLab = PRACTICE_LABS.find((l) => l.id === selectedId) ?? PRACTICE_LABS[0];
  const isDone = completedIds.includes(activeLab.id);

  const handleValidate = () => {
    const res = activeLab.validate(store);
    setValidation(res);
    if (res.passed) {
      store.markLabCompleted(activeLab.id);
      store.pushToast('success', 'Lab completed', `All checks passed for "${activeLab.title}".`);
    } else {
      store.pushToast('warning', 'Checks incomplete', 'Review failing requirements below.');
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">
            Practice Labs
          </h1>
          <p className="mt-0.5 text-[12.5px] text-ink-secondary">
            Hands-on scenarios validated directly against your live cloud state.
          </p>
        </div>
        <div className="flex items-center gap-4 text-[12px] tabular-nums">
          <span className="text-ink-muted">
            Completed <strong className="font-semibold text-ink">{completedIds.length}/{PRACTICE_LABS.length}</strong>
          </span>
        </div>
      </div>

      {/* Difficulty underline tabs */}
      <div className="mt-3 flex gap-1 border-b border-line -mb-px">
        {(['All', 'Beginner', 'Intermediate', 'Advanced'] as const).map((d) => {
          const active = diffFilter === d;
          return (
            <button
              key={d}
              onClick={() => setDiffFilter(d)}
              className={`border-b-[1.5px] px-2.5 pb-2 pt-1 text-[12px] font-medium transition-colors ${
                active ? 'border-accent text-ink' : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {d}
            </button>
          );
        })}
      </div>

      {/* Master-Detail Split */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="overflow-hidden rounded-[6px] border border-line bg-line space-y-px lg:col-span-4 h-fit">
          {labs.map((lab) => {
            const done = completedIds.includes(lab.id);
            const active = lab.id === activeLab.id;
            return (
              <button
                key={lab.id}
                onClick={() => {
                  setSelectedId(lab.id);
                  setValidation(null);
                  setShowHints(false);
                  setShowSolution(false);
                }}
                className={`w-full px-3.5 py-3 text-left transition-colors ${
                  active ? 'bg-elevated border-l-2 border-l-accent' : 'bg-panel hover:bg-elevated/60 border-l-2 border-l-transparent'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[12.5px] font-medium ${active ? 'text-ink' : 'text-ink-secondary'}`}>
                    {lab.title}
                  </span>
                  {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" />}
                </div>
                <div className="mt-1.5 flex items-center gap-2.5 text-[11px] text-ink-muted">
                  <span>{lab.difficulty}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3" /> {lab.durationMin}m
                  </span>
                  <span>·</span>
                  <span className="truncate">{lab.services.join(', ')}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Lab Detail */}
        <div className="card-aws p-5 lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">
                  {activeLab.title}
                </h2>
                {isDone && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Completed
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12px] text-ink-muted">
                {activeLab.services.join(' · ')} · {activeLab.difficulty} · {activeLab.durationMin} min
              </p>
            </div>
            <div className="flex gap-2">
              <Link to={activeLab.recommendedPath} className="btn-secondary">
                Open console <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <button onClick={handleValidate} className="btn-primary">
                Validate
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 text-[12.5px]">
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Scenario
              </h3>
              <p className="text-ink-secondary leading-relaxed">{activeLab.scenario}</p>
            </div>
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Objective
              </h3>
              <p className="text-ink leading-relaxed">{activeLab.objective}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 border-t border-line pt-5 md:grid-cols-2 text-[12.5px]">
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Requirements
              </h3>
              <ul className="space-y-2 text-ink-secondary">
                {activeLab.requirements.map((req, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                    <span>{req}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Instructions
              </h3>
              <ol className="list-decimal list-inside space-y-2 text-ink-secondary">
                {activeLab.instructions.map((ins, i) => (
                  <li key={i}>{ins}</li>
                ))}
              </ol>
            </div>
          </div>

          {validation && (
            <div className="rounded-[6px] border border-line bg-inset p-4 space-y-2">
              <div className={`text-[12.5px] font-semibold ${validation.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {validation.passed ? 'All validation checks passed' : 'Some requirements are incomplete'}
              </div>
              {validation.checks.map((c, i) => (
                <div key={i} className="flex items-start gap-2 text-[12px]">
                  {c.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-medium text-ink">{c.label}</div>
                    <div className="text-ink-muted">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <button onClick={() => setShowHints(!showHints)} className="btn-secondary">
              <Lightbulb className="h-3.5 w-3.5 text-accent" />
              {showHints ? 'Hide hints' : 'Hints'}
            </button>
            <button onClick={() => setShowSolution(!showSolution)} className="btn-secondary">
              {showSolution ? 'Hide explanation' : 'Solution explanation'}
            </button>
          </div>

          {showHints && (
            <div className="rounded-[6px] border border-line bg-inset p-3.5 text-[12px] text-ink-secondary space-y-1">
              {activeLab.hints.map((h, i) => (
                <div key={i}>• {h}</div>
              ))}
            </div>
          )}

          {showSolution && (
            <div className="rounded-[6px] border border-line bg-inset p-3.5 text-[12px] text-ink-secondary leading-relaxed">
              {activeLab.solutionExplanation}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
