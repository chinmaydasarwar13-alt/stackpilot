import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight, Play, Wrench, CheckCircle2 } from 'lucide-react';
import { SECURITY_CHALLENGES } from '../data/securityChallenges';
import { useCloudStore } from '../engine/cloudStore';
import { StatusBadge } from '../components/common/StatusBadge';

export const SecurityChallengesPage: React.FC = () => {
  const store = useCloudStore();
  const { completedChallengeIds, challengeScores } = store.progress;
  const devSecOps = store.devSecOpsState;

  const [selectedId, setSelectedId] = useState(SECURITY_CHALLENGES[0].id);
  const [scanResult, setScanResult] = useState<{ passed: boolean; score: number; feedback: string[] } | null>(null);

  const challenge = SECURITY_CHALLENGES.find((c) => c.id === selectedId) ?? SECURITY_CHALLENGES[0];
  const findings = challenge.getFindings(store);
  const totalScore = Object.values(challengeScores).reduce((a, b) => a + b, 0);

  const loadScenario = () => {
    const patch = challenge.seed(store);
    if (Object.keys(patch).length > 0) {
      store.applyStatePatch(patch);
    }
    setScanResult(null);
    store.pushToast('warning', 'Scenario loaded', `Investigate #${challenge.number}: ${challenge.title}`);
  };

  const handleValidate = () => {
    const res = challenge.validate(store);
    setScanResult(res);
    if (res.passed) {
      store.markChallengeCompleted(challenge.id, res.score);
      store.pushToast('success', `Challenge #${challenge.number} resolved`, `Score: ${res.score}/100`);
    } else {
      store.pushToast('error', 'Findings remain', 'Inspect active scanner output and remediation steps.');
    }
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.025em] text-ink">
            DevSecOps Challenges
          </h1>
          <p className="mt-0.5 text-[12.5px] text-ink-secondary">
            Diagnose intentionally misconfigured infrastructure and verify fixes with simulated Trivy, Checkov, SonarQube, ZAP, and Falco scanners.
          </p>
        </div>
        <div className="flex items-center gap-5 text-[12px] tabular-nums">
          <span className="text-ink-muted">
            Resolved <strong className="font-semibold text-ink">{completedChallengeIds.length}/{SECURITY_CHALLENGES.length}</strong>
          </span>
          <span className="h-3 w-px bg-line" />
          <span className="text-ink-muted">
            Score <strong className="font-semibold text-accent">{totalScore} pts</strong>
          </span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Challenge List */}
        <div className="overflow-hidden rounded-[6px] border border-line bg-line space-y-px lg:col-span-4 h-fit">
          {SECURITY_CHALLENGES.map((c) => {
            const done = completedChallengeIds.includes(c.id);
            const active = c.id === challenge.id;
            return (
              <button
                key={c.id}
                onClick={() => {
                  setSelectedId(c.id);
                  setScanResult(null);
                }}
                className={`w-full px-3.5 py-3 text-left transition-colors ${
                  active ? 'bg-elevated border-l-2 border-l-accent' : 'bg-panel hover:bg-elevated/60 border-l-2 border-l-transparent'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-[12.5px] font-medium ${active ? 'text-ink' : 'text-ink-secondary'}`}>
                    <span className="font-mono text-[11px] text-ink-muted mr-1.5">0{c.number}</span>
                    {c.title}
                  </span>
                  {done && <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-500" />}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-muted">
                  <span>{c.category} · {c.tools.join(', ')}</span>
                  {done && (
                    <span className="tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                      {challengeScores[c.id] ?? 100}/100
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Challenge Workbench */}
        <div className="card-aws p-5 lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
            <div>
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">
                {challenge.title}
              </h2>
              <p className="mt-1 text-[12px] text-ink-muted">
                {challenge.tools.join(' · ')} · {challenge.difficulty} · {challenge.points} pts
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={loadScenario} className="btn-secondary">
                <Wrench className="h-3.5 w-3.5 text-ink-muted" /> Load scenario
              </button>
              {challenge.consolePath && (
                <Link to={challenge.consolePath} className="btn-secondary">
                  Console <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <button onClick={handleValidate} className="btn-primary">
                <Play className="h-3.5 w-3.5" /> Validate &amp; rescan
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 text-[12.5px]">
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-red-500 dark:text-red-400">
                Vulnerability
              </h3>
              <p className="text-ink-secondary leading-relaxed">{challenge.initialVulnerability}</p>
            </div>
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-emerald-600 dark:text-emerald-400">
                Expected Outcome
              </h3>
              <p className="text-ink-secondary leading-relaxed">{challenge.expectedOutcome}</p>
            </div>
          </div>

          {/* Interactive Remediation Artifact Editors */}
          {challenge.isInteractiveArtifact === 'container' && (
            <div className="rounded-[6px] border border-line bg-inset p-4 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Container Image Tag · Trivy
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={devSecOps.containerImageTag}
                  onChange={(e) => {
                    const tag = e.target.value;
                    const safe = tag.includes('distroless') || tag.includes('alpine-3.20');
                    store.updateDevSecOpsState({
                      containerImageTag: tag,
                      containerVulnerabilitiesFixed: safe,
                    });
                  }}
                  className="input-aws max-w-md font-mono"
                >
                  <option value="cloudlab-api:1.0.0-debian-old">cloudlab-api:1.0.0-debian-old (3 CVEs)</option>
                  <option value="cloudlab-api:2.0.0-alpine-3.20-nonroot">cloudlab-api:2.0.0-alpine-3.20-nonroot (Patched)</option>
                  <option value="cloudlab-api:2.1.0-distroless-nonroot">cloudlab-api:2.1.0-distroless-nonroot (Hardened)</option>
                </select>
                <button onClick={handleValidate} className="btn-primary">
                  Rescan
                </button>
              </div>
            </div>
          )}

          {challenge.isInteractiveArtifact === 'terraform' && (
            <div className="rounded-[6px] border border-line overflow-hidden">
              <div className="border-b border-line bg-chrome px-3.5 py-2 font-mono text-[11px] text-ink-muted">
                main.tf · Checkov IaC Scan
              </div>
              <textarea
                rows={13}
                value={devSecOps.terraformConfig}
                onChange={(e) => store.updateDevSecOpsState({ terraformConfig: e.target.value })}
                className="w-full bg-inset p-3.5 font-mono text-[12px] text-ink focus:outline-none"
                spellCheck={false}
              />
            </div>
          )}

          {challenge.isInteractiveArtifact === 'pipeline' && (
            <div className="rounded-[6px] border border-line overflow-hidden">
              <div className="border-b border-line bg-chrome px-3.5 py-2 font-mono text-[11px] text-ink-muted">
                .github/workflows/deploy.yml
              </div>
              <textarea
                rows={12}
                value={devSecOps.pipelineConfig}
                onChange={(e) => store.updateDevSecOpsState({ pipelineConfig: e.target.value })}
                className="w-full bg-inset p-3.5 font-mono text-[12px] text-ink focus:outline-none"
                spellCheck={false}
              />
            </div>
          )}

          {/* Scanner Findings */}
          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
              Active Scanner Findings ({findings.length})
            </h3>
            {findings.length === 0 ? (
              <div className="flex items-center gap-2 rounded-[6px] border border-line bg-inset px-3.5 py-3 text-[12px] text-ink-secondary">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                No active findings detected (remediated or scenario not yet loaded).
              </div>
            ) : (
              <div className="overflow-hidden rounded-[6px] border border-line bg-line space-y-px">
                {findings.map((f) => (
                  <div key={f.id} className="bg-panel p-3.5 text-[12px] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <StatusBadge status={f.severity} />
                        <span className="font-mono text-[11px] text-accent">{f.id}</span>
                        <span className="font-medium text-ink">{f.title}</span>
                      </div>
                      <span className="font-mono text-[10.5px] text-ink-muted">{f.tool}</span>
                    </div>
                    <div className="text-ink-secondary">{f.description}</div>
                    <div className="text-emerald-600 dark:text-emerald-400">Fix: {f.remediation}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {scanResult && (
            <div className="rounded-[6px] border border-line bg-inset p-4 space-y-1.5 text-[12px]">
              <div className={`font-semibold tabular-nums ${scanResult.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                Security Score: {scanResult.score}/100 {scanResult.passed ? '— Remediated' : '— Action required'}
              </div>
              {scanResult.feedback.map((line, i) => (
                <div key={i} className="text-ink-secondary">{line}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 border-t border-line pt-4 md:grid-cols-2 text-[12px]">
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Context
              </h3>
              <p className="text-ink-secondary leading-relaxed">{challenge.explanation}</p>
            </div>
            <div>
              <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                Remediation Steps
              </h3>
              <ol className="list-decimal list-inside space-y-1 text-ink-secondary">
                {challenge.remediationGuide.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
