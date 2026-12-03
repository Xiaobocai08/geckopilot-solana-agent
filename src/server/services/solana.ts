import { PublicKey } from '@solana/web3.js';
import { sharedCache } from '../lib/cache.js';
import { fetchJsonWithRetry } from '../lib/http.js';
import {
  KNOWN_TOKEN_BY_CG_ID,
  KNOWN_TOKEN_BY_MINT,
  SOL_MINT,
} from '../../shared/tokens.js';
import type {
  AgentPolicy,
  DataProvenance,
  MarketLeader,
  PortfolioHolding,
  PortfolioSnapshot,
  RadarSnapshot,
  TokenDeepInspection,
} from '../../shared/types.js';
import {
  fetchCoinBySolanaContract,
  fetchCoinGeckoMarketsByIds,
  fetchCoinOhlc,
  fetchGeckoTerminalPoolOhlcv,
  fetchGeckoTerminalTokenPools,
  fetchGeckoTerminalTokensMulti,
  fetchGeckoTerminalTrendingPools,
  fetchSolanaEcosystemMarkets,
} from './coingecko.js';
import {
  classifyRadarPool,
  computePortfolioHealth,
  computeRealizedVolatilityPct,
  computeRsi14,
  scoreTokenRisk,
} from './riskEngine.js';

const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export function getSolanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
}

export function isValidSolanaAddress(address: string): boolean {
  try {
    const pk = new PublicKey(address.trim());
    return Boolean(pk.toBase58());
  } catch {
    return false;
  }
}

async function solanaRpcCall<T>(method: string, params: unknown[]): Promise<{ result: T; latencyMs: number }> {
  const rpcUrl = getSolanaRpcUrl();
  const res = await fetchJsonWithRetry<{ jsonrpc: string; result?: T; error?: { message: string } }>(
    rpcUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    },
    { retries: 2, timeoutMs: 12_000 },
  );
  if (res.data.error) {
    throw new Error(`Solana RPC ${method} error: ${res.data.error.message}`);
  }
  return { result: res.data.result as T, latencyMs: res.latencyMs };
}

export async function getSolanaSlot(): Promise<{ slot: number; provenance: DataProvenance }> {
  const cached = await sharedCache.getOrFetch<number>('sol:slot', 15_000, async () => {
    const { result, latencyMs } = await solanaRpcCall<number>('getSlot', []);
    return { value: result, latencyMs };
  });

  return {
    slot: cached.value,
    provenance: {
      provider: 'Solana RPC',
      endpoint: 'JSON-RPC getSlot (mainnet-beta)',
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

interface ParsedTokenAccountItem {
  account: {
    data: {
      parsed?: {
        info?: {
          mint: string;
          tokenAmount: {
            uiAmount: number | null;
            decimals: number;
          };
        };
      };
    };
  };
}

interface RawWalletOnChain {
  slot: number;
  solBalance: number;
  totalSplAccounts: number;
  aggregatedMints: Array<{ mint: string; balance: number; decimals: number }>;
}

async function fetchRawWalletOnChain(address: string): Promise<{
  data: RawWalletOnChain;
  provenance: DataProvenance;
}> {
  const cached = await sharedCache.getOrFetch<RawWalletOnChain>(`sol:wallet:${address}`, 45_000, async () => {
    const start = Date.now();
    const [slotRes, balRes, splRes, spl22Res] = await Promise.all([
      solanaRpcCall<number>('getSlot', []),
      solanaRpcCall<{ value: number }>('getBalance', [address, { commitment: 'confirmed' }]),
      solanaRpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
        address,
        { programId: TOKEN_PROGRAM_ID },
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      ]),
      solanaRpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
        address,
        { programId: TOKEN_2022_PROGRAM_ID },
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      ]).catch(() => ({ result: { value: [] as ParsedTokenAccountItem[] }, latencyMs: 0 })),
    ]);

    const allAccounts = [...(splRes.result?.value || []), ...(spl22Res.result?.value || [])];
    const mintTotals = new Map<string, { balance: number; decimals: number }>();

    for (const acc of allAccounts) {
      const info = acc.account.data.parsed?.info;
      if (!info) continue;
      const amt = info.tokenAmount.uiAmount ?? 0;
      if (amt <= 0) continue;
      const existing = mintTotals.get(info.mint);
      if (existing) {
        existing.balance += amt;
      } else {
        mintTotals.set(info.mint, { balance: amt, decimals: info.tokenAmount.decimals });
      }
    }

    const aggregatedMints = Array.from(mintTotals.entries()).map(([mint, v]) => ({
      mint,
      balance: v.balance,
      decimals: v.decimals,
    }));

    return {
      value: {
        slot: slotRes.result,
        solBalance: (balRes.result?.value ?? 0) / 1e9,
        totalSplAccounts: aggregatedMints.length,
        aggregatedMints,
      },
      latencyMs: Date.now() - start,
    };
  });

  return {
    data: cached.value,
    provenance: {
      provider: 'Solana RPC',
      endpoint: 'JSON-RPC getBalance + getTokenAccountsByOwner (SPL & Token-2022)',
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

export async function inspectSolanaPortfolio(
  address: string,
  policy?: Pick<AgentPolicy, 'targetSolPct' | 'targetStablePct' | 'rebalanceDriftPct'>,
): Promise<PortfolioSnapshot> {
  const trimmed = address.trim();
  if (!isValidSolanaAddress(trimmed)) {
    throw new Error(`Invalid Solana address: ${trimmed}`);
  }

  const provenance: DataProvenance[] = [];
  const rawWallet = await fetchRawWalletOnChain(trimmed);
  provenance.push(rawWallet.provenance);

  // Prioritize known Solana ecosystem mints first, then top-balance unknown long-tail mints (up to 29 + SOL = 30 batch)
  const knownHeld = rawWallet.data.aggregatedMints.filter((m) => KNOWN_TOKEN_BY_MINT.has(m.mint));
  const unknownHeld = rawWallet.data.aggregatedMints
    .filter((m) => !KNOWN_TOKEN_BY_MINT.has(m.mint))
    .sort((a, b) => b.balance - a.balance);

  const selectedSpl = [...knownHeld, ...unknownHeld].slice(0, 29);
  const mintsToQuery = [SOL_MINT, ...selectedSpl.map((m) => m.mint)];

  // 1. Live GeckoTerminal multi-token DEX data (1 single batched request!)
  const gtResult = await fetchGeckoTerminalTokensMulti(mintsToQuery);
  provenance.push(gtResult.provenance);

  // 2. Collect all CoinGecko coin IDs from both our registry & GeckoTerminal bridge
  const cgIds = new Set<string>(['solana', 'usd-coin']);
  for (const mint of mintsToQuery) {
    const known = KNOWN_TOKEN_BY_MINT.get(mint);
    if (known?.coingeckoId) cgIds.add(known.coingeckoId);
    const gt = gtResult.data.get(mint);
    if (gt?.coingeckoCoinId) cgIds.add(gt.coingeckoCoinId);
  }

  // 3. Live CoinGecko /coins/markets batch call (1 single batched request!)
  const cgResult = await fetchCoinGeckoMarketsByIds(Array.from(cgIds));
  provenance.push(cgResult.provenance);

  // Build enriched holdings list
  const draftHoldings: Array<Omit<PortfolioHolding, 'weightPct' | 'risk'>> = [];

  // Native SOL position
  const solCg = cgResult.data.get('solana');
  const solGt = gtResult.data.get(SOL_MINT);
  const solPrice = solCg?.current_price ?? solGt?.priceUsd ?? 0;
  if (rawWallet.data.solBalance > 0.0001) {
    const mcap = solCg?.market_cap ?? solGt?.marketCapUsd ?? null;
    const fdv = solCg?.fully_diluted_valuation ?? solGt?.fdvUsd ?? null;
    const vol = solCg?.total_volume ?? solGt?.volume24hUsd ?? null;
    draftHoldings.push({
      mint: SOL_MINT,
      symbol: 'SOL',
      name: 'Solana',
      imageUrl: solCg?.image ?? solGt?.imageUrl ?? null,
      coingeckoId: 'solana',
      category: 'SOL',
      decimals: 9,
      balance: rawWallet.data.solBalance,
      priceUsd: solPrice,
      valueUsd: rawWallet.data.solBalance * solPrice,
      priceChange1hPct: solCg?.price_change_percentage_1h_in_currency ?? null,
      priceChange24hPct: solCg?.price_change_percentage_24h ?? null,
      priceChange7dPct: solCg?.price_change_percentage_7d_in_currency ?? null,
      marketCapUsd: mcap,
      fdvUsd: fdv,
      fdvToMcapRatio: fdv && mcap && mcap > 0 ? Number((fdv / mcap).toFixed(2)) : null,
      volume24hUsd: vol,
      volToMcapRatio: vol && mcap && mcap > 0 ? Number((vol / mcap).toFixed(4)) : null,
      dexReserveUsd: solGt?.totalReserveUsd ?? null,
      athChangePct: solCg?.ath_change_percentage ?? null,
      sparkline7d: downsample(solCg?.sparkline_in_7d?.price || [], 28),
      topPoolAddress: solGt?.topPoolAddress ?? null,
      topPoolDex: solGt?.topPoolDex ?? null,
      priceSource: solCg ? 'CoinGecko' : 'GeckoTerminal',
    });
  }

  // SPL token positions
  for (const item of selectedSpl) {
    const known = KNOWN_TOKEN_BY_MINT.get(item.mint);
    const gt = gtResult.data.get(item.mint);
    const cgId = known?.coingeckoId ?? gt?.coingeckoCoinId ?? null;
    const cg = cgId ? cgResult.data.get(cgId) : undefined;

    const priceUsd = cg?.current_price ?? gt?.priceUsd ?? 0;
    const valueUsd = item.balance * priceUsd;

    // Filter dust (< $0.50) unless it's a known bluechip/stable with balance
    if (priceUsd <= 0 || valueUsd < 0.5) continue;

    // Guard against unverified spam tokens with fake microscopic DEX reserves inflating paper USD value
    if (!known && !cg && (gt?.totalReserveUsd ?? 0) < 25_000) continue;

    const mcap = cg?.market_cap ?? gt?.marketCapUsd ?? null;
    const fdv = cg?.fully_diluted_valuation ?? gt?.fdvUsd ?? null;
    const vol = cg?.total_volume ?? gt?.volume24hUsd ?? null;

    draftHoldings.push({
      mint: item.mint,
      symbol: known?.symbol ?? gt?.symbol ?? item.mint.slice(0, 6),
      name: known?.name ?? gt?.name ?? `SPL ${item.mint.slice(0, 6)}`,
      imageUrl: cg?.image ?? gt?.imageUrl ?? null,
      coingeckoId: cgId,
      category: known?.category ?? 'LONG_TAIL',
      decimals: item.decimals,
      balance: item.balance,
      priceUsd,
      valueUsd,
      priceChange1hPct: cg?.price_change_percentage_1h_in_currency ?? null,
      priceChange24hPct: cg?.price_change_percentage_24h ?? null,
      priceChange7dPct: cg?.price_change_percentage_7d_in_currency ?? null,
      marketCapUsd: mcap,
      fdvUsd: fdv,
      fdvToMcapRatio: fdv && mcap && mcap > 0 ? Number((fdv / mcap).toFixed(2)) : null,
      volume24hUsd: vol,
      volToMcapRatio: vol && mcap && mcap > 0 ? Number((vol / mcap).toFixed(4)) : null,
      dexReserveUsd: gt?.totalReserveUsd ?? null,
      athChangePct: cg?.ath_change_percentage ?? null,
      sparkline7d: downsample(cg?.sparkline_in_7d?.price || [], 28),
      topPoolAddress: gt?.topPoolAddress ?? null,
      topPoolDex: gt?.topPoolDex ?? null,
      priceSource: cg ? 'CoinGecko' : 'GeckoTerminal',
    });
  }

  draftHoldings.sort((a, b) => b.valueUsd - a.valueUsd);
  const totalValueUsd = draftHoldings.reduce((s, h) => s + h.valueUsd, 0);

  const holdings: PortfolioHolding[] = draftHoldings.map((h) => {
    const weightPct = totalValueUsd > 0 ? Number(((h.valueUsd / totalValueUsd) * 100).toFixed(2)) : 0;
    const risk = scoreTokenRisk({
      symbol: h.symbol,
      category: h.category,
      priceChange24hPct: h.priceChange24hPct,
      priceChange7dPct: h.priceChange7dPct,
      marketCapUsd: h.marketCapUsd,
      fdvUsd: h.fdvUsd,
      volume24hUsd: h.volume24hUsd,
      dexReserveUsd: h.dexReserveUsd,
      weightPct,
    });
    return { ...h, weightPct, risk };
  });

  const sumCategory = (cat: PortfolioHolding['category']) =>
    Number(
      holdings
        .filter((h) => h.category === cat)
        .reduce((s, h) => s + h.weightPct, 0)
        .toFixed(2),
    );

  const allocation = {
    solPct: sumCategory('SOL'),
    stablePct: sumCategory('STABLE'),
    bluechipPct: sumCategory('BLUECHIP'),
    longTailPct: sumCategory('LONG_TAIL'),
  };

  const health = computePortfolioHealth(holdings, allocation, policy);

  return {
    address: trimmed,
    fetchedAt: new Date().toISOString(),
    solanaSlot: rawWallet.data.slot,
    rpcEndpoint: getSolanaRpcUrl(),
    totalValueUsd: Number(totalValueUsd.toFixed(2)),
    solBalance: Number(rawWallet.data.solBalance.toFixed(4)),
    totalSplAccounts: rawWallet.data.totalSplAccounts,
    pricedHoldingsCount: holdings.length,
    unpricedLongTailCount: Math.max(0, rawWallet.data.totalSplAccounts - Math.max(0, holdings.length - 1)),
    allocation,
    healthScore: health.healthScore,
    healthGrade: health.healthGrade,
    weightedFdvRatio: health.weightedFdvRatio,
    holdings,
    provenance,
  };
}

export async function inspectTokenContract(mintInput: string): Promise<TokenDeepInspection> {
  const mint = mintInput.trim();
  if (!isValidSolanaAddress(mint)) {
    throw new Error(`Invalid SPL token mint address: ${mint}`);
  }

  const provenance: DataProvenance[] = [];
  const known = KNOWN_TOKEN_BY_MINT.get(mint);

  const [cgContract, gtPools, gtMulti] = await Promise.all([
    fetchCoinBySolanaContract(mint),
    fetchGeckoTerminalTokenPools(mint),
    fetchGeckoTerminalTokensMulti([mint]),
  ]);

  provenance.push(cgContract.provenance, gtPools.provenance, gtMulti.provenance);

  const gtToken = gtMulti.data.get(mint);
  const cg = cgContract.data;
  const md = cg?.market_data;
  const topPool = gtPools.data[0];

  // Fetch 48h hourly OHLCV from GeckoTerminal top pool, fallback to CoinGecko OHLC
  let ohlcv = [] as TokenDeepInspection['ohlcv'];
  if (topPool?.poolAddress) {
    const poolOhlcv = await fetchGeckoTerminalPoolOhlcv(topPool.poolAddress);
    provenance.push(poolOhlcv.provenance);
    ohlcv = poolOhlcv.data;
  }
  const coinId = cg?.id ?? known?.coingeckoId ?? gtToken?.coingeckoCoinId ?? null;
  if (ohlcv.length < 10 && coinId) {
    const cgOhlc = await fetchCoinOhlc(coinId, 7);
    provenance.push(cgOhlc.provenance);
    ohlcv = cgOhlc.data;
  }

  const closes = ohlcv.map((c) => c.close);
  const rsi14 = computeRsi14(closes);
  const volatility24hPct = computeRealizedVolatilityPct(closes);

  const priceUsd = md?.current_price?.usd ?? gtToken?.priceUsd ?? 0;
  const marketCapUsd = md?.market_cap?.usd ?? gtToken?.marketCapUsd ?? null;
  const fdvUsd = md?.fully_diluted_valuation?.usd ?? gtToken?.fdvUsd ?? null;
  const volume24hUsd = md?.total_volume?.usd ?? gtToken?.volume24hUsd ?? null;
  const fdvToMcapRatio =
    fdvUsd && marketCapUsd && marketCapUsd > 0 ? Number((fdvUsd / marketCapUsd).toFixed(2)) : null;
  const volToMcapRatio =
    volume24hUsd && marketCapUsd && marketCapUsd > 0 ? Number((volume24hUsd / marketCapUsd).toFixed(4)) : null;
  const circulatingSupply = md?.circulating_supply ?? null;
  const totalSupply = md?.total_supply ?? null;
  const circulatingPct =
    circulatingSupply && totalSupply && totalSupply > 0
      ? Number(((circulatingSupply / totalSupply) * 100).toFixed(1))
      : null;

  const dexReserveUsd =
    gtToken?.totalReserveUsd ??
    (gtPools.data.length > 0 ? gtPools.data.reduce((s, p) => s + p.reserveUsd, 0) : null);

  const priceChange24hPct = md?.price_change_percentage_24h ?? topPool?.priceChange24hPct ?? null;
  const priceChange7dPct = md?.price_change_percentage_7d ?? null;

  const symbol = (cg?.symbol || known?.symbol || gtToken?.symbol || mint.slice(0, 6)).toUpperCase();
  const risk = scoreTokenRisk({
    symbol,
    category: known?.category ?? 'LONG_TAIL',
    priceChange24hPct,
    priceChange7dPct,
    marketCapUsd,
    fdvUsd,
    volume24hUsd,
    dexReserveUsd,
    rsi14,
  });

  const cleanDesc = cg?.description?.en
    ? cg.description.en.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 360)
    : null;

  return {
    mint,
    symbol,
    name: cg?.name ?? known?.name ?? gtToken?.name ?? symbol,
    imageUrl: cg?.image?.large ?? cg?.image?.small ?? gtToken?.imageUrl ?? null,
    coingeckoId: coinId,
    description: cleanDesc,
    categories: (cg?.categories || []).filter(Boolean).slice(0, 6),
    homepageUrl: cg?.links?.homepage?.find((u) => Boolean(u)) ?? null,
    priceUsd,
    priceChange1hPct: md?.price_change_percentage_1h_in_currency?.usd ?? null,
    priceChange24hPct,
    priceChange7dPct,
    priceChange30dPct: md?.price_change_percentage_30d ?? null,
    marketCapUsd,
    fdvUsd,
    fdvToMcapRatio,
    volume24hUsd,
    volToMcapRatio,
    circulatingSupply,
    totalSupply,
    circulatingPct,
    high24h: md?.high_24h?.usd ?? null,
    low24h: md?.low_24h?.usd ?? null,
    athUsd: md?.ath?.usd ?? null,
    athChangePct: md?.ath_change_percentage?.usd ?? null,
    sentimentUpPct: cg?.sentiment_votes_up_percentage ?? null,
    dexReserveUsd,
    rsi14,
    volatility24hPct,
    risk,
    pools: gtPools.data,
    ohlcv,
    provenance,
  };
}

const RADAR_EXCLUDED_SYMBOLS = new Set([
  'usdt',
  'usdc',
  'usds',
  'usde',
  'usdg',
  'usdy',
  'usd1',
  'pyusd',
  'fdusd',
  'dai',
  'susds',
  'susde',
  'wbtc',
  'cbbtc',
  'tbtc',
  'weth',
  'steth',
  'wsteth',
  'link',
  'buidl',
  'ousg',
  'xaut',
  'paxg',
]);

export async function fetchLongTailRadar(volumeSurgeMinRatio = 0.35): Promise<RadarSnapshot> {
  const [trending, markets] = await Promise.all([
    fetchGeckoTerminalTrendingPools(),
    fetchSolanaEcosystemMarkets(60),
  ]);

  const trendingPools = trending.data.map((p) => classifyRadarPool(p, volumeSurgeMinRatio));

  const solanaLeaders: MarketLeader[] = markets.data
    .filter((m) => !RADAR_EXCLUDED_SYMBOLS.has(m.symbol.toLowerCase()))
    .slice(0, 14)
    .map((m) => {
      const known = KNOWN_TOKEN_BY_CG_ID.get(m.id);
      const mcap = m.market_cap ?? 0;
      const fdv = m.fully_diluted_valuation ?? null;
      const vol = m.total_volume ?? 0;
      return {
        id: m.id,
        symbol: m.symbol.toUpperCase(),
        name: m.name,
        mint: known?.mint ?? null,
        imageUrl: m.image ?? null,
        priceUsd: m.current_price,
        marketCapUsd: mcap,
        fdvUsd: fdv,
        fdvToMcapRatio: fdv && mcap > 0 ? Number((fdv / mcap).toFixed(2)) : null,
        volume24hUsd: vol,
        volToMcapRatio: mcap > 0 ? Number((vol / mcap).toFixed(4)) : 0,
        priceChange1hPct: m.price_change_percentage_1h_in_currency ?? null,
        priceChange24hPct: m.price_change_percentage_24h ?? null,
        priceChange7dPct: m.price_change_percentage_7d_in_currency ?? null,
        sparkline7d: downsample(m.sparkline_in_7d?.price || [], 24),
      };
    });

  return {
    fetchedAt: new Date().toISOString(),
    trendingPools,
    solanaLeaders,
    provenance: [trending.provenance, markets.provenance],
  };
}

function downsample(values: number[], maxPoints: number): number[] {
  if (values.length <= maxPoints) return values;
  const step = (values.length - 1) / (maxPoints - 1);
  const out: number[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(values[Math.round(i * step)]);
  }
  return out;
}
