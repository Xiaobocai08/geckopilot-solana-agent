import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ExternalLink,
  Flame,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  AgentAskResponse,
  AgentStateSnapshot,
  BlinkActionProposal,
  PortfolioSnapshot,
  PresetWallet,
} from '@shared/types';
import { api } from '../lib/api';
import {
  formatAmount,
  formatClock,
  formatPct,
  formatTimeAgo,
  formatTokenPrice,
  formatUsd,
  gradeColorClass,
  shortAddr,
} from '../lib/format';
import { ProvenanceBar } from './ProvenanceBar';
import { Sparkline } from './Sparkline';

interface PortfolioViewProps {
  portfolio: PortfolioSnapshot | null;
  loading: boolean;
  error: string | null;
  agentState: AgentStateSnapshot | null;
  presets: PresetWallet[];
  activeAddress: string;
  onSelectAddress: (address: string) => void;
  onRefresh: () => void;
  onRunTick: () => Promise<void>;
  tickBusy: boolean;
  onInspectToken: (mint: string) => void;
  onOpenBlink: (proposal: BlinkActionProposal) => void;
  onExecuteBlink: (proposal: BlinkActionProposal) => Promise<void>;
  connectedWallet: string | null;
}

const QUICK_QUESTIONS = [
  'Analyze my highest-risk holding',
  'Check FDV unlock overhang exposure',
  'Why is rebalance triggered?',
  'Show trending Solana breakouts',
];

export function PortfolioView({
  portfolio,
  loading,
  error,
  agentState,
  presets,
  activeAddress,
  onSelectAddress,
  onRefresh,
  onRunTick,
  tickBusy,
  onInspectToken,
  onOpenBlink,
  onExecuteBlink,
  connectedWallet,
}: PortfolioViewProps) {
  const [addressInput, setAddressInput] = useState(activeAddress);
  const [question, setQuestion] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askResponse, setAskResponse] = useState<AgentAskResponse | null>(null);
  const [askError, setAskError] = useState<string | null>(null);

  const latestRun = agentState?.latestRun;
  const policy = agentState?.policy;

  const handleAddressSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = addressInput.trim();
    if (cleaned) onSelectAddress(cleaned);
  };

  const handleAsk = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    setAskBusy(true);
    setAskError(null);
    try {
      const res = await api.askAgent(trimmed, activeAddress);
      setAskResponse(res);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Query failed');
    } finally {
      setAskBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Wallet Inspector & Preset Switcher Bar */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C]/90 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Live Mainnet Portfolios
            </span>
            {presets.map((p) => {
              const isSelected = activeAddress === p.address;
              return (
                <button
                  key={p.address}
                  onClick={() => {
                    setAddressInput(p.address);
                    onSelectAddress(p.address);
                  }}
                  title={p.description}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    isSelected
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_rgba(20,241,149,0.12)]'
                      : 'border-slate-800 bg-[#080D16] text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {p.tag}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAddressSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 lg:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Paste any Solana Mainnet address…"
                className="w-full rounded-lg border border-slate-800 bg-[#06090F] py-1.5 pl-8 pr-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={onRefresh}
              title="Refresh live RPC + CoinGecko snapshot"
              className="rounded-lg border border-slate-800 bg-[#080D16] p-1.5 text-slate-300 transition hover:border-slate-700 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
          </form>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live Mainnet NAV</span>
            <span className="font-mono text-[11px] text-violet-300">
              {portfolio ? `Slot #${portfolio.solanaSlot.toLocaleString('en-US')}` : 'Loading…'}
            </span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-white">
            {portfolio ? formatUsd(portfolio.totalValueUsd, portfolio.totalValueUsd >= 1_000_000) : '—'}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-mono">{portfolio ? `${formatAmount(portfolio.solBalance)} SOL` : '—'}</span>
            <span>
              {portfolio
                ? `${portfolio.pricedHoldingsCount} priced · ${portfolio.unpricedLongTailCount} dust SPLs`
                : 'Scanning SPLs…'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Portfolio Health Score</span>
            <span className="text-[11px] text-slate-500">CoinGecko Risk Model</span>
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold text-white">
              {portfolio ? `${portfolio.healthScore}/100` : '—'}
            </span>
            {portfolio && (
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${gradeColorClass(portfolio.healthGrade)}`}
              >
                Grade {portfolio.healthGrade}
              </span>
            )}
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-lime-400 via-emerald-400 to-cyan-400 transition-all duration-500"
              style={{ width: `${portfolio?.healthScore ?? 0}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Weighted FDV / MCap</span>
            <span className="font-mono text-[11px] text-slate-500">
              Limit ≤ {policy?.maxFdvMcapRatio ?? 2.5}x
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl font-bold text-white">
              {portfolio ? `${portfolio.weightedFdvRatio.toFixed(2)}x` : '—'}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                (portfolio?.weightedFdvRatio ?? 1) >= (policy?.maxFdvMcapRatio ?? 2.5)
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {(portfolio?.weightedFdvRatio ?? 1) >= (policy?.maxFdvMcapRatio ?? 2.5)
                ? 'OVERHANG'
                : 'LOW DILUTION'}
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400">
            Long-Tail + Blue-Chip SPL:{' '}
            <span className="font-mono text-slate-200">
              {portfolio
                ? `${(portfolio.allocation.bluechipPct + portfolio.allocation.longTailPct).toFixed(1)}%`
                : '—'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#0B1520] to-[#0B111C] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-emerald-300">
              <span className="relative flex h-2 w-2">
                <span
                  className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    agentState?.running ? 'animate-ping bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    agentState?.running ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </span>
              Autonomous Guardian
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Runs: {agentState?.totalRuns ?? 0}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div>
              <div className="font-mono text-sm font-semibold text-white">
                {agentState?.running ? 'ACTIVE LOOP' : 'PAUSED'}
              </div>
              <div className="text-[11px] text-slate-400">
                {latestRun
                  ? `Last tick ${formatTimeAgo(latestRun.completedAt)}`
                  : 'Initializing first scan…'}
              </div>
            </div>
            <button
              onClick={() => void onRunTick()}
              disabled={tickBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <Play className={`h-3 w-3 ${tickBusy ? 'animate-pulse' : ''}`} />
              {tickBusy ? 'Running…' : 'Tick Now'}
            </button>
          </div>
        </div>
      </section>

      {/* Main 12-Col Terminal Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT 8 COLS: Allocation Drift + Holdings Risk Matrix */}
        <div className="space-y-5 xl:col-span-8">
          {/* Target vs Actual Allocation Drift */}
          {portfolio && policy && (
            <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Allocation vs Autonomous Policy Targets
                  </h2>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  Target: {policy.targetSolPct}% SOL · {policy.targetStablePct}% Stables · ±
                  {policy.rebalanceDriftPct}% Drift Band
                </span>
              </div>

              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-900 p-0.5">
                <div className="flex h-full w-full overflow-hidden rounded-full">
                  <div
                    style={{ width: `${portfolio.allocation.solPct}%` }}
                    className="bg-gradient-to-r from-violet-500 to-emerald-400 transition-all duration-500"
                    title={`SOL: ${portfolio.allocation.solPct}%`}
                  />
                  <div
                    style={{ width: `${portfolio.allocation.stablePct}%` }}
                    className="bg-sky-400 transition-all duration-500"
                    title={`Stables: ${portfolio.allocation.stablePct}%`}
                  />
                  <div
                    style={{ width: `${portfolio.allocation.bluechipPct}%` }}
                    className="bg-lime-400 transition-all duration-500"
                    title={`Blue-Chip SPL: ${portfolio.allocation.bluechipPct}%`}
                  />
                  <div
                    style={{ width: `${portfolio.allocation.longTailPct}%` }}
                    className="bg-amber-400 transition-all duration-500"
                    title={`Long-Tail SPL: ${portfolio.allocation.longTailPct}%`}
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: 'SOL / LST',
                    actual: portfolio.allocation.solPct,
                    target: policy.targetSolPct,
                    dot: 'bg-emerald-400',
                  },
                  {
                    label: 'Stablecoins',
                    actual: portfolio.allocation.stablePct,
                    target: policy.targetStablePct,
                    dot: 'bg-sky-400',
                  },
                  {
                    label: 'Blue-Chip SPL',
                    actual: portfolio.allocation.bluechipPct,
                    target: null,
                    dot: 'bg-lime-400',
                  },
                  {
                    label: 'Long-Tail SPL',
                    actual: portfolio.allocation.longTailPct,
                    target: null,
                    dot: 'bg-amber-400',
                  },
                ].map((item) => {
                  const drift = item.target !== null ? item.actual - item.target : null;
                  const breached = drift !== null && Math.abs(drift) >= policy.rebalanceDriftPct;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-800/80 bg-[#080D16] px-3 py-2"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                        <span>{item.label}</span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between font-mono">
                        <span className="text-sm font-bold text-white">{item.actual.toFixed(1)}%</span>
                        {drift !== null && (
                          <span
                            className={`text-[10px] font-semibold ${
                              breached ? 'text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            {drift >= 0 ? '+' : ''}
                            {drift.toFixed(1)}% vs {item.target}%
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Holdings Risk Matrix Table */}
          <section className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B111C]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  On-Chain SPL Holdings · CoinGecko & GeckoTerminal Risk Matrix
                </h2>
                <p className="text-[11px] text-slate-400">
                  Address <span className="font-mono text-slate-300">{shortAddr(activeAddress, 8)}</span> · Click any
                  token for deep contract OHLCV & DEX pool inspection
                </p>
              </div>
              <span className="rounded-full border border-lime-500/30 bg-lime-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-lime-300">
                Live CoinGecko Spot + DEX TVL
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800/80 bg-[#080D16] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Asset</th>
                    <th className="px-3 py-2.5 text-right">Balance / Value</th>
                    <th className="px-3 py-2.5 text-right">Spot / 24h</th>
                    <th className="px-3 py-2.5 text-center">7d Trend</th>
                    <th className="px-3 py-2.5 text-right">FDV / MCap</th>
                    <th className="px-3 py-2.5 text-right">DEX Reserve</th>
                    <th className="px-3 py-2.5 text-center">Risk</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {loading && !portfolio ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center font-mono text-xs text-slate-500">
                        Fetching live Solana Mainnet RPC + CoinGecko + GeckoTerminal data…
                      </td>
                    </tr>
                  ) : portfolio && portfolio.holdings.length > 0 ? (
                    portfolio.holdings.map((h) => {
                      const fdvHigh = (h.fdvToMcapRatio ?? 0) >= (policy?.maxFdvMcapRatio ?? 2.5);
                      const thinLiq =
                        h.category !== 'STABLE' &&
                        h.category !== 'SOL' &&
                        h.dexReserveUsd !== null &&
                        h.dexReserveUsd < (policy?.minDexLiquidityUsd ?? 250_000);
                      return (
                        <tr
                          key={h.mint}
                          className="transition hover:bg-slate-900/50"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {h.imageUrl ? (
                                <img
                                  src={h.imageUrl}
                                  alt={h.symbol}
                                  className="h-7 w-7 rounded-full border border-slate-700/70 bg-slate-900 object-cover"
                                />
                              ) : (
                                <div className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-mono text-[10px] font-bold text-slate-300">
                                  {h.symbol.slice(0, 3)}
                                </div>
                              )}
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-white">{h.symbol}</span>
                                  <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                                    {h.category.replace('_', ' ')}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400">{h.name}</div>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono">
                            <div className="font-semibold text-white">
                              {formatUsd(h.valueUsd, h.valueUsd >= 1_000_000)}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatAmount(h.balance)} · {h.weightPct.toFixed(1)}%
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono">
                            <div className="text-slate-100">{formatTokenPrice(h.priceUsd)}</div>
                            <div
                              className={`text-[11px] font-semibold ${
                                (h.priceChange24hPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatPct(h.priceChange24hPct)}
                            </div>
                          </td>

                          <td className="px-3 py-3">
                            <div className="flex justify-center">
                              <Sparkline
                                data={h.sparkline7d}
                                positive={(h.priceChange7dPct ?? h.priceChange24hPct ?? 0) >= 0}
                              />
                            </div>
                          </td>

                          <td className="px-3 py-3 text-right font-mono">
                            {h.fdvToMcapRatio !== null ? (
                              <span
                                className={`inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                  fdvHigh
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-slate-800/80 text-slate-300'
                                }`}
                              >
                                {h.fdvToMcapRatio.toFixed(2)}x
                              </span>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                            {h.volToMcapRatio !== null && (
                              <div className="mt-0.5 text-[10px] text-slate-500">
                                Vol {(h.volToMcapRatio * 100).toFixed(1)}%
                              </div>
                            )}
                          </td>

                          <td className="px-3 py-3 text-right font-mono">
                            <div className={thinLiq ? 'font-semibold text-amber-300' : 'text-slate-200'}>
                              {h.dexReserveUsd !== null ? formatUsd(h.dexReserveUsd, true) : '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {h.topPoolDex ? h.topPoolDex.replace(/-/g, ' ') : h.priceSource}
                            </div>
                          </td>

                          <td className="px-3 py-3 text-center">
                            <span
                              title={h.risk.signals.map((s) => `${s.label}: ${s.detail}`).join('\n')}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${gradeColorClass(h.risk.grade)}`}
                            >
                              {h.risk.grade}
                              <span className="text-[10px] font-normal opacity-80">
                                {h.risk.overallScore}
                              </span>
                            </span>
                          </td>

                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => onInspectToken(h.mint)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
                            >
                              Inspect
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">
                        No priced SPL balances above $0.50 found on this Mainnet address.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Data Provenance Strip */}
          {portfolio && <ProvenanceBar items={portfolio.provenance} />}
        </div>

        {/* RIGHT 4 COLS: Autonomous Guardian Command Rail */}
        <div className="space-y-5 xl:col-span-4">
          {/* Latest Autonomous Verdict & Alerts */}
          <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">Autonomous Agent Brief</h2>
              </div>
              {latestRun && (
                <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                  {latestRun.reasoningMode} · {latestRun.runId}
                </span>
              )}
            </div>

            <p className="mt-2.5 rounded-xl border border-slate-800/80 bg-[#080D16] p-3 text-xs leading-relaxed text-slate-300">
              {latestRun?.summary || 'Autonomous agent is completing its initial CoinGecko + Solana RPC cycle…'}
            </p>

            {/* Triggered Policy Alerts with Citations */}
            <div className="mt-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span>Triggered Policy Signals ({latestRun?.alerts.length ?? 0})</span>
                {latestRun && (
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatClock(latestRun.completedAt)}
                  </span>
                )}
              </div>

              {latestRun && latestRun.alerts.length > 0 ? (
                latestRun.alerts.slice(0, 4).map((alert) => {
                  const badgeStyle =
                    alert.severity === 'critical'
                      ? 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                      : alert.severity === 'warning'
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300';
                  return (
                    <div
                      key={alert.id}
                      className="rounded-xl border border-slate-800/80 bg-[#080D16] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                          {alert.severity === 'opportunity' ? (
                            <Flame className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          ) : (
                            <ShieldAlert
                              className={`h-3.5 w-3.5 shrink-0 ${
                                alert.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                              }`}
                            />
                          )}
                          <span>{alert.title}</span>
                        </div>
                        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${badgeStyle}`}>
                          {alert.metricValue}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{alert.detail}</p>
                      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-1.5 font-mono text-[10px] text-slate-500">
                        <span className="truncate">
                          Source: {alert.citation.provider} ({alert.citation.endpoint})
                        </span>
                        <span className="shrink-0">{formatClock(alert.citation.timestamp)}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>All policy guardrails green on latest autonomous run.</span>
                </div>
              )}
            </div>
          </section>

          {/* Staged Executable Solana Blinks */}
          <section className="rounded-2xl border border-emerald-500/25 bg-[#0B111C] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white">Executable Solana Blinks</h2>
              </div>
              <span className="font-mono text-[10px] text-emerald-300">Actions v2.2</span>
            </div>

            <div className="mt-3 space-y-2.5">
              {(latestRun?.proposals || []).map((prop) => (
                <div
                  key={prop.id}
                  className="rounded-xl border border-slate-800 bg-[#080D16] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{prop.title}</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        prop.oracleCheck.verdict === 'VERIFIED'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : prop.oracleCheck.verdict === 'CAUTION'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      CG Oracle: {prop.oracleCheck.verdict}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{prop.rationale}</p>

                  {prop.oracleCheck.jupiterQuotedOutAmount !== null && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2.5 py-1.5 font-mono text-[10px] text-slate-300">
                      <span>
                        Est. Out:{' '}
                        <strong className="text-emerald-300">
                          {prop.oracleCheck.jupiterQuotedOutAmount.toLocaleString('en-US', {
                            maximumFractionDigits: 4,
                          })}{' '}
                          {prop.outputSymbol}
                        </strong>
                      </span>
                      {prop.oracleCheck.oracleDivergencePct !== null && (
                        <span>
                          vs CG Spot:{' '}
                          <strong className="text-lime-300">
                            {prop.oracleCheck.oracleDivergencePct >= 0 ? '+' : ''}
                            {prop.oracleCheck.oracleDivergencePct.toFixed(2)}%
                          </strong>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      onClick={() => void onExecuteBlink(prop)}
                      className="flex-1 rounded-lg bg-gradient-to-r from-emerald-500 to-lime-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                    >
                      {connectedWallet ? 'Sign & Execute Blink' : 'Build & Inspect Blink'}
                    </button>
                    <button
                      onClick={() => onOpenBlink(prop)}
                      title="Inspect in Blinks Studio"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
                    >
                      Studio
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Interactive Grounded Copilot Q&A */}
          <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-lime-400" />
              <h2 className="text-sm font-semibold text-white">Ask Grounded Agent</h2>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => void handleAsk(q)}
                  disabled={askBusy}
                  className="rounded-lg border border-slate-800 bg-[#080D16] px-2 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-200"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk(question);
              }}
              className="mt-3 flex gap-2"
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about SOL, BONK, FDV risk, or Blinks…"
                className="flex-1 rounded-lg border border-slate-800 bg-[#06090F] px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-emerald-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={askBusy || !question.trim()}
                className="inline-flex items-center justify-center rounded-lg bg-slate-800 px-3 py-1.5 text-emerald-300 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>

            {askError && <p className="mt-2 text-xs text-rose-400">{askError}</p>}

            {askResponse && (
              <div className="mt-3 rounded-xl border border-slate-800 bg-[#080D16] p-3">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                  <span>Mode: {askResponse.reasoningMode}</span>
                  <span>{formatClock(askResponse.timestamp)}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{askResponse.answer}</p>
                {askResponse.citations.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-slate-800/80 pt-2">
                    {askResponse.citations.slice(0, 3).map((c, idx) => (
                      <div key={idx} className="font-mono text-[10px] text-lime-300/90">
                        [{c.provider}] {c.metric}: {c.value}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
