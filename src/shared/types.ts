export interface DataProvenance {
  provider: 'CoinGecko' | 'GeckoTerminal' | 'Solana RPC' | 'Jupiter';
  endpoint: string;
  fetchedAt: string;
  cacheHit: boolean;
  ageSeconds: number;
  latencyMs: number;
  tier?: 'public' | 'demo' | 'pro';
}

export interface PresetWallet {
  address: string;
  label: string;
  tag: string;
  description: string;
}

export interface TokenRiskBreakdown {
  overallScore: number; // 0 (safest) to 100 (highest risk)
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  liquidityRisk: number; // 0-100
  fdvOverhangRisk: number; // 0-100
  momentumVolatilityRisk: number; // 0-100
  concentrationFlags: string[];
  signals: Array<{
    type: 'warning' | 'danger' | 'opportunity' | 'info';
    label: string;
    detail: string;
  }>;
}

export interface PortfolioHolding {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  coingeckoId: string | null;
  category: 'SOL' | 'STABLE' | 'BLUECHIP' | 'LONG_TAIL';
  decimals: number;
  balance: number;
  priceUsd: number;
  valueUsd: number;
  weightPct: number;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  priceChange7dPct: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  fdvToMcapRatio: number | null;
  volume24hUsd: number | null;
  volToMcapRatio: number | null;
  dexReserveUsd: number | null;
  athChangePct: number | null;
  sparkline7d: number[];
  topPoolAddress: string | null;
  topPoolDex: string | null;
  risk: TokenRiskBreakdown;
  priceSource: 'CoinGecko' | 'GeckoTerminal' | 'Fallback';
}

export interface PortfolioSnapshot {
  address: string;
  fetchedAt: string;
  solanaSlot: number;
  rpcEndpoint: string;
  totalValueUsd: number;
  solBalance: number;
  totalSplAccounts: number;
  pricedHoldingsCount: number;
  unpricedLongTailCount: number;
  allocation: {
    solPct: number;
    stablePct: number;
    bluechipPct: number;
    longTailPct: number;
  };
  healthScore: number; // 0-100 (100 = healthiest)
  healthGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  weightedFdvRatio: number;
  holdings: PortfolioHolding[];
  provenance: DataProvenance[];
}

export interface DexPoolInfo {
  poolAddress: string;
  name: string;
  dex: string;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number | null;
  txns24hBuys: number;
  txns24hSells: number;
  poolCreatedAt: string | null;
  baseTokenAddress: string;
  baseTokenSymbol: string;
}

export interface OhlcvCandle {
  timestamp: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TokenDeepInspection {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  coingeckoId: string | null;
  description: string | null;
  categories: string[];
  homepageUrl: string | null;
  priceUsd: number;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  priceChange7dPct: number | null;
  priceChange30dPct: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  fdvToMcapRatio: number | null;
  volume24hUsd: number | null;
  volToMcapRatio: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  circulatingPct: number | null;
  high24h: number | null;
  low24h: number | null;
  athUsd: number | null;
  athChangePct: number | null;
  sentimentUpPct: number | null;
  dexReserveUsd: number | null;
  rsi14: number | null;
  volatility24hPct: number | null;
  risk: TokenRiskBreakdown;
  pools: DexPoolInfo[];
  ohlcv: OhlcvCandle[];
  provenance: DataProvenance[];
}

export interface RadarPoolSignal {
  poolAddress: string;
  poolName: string;
  dex: string;
  baseMint: string;
  baseSymbol: string;
  priceUsd: number;
  priceChange1hPct: number;
  priceChange24hPct: number;
  volume24hUsd: number;
  reserveUsd: number;
  fdvUsd: number | null;
  volToReserveRatio: number;
  buys24h: number;
  sells24h: number;
  buyPressurePct: number;
  signal: 'BREAKOUT' | 'MOMENTUM' | 'THIN_LIQUIDITY' | 'OVERHEATED' | 'WATCH';
  signalReason: string;
}

export interface MarketLeader {
  id: string;
  symbol: string;
  name: string;
  mint: string | null;
  imageUrl: string | null;
  priceUsd: number;
  marketCapUsd: number;
  fdvUsd: number | null;
  fdvToMcapRatio: number | null;
  volume24hUsd: number;
  volToMcapRatio: number;
  priceChange1hPct: number | null;
  priceChange24hPct: number | null;
  priceChange7dPct: number | null;
  sparkline7d: number[];
}

export interface RadarSnapshot {
  fetchedAt: string;
  trendingPools: RadarPoolSignal[];
  solanaLeaders: MarketLeader[];
  provenance: DataProvenance[];
}

export interface AgentPolicy {
  watchAddress: string;
  intervalSeconds: number;
  targetSolPct: number;
  targetStablePct: number;
  rebalanceDriftPct: number;
  drawdownGuardPct: number; // positive number representing % drop threshold, e.g. 8 => -8%
  maxFdvMcapRatio: number;
  minDexLiquidityUsd: number;
  volumeSurgeMinRatio: number;
}

export interface GroundedCitation {
  claim: string;
  metric: string;
  value: string;
  provider: 'CoinGecko' | 'GeckoTerminal' | 'Solana RPC' | 'Jupiter';
  endpoint: string;
  timestamp: string;
}

export interface AgentAlert {
  id: string;
  severity: 'critical' | 'warning' | 'opportunity';
  rule: 'REBALANCE_DRIFT' | 'DRAWDOWN_GUARD' | 'FDV_OVERHANG' | 'THIN_LIQUIDITY' | 'VOLUME_BREAKOUT';
  title: string;
  detail: string;
  mint?: string;
  symbol?: string;
  metricValue: string;
  thresholdValue: string;
  citation: GroundedCitation;
}

export interface BlinkActionProposal {
  id: string;
  kind: 'REBALANCE' | 'TRIM_RISK' | 'HEDGE_STABLE' | 'DEPLOY_STABLE';
  title: string;
  rationale: string;
  inputMint: string;
  inputSymbol: string;
  outputMint: string;
  outputSymbol: string;
  suggestedAmount: number;
  suggestedUsdValue: number;
  actionPath: string;
  actionUrl: string;
  blinkUrl: string;
  oracleCheck: {
    coingeckoSpotPriceUsd: number | null;
    jupiterQuotedOutAmount: number | null;
    jupiterPriceImpactPct: number | null;
    oracleDivergencePct: number | null;
    verdict: 'VERIFIED' | 'CAUTION' | 'UNAVAILABLE';
  };
}

export interface AgentRunLog {
  runId: string;
  trigger: 'scheduled' | 'manual' | 'policy_update' | 'startup';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  watchAddress: string;
  solanaSlot: number;
  totalValueUsd: number;
  healthScore: number;
  healthGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  alerts: AgentAlert[];
  proposals: BlinkActionProposal[];
  summary: string;
  reasoningMode: 'deterministic' | 'llm+deterministic';
  citations: GroundedCitation[];
  provenance: DataProvenance[];
}

export interface AgentStateSnapshot {
  running: boolean;
  nextTickAt: string | null;
  totalRuns: number;
  policy: AgentPolicy;
  latestRun: AgentRunLog | null;
  history: AgentRunLog[];
}

export interface JupiterOracleQuote {
  inputMint: string;
  inputSymbol: string;
  outputMint: string;
  outputSymbol: string;
  inputAmountUi: number;
  inputAmountRaw: string;
  outputAmountUi: number;
  outputAmountRaw: string;
  slippageBps: number;
  jupiterPriceImpactPct: number;
  routeLabels: string[];
  coingeckoInputPriceUsd: number | null;
  coingeckoOutputPriceUsd: number | null;
  expectedOutputAtCgSpot: number | null;
  oracleDivergencePct: number | null;
  oracleStatus: 'VERIFIED' | 'SLIPPAGE_WARNING' | 'UNVERIFIED';
  fetchedAt: string;
  provenance: DataProvenance[];
}

export interface AgentAskResponse {
  question: string;
  answer: string;
  reasoningMode: 'deterministic' | 'llm+deterministic';
  citations: GroundedCitation[];
  recommendedAction?: BlinkActionProposal;
  timestamp: string;
}
