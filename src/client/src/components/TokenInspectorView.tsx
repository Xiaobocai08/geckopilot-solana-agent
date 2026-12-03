import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Search,
  ShieldCheck,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { TokenDeepInspection } from '@shared/types';
import { USDC_MINT } from '@shared/tokens';
import { api } from '../lib/api';
import {
  formatPct,
  formatTokenPrice,
  formatUsd,
  gradeColorClass,
  shortAddr,
} from '../lib/format';
import { OhlcvChart } from './OhlcvChart';
import { ProvenanceBar } from './ProvenanceBar';

interface TokenInspectorViewProps {
  selectedMint: string;
  onSelectMint: (mint: string) => void;
  quickMints: Array<{ mint: string; symbol: string; name: string }>;
  onStageBlink: (inputMint: string, outputMint: string, amount: number) => void;
}

export function TokenInspectorView({
  selectedMint,
  onSelectMint,
  quickMints,
  onStageBlink,
}: TokenInspectorViewProps) {
  const [mintInput, setMintInput] = useState(selectedMint);
  const [data, setData] = useState<TokenDeepInspection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMintInput(selectedMint);
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getToken(selectedMint)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to inspect token mint');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMint]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (mintInput.trim()) onSelectMint(mintInput.trim());
  };

  const copyMint = () => {
    navigator.clipboard?.writeText(selectedMint);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5">
      {/* Mint Search & Quick Ecosystem Selector */}
      <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              SPL Contract Lookup
            </span>
            {quickMints.map((item) => (
              <button
                key={item.mint}
                onClick={() => onSelectMint(item.mint)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-medium transition ${
                  selectedMint === item.mint
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-[#080D16] text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                {item.symbol}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 lg:w-96">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={mintInput}
                onChange={(e) => setMintInput(e.target.value)}
                placeholder="Paste any Solana SPL contract mint address…"
                className="w-full rounded-lg border border-slate-800 bg-[#06090F] py-1.5 pl-8 pr-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-emerald-500/60 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Resolve
            </button>
          </form>
        </div>
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-800 bg-[#0B111C] p-12 text-center font-mono text-xs text-slate-400">
          Querying CoinGecko /coins/solana/contract/{shortAddr(selectedMint, 6)} + GeckoTerminal pools & OHLCV…
        </div>
      ) : (
        data && (
          <>
            {/* Token Identity + Live Market Header */}
            <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex items-start gap-3.5">
                  {data.imageUrl ? (
                    <img
                      src={data.imageUrl}
                      alt={data.symbol}
                      className="h-12 w-12 rounded-2xl border border-slate-700 bg-slate-900 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700 bg-slate-800 font-mono text-sm font-bold text-white">
                      {data.symbol.slice(0, 4)}
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-white">{data.name}</h2>
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold text-slate-200">
                        {data.symbol}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${gradeColorClass(data.risk.grade)}`}
                      >
                        Risk Grade {data.risk.grade} ({data.risk.overallScore}/100)
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-400">
                      <span>SPL Mint: {shortAddr(data.mint, 10)}</span>
                      <button
                        onClick={copyMint}
                        className="inline-flex items-center gap-1 rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                      >
                        {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                      {data.coingeckoId && (
                        <a
                          href={`https://www.coingecko.com/en/coins/${data.coingeckoId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-lime-300 hover:underline"
                        >
                          CoinGecko <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    {data.categories.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {data.categories.slice(0, 5).map((cat) => (
                          <span
                            key={cat}
                            className="rounded-full border border-slate-800 bg-[#080D16] px-2 py-0.5 text-[10px] text-slate-400"
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right font-mono">
                    <div className="text-2xl font-bold text-white">{formatTokenPrice(data.priceUsd)}</div>
                    <div className="mt-0.5 flex items-center justify-end gap-2 text-xs">
                      <span className={(data.priceChange24hPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        24h: {formatPct(data.priceChange24hPct)}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className={(data.priceChange7dPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        7d: {formatPct(data.priceChange7dPct)}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const suggested = data.priceUsd > 0 ? Number(Math.max(1, 50 / data.priceUsd).toFixed(data.priceUsd < 0.01 ? 0 : 2)) : 10;
                      onStageBlink(data.mint, USDC_MINT, suggested);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-lime-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Stage Blink Swap
                  </button>
                </div>
              </div>

              {/* Key Fundamental & Liquidity Metrics Grid */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Market Cap', value: formatUsd(data.marketCapUsd, true) },
                  { label: 'Fully Diluted (FDV)', value: formatUsd(data.fdvUsd, true) },
                  {
                    label: 'FDV / MCap Ratio',
                    value: data.fdvToMcapRatio ? `${data.fdvToMcapRatio.toFixed(2)}x` : '—',
                    warn: (data.fdvToMcapRatio ?? 0) >= 2.5,
                  },
                  {
                    label: '24h Vol / MCap',
                    value: data.volToMcapRatio ? `${(data.volToMcapRatio * 100).toFixed(2)}%` : '—',
                  },
                  {
                    label: 'Solana DEX Reserve',
                    value: formatUsd(data.dexReserveUsd, true),
                    warn: data.dexReserveUsd !== null && data.dexReserveUsd < 250_000,
                  },
                  {
                    label: 'RSI-14 / 24h Vol%',
                    value: `${data.rsi14 ?? '—'} · ${data.volatility24hPct !== null ? `${data.volatility24hPct}%` : '—'}`,
                  },
                ].map((m) => (
                  <div key={m.label} className="rounded-xl border border-slate-800/80 bg-[#080D16] p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{m.label}</div>
                    <div
                      className={`mt-1 font-mono text-sm font-bold ${
                        m.warn ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* OHLCV Chart + 4-Pillar Risk Breakdown */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <OhlcvChart candles={data.ohlcv} symbol={data.symbol} />
              </div>

              <section className="rounded-2xl border border-slate-800/80 bg-[#0B111C] p-4 xl:col-span-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-white">Deterministic Risk Decomposition</h3>
                </div>

                <div className="mt-4 space-y-3">
                  {[
                    { label: 'Liquidity Depth Risk (40% wt)', score: data.risk.liquidityRisk },
                    { label: 'FDV Overhang / Dilution (35% wt)', score: data.risk.fdvOverhangRisk },
                    { label: 'Momentum & Drawdown Risk (25% wt)', score: data.risk.momentumVolatilityRisk },
                  ].map((bar) => (
                    <div key={bar.label}>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-300">{bar.label}</span>
                        <span className="font-mono font-semibold text-white">{bar.score}/100</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            bar.score >= 70
                              ? 'bg-rose-500'
                              : bar.score >= 45
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                          }`}
                          style={{ width: `${bar.score}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Grounded Risk & Momentum Signals
                  </div>
                  {data.risk.signals.map((s, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-800 bg-[#080D16] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                        <TrendingUp
                          className={`h-3.5 w-3.5 ${
                            s.type === 'danger'
                              ? 'text-rose-400'
                              : s.type === 'warning'
                                ? 'text-amber-400'
                                : s.type === 'opportunity'
                                  ? 'text-emerald-400'
                                  : 'text-sky-400'
                          }`}
                        />
                        <span>{s.label}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{s.detail}</p>
                    </div>
                  ))}
                </div>

                {data.circulatingPct !== null && (
                  <div className="mt-3 rounded-lg bg-slate-900/90 px-3 py-2 font-mono text-[11px] text-slate-300">
                    Circulating Float: <strong className="text-white">{data.circulatingPct}%</strong> · ATH Drawdown:{' '}
                    <strong className="text-rose-300">{formatPct(data.athChangePct)}</strong>
                  </div>
                )}
              </section>
            </div>

            {/* GeckoTerminal On-Chain Solana DEX Pools */}
            <section className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B111C]">
              <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-white">
                    Top Solana DEX Pools · GeckoTerminal On-Chain Liquidity
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-slate-400">{data.pools.length} pools indexed</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800/80 bg-[#080D16] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Pool Pair</th>
                      <th className="px-3 py-2.5">DEX</th>
                      <th className="px-3 py-2.5 text-right">Reserve (TVL)</th>
                      <th className="px-3 py-2.5 text-right">24h Volume</th>
                      <th className="px-3 py-2.5 text-right">24h Change</th>
                      <th className="px-4 py-2.5 text-right">24h Buys / Sells</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {data.pools.map((pool) => (
                      <tr key={pool.poolAddress} className="hover:bg-slate-900/50">
                        <td className="px-4 py-2.5 font-sans font-semibold text-white">
                          {pool.name}
                          <div className="font-mono text-[10px] font-normal text-slate-500">
                            {shortAddr(pool.poolAddress, 7)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-sans text-slate-300">{pool.dex}</td>
                        <td className="px-3 py-2.5 text-right text-slate-100">{formatUsd(pool.reserveUsd, true)}</td>
                        <td className="px-3 py-2.5 text-right text-emerald-300">
                          {formatUsd(pool.volume24hUsd, true)}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right ${
                            (pool.priceChange24hPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {formatPct(pool.priceChange24hPct)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[11px]">
                          <span className="text-emerald-400">{pool.txns24hBuys}B</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-rose-400">{pool.txns24hSells}S</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <ProvenanceBar items={data.provenance} />
          </>
        )
      )}
    </div>
  );
}
