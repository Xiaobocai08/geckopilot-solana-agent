import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Flame,
  Radar,
  RefreshCw,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { RadarSnapshot } from '@shared/types';
import { KNOWN_SOLANA_TOKENS, SOL_MINT, USDC_MINT } from '@shared/tokens';
import { api, type ActionGetPayload, type ActionPostPayload, type BlinkPreviewResponse } from '../lib/api';
import { formatPct, formatTokenPrice, formatUsd, shortAddr } from '../lib/format';
import { ProvenanceBar } from './ProvenanceBar';
import { Sparkline } from './Sparkline';

interface RadarBlinksViewProps {
  initialBlink?: { inputMint: string; outputMint: string; amount: number } | null;
  connectedWallet: string | null;
  defaultTestAccount: string;
  onInspectToken: (mint: string) => void;
  onSignBase64Tx: (base64Tx: string, message: string) => Promise<void>;
}

const SWAP_OPTIONS = KNOWN_SOLANA_TOKENS.filter((t) =>
  ['SOL', 'USDC', 'USDT', 'JUP', 'BONK', 'WIF', 'PYTH', 'JTO', 'RAY', 'RENDER'].includes(t.symbol),
);

export function RadarBlinksView({
  initialBlink,
  connectedWallet,
  defaultTestAccount,
  onInspectToken,
  onSignBase64Tx,
}: RadarBlinksViewProps) {
  const [inputMint, setInputMint] = useState(initialBlink?.inputMint || SOL_MINT);
  const [outputMint, setOutputMint] = useState(initialBlink?.outputMint || USDC_MINT);
  const [amount, setAmount] = useState(initialBlink?.amount || 0.25);

  const [preview, setPreview] = useState<BlinkPreviewResponse | null>(null);
  const [actionMeta, setActionMeta] = useState<ActionGetPayload | null>(null);
  const [actionsJson, setActionsJson] = useState<unknown>(null);
  const [jsonTab, setJsonTab] = useState<'action' | 'rules'>('action');
  const [loadingBlink, setLoadingBlink] = useState(false);

  const [txResult, setTxResult] = useState<ActionPostPayload | null>(null);
  const [txBusy, setTxBusy] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [radar, setRadar] = useState<RadarSnapshot | null>(null);
  const [loadingRadar, setLoadingRadar] = useState(false);

  useEffect(() => {
    if (initialBlink) {
      setInputMint(initialBlink.inputMint);
      setOutputMint(initialBlink.outputMint);
      setAmount(initialBlink.amount);
    }
  }, [initialBlink]);

  const loadBlinkPreview = async () => {
    setLoadingBlink(true);
    setTxError(null);
    try {
      const [pv, rules] = await Promise.all([
        api.getBlinkPreview({ inputMint, outputMint, amount }),
        api.getActionsJson(),
      ]);
      setPreview(pv);
      setActionsJson(rules);
      const meta = await api.getActionMetadata(pv.actionPath);
      setActionMeta(meta);
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Failed to load Blink preview');
    } finally {
      setLoadingBlink(false);
    }
  };

  useEffect(() => {
    void loadBlinkPreview();
  }, [inputMint, outputMint, amount]);

  useEffect(() => {
    let active = true;
    setLoadingRadar(true);
    api
      .getRadar()
      .then((res) => {
        if (active) setRadar(res);
      })
      .finally(() => {
        if (active) setLoadingRadar(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBuildTx = async (shouldSign: boolean) => {
    if (!preview) return;
    setTxBusy(true);
    setTxError(null);
    try {
      const signer = connectedWallet || defaultTestAccount;
      const built = await api.postActionTransaction(preview.actionPath, signer);
      setTxResult(built);
      if (shouldSign && connectedWallet) {
        await onSignBase64Tx(built.transaction, built.message);
      }
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Failed to build Blink transaction');
    } finally {
      setTxBusy(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  return (
    <div className="space-y-5">
      {/* TOP: Solana Actions / Blinks v2.2 Interactive Studio */}
      <section className="rounded-2xl border border-emerald-500/25 bg-[#0B111C] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-400">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Solana Actions / Blinks v2.2 Studio · CoinGecko Oracle-Verified Execution
              </h2>
              <p className="text-xs text-slate-400">
                Live spec-compliant <code className="text-emerald-300">/actions.json</code> &{' '}
                <code className="text-emerald-300">/api/actions/rebalance</code> returning real Jupiter VersionedTransactions
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-300">
            X-Action-Version: 2.2 · Mainnet-Beta
          </span>
        </div>

        {/* Pair Builder Controls */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Input SPL Asset
            </label>
            <select
              value={inputMint}
              onChange={(e) => setInputMint(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
            >
              {SWAP_OPTIONS.map((t) => (
                <option key={t.mint} value={t.mint}>
                  {t.symbol} — {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Output SPL Asset
            </label>
            <select
              value={outputMint}
              onChange={(e) => setOutputMint(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
            >
              {SWAP_OPTIONS.map((t) => (
                <option key={t.mint} value={t.mint}>
                  {t.symbol} — {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Swap Amount
            </label>
            <input
              type="number"
              step="any"
              min={0.001}
              value={amount}
              onChange={(e) => setAmount(Math.max(0.001, Number(e.target.value) || 0.1))}
              className="mt-1 w-full rounded-lg border border-slate-800 bg-[#06090F] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/60 focus:outline-none"
            />
          </div>
          <div className="flex items-end">
            <button
              onClick={() => void loadBlinkPreview()}
              disabled={loadingBlink}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingBlink ? 'animate-spin text-emerald-400' : ''}`} />
              Refresh Quote
            </button>
          </div>
        </div>

        {/* Blink Card Preview + Raw Spec Inspector */}
        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Rendered Blink Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#080D16] p-4 lg:col-span-6">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>Live Blink Unfurl Card</span>
              {preview && (
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    preview.quote.oracleStatus === 'VERIFIED'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  CoinGecko Oracle: {preview.quote.oracleStatus}
                </span>
              )}
            </div>

            <div className="mt-3 flex items-start gap-3">
              <img
                src="/geckopilot-icon.svg"
                alt="GeckoPilot Blink"
                className="h-14 w-14 shrink-0 rounded-xl border border-emerald-500/30 bg-[#06090F]"
              />
              <div>
                <h3 className="text-sm font-bold text-white">
                  {actionMeta?.title || 'GeckoPilot Rebalance Blink'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {actionMeta?.description || 'Fetching live Jupiter route + CoinGecko spot oracle check…'}
                </p>
              </div>
            </div>

            {preview && (
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-[#06090F] p-3 font-mono text-[11px]">
                <div>
                  <div className="text-[10px] text-slate-500">Jupiter Out</div>
                  <div className="font-bold text-emerald-300">
                    {preview.quote.outputAmountUi.toLocaleString('en-US', { maximumFractionDigits: 4 })}{' '}
                    {preview.quote.outputSymbol}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">CoinGecko Spot</div>
                  <div className="font-bold text-slate-100">
                    {formatTokenPrice(preview.quote.coingeckoInputPriceUsd)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Oracle Delta</div>
                  <div
                    className={`font-bold ${
                      Math.abs(preview.quote.oracleDivergencePct ?? 0) <= 2.5
                        ? 'text-lime-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {preview.quote.oracleDivergencePct !== null
                      ? `${preview.quote.oracleDivergencePct >= 0 ? '+' : ''}${preview.quote.oracleDivergencePct.toFixed(2)}%`
                      : '—'}
                  </div>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => void handleBuildTx(false)}
                disabled={txBusy || !preview}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-lime-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {txBusy ? 'Building Mainnet TX…' : 'Test POST /api/actions/rebalance'}
              </button>
              {connectedWallet && (
                <button
                  onClick={() => void handleBuildTx(true)}
                  disabled={txBusy || !preview}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Sign with Wallet
                </button>
              )}
            </div>

            {preview && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  onClick={() => copyText('uri', preview.solanaActionUri)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-slate-300 hover:text-white"
                >
                  {copiedKey === 'uri' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  Copy solana-action: URI
                </button>
                <a
                  href={preview.dialToUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-emerald-300 hover:border-emerald-500/40"
                >
                  Open in dial.to <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}

            {txError && <div className="mt-3 text-xs text-rose-400">{txError}</div>}

            {txResult && (
              <div className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 font-mono text-[11px]">
                <div className="flex items-center gap-1.5 font-sans text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Serialized Solana Mainnet Transaction Built ({txResult.geckopilot?.mode})</span>
                </div>
                <p className="mt-1 font-sans text-[11px] text-slate-300">{txResult.message}</p>
                <div className="mt-2 truncate rounded bg-black/50 px-2 py-1 text-[10px] text-slate-400">
                  base64 ({txResult.transaction.length} chars): {txResult.transaction.slice(0, 72)}…
                </div>
              </div>
            )}
          </div>

          {/* Spec JSON Payload Inspector */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#06090F] p-4 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Code2 className="h-4 w-4 text-lime-400" />
                <span>Live Solana Actions Spec Response</span>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => setJsonTab('action')}
                  className={`rounded-md px-2 py-1 font-mono text-[10px] ${
                    jsonTab === 'action' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  GET /api/actions/rebalance
                </button>
                <button
                  onClick={() => setJsonTab('rules')}
                  className={`rounded-md px-2 py-1 font-mono text-[10px] ${
                    jsonTab === 'rules' ? 'bg-emerald-500/20 text-emerald-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  GET /actions.json
                </button>
              </div>
            </div>
            <pre className="mt-3 max-h-72 flex-1 overflow-auto rounded-xl border border-slate-800/80 bg-[#080D16] p-3 font-mono text-[11px] leading-relaxed text-emerald-200/90">
              {JSON.stringify(jsonTab === 'action' ? actionMeta : actionsJson, null, 2)}
            </pre>
          </div>
        </div>
      </section>

      {/* BOTTOM: GeckoTerminal Trending Long-Tail Radar + CoinGecko Ecosystem Leaders */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B111C] xl:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">
                GeckoTerminal Solana Long-Tail Trending Radar
              </h3>
            </div>
            <span className="font-mono text-[10px] text-emerald-300">
              {loadingRadar ? 'Scanning…' : `${radar?.trendingPools.length ?? 0} live pools`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800/80 bg-[#080D16] text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Pool / DEX</th>
                  <th className="px-3 py-2.5 text-right">Price / 24h</th>
                  <th className="px-3 py-2.5 text-right">24h Vol / TVL</th>
                  <th className="px-3 py-2.5 text-center">Signal</th>
                  <th className="px-4 py-2.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(radar?.trendingPools || []).slice(0, 10).map((pool) => {
                  const sigClass =
                    pool.signal === 'BREAKOUT'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : pool.signal === 'THIN_LIQUIDITY'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                        : pool.signal === 'OVERHEATED'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/35';
                  return (
                    <tr key={pool.poolAddress} className="hover:bg-slate-900/50">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-white">{pool.poolName}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {pool.dex} · {pool.buyPressurePct}% buys
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <div className="text-slate-100">{formatTokenPrice(pool.priceUsd)}</div>
                        <div className={pool.priceChange24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {formatPct(pool.priceChange24hPct)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <div className="text-slate-100">{formatUsd(pool.volume24hUsd, true)}</div>
                        <div className="text-[10px] text-slate-400">
                          TVL {formatUsd(pool.reserveUsd, true)} ({pool.volToReserveRatio}x)
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          title={pool.signalReason}
                          className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${sigClass}`}
                        >
                          {pool.signal.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => onInspectToken(pool.baseMint)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:border-emerald-500/50 hover:text-emerald-300"
                        >
                          {shortAddr(pool.baseMint, 3)}
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-800/80 bg-[#0B111C] xl:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-lime-400" />
              <h3 className="text-sm font-semibold text-white">CoinGecko Solana Ecosystem Leaders</h3>
            </div>
            <span className="font-mono text-[10px] text-lime-300">/coins/markets</span>
          </div>
          <div className="divide-y divide-slate-800/60">
            {(radar?.solanaLeaders || []).slice(0, 9).map((coin) => (
              <div
                key={coin.id}
                className="flex items-center justify-between gap-2 px-4 py-2.5 transition hover:bg-slate-900/50"
              >
                <div className="flex items-center gap-2.5">
                  {coin.imageUrl && (
                    <img src={coin.imageUrl} alt={coin.symbol} className="h-6 w-6 rounded-full" />
                  )}
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <span>{coin.symbol}</span>
                      {coin.fdvToMcapRatio && coin.fdvToMcapRatio >= 2 && (
                        <span className="rounded bg-amber-500/15 px-1 font-mono text-[9px] text-amber-300">
                          FDV {coin.fdvToMcapRatio}x
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400">MCap {formatUsd(coin.marketCapUsd, true)}</div>
                  </div>
                </div>
                <Sparkline data={coin.sparkline7d} width={64} height={22} positive={(coin.priceChange7dPct ?? 0) >= 0} />
                <div className="text-right font-mono text-xs">
                  <div className="text-white">{formatTokenPrice(coin.priceUsd)}</div>
                  <div className={(coin.priceChange24hPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatPct(coin.priceChange24hPct)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {radar && <ProvenanceBar items={radar.provenance} />}
    </div>
  );
}
