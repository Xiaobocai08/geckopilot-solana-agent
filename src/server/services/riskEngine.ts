import type {
  AgentPolicy,
  PortfolioHolding,
  RadarPoolSignal,
  TokenRiskBreakdown,
} from '../../shared/types.js';
import type { TrendingPoolRaw } from './coingecko.js';

export function computeRsi14(closes: number[]): number | null {
  if (closes.length < 15) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - 14; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / 14;
  const avgLoss = losses / 14;
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function computeRealizedVolatilityPct(closes: number[]): number | null {
  if (closes.length < 6) return null;
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) {
      returns.push(Math.log(closes[i] / closes[i - 1]));
    }
  }
  if (returns.length < 4) return null;
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length;
  const hourlyStd = Math.sqrt(variance);
  // Scale hourly std to 24h realized volatility percentage
  return Number((hourlyStd * Math.sqrt(24) * 100).toFixed(2));
}

export interface TokenRiskInput {
  symbol: string;
  category: 'SOL' | 'STABLE' | 'BLUECHIP' | 'LONG_TAIL';
  priceChange24hPct: number | null;
  priceChange7dPct: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  dexReserveUsd: number | null;
  weightPct?: number;
  rsi14?: number | null;
}

export function scoreTokenRisk(input: TokenRiskInput): TokenRiskBreakdown {
  if (input.category === 'STABLE') {
    const depeg = Math.abs(input.priceChange24hPct ?? 0);
    const stableRisk = depeg > 1 ? 75 : depeg > 0.35 ? 35 : 8;
    return {
      overallScore: stableRisk,
      grade: scoreToGrade(100 - stableRisk),
      liquidityRisk: 5,
      fdvOverhangRisk: 0,
      momentumVolatilityRisk: stableRisk,
      concentrationFlags: depeg > 0.5 ? ['Stablecoin peg variance detected'] : [],
      signals:
        depeg > 0.5
          ? [{ type: 'warning', label: 'Peg Drift', detail: `24h variance of ${depeg.toFixed(2)}%` }]
          : [{ type: 'info', label: 'Capital Anchor', detail: 'Liquid USD reserve for autonomous rebalancing' }],
    };
  }

  const signals: TokenRiskBreakdown['signals'] = [];
  const concentrationFlags: string[] = [];

  // 1. Liquidity Depth Risk (0-100)
  const volToMcap =
    input.volume24hUsd && input.marketCapUsd && input.marketCapUsd > 0
      ? input.volume24hUsd / input.marketCapUsd
      : null;

  let liquidityRisk = 30;
  if (input.dexReserveUsd !== null) {
    if (input.dexReserveUsd < 50_000) {
      liquidityRisk = 92;
      signals.push({
        type: 'danger',
        label: 'Micro DEX Liquidity',
        detail: `DEX reserves only $${formatCompact(input.dexReserveUsd)} — high exit slippage`,
      });
    } else if (input.dexReserveUsd < 250_000) {
      liquidityRisk = 68;
      signals.push({
        type: 'warning',
        label: 'Thin DEX Depth',
        detail: `DEX reserves $${formatCompact(input.dexReserveUsd)} (< $250K threshold)`,
      });
    } else if (input.dexReserveUsd < 1_000_000) {
      liquidityRisk = 40;
    } else if (input.dexReserveUsd < 5_000_000) {
      liquidityRisk = 22;
    } else {
      liquidityRisk = 10;
    }
  } else if (input.volume24hUsd !== null) {
    liquidityRisk = input.volume24hUsd < 100_000 ? 80 : input.volume24hUsd < 1_000_000 ? 52 : 22;
  }

  if (volToMcap !== null && volToMcap < 0.015) {
    liquidityRisk = Math.min(100, liquidityRisk + 18);
    signals.push({
      type: 'warning',
      label: 'Low Turnover',
      detail: `24h Vol/MCap ratio ${(volToMcap * 100).toFixed(2)}% signals stagnant orderbooks`,
    });
  } else if (volToMcap !== null && volToMcap >= 0.35 && (input.priceChange24hPct ?? 0) > 4) {
    signals.push({
      type: 'opportunity',
      label: 'Volume Breakout',
      detail: `24h Vol/MCap ${(volToMcap * 100).toFixed(1)}% with +${(input.priceChange24hPct ?? 0).toFixed(1)}% move`,
    });
  }

  // 2. FDV Overhang / Unlock Dilution Risk (0-100)
  const fdvRatio =
    input.fdvUsd && input.marketCapUsd && input.marketCapUsd > 0
      ? input.fdvUsd / input.marketCapUsd
      : null;

  let fdvOverhangRisk = 20;
  if (fdvRatio !== null) {
    if (fdvRatio >= 4.0) {
      fdvOverhangRisk = 92;
      signals.push({
        type: 'danger',
        label: 'Severe FDV Overhang',
        detail: `FDV/MCap is ${fdvRatio.toFixed(2)}x — heavy future unlock dilution`,
      });
    } else if (fdvRatio >= 2.2) {
      fdvOverhangRisk = 66;
      signals.push({
        type: 'warning',
        label: 'Elevated FDV Ratio',
        detail: `FDV/MCap is ${fdvRatio.toFixed(2)}x (circulating supply < 45%)`,
      });
    } else if (fdvRatio >= 1.45) {
      fdvOverhangRisk = 36;
    } else {
      fdvOverhangRisk = 12;
      signals.push({
        type: 'info',
        label: 'Low Unlock Float',
        detail: `FDV/MCap is ${fdvRatio.toFixed(2)}x — most supply already circulating`,
      });
    }
  } else if (input.category === 'LONG_TAIL') {
    fdvOverhangRisk = 55;
  }

  // 3. Momentum & Drawdown Volatility Risk (0-100)
  const ch24 = input.priceChange24hPct ?? 0;
  const ch7d = input.priceChange7dPct ?? 0;
  let momentumVolatilityRisk = 24;

  if (ch24 <= -12) {
    momentumVolatilityRisk = 88;
    signals.push({
      type: 'danger',
      label: 'Sharp 24h Drawdown',
      detail: `${ch24.toFixed(2)}% in 24h — drawdown guard triggered`,
    });
  } else if (ch24 <= -6) {
    momentumVolatilityRisk = 62;
    signals.push({
      type: 'warning',
      label: 'Negative 24h Momentum',
      detail: `${ch24.toFixed(2)}% in 24h`,
    });
  } else if (ch24 >= 25) {
    momentumVolatilityRisk = 64;
    signals.push({
      type: 'warning',
      label: 'Parabolic Extension',
      detail: `+${ch24.toFixed(1)}% in 24h — mean-reversion risk elevated`,
    });
  } else if (Math.abs(ch7d) > 25) {
    momentumVolatilityRisk = 54;
  }

  if (input.rsi14 !== null && input.rsi14 !== undefined) {
    if (input.rsi14 >= 75) {
      momentumVolatilityRisk = Math.min(100, momentumVolatilityRisk + 14);
      signals.push({ type: 'warning', label: `RSI Overbought (${input.rsi14})`, detail: '48h hourly RSI > 75' });
    } else if (input.rsi14 <= 28) {
      signals.push({ type: 'opportunity', label: `RSI Oversold (${input.rsi14})`, detail: '48h hourly RSI < 28' });
    }
  }

  if ((input.weightPct ?? 0) > 65) {
    concentrationFlags.push(`Single-asset concentration (${input.weightPct?.toFixed(1)}% of portfolio)`);
  }

  const overallScore = Math.round(
    liquidityRisk * 0.4 + fdvOverhangRisk * 0.35 + momentumVolatilityRisk * 0.25,
  );

  return {
    overallScore,
    grade: scoreToGrade(100 - overallScore),
    liquidityRisk,
    fdvOverhangRisk,
    momentumVolatilityRisk,
    concentrationFlags,
    signals: signals.slice(0, 4),
  };
}

export function computePortfolioHealth(
  holdings: PortfolioHolding[],
  allocation: { solPct: number; stablePct: number; bluechipPct: number; longTailPct: number },
  policy?: Pick<AgentPolicy, 'targetSolPct' | 'targetStablePct' | 'rebalanceDriftPct'>,
): { healthScore: number; healthGrade: 'A' | 'B' | 'C' | 'D' | 'F'; weightedFdvRatio: number } {
  if (holdings.length === 0) {
    return { healthScore: 50, healthGrade: 'C', weightedFdvRatio: 1 };
  }

  const weightedRisk = holdings.reduce((acc, h) => acc + (h.risk.overallScore * h.weightPct) / 100, 0);
  const fdvWeightSum = holdings.reduce(
    (acc, h) => acc + (h.fdvToMcapRatio && h.weightPct > 0 ? h.weightPct : 0),
    0,
  );
  const weightedFdvRatio =
    fdvWeightSum > 0
      ? Number(
          (
            holdings.reduce(
              (acc, h) => acc + ((h.fdvToMcapRatio ?? 1) * (h.fdvToMcapRatio ? h.weightPct : 0)),
              0,
            ) / fdvWeightSum
          ).toFixed(2),
        )
      : 1;

  // Drift penalty against target allocation
  let driftPenalty = 0;
  if (policy) {
    const solDrift = Math.abs(allocation.solPct - policy.targetSolPct);
    const stableDrift = Math.abs(allocation.stablePct - policy.targetStablePct);
    const maxDrift = Math.max(solDrift, stableDrift);
    if (maxDrift > policy.rebalanceDriftPct) {
      driftPenalty = Math.min(25, Math.round((maxDrift - policy.rebalanceDriftPct) * 0.6));
    }
  }

  // Concentration penalty if any single non-stable asset > 75%
  const maxNonStableWeight = holdings
    .filter((h) => h.category !== 'STABLE')
    .reduce((max, h) => Math.max(max, h.weightPct), 0);
  const concentrationPenalty = maxNonStableWeight > 75 ? Math.round((maxNonStableWeight - 75) * 0.6) : 0;

  const healthScore = Math.max(12, Math.min(98, Math.round(100 - weightedRisk * 0.72 - driftPenalty - concentrationPenalty)));
  return {
    healthScore,
    healthGrade: scoreToGrade(healthScore),
    weightedFdvRatio,
  };
}

export function classifyRadarPool(pool: TrendingPoolRaw, volumeSurgeMinRatio = 0.35): RadarPoolSignal {
  const volToReserve = pool.reserveUsd > 0 ? pool.volume24hUsd / pool.reserveUsd : 0;
  const totalTx = pool.buys24h + pool.sells24h;
  const buyPressurePct = totalTx > 0 ? Number(((pool.buys24h / totalTx) * 100).toFixed(1)) : 50;

  let signal: RadarPoolSignal['signal'] = 'WATCH';
  let signalReason = 'Active Solana DEX flow under autonomous monitoring';

  if (pool.reserveUsd < 100_000) {
    signal = 'THIN_LIQUIDITY';
    signalReason = `Pool reserve $${formatCompact(pool.reserveUsd)} (< $100K) — elevated rug/slippage risk`;
  } else if (pool.priceChange24hPct > 65 && buyPressurePct < 52) {
    signal = 'OVERHEATED';
    signalReason = `+${pool.priceChange24hPct.toFixed(1)}% 24h extension with cooling buy flow (${buyPressurePct}% buys)`;
  } else if (
    volToReserve >= Math.max(1.2, volumeSurgeMinRatio * 3) &&
    pool.priceChange24hPct >= 5 &&
    buyPressurePct >= 52 &&
    pool.reserveUsd >= 150_000
  ) {
    signal = 'BREAKOUT';
    signalReason = `High turnover (${volToReserve.toFixed(1)}x reserve), +${pool.priceChange24hPct.toFixed(1)}% 24h & ${buyPressurePct}% buy pressure`;
  } else if (pool.priceChange1hPct >= 3 && pool.reserveUsd >= 150_000) {
    signal = 'MOMENTUM';
    signalReason = `+${pool.priceChange1hPct.toFixed(1)}% 1h acceleration on $${formatCompact(pool.reserveUsd)} liquidity`;
  }

  return {
    poolAddress: pool.poolAddress,
    poolName: pool.poolName,
    dex: pool.dex,
    baseMint: pool.baseMint,
    baseSymbol: pool.baseSymbol,
    priceUsd: pool.priceUsd,
    priceChange1hPct: Number(pool.priceChange1hPct.toFixed(2)),
    priceChange24hPct: Number(pool.priceChange24hPct.toFixed(2)),
    volume24hUsd: pool.volume24hUsd,
    reserveUsd: pool.reserveUsd,
    fdvUsd: pool.fdvUsd,
    volToReserveRatio: Number(volToReserve.toFixed(2)),
    buys24h: pool.buys24h,
    sells24h: pool.sells24h,
    buyPressurePct,
    signal,
    signalReason,
  };
}

export function scoreToGrade(healthScore: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (healthScore >= 82) return 'A';
  if (healthScore >= 68) return 'B';
  if (healthScore >= 52) return 'C';
  if (healthScore >= 36) return 'D';
  return 'F';
}

export function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(0);
}
