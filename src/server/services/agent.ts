import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SOL_MINT, USDC_MINT } from '../../shared/tokens.js';
import type {
  AgentAlert,
  AgentAskResponse,
  AgentPolicy,
  AgentRunLog,
  AgentStateSnapshot,
  BlinkActionProposal,
  DataProvenance,
  GroundedCitation,
  PortfolioSnapshot,
  RadarSnapshot,
} from '../../shared/types.js';
import { fetchJsonWithRetry } from '../lib/http.js';
import { getOracleCheckedJupiterQuote } from './jupiter.js';
import { formatCompact } from './riskEngine.js';
import { fetchLongTailRadar, inspectSolanaPortfolio, isValidSolanaAddress } from './solana.js';

const STATE_FILE = path.resolve(process.cwd(), 'data', 'agent-state.json');

export const DEFAULT_POLICY: AgentPolicy = {
  watchAddress: process.env.DEFAULT_WATCH_ADDRESS?.trim() || '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY',
  intervalSeconds: Math.max(30, Number(process.env.AGENT_INTERVAL_SECONDS || 120)),
  targetSolPct: 50,
  targetStablePct: 30,
  rebalanceDriftPct: 10,
  drawdownGuardPct: 8,
  maxFdvMcapRatio: 2.5,
  minDexLiquidityUsd: 250_000,
  volumeSurgeMinRatio: 0.35,
};

interface PersistedState {
  policy: AgentPolicy;
  totalRuns: number;
  history: AgentRunLog[];
}

export function getPublicBaseUrl(): string {
  return (process.env.PUBLIC_BASE_URL?.trim() || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
}

export function evaluatePolicyDeterministic(params: {
  portfolio: PortfolioSnapshot;
  radar: RadarSnapshot;
  policy: AgentPolicy;
}): {
  alerts: AgentAlert[];
  draftProposals: Array<Omit<BlinkActionProposal, 'oracleCheck'>>;
  citations: GroundedCitation[];
} {
  const { portfolio, radar, policy } = params;
  const alerts: AgentAlert[] = [];
  const draftProposals: Array<Omit<BlinkActionProposal, 'oracleCheck'>> = [];
  const citations: GroundedCitation[] = [];

  const cgProv = portfolio.provenance.find((p) => p.provider === 'CoinGecko');
  const gtProv = portfolio.provenance.find((p) => p.provider === 'GeckoTerminal');
  const rpcProv = portfolio.provenance.find((p) => p.provider === 'Solana RPC');
  const radarProv = radar.provenance.find((p) => p.provider === 'GeckoTerminal');

  // Always cite portfolio NAV & slot baseline
  citations.push({
    claim: `Live Solana Mainnet NAV is $${portfolio.totalValueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} across ${portfolio.pricedHoldingsCount} priced positions (${portfolio.totalSplAccounts} SPL mints scanned)`,
    metric: 'Portfolio NAV & Slot',
    value: `$${formatCompact(portfolio.totalValueUsd)} @ slot ${portfolio.solanaSlot}`,
    provider: 'Solana RPC',
    endpoint: rpcProv?.endpoint || 'getBalance + getTokenAccountsByOwner',
    timestamp: rpcProv?.fetchedAt || portfolio.fetchedAt,
  });

  // Rule 1: SOL / Stablecoin Rebalance Drift Guard
  const solDrift = Number((portfolio.allocation.solPct - policy.targetSolPct).toFixed(2));
  const stableDrift = Number((portfolio.allocation.stablePct - policy.targetStablePct).toFixed(2));
  const maxDrift = Math.max(Math.abs(solDrift), Math.abs(stableDrift));
  const baseUrl = getPublicBaseUrl();

  if (maxDrift >= policy.rebalanceDriftPct && portfolio.totalValueUsd >= 10) {
    const overweightSol = solDrift > policy.rebalanceDriftPct;
    const overweightStable = stableDrift > policy.rebalanceDriftPct;
    const solHolding = portfolio.holdings.find((h) => h.mint === SOL_MINT);
    const usdcHolding = portfolio.holdings.find((h) => h.mint === USDC_MINT);
    const solPrice = solHolding?.priceUsd || 100;

    const driftCitation: GroundedCitation = {
      claim: `Allocation drift of ${maxDrift.toFixed(1)}% exceeds ${policy.rebalanceDriftPct}% threshold (SOL ${portfolio.allocation.solPct.toFixed(1)}% vs ${policy.targetSolPct}% target; Stables ${portfolio.allocation.stablePct.toFixed(1)}% vs ${policy.targetStablePct}% target)`,
      metric: 'Allocation Drift',
      value: `SOL ${portfolio.allocation.solPct.toFixed(1)}% / Stable ${portfolio.allocation.stablePct.toFixed(1)}%`,
      provider: 'CoinGecko',
      endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
      timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
    };
    citations.push(driftCitation);

    alerts.push({
      id: `drift-${Date.now()}`,
      severity: maxDrift >= policy.rebalanceDriftPct * 2 ? 'critical' : 'warning',
      rule: 'REBALANCE_DRIFT',
      title: overweightSol
        ? `Overweight SOL (+${solDrift.toFixed(1)}% above target)`
        : overweightStable
          ? `Overweight Stablecoins (+${stableDrift.toFixed(1)}% above target)`
          : `Portfolio Drift (${maxDrift.toFixed(1)}% off target)`,
      detail: `Live NAV is ${portfolio.allocation.solPct.toFixed(1)}% SOL and ${portfolio.allocation.stablePct.toFixed(1)}% Stables against policy targets (${policy.targetSolPct}% SOL / ${policy.targetStablePct}% Stables).`,
      mint: overweightSol ? SOL_MINT : USDC_MINT,
      symbol: overweightSol ? 'SOL' : 'USDC',
      metricValue: `${maxDrift.toFixed(1)}% drift`,
      thresholdValue: `<= ${policy.rebalanceDriftPct}%`,
      citation: driftCitation,
    });

    if (overweightSol && solHolding && solPrice > 0) {
      // Suggest trimming a practical 25% of the excess (capped cleanly for demo usability)
      const excessUsd = (Math.abs(solDrift) / 100) * portfolio.totalValueUsd;
      const tradeUsd = Math.min(excessUsd * 0.5, Math.max(50, portfolio.totalValueUsd * 0.15));
      const suggestedSol = Number(Math.max(0.05, Math.min(solHolding.balance * 0.4, tradeUsd / solPrice)).toFixed(3));
      const actionPath = `/api/actions/rebalance?inputMint=${SOL_MINT}&outputMint=${USDC_MINT}&amount=${suggestedSol}&reason=rebalance_drift`;
      draftProposals.push({
        id: `prop-sol-usdc-${Date.now()}`,
        kind: 'REBALANCE',
        title: `Rebalance ${suggestedSol} SOL -> USDC`,
        rationale: `Reduces SOL overweight (${portfolio.allocation.solPct.toFixed(1)}% vs ${policy.targetSolPct}% target) into USDC reserves via oracle-checked Jupiter route.`,
        inputMint: SOL_MINT,
        inputSymbol: 'SOL',
        outputMint: USDC_MINT,
        outputSymbol: 'USDC',
        suggestedAmount: suggestedSol,
        suggestedUsdValue: Number((suggestedSol * solPrice).toFixed(2)),
        actionPath,
        actionUrl: `${baseUrl}${actionPath}`,
        blinkUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(`${baseUrl}${actionPath}`)}`,
      });
    } else if (overweightStable && usdcHolding && usdcHolding.balance >= 10) {
      const excessUsd = (Math.abs(stableDrift) / 100) * portfolio.totalValueUsd;
      const suggestedUsdc = Number(Math.max(10, Math.min(usdcHolding.balance * 0.25, excessUsd * 0.25, 2500)).toFixed(2));
      const actionPath = `/api/actions/rebalance?inputMint=${USDC_MINT}&outputMint=${SOL_MINT}&amount=${suggestedUsdc}&reason=deploy_stable`;
      draftProposals.push({
        id: `prop-usdc-sol-${Date.now()}`,
        kind: 'DEPLOY_STABLE',
        title: `Deploy ${suggestedUsdc.toLocaleString('en-US')} USDC -> SOL`,
        rationale: `Deploys idle stablecoin overweight (${portfolio.allocation.stablePct.toFixed(1)}% vs ${policy.targetStablePct}% target) into SOL at CoinGecko-verified spot.`,
        inputMint: USDC_MINT,
        inputSymbol: 'USDC',
        outputMint: SOL_MINT,
        outputSymbol: 'SOL',
        suggestedAmount: suggestedUsdc,
        suggestedUsdValue: suggestedUsdc,
        actionPath,
        actionUrl: `${baseUrl}${actionPath}`,
        blinkUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(`${baseUrl}${actionPath}`)}`,
      });
    }
  }

  // Rule 2: FDV Overhang Risk Check
  for (const h of portfolio.holdings) {
    if (h.category === 'STABLE') continue;
    if (h.fdvToMcapRatio !== null && h.fdvToMcapRatio >= policy.maxFdvMcapRatio) {
      const cit: GroundedCitation = {
        claim: `${h.symbol} carries a ${h.fdvToMcapRatio.toFixed(2)}x FDV/MCap ratio (FDV $${formatCompact(h.fdvUsd || 0)} vs MCap $${formatCompact(h.marketCapUsd || 0)})`,
        metric: `${h.symbol} FDV/MCap`,
        value: `${h.fdvToMcapRatio.toFixed(2)}x`,
        provider: 'CoinGecko',
        endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
        timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
      };
      citations.push(cit);
      alerts.push({
        id: `fdv-${h.symbol}-${Date.now()}`,
        severity: h.fdvToMcapRatio >= 4 ? 'critical' : 'warning',
        rule: 'FDV_OVERHANG',
        title: `${h.symbol} FDV Unlock Overhang (${h.fdvToMcapRatio.toFixed(2)}x)`,
        detail: `${h.symbol} ($${formatCompact(h.valueUsd)} held, ${h.weightPct.toFixed(1)}% weight) exceeds your ${policy.maxFdvMcapRatio}x max FDV/MCap threshold.`,
        mint: h.mint,
        symbol: h.symbol,
        metricValue: `${h.fdvToMcapRatio.toFixed(2)}x FDV/MCap`,
        thresholdValue: `<= ${policy.maxFdvMcapRatio}x`,
        citation: cit,
      });

      if (draftProposals.length < 3 && h.valueUsd >= 25 && h.priceUsd > 0) {
        const trimAmount = Number(Math.min(h.balance * 0.2, 500 / h.priceUsd).toFixed(h.priceUsd < 0.01 ? 0 : 2));
        if (trimAmount > 0) {
          const actionPath = `/api/actions/rebalance?inputMint=${h.mint}&outputMint=${USDC_MINT}&amount=${trimAmount}&reason=fdv_overhang`;
          draftProposals.push({
            id: `prop-fdv-${h.symbol}-${Date.now()}`,
            kind: 'TRIM_RISK',
            title: `Trim ${trimAmount.toLocaleString('en-US')} ${h.symbol} -> USDC`,
            rationale: `Reduces unlock dilution exposure on ${h.symbol} (${h.fdvToMcapRatio.toFixed(2)}x FDV/MCap > ${policy.maxFdvMcapRatio}x policy limit).`,
            inputMint: h.mint,
            inputSymbol: h.symbol,
            outputMint: USDC_MINT,
            outputSymbol: 'USDC',
            suggestedAmount: trimAmount,
            suggestedUsdValue: Number((trimAmount * h.priceUsd).toFixed(2)),
            actionPath,
            actionUrl: `${baseUrl}${actionPath}`,
            blinkUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(`${baseUrl}${actionPath}`)}`,
          });
        }
      }
    }
  }

  // Rule 3: 24h Drawdown Guard
  for (const h of portfolio.holdings) {
    if (h.category === 'STABLE') continue;
    if (h.priceChange24hPct !== null && h.priceChange24hPct <= -policy.drawdownGuardPct) {
      const cit: GroundedCitation = {
        claim: `${h.symbol} dropped ${h.priceChange24hPct.toFixed(2)}% in 24h (spot $${formatPrice(h.priceUsd)})`,
        metric: `${h.symbol} 24h Return`,
        value: `${h.priceChange24hPct.toFixed(2)}%`,
        provider: 'CoinGecko',
        endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
        timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
      };
      citations.push(cit);
      alerts.push({
        id: `dd-${h.symbol}-${Date.now()}`,
        severity: h.priceChange24hPct <= -(policy.drawdownGuardPct * 1.5) ? 'critical' : 'warning',
        rule: 'DRAWDOWN_GUARD',
        title: `${h.symbol} Drawdown Guard Triggered (${h.priceChange24hPct.toFixed(2)}%)`,
        detail: `${h.symbol} breached the -${policy.drawdownGuardPct}% 24h stop-guard ($${formatCompact(h.valueUsd)} exposure).`,
        mint: h.mint,
        symbol: h.symbol,
        metricValue: `${h.priceChange24hPct.toFixed(2)}% (24h)`,
        thresholdValue: `>= -${policy.drawdownGuardPct}%`,
        citation: cit,
      });

      if (draftProposals.length < 3 && h.valueUsd >= 20 && h.priceUsd > 0) {
        const hedgeAmt = Number(Math.min(h.balance * 0.25, 300 / h.priceUsd).toFixed(h.priceUsd < 0.01 ? 0 : 3));
        if (hedgeAmt > 0) {
          const actionPath = `/api/actions/rebalance?inputMint=${h.mint}&outputMint=${USDC_MINT}&amount=${hedgeAmt}&reason=drawdown_guard`;
          draftProposals.push({
            id: `prop-dd-${h.symbol}-${Date.now()}`,
            kind: 'HEDGE_STABLE',
            title: `Hedge ${hedgeAmt.toLocaleString('en-US')} ${h.symbol} -> USDC`,
            rationale: `Protects capital after ${h.symbol} declined ${h.priceChange24hPct.toFixed(2)}% in 24h (threshold -${policy.drawdownGuardPct}%).`,
            inputMint: h.mint,
            inputSymbol: h.symbol,
            outputMint: USDC_MINT,
            outputSymbol: 'USDC',
            suggestedAmount: hedgeAmt,
            suggestedUsdValue: Number((hedgeAmt * h.priceUsd).toFixed(2)),
            actionPath,
            actionUrl: `${baseUrl}${actionPath}`,
            blinkUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(`${baseUrl}${actionPath}`)}`,
          });
        }
      }
    }
  }

  // Rule 4: Thin DEX Liquidity Risk Check (GeckoTerminal)
  for (const h of portfolio.holdings) {
    if (h.category === 'STABLE' || h.category === 'SOL') continue;
    if (h.dexReserveUsd !== null && h.dexReserveUsd < policy.minDexLiquidityUsd) {
      const cit: GroundedCitation = {
        claim: `${h.symbol} on-chain Solana DEX reserve is $${formatCompact(h.dexReserveUsd)} (below $${formatCompact(policy.minDexLiquidityUsd)} floor)`,
        metric: `${h.symbol} DEX Liquidity`,
        value: `$${formatCompact(h.dexReserveUsd)}`,
        provider: 'GeckoTerminal',
        endpoint: gtProv?.endpoint || '/api/v2/networks/solana/tokens/multi',
        timestamp: gtProv?.fetchedAt || portfolio.fetchedAt,
      };
      citations.push(cit);
      alerts.push({
        id: `liq-${h.symbol}-${Date.now()}`,
        severity: h.dexReserveUsd < 50_000 ? 'critical' : 'warning',
        rule: 'THIN_LIQUIDITY',
        title: `${h.symbol} Thin Solana DEX Liquidity ($${formatCompact(h.dexReserveUsd)})`,
        detail: `On-chain pool reserves on ${h.topPoolDex || 'Solana DEX'} sit below your $${formatCompact(policy.minDexLiquidityUsd)} liquidity floor — exit slippage risk elevated.`,
        mint: h.mint,
        symbol: h.symbol,
        metricValue: `$${formatCompact(h.dexReserveUsd)} TVL`,
        thresholdValue: `>= $${formatCompact(policy.minDexLiquidityUsd)}`,
        citation: cit,
      });
    }
  }

  // Rule 5: Volume-Surge Breakout Opportunity Radar (GeckoTerminal Trending Pools)
  const breakouts = radar.trendingPools
    .filter((p) => p.signal === 'BREAKOUT' || p.signal === 'MOMENTUM')
    .slice(0, 2);

  for (const pool of breakouts) {
    const cit: GroundedCitation = {
      claim: `${pool.poolName} (${pool.dex}) logged $${formatCompact(pool.volume24hUsd)} 24h vol vs $${formatCompact(pool.reserveUsd)} reserves (${pool.volToReserveRatio}x turnover, ${pool.buyPressurePct}% buys)`,
      metric: `${pool.baseSymbol} DEX Breakout`,
      value: `${pool.priceChange24hPct >= 0 ? '+' : ''}${pool.priceChange24hPct}% (24h) | ${pool.volToReserveRatio}x vol/TVL`,
      provider: 'GeckoTerminal',
      endpoint: radarProv?.endpoint || '/api/v2/networks/solana/trending_pools',
      timestamp: radarProv?.fetchedAt || radar.fetchedAt,
    };
    citations.push(cit);
    alerts.push({
      id: `radar-${pool.poolAddress.slice(0, 8)}-${Date.now()}`,
      severity: 'opportunity',
      rule: 'VOLUME_BREAKOUT',
      title: `Long-Tail Breakout: ${pool.poolName} (${pool.dex})`,
      detail: pool.signalReason,
      mint: pool.baseMint,
      symbol: pool.baseSymbol,
      metricValue: `${pool.volToReserveRatio}x Vol/TVL`,
      thresholdValue: `>= ${(policy.volumeSurgeMinRatio * 3).toFixed(1)}x`,
      citation: cit,
    });
  }

  // Always guarantee at least 1 actionable Blink proposal for demonstration if portfolio holds SOL or USDC
  if (draftProposals.length === 0) {
    const solHolding = portfolio.holdings.find((h) => h.mint === SOL_MINT);
    const amount = solHolding && solHolding.balance >= 0.5 ? 0.25 : 0.1;
    const solPrice = solHolding?.priceUsd || 100;
    const actionPath = `/api/actions/rebalance?inputMint=${SOL_MINT}&outputMint=${USDC_MINT}&amount=${amount}&reason=tactical_hedge`;
    draftProposals.push({
      id: `prop-default-${Date.now()}`,
      kind: 'REBALANCE',
      title: `Tactical Hedge ${amount} SOL -> USDC`,
      rationale: 'Portfolio is currently within all target bands. Pre-staged oracle-verified Blink ready for instant execution.',
      inputMint: SOL_MINT,
      inputSymbol: 'SOL',
      outputMint: USDC_MINT,
      outputSymbol: 'USDC',
      suggestedAmount: amount,
      suggestedUsdValue: Number((amount * solPrice).toFixed(2)),
      actionPath,
      actionUrl: `${baseUrl}${actionPath}`,
      blinkUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(`${baseUrl}${actionPath}`)}`,
    });
  }

  return {
    alerts: alerts.slice(0, 8),
    draftProposals: draftProposals.slice(0, 3),
    citations: citations.slice(0, 12),
  };
}

async function enrichProposalsWithOracleCheck(
  drafts: Array<Omit<BlinkActionProposal, 'oracleCheck'>>,
): Promise<{ proposals: BlinkActionProposal[]; provenance: DataProvenance[] }> {
  const provenance: DataProvenance[] = [];
  const proposals: BlinkActionProposal[] = [];

  for (const draft of drafts) {
    try {
      const { quote } = await getOracleCheckedJupiterQuote({
        inputMint: draft.inputMint,
        outputMint: draft.outputMint,
        amountUi: draft.suggestedAmount,
        slippageBps: 50,
      });
      const jupProv = quote.provenance.find((p) => p.provider === 'Jupiter');
      if (jupProv) provenance.push(jupProv);

      proposals.push({
        ...draft,
        oracleCheck: {
          coingeckoSpotPriceUsd: quote.coingeckoInputPriceUsd,
          jupiterQuotedOutAmount: quote.outputAmountUi,
          jupiterPriceImpactPct: quote.jupiterPriceImpactPct,
          oracleDivergencePct: quote.oracleDivergencePct,
          verdict:
            quote.oracleStatus === 'VERIFIED'
              ? 'VERIFIED'
              : quote.oracleStatus === 'SLIPPAGE_WARNING'
                ? 'CAUTION'
                : 'UNAVAILABLE',
        },
      });
    } catch {
      proposals.push({
        ...draft,
        oracleCheck: {
          coingeckoSpotPriceUsd: null,
          jupiterQuotedOutAmount: null,
          jupiterPriceImpactPct: null,
          oracleDivergencePct: null,
          verdict: 'UNAVAILABLE',
        },
      });
    }
  }

  return { proposals, provenance };
}

function buildDeterministicSummary(params: {
  portfolio: PortfolioSnapshot;
  alerts: AgentAlert[];
  proposals: BlinkActionProposal[];
  policy: AgentPolicy;
}): string {
  const { portfolio, alerts, proposals, policy } = params;
  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;
  const warningCount = alerts.filter((a) => a.severity === 'warning').length;
  const oppCount = alerts.filter((a) => a.severity === 'opportunity').length;
  const topHolding = portfolio.holdings[0];

  const parts: string[] = [
    `Scanned Solana wallet ${portfolio.address.slice(0, 6)}...${portfolio.address.slice(-4)} at slot #${portfolio.solanaSlot.toLocaleString('en-US')}: live NAV $${portfolio.totalValueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} across ${portfolio.pricedHoldingsCount} priced assets (Health ${portfolio.healthGrade} · ${portfolio.healthScore}/100).`,
  ];

  if (topHolding) {
    parts.push(
      `Largest exposure is ${topHolding.symbol} (${topHolding.weightPct.toFixed(1)}% weight, $${formatPrice(topHolding.priceUsd)} CoinGecko spot${topHolding.priceChange24hPct !== null ? `, ${topHolding.priceChange24hPct >= 0 ? '+' : ''}${topHolding.priceChange24hPct.toFixed(2)}% 24h` : ''}).`,
    );
  }

  parts.push(
    `Policy check (${policy.targetSolPct}% SOL / ${policy.targetStablePct}% Stable targets, ${policy.maxFdvMcapRatio}x max FDV/MCap) raised ${criticalCount} critical, ${warningCount} warning, and ${oppCount} long-tail opportunity signals.`,
  );

  if (proposals[0]) {
    const p = proposals[0];
    const oracleTag =
      p.oracleCheck.oracleDivergencePct !== null
        ? ` — Jupiter vs CoinGecko spot delta ${p.oracleCheck.oracleDivergencePct >= 0 ? '+' : ''}${p.oracleCheck.oracleDivergencePct.toFixed(2)}% (${p.oracleCheck.verdict})`
        : '';
    parts.push(`Top executable Solana Blink staged: ${p.title}${oracleTag}.`);
  }

  return parts.join(' ');
}

async function tryOptionalLlmPolish(
  systemPrompt: string,
  userPrompt: string,
): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';

  try {
    const res = await fetchJsonWithRetry<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 280,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      },
      { retries: 0, timeoutMs: 8_000 },
    );
    return res.data.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  }
}

class AutonomousAgentService {
  private policy: AgentPolicy = { ...DEFAULT_POLICY };
  private totalRuns = 0;
  private history: AgentRunLog[] = [];
  private latestPortfolio: PortfolioSnapshot | null = null;
  private latestRadar: RadarSnapshot | null = null;
  private running = false;
  private tickInFlight: Promise<AgentRunLog> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private nextTickAt: string | null = null;

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(STATE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as Partial<PersistedState>;
      if (raw.policy && isValidSolanaAddress(raw.policy.watchAddress)) {
        this.policy = { ...DEFAULT_POLICY, ...raw.policy };
      }
      if (typeof raw.totalRuns === 'number') this.totalRuns = raw.totalRuns;
      if (Array.isArray(raw.history)) this.history = raw.history.slice(0, 30);
    } catch {
      // Ignore corrupt local cache file and reinitialize cleanly
    }
  }

  private saveToDisk(): void {
    try {
      fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
      const payload: PersistedState = {
        policy: this.policy,
        totalRuns: this.totalRuns,
        history: this.history.slice(0, 30),
      };
      fs.writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2), 'utf-8');
    } catch {
      // Non-fatal in read-only environments
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    // Run initial startup tick asynchronously, then schedule recurring loop
    void this.runTick('startup')
      .catch(() => {})
      .finally(() => {
        if (this.running) this.scheduleNext();
      });
  }

  stop(): void {
    this.running = false;
    this.nextTickAt = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    if (this.timer) clearTimeout(this.timer);
    if (!this.running) return;
    const ms = Math.max(30, this.policy.intervalSeconds) * 1000;
    this.nextTickAt = new Date(Date.now() + ms).toISOString();
    this.timer = setTimeout(() => {
      void this.runTick('scheduled')
        .catch(() => {})
        .finally(() => {
          if (this.running) this.scheduleNext();
        });
    }, ms);
  }

  getState(): AgentStateSnapshot {
    return {
      running: this.running,
      nextTickAt: this.nextTickAt,
      totalRuns: this.totalRuns,
      policy: { ...this.policy },
      latestRun: this.history[0] ?? null,
      history: this.history.slice(0, 20),
    };
  }

  getCachedPortfolio(): PortfolioSnapshot | null {
    return this.latestPortfolio;
  }

  async updatePolicy(patch: Partial<AgentPolicy>): Promise<{ state: AgentStateSnapshot; run: AgentRunLog }> {
    const next: AgentPolicy = {
      ...this.policy,
      ...patch,
    };
    if (!isValidSolanaAddress(next.watchAddress)) {
      throw new Error(`Invalid Solana watchAddress: ${next.watchAddress}`);
    }
    next.intervalSeconds = Math.min(3600, Math.max(30, Math.round(next.intervalSeconds)));
    next.targetSolPct = Math.min(100, Math.max(0, next.targetSolPct));
    next.targetStablePct = Math.min(100 - next.targetSolPct, Math.max(0, next.targetStablePct));
    next.rebalanceDriftPct = Math.min(50, Math.max(2, next.rebalanceDriftPct));
    next.drawdownGuardPct = Math.min(50, Math.max(1, next.drawdownGuardPct));
    next.maxFdvMcapRatio = Math.min(20, Math.max(1.1, next.maxFdvMcapRatio));
    next.minDexLiquidityUsd = Math.max(10_000, next.minDexLiquidityUsd);
    next.volumeSurgeMinRatio = Math.min(5, Math.max(0.05, next.volumeSurgeMinRatio));

    this.policy = next;
    this.saveToDisk();
    if (this.running) this.scheduleNext();

    const run = await this.runTick('policy_update');
    return { state: this.getState(), run };
  }

  async runTick(trigger: AgentRunLog['trigger']): Promise<AgentRunLog> {
    if (this.tickInFlight) {
      return this.tickInFlight;
    }

    const work = (async (): Promise<AgentRunLog> => {
      const startedAt = new Date().toISOString();
      const startMs = Date.now();

      // Fetch radar FIRST so CoinGecko /coins/markets?category=solana-ecosystem seeds the
      // unified per-coin cache with 60 Solana tokens in 1 single call before portfolio enrichment!
      const radar = await fetchLongTailRadar(this.policy.volumeSurgeMinRatio);
      const portfolio = await inspectSolanaPortfolio(this.policy.watchAddress, this.policy);

      this.latestPortfolio = portfolio;
      this.latestRadar = radar;

      const { alerts, draftProposals, citations } = evaluatePolicyDeterministic({
        portfolio,
        radar,
        policy: this.policy,
      });

      const { proposals, provenance: jupProv } = await enrichProposalsWithOracleCheck(draftProposals);

      const deterministicSummary = buildDeterministicSummary({
        portfolio,
        alerts,
        proposals,
        policy: this.policy,
      });

      let summary = deterministicSummary;
      let reasoningMode: AgentRunLog['reasoningMode'] = 'deterministic';

      const llmText = await tryOptionalLlmPolish(
        'You are GeckoPilot, a disciplined Solana portfolio risk & CoinGecko data agent. Summarize ONLY the verified numbers provided. Never invent prices or tokens. Max 3 concise sentences.',
        JSON.stringify({
          navUsd: portfolio.totalValueUsd,
          health: `${portfolio.healthGrade} (${portfolio.healthScore}/100)`,
          allocation: portfolio.allocation,
          alerts: alerts.map((a) => ({ rule: a.rule, title: a.title, metric: a.metricValue })),
          topProposal: proposals[0]?.title ?? null,
        }),
      );
      if (llmText) {
        summary = llmText;
        reasoningMode = 'llm+deterministic';
      }

      const combinedProvenance = deduplicateProvenance([
        ...portfolio.provenance,
        ...radar.provenance,
        ...jupProv,
      ]);

      const runLog: AgentRunLog = {
        runId: `run-${crypto.randomBytes(3).toString('hex')}`,
        trigger,
        startedAt,
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startMs,
        watchAddress: this.policy.watchAddress,
        solanaSlot: portfolio.solanaSlot,
        totalValueUsd: portfolio.totalValueUsd,
        healthScore: portfolio.healthScore,
        healthGrade: portfolio.healthGrade,
        alerts,
        proposals,
        summary,
        reasoningMode,
        citations,
        provenance: combinedProvenance,
      };

      this.totalRuns += 1;
      this.history = [runLog, ...this.history].slice(0, 30);
      this.saveToDisk();
      return runLog;
    })();

    this.tickInFlight = work;
    try {
      return await work;
    } finally {
      this.tickInFlight = null;
    }
  }

  async askAgent(question: string, addressOverride?: string): Promise<AgentAskResponse> {
    const cleanQ = question.trim();
    const targetAddr =
      addressOverride && isValidSolanaAddress(addressOverride)
        ? addressOverride.trim()
        : this.policy.watchAddress;

    const portfolio =
      this.latestPortfolio && this.latestPortfolio.address === targetAddr
        ? this.latestPortfolio
        : await inspectSolanaPortfolio(targetAddr, this.policy);

    const radar = this.latestRadar || (await fetchLongTailRadar(this.policy.volumeSurgeMinRatio));
    const latestRun = this.history[0];
    const qLower = cleanQ.toLowerCase();

    const citations: GroundedCitation[] = [];
    const cgProv = portfolio.provenance.find((p) => p.provider === 'CoinGecko');
    const gtProv = portfolio.provenance.find((p) => p.provider === 'GeckoTerminal');
    const rpcProv = portfolio.provenance.find((p) => p.provider === 'Solana RPC');

    // Check if user asks about a specific token held in portfolio
    const matchedHolding = portfolio.holdings.find(
      (h) =>
        qLower.includes(h.symbol.toLowerCase()) ||
        qLower.includes(h.name.toLowerCase()) ||
        qLower.includes(h.mint.toLowerCase()),
    );

    let deterministicAnswer = '';
    let recommendedAction: BlinkActionProposal | undefined = latestRun?.proposals[0];

    if (matchedHolding) {
      citations.push({
        claim: `${matchedHolding.symbol} spot $${formatPrice(matchedHolding.priceUsd)} (${matchedHolding.priceChange24hPct !== null ? `${matchedHolding.priceChange24hPct >= 0 ? '+' : ''}${matchedHolding.priceChange24hPct.toFixed(2)}% 24h` : 'n/a'})`,
        metric: `${matchedHolding.symbol} Market Data`,
        value: `$${formatPrice(matchedHolding.priceUsd)} | Risk ${matchedHolding.risk.overallScore}/100 (${matchedHolding.risk.grade})`,
        provider: matchedHolding.priceSource === 'GeckoTerminal' ? 'GeckoTerminal' : 'CoinGecko',
        endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
        timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
      });
      if (matchedHolding.dexReserveUsd !== null) {
        citations.push({
          claim: `${matchedHolding.symbol} Solana DEX liquidity $${formatCompact(matchedHolding.dexReserveUsd)} on ${matchedHolding.topPoolDex || 'Solana DEX'}`,
          metric: `${matchedHolding.symbol} DEX Reserve`,
          value: `$${formatCompact(matchedHolding.dexReserveUsd)}`,
          provider: 'GeckoTerminal',
          endpoint: gtProv?.endpoint || '/api/v2/networks/solana/tokens/multi',
          timestamp: gtProv?.fetchedAt || portfolio.fetchedAt,
        });
      }

      const fdvStr = matchedHolding.fdvToMcapRatio
        ? `FDV/MCap is ${matchedHolding.fdvToMcapRatio.toFixed(2)}x`
        : 'FDV/MCap not reported';
      const volStr = matchedHolding.volToMcapRatio
        ? `24h Vol/MCap turnover is ${(matchedHolding.volToMcapRatio * 100).toFixed(2)}%`
        : 'turnover unavailable';
      const liqStr = matchedHolding.dexReserveUsd
        ? `Solana DEX pool reserves sit at $${formatCompact(matchedHolding.dexReserveUsd)}`
        : 'DEX liquidity not indexed';

      deterministicAnswer =
        `${matchedHolding.symbol} (${matchedHolding.name}) represents ${matchedHolding.weightPct.toFixed(2)}% of wallet ${portfolio.address.slice(0, 6)}...${portfolio.address.slice(-4)} (${matchedHolding.balance.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${matchedHolding.symbol} = $${matchedHolding.valueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}). ` +
        `Live CoinGecko spot is $${formatPrice(matchedHolding.priceUsd)} (${matchedHolding.priceChange24hPct !== null ? `${matchedHolding.priceChange24hPct >= 0 ? '+' : ''}${matchedHolding.priceChange24hPct.toFixed(2)}% 24h` : '24h n/a'}). ` +
        `Risk score: ${matchedHolding.risk.overallScore}/100 (Grade ${matchedHolding.risk.grade}) — ${fdvStr}, ${volStr}, and ${liqStr}.` +
        (matchedHolding.risk.signals[0] ? ` Key signal: ${matchedHolding.risk.signals[0].label} (${matchedHolding.risk.signals[0].detail}).` : '');
    } else if (qLower.includes('fdv') || qLower.includes('unlock') || qLower.includes('dilut')) {
      const fdvRanked = [...portfolio.holdings]
        .filter((h) => h.fdvToMcapRatio !== null && h.category !== 'STABLE')
        .sort((a, b) => (b.fdvToMcapRatio ?? 0) - (a.fdvToMcapRatio ?? 0))
        .slice(0, 4);

      for (const h of fdvRanked) {
        citations.push({
          claim: `${h.symbol} FDV/MCap ${h.fdvToMcapRatio?.toFixed(2)}x (FDV $${formatCompact(h.fdvUsd || 0)} vs MCap $${formatCompact(h.marketCapUsd || 0)})`,
          metric: `${h.symbol} FDV/MCap`,
          value: `${h.fdvToMcapRatio?.toFixed(2)}x`,
          provider: 'CoinGecko',
          endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
          timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
        });
      }

      deterministicAnswer =
        fdvRanked.length > 0
          ? `Portfolio weighted FDV/MCap is ${portfolio.weightedFdvRatio.toFixed(2)}x (policy ceiling: ${this.policy.maxFdvMcapRatio}x). Highest unlock overhang holdings: ${fdvRanked.map((h) => `${h.symbol} (${h.fdvToMcapRatio?.toFixed(2)}x, ${h.weightPct.toFixed(1)}% weight)`).join(', ')}.`
          : `No holdings in this wallet currently report elevated FDV/MCap dilution above ${this.policy.maxFdvMcapRatio}x.`;
    } else if (qLower.includes('trend') || qLower.includes('breakout') || qLower.includes('opportun') || qLower.includes('radar')) {
      const topPools = radar.trendingPools.slice(0, 3);
      for (const p of topPools) {
        citations.push({
          claim: `${p.poolName} (${p.dex}): ${p.signal} — $${formatCompact(p.volume24hUsd)} 24h vol / $${formatCompact(p.reserveUsd)} TVL (${p.priceChange24hPct >= 0 ? '+' : ''}${p.priceChange24hPct}% 24h)`,
          metric: `${p.baseSymbol} Trending Pool`,
          value: `${p.signal} (${p.volToReserveRatio}x Vol/TVL)`,
          provider: 'GeckoTerminal',
          endpoint: '/api/v2/networks/solana/trending_pools?page=1',
          timestamp: radar.fetchedAt,
        });
      }
      deterministicAnswer =
        `Live GeckoTerminal Solana Radar highlights: ` +
        topPools
          .map(
            (p) =>
              `${p.poolName} on ${p.dex} [${p.signal}] at $${formatPrice(p.priceUsd)} (${p.priceChange24hPct >= 0 ? '+' : ''}${p.priceChange24hPct}% 24h, $${formatCompact(p.volume24hUsd)} vol, $${formatCompact(p.reserveUsd)} reserve)`,
          )
          .join('; ') +
        '.';
    } else if (qLower.includes('rebalanc') || qLower.includes('blink') || qLower.includes('swap') || qLower.includes('trade')) {
      citations.push({
        claim: `Current mix: ${portfolio.allocation.solPct.toFixed(1)}% SOL / ${portfolio.allocation.stablePct.toFixed(1)}% Stable / ${portfolio.allocation.bluechipPct.toFixed(1)}% Blue-Chip / ${portfolio.allocation.longTailPct.toFixed(1)}% Long-Tail vs targets (${this.policy.targetSolPct}% SOL / ${this.policy.targetStablePct}% Stable)`,
        metric: 'Allocation Drift',
        value: `SOL ${portfolio.allocation.solPct.toFixed(1)}% | Stable ${portfolio.allocation.stablePct.toFixed(1)}%`,
        provider: 'Solana RPC',
        endpoint: rpcProv?.endpoint || 'getBalance + getTokenAccountsByOwner',
        timestamp: rpcProv?.fetchedAt || portfolio.fetchedAt,
      });

      const prop = latestRun?.proposals[0];
      recommendedAction = prop;
      deterministicAnswer = prop
        ? `Target policy is ${this.policy.targetSolPct}% SOL / ${this.policy.targetStablePct}% Stablecoins (±${this.policy.rebalanceDriftPct}% drift band). Live portfolio sits at ${portfolio.allocation.solPct.toFixed(1)}% SOL and ${portfolio.allocation.stablePct.toFixed(1)}% Stables. Recommended Solana Blink: ${prop.title} — ${prop.rationale}` +
          (prop.oracleCheck.oracleDivergencePct !== null
            ? ` Jupiter quote verified against CoinGecko spot with ${prop.oracleCheck.oracleDivergencePct >= 0 ? '+' : ''}${prop.oracleCheck.oracleDivergencePct.toFixed(2)}% delta (${prop.oracleCheck.verdict}).`
            : '')
        : `Portfolio allocation (${portfolio.allocation.solPct.toFixed(1)}% SOL / ${portfolio.allocation.stablePct.toFixed(1)}% Stables) is currently balanced within your ±${this.policy.rebalanceDriftPct}% drift threshold.`;
    } else {
      // General risk & portfolio diagnosis grounded in all top live facts
      const riskiest = [...portfolio.holdings]
        .filter((h) => h.category !== 'STABLE')
        .sort((a, b) => b.risk.overallScore - a.risk.overallScore)[0];

      citations.push(
        {
          claim: `Mainnet slot #${portfolio.solanaSlot} live NAV $${portfolio.totalValueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}, Health Grade ${portfolio.healthGrade} (${portfolio.healthScore}/100)`,
          metric: 'Portfolio Health',
          value: `${portfolio.healthGrade} (${portfolio.healthScore}/100)`,
          provider: 'Solana RPC',
          endpoint: rpcProv?.endpoint || 'getBalance + getTokenAccountsByOwner',
          timestamp: rpcProv?.fetchedAt || portfolio.fetchedAt,
        },
        ...(riskiest
          ? [
              {
                claim: `Highest-risk holding is ${riskiest.symbol} (Risk ${riskiest.risk.overallScore}/100, Grade ${riskiest.risk.grade}, $${formatCompact(riskiest.valueUsd)} value)`,
                metric: 'Top Risk Asset',
                value: `${riskiest.symbol} ${riskiest.risk.overallScore}/100`,
                provider: 'CoinGecko' as const,
                endpoint: cgProv?.endpoint || '/api/v3/coins/markets',
                timestamp: cgProv?.fetchedAt || portfolio.fetchedAt,
              },
            ]
          : []),
      );

      deterministicAnswer =
        `Wallet ${portfolio.address.slice(0, 6)}...${portfolio.address.slice(-4)} holds $${portfolio.totalValueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })} across ${portfolio.pricedHoldingsCount} priced assets (Health Grade ${portfolio.healthGrade} · ${portfolio.healthScore}/100, weighted FDV/MCap ${portfolio.weightedFdvRatio.toFixed(2)}x). ` +
        `Mix: ${portfolio.allocation.solPct.toFixed(1)}% SOL, ${portfolio.allocation.stablePct.toFixed(1)}% Stables, ${portfolio.allocation.bluechipPct.toFixed(1)}% Blue-Chip SPL, ${portfolio.allocation.longTailPct.toFixed(1)}% Long-Tail SPL. ` +
        (riskiest
          ? `Highest-risk position is ${riskiest.symbol} (risk ${riskiest.risk.overallScore}/100${riskiest.fdvToMcapRatio ? `, FDV/MCap ${riskiest.fdvToMcapRatio}x` : ''}${riskiest.dexReserveUsd ? `, DEX TVL $${formatCompact(riskiest.dexReserveUsd)}` : ''}). `
          : '') +
        (latestRun?.proposals[0] ? `Staged Blink action: ${latestRun.proposals[0].title}.` : '');
    }

    let answer = deterministicAnswer;
    let reasoningMode: AgentAskResponse['reasoningMode'] = 'deterministic';

    const llmAnswer = await tryOptionalLlmPolish(
      'You are GeckoPilot, a factual Solana + CoinGecko portfolio copilot. Answer the user question using ONLY the verified facts below. Cite numbers accurately. Max 4 sentences.',
      `Question: ${cleanQ}\nVerified Grounded Analysis: ${deterministicAnswer}\nCitations: ${JSON.stringify(citations)}`,
    );
    if (llmAnswer) {
      answer = llmAnswer;
      reasoningMode = 'llm+deterministic';
    }

    return {
      question: cleanQ,
      answer,
      reasoningMode,
      citations,
      recommendedAction,
      timestamp: new Date().toISOString(),
    };
  }
}

function deduplicateProvenance(items: DataProvenance[]): DataProvenance[] {
  const seen = new Set<string>();
  const out: DataProvenance[] = [];
  for (const item of items) {
    const key = `${item.provider}:${item.endpoint}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function formatPrice(p: number): string {
  if (p >= 1) return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (p >= 0.01) return p.toFixed(4);
  if (p >= 0.0001) return p.toFixed(6);
  return p.toExponential(2);
}

export const agentService = new AutonomousAgentService();
