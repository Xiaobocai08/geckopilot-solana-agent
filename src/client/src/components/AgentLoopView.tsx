import { useEffect, useState, type FormEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  Save,
  ShieldAlert,
  Sliders,
  Terminal,
  Zap,
} from 'lucide-react';
import type { AgentPolicy, AgentStateSnapshot, BlinkActionProposal } from '@shared/types';
import { formatClock, formatUsd, gradeColorClass, shortAddr } from '../lib/format';
import { ProvenanceBar } from './ProvenanceBar';

interface AgentLoopViewProps {
  agentState: AgentStateSnapshot | null;
  onSavePolicy: (policy: Partial<AgentPolicy>) => Promise<void>;
  onToggleRunning: (running: boolean) => Promise<void>;
  onRunTick: () => Promise<void>;
  onOpenBlink: (proposal: BlinkActionProposal) => void;
  busy: boolean;
}

export function AgentLoopView({
  agentState,
  onSavePolicy,
  onToggleRunning,
  onRunTick,
  onOpenBlink,
  busy,
}: AgentLoopViewProps) {
  const [form, setForm] = useState<AgentPolicy | null>(agentState?.policy ?? null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (agentState?.policy) {
      setForm(agentState.policy);
    }
  }, [agentState?.policy]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSavedNotice(null);
    await onSavePolicy(form);
    setSavedNotice('Policy persisted & autonomous cycle executed with live CoinGecko + Solana RPC data.');
  };

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
      {/* Left 5 Cols: Autonomous Policy Studio */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-5 xl:col-span-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">Autonomous Policy Guardrails</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void onToggleRunning(!(agentState?.running ?? false))}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                agentState?.running
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              {agentState?.running ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {agentState?.running ? 'Pause Loop' : 'Resume Loop'}
            </button>
          </div>
        </div>

        <p className="mt-1.5 text-xs text-slate-400">
          GeckoPilot continuously polls live Solana Mainnet RPC + CoinGecko + GeckoTerminal on this schedule, evaluates
          every threshold deterministically, and stages oracle-verified Solana Blinks.
        </p>

        {form && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-300">Watched Solana Address</label>
              <input
                value={form.watchAddress}
                onChange={(e) => setForm({ ...form, watchAddress: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Target SOL Weight (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.targetSolPct}
                  onChange={(e) => setForm({ ...form, targetSolPct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Target Stable Weight (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.targetStablePct}
                  onChange={(e) => setForm({ ...form, targetStablePct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Rebalance Drift Trigger (%)</label>
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={form.rebalanceDriftPct}
                  onChange={(e) => setForm({ ...form, rebalanceDriftPct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">24h Drawdown Guard (-%)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={form.drawdownGuardPct}
                  onChange={(e) => setForm({ ...form, drawdownGuardPct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Max FDV / MCap Ratio (x)</label>
                <input
                  type="number"
                  step={0.1}
                  min={1.1}
                  max={20}
                  value={form.maxFdvMcapRatio}
                  onChange={(e) => setForm({ ...form, maxFdvMcapRatio: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Min DEX Liquidity ($ USD)</label>
                <input
                  type="number"
                  step={25000}
                  min={10000}
                  value={form.minDexLiquidityUsd}
                  onChange={(e) => setForm({ ...form, minDexLiquidityUsd: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Volume Surge Ratio (24h)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.05}
                  max={5}
                  value={form.volumeSurgeMinRatio}
                  onChange={(e) => setForm({ ...form, volumeSurgeMinRatio: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300">Autonomous Tick Interval (s)</label>
                <input
                  type="number"
                  min={30}
                  max={3600}
                  value={form.intervalSeconds}
                  onChange={(e) => setForm({ ...form, intervalSeconds: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-lime-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {busy ? 'Evaluating Policy…' : 'Save & Run Autonomous Tick'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRunTick()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                Tick
              </button>
            </div>

            {savedNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Right 7 Cols: Verifiable Autonomous Run Audit Log */}
      <section className="space-y-4 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/80 bg-[#0B111C] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-lime-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Verifiable Autonomous Execution Audit Log</h2>
              <p className="text-[11px] text-slate-400">
                Every cycle logs Solana slot, NAV, triggered rules, exact CoinGecko/GeckoTerminal citations & Blink outputs
              </p>
            </div>
          </div>
          <div className="font-mono text-xs text-slate-300">
            Next tick:{' '}
            <span className="text-emerald-300">
              {agentState?.nextTickAt ? formatClock(agentState.nextTickAt) : 'Paused'}
            </span>
          </div>
        </div>

        {(agentState?.history || []).map((run) => (
          <article key={run.runId} className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                  <Bot className="h-3 w-3" />
                  {run.runId}
                </span>
                <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                  {run.trigger}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  Wallet {shortAddr(run.watchAddress, 5)} · Slot #{run.solanaSlot.toLocaleString('en-US')}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className={`rounded border px-1.5 py-0.5 font-bold ${gradeColorClass(run.healthGrade)}`}>
                  {run.healthGrade} ({run.healthScore})
                </span>
                <span className="text-slate-300">{formatUsd(run.totalValueUsd, true)}</span>
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Clock className="h-3 w-3" />
                  {formatClock(run.completedAt)} ({run.durationMs}ms)
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-200">{run.summary}</p>

            {/* Alerts & Staged Blinks Grid */}
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800/70 bg-[#080D16] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Evaluated Alerts ({run.alerts.length})
                </div>
                <div className="mt-2 space-y-1.5">
                  {run.alerts.slice(0, 4).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1.5 truncate text-slate-200">
                        <ShieldAlert
                          className={`h-3 w-3 shrink-0 ${
                            a.severity === 'critical'
                              ? 'text-rose-400'
                              : a.severity === 'warning'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        />
                        <span className="truncate">{a.title}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">{a.metricValue}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/70 bg-[#080D16] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Emitted Solana Blinks ({run.proposals.length})
                </div>
                <div className="mt-2 space-y-1.5">
                  {run.proposals.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex items-center gap-1.5 truncate text-emerald-300">
                        <Zap className="h-3 w-3 shrink-0" />
                        <span className="truncate">{p.title}</span>
                      </span>
                      <button
                        onClick={() => onOpenBlink(p)}
                        className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 hover:bg-emerald-500/25"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Verifiable Citations */}
            <div className="mt-3 rounded-xl border border-slate-800/70 bg-[#06090F] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Verifiable Grounded Citations ({run.citations.length})
              </div>
              <div className="mt-1.5 space-y-1 font-mono text-[10px] text-slate-400">
                {run.citations.slice(0, 5).map((c, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-slate-300">
                      <span className="text-lime-400">[{c.provider}]</span> {c.claim}
                    </span>
                    <span className="text-slate-500">{c.endpoint}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3">
              <ProvenanceBar items={run.provenance} compact />
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
