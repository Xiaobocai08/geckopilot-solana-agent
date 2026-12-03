import { sharedCache } from '../lib/cache.js';
import { fetchJsonWithRetry } from '../lib/http.js';
import type { DataProvenance, DexPoolInfo, OhlcvCandle } from '../../shared/types.js';

const GT_BASE = 'https://api.geckoterminal.com/api/v2';

interface CachedCoinMarket {
  item: CoinGeckoMarketItem;
  fetchedAtMs: number;
  endpoint: string;
  latencyMs: number;
}

// Unified per-coin market cache so overlapping portfolio, radar, and Blink oracle
// lookups reuse fresh CoinGecko /coins/markets records without burning extra quota.
const coinMarketCache = new Map<string, CachedCoinMarket>();
const COIN_MARKET_TTL_MS = 180_000;

function seedCoinMarketCache(items: CoinGeckoMarketItem[], endpoint: string, latencyMs: number): void {
  const now = Date.now();
  for (const item of items) {
    coinMarketCache.set(item.id, { item, fetchedAtMs: now, endpoint, latencyMs });
  }
}

function getCoinGeckoConfig(): {
  baseUrl: string;
  headers: Record<string, string>;
  tier: 'public' | 'demo' | 'pro';
} {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  const tierEnv = (process.env.COINGECKO_API_TIER || 'demo').toLowerCase();

  if (apiKey && tierEnv === 'pro') {
    return {
      baseUrl: 'https://pro-api.coingecko.com/api/v3',
      headers: { 'x-cg-pro-api-key': apiKey },
      tier: 'pro',
    };
  }
  if (apiKey) {
    return {
      baseUrl: 'https://api.coingecko.com/api/v3',
      headers: { 'x-cg-demo-api-key': apiKey },
      tier: 'demo',
    };
  }
  return {
    baseUrl: 'https://api.coingecko.com/api/v3',
    headers: {},
    tier: 'public',
  };
}

export interface CoinGeckoMarketItem {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  high_24h: number | null;
  low_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_1h_in_currency?: number | null;
  price_change_percentage_7d_in_currency?: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  ath: number | null;
  ath_change_percentage: number | null;
  sparkline_in_7d?: { price: number[] };
}

export interface CoinGeckoContractResponse {
  id: string;
  symbol: string;
  name: string;
  description?: { en?: string };
  categories?: string[];
  links?: { homepage?: string[] };
  image?: { large?: string; small?: string; thumb?: string };
  sentiment_votes_up_percentage?: number | null;
  market_data?: {
    current_price?: { usd?: number };
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
    high_24h?: { usd?: number };
    low_24h?: { usd?: number };
    ath?: { usd?: number };
    ath_change_percentage?: { usd?: number };
    price_change_percentage_1h_in_currency?: { usd?: number };
    price_change_percentage_24h?: number;
    price_change_percentage_7d?: number;
    price_change_percentage_30d?: number;
    circulating_supply?: number | null;
    total_supply?: number | null;
  };
}

export interface GeckoTerminalTokenData {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  totalReserveUsd: number | null;
  topPoolAddress: string | null;
  topPoolDex: string | null;
}

export async function pingCoinGecko(): Promise<{ ok: boolean; message: string; provenance: DataProvenance }> {
  const cfg = getCoinGeckoConfig();
  const endpoint = '/api/v3/ping';
  const cached = await sharedCache.getOrFetch('cg:ping', 60_000, async () => {
    const res = await fetchJsonWithRetry<{ gecko_says: string }>(`${cfg.baseUrl}/ping`, {
      headers: cfg.headers,
    });
    return { value: res.data, latencyMs: res.latencyMs };
  });

  return {
    ok: Boolean(cached.value?.gecko_says),
    message: cached.value?.gecko_says || 'ok',
    provenance: {
      provider: 'CoinGecko',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
      tier: cfg.tier,
    },
  };
}

export async function fetchCoinGeckoMarketsByIds(
  ids: string[],
): Promise<{ data: Map<string, CoinGeckoMarketItem>; provenance: DataProvenance }> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean))).sort();
  const cfg = getCoinGeckoConfig();
  const endpoint = `/api/v3/coins/markets?vs_currency=usd&ids=${uniqueIds.slice(0, 5).join(',')}${uniqueIds.length > 5 ? `(+${uniqueIds.length - 5})` : ''}`;

  if (uniqueIds.length === 0) {
    return {
      data: new Map(),
      provenance: {
        provider: 'CoinGecko',
        endpoint: '/api/v3/coins/markets',
        fetchedAt: new Date().toISOString(),
        cacheHit: true,
        ageSeconds: 0,
        latencyMs: 0,
        tier: cfg.tier,
      },
    };
  }

  const now = Date.now();
  const map = new Map<string, CoinGeckoMarketItem>();
  const missingIds: string[] = [];
  let oldestHitMs = now;
  let sampleLatencyMs = 0;

  for (const id of uniqueIds) {
    const entry = coinMarketCache.get(id);
    if (entry && now - entry.fetchedAtMs < COIN_MARKET_TTL_MS) {
      map.set(id, entry.item);
      oldestHitMs = Math.min(oldestHitMs, entry.fetchedAtMs);
      sampleLatencyMs = Math.max(sampleLatencyMs, entry.latencyMs);
    } else {
      missingIds.push(id);
    }
  }

  if (missingIds.length === 0) {
    return {
      data: map,
      provenance: {
        provider: 'CoinGecko',
        endpoint,
        fetchedAt: new Date(oldestHitMs).toISOString(),
        cacheHit: true,
        ageSeconds: Math.max(0, Math.round((now - oldestHitMs) / 1000)),
        latencyMs: sampleLatencyMs,
        tier: cfg.tier,
      },
    };
  }

  const cacheKey = `cg:markets:ids:${missingIds.join(',')}`;
  try {
    const cached = await sharedCache.getOrFetch<CoinGeckoMarketItem[]>(cacheKey, COIN_MARKET_TTL_MS, async () => {
      const qs = new URLSearchParams({
        vs_currency: 'usd',
        ids: missingIds.join(','),
        order: 'market_cap_desc',
        per_page: String(Math.min(100, missingIds.length)),
        page: '1',
        sparkline: 'true',
        price_change_percentage: '1h,24h,7d',
      });
      const res = await fetchJsonWithRetry<CoinGeckoMarketItem[]>(`${cfg.baseUrl}/coins/markets?${qs.toString()}`, {
        headers: cfg.headers,
      });
      const arr = Array.isArray(res.data) ? res.data : [];
      seedCoinMarketCache(arr, endpoint, res.latencyMs);
      return { value: arr, latencyMs: res.latencyMs };
    });

    for (const item of cached.value) {
      map.set(item.id, item);
    }

    return {
      data: map,
      provenance: {
        provider: 'CoinGecko',
        endpoint,
        fetchedAt: cached.fetchedAt,
        cacheHit: cached.cacheHit,
        ageSeconds: cached.ageSeconds,
        latencyMs: cached.latencyMs,
        tier: cfg.tier,
      },
    };
  } catch {
    // Graceful stale fallback from per-coin cache when free-tier rate limit hits
    for (const id of missingIds) {
      const stale = coinMarketCache.get(id);
      if (stale) map.set(id, stale.item);
    }
    return {
      data: map,
      provenance: {
        provider: 'CoinGecko',
        endpoint,
        fetchedAt: new Date(oldestHitMs).toISOString(),
        cacheHit: true,
        ageSeconds: Math.max(0, Math.round((Date.now() - oldestHitMs) / 1000)),
        latencyMs: sampleLatencyMs,
        tier: cfg.tier,
      },
    };
  }
}

export async function fetchSolanaEcosystemMarkets(
  perPage = 60,
): Promise<{ data: CoinGeckoMarketItem[]; provenance: DataProvenance }> {
  const cfg = getCoinGeckoConfig();
  const endpoint = `/api/v3/coins/markets?vs_currency=usd&category=solana-ecosystem&per_page=${perPage}`;
  try {
    const cached = await sharedCache.getOrFetch<CoinGeckoMarketItem[]>(
      `cg:markets:solana:${perPage}`,
      300_000,
      async () => {
        const qs = new URLSearchParams({
          vs_currency: 'usd',
          category: 'solana-ecosystem',
          order: 'market_cap_desc',
          per_page: String(perPage),
          page: '1',
          sparkline: 'true',
          price_change_percentage: '1h,24h,7d',
        });
        const res = await fetchJsonWithRetry<CoinGeckoMarketItem[]>(
          `${cfg.baseUrl}/coins/markets?${qs.toString()}`,
          { headers: cfg.headers },
        );
        const arr = Array.isArray(res.data) ? res.data : [];
        seedCoinMarketCache(arr, endpoint, res.latencyMs);
        return { value: arr, latencyMs: res.latencyMs };
      },
    );

    return {
      data: cached.value,
      provenance: {
        provider: 'CoinGecko',
        endpoint,
        fetchedAt: cached.fetchedAt,
        cacheHit: cached.cacheHit,
        ageSeconds: cached.ageSeconds,
        latencyMs: cached.latencyMs,
        tier: cfg.tier,
      },
    };
  } catch {
    // Fallback to any already-cached CoinGecko market entries so radar/agent never 502 on transient 429s
    const fallbackItems = Array.from(coinMarketCache.values())
      .map((e) => e.item)
      .sort((a, b) => (b.market_cap ?? 0) - (a.market_cap ?? 0))
      .slice(0, perPage);
    return {
      data: fallbackItems,
      provenance: {
        provider: 'CoinGecko',
        endpoint,
        fetchedAt: new Date().toISOString(),
        cacheHit: true,
        ageSeconds: 0,
        latencyMs: 0,
        tier: cfg.tier,
      },
    };
  }
}

export async function fetchCoinBySolanaContract(
  mint: string,
): Promise<{ data: CoinGeckoContractResponse | null; provenance: DataProvenance }> {
  const cfg = getCoinGeckoConfig();
  const endpoint = `/api/v3/coins/solana/contract/${mint}`;
  const cached = await sharedCache.getOrFetch<CoinGeckoContractResponse | null>(`cg:contract:${mint}`, 180_000, async () => {
    try {
      const res = await fetchJsonWithRetry<CoinGeckoContractResponse>(
        `${cfg.baseUrl}/coins/solana/contract/${encodeURIComponent(mint)}`,
        { headers: cfg.headers },
        { retries: 1 },
      );
      return { value: res.data, latencyMs: res.latencyMs };
    } catch {
      return { value: null, latencyMs: 0 };
    }
  });

  return {
    data: cached.value,
    provenance: {
      provider: 'CoinGecko',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
      tier: cfg.tier,
    },
  };
}

export async function fetchCoinOhlc(
  coinId: string,
  days = 7,
): Promise<{ data: OhlcvCandle[]; provenance: DataProvenance }> {
  const cfg = getCoinGeckoConfig();
  const endpoint = `/api/v3/coins/${coinId}/ohlc?vs_currency=usd&days=${days}`;
  const cached = await sharedCache.getOrFetch<OhlcvCandle[]>(`cg:ohlc:${coinId}:${days}`, 240_000, async () => {
    try {
      const res = await fetchJsonWithRetry<Array<[number, number, number, number, number]>>(
        `${cfg.baseUrl}/coins/${encodeURIComponent(coinId)}/ohlc?vs_currency=usd&days=${days}`,
        { headers: cfg.headers },
        { retries: 1 },
      );
      const candles: OhlcvCandle[] = (Array.isArray(res.data) ? res.data : []).map(([tsMs, o, h, l, c]) => ({
        timestamp: Math.floor(tsMs / 1000),
        open: o,
        high: h,
        low: l,
        close: c,
        volume: 0,
      }));
      return { value: candles, latencyMs: res.latencyMs };
    } catch {
      return { value: [], latencyMs: 0 };
    }
  });

  return {
    data: cached.value,
    provenance: {
      provider: 'CoinGecko',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
      tier: cfg.tier,
    },
  };
}

interface GtMultiRaw {
  data?: Array<{
    id: string;
    attributes: {
      address: string;
      name: string;
      symbol: string;
      decimals: number;
      image_url: string | null;
      coingecko_coin_id: string | null;
      price_usd: string | null;
      fdv_usd: string | null;
      market_cap_usd: string | null;
      total_reserve_in_usd: string | null;
      volume_usd?: { h24?: string | null };
    };
    relationships?: {
      top_pools?: { data?: Array<{ id: string }> };
    };
  }>;
  included?: Array<{
    id: string;
    attributes?: {
      address?: string;
      name?: string;
    };
    relationships?: {
      dex?: { data?: { id?: string } };
    };
  }>;
}

export async function fetchGeckoTerminalTokensMulti(
  mints: string[],
): Promise<{ data: Map<string, GeckoTerminalTokenData>; provenance: DataProvenance }> {
  const unique = Array.from(new Set(mints.filter(Boolean))).slice(0, 30);
  const endpoint = `/api/v2/networks/solana/tokens/multi/${unique.length}_mints?include=top_pools`;

  if (unique.length === 0) {
    return {
      data: new Map(),
      provenance: {
        provider: 'GeckoTerminal',
        endpoint,
        fetchedAt: new Date().toISOString(),
        cacheHit: true,
        ageSeconds: 0,
        latencyMs: 0,
      },
    };
  }

  const sortedKey = [...unique].sort().join(',');
  const cached = await sharedCache.getOrFetch<GtMultiRaw>(`gt:multi:${sortedKey}`, 90_000, async () => {
    const res = await fetchJsonWithRetry<GtMultiRaw>(
      `${GT_BASE}/networks/solana/tokens/multi/${unique.map(encodeURIComponent).join(',')}?include=top_pools`,
    );
    return { value: res.data, latencyMs: res.latencyMs };
  });

  const includedPools = new Map<string, { address: string; dex: string }>();
  for (const inc of cached.value.included || []) {
    const addr = inc.attributes?.address || inc.id.replace(/^solana_/, '');
    const dex = inc.relationships?.dex?.data?.id || 'solana-dex';
    includedPools.set(inc.id, { address: addr, dex });
  }

  const map = new Map<string, GeckoTerminalTokenData>();
  for (const item of cached.value.data || []) {
    const a = item.attributes;
    const topPoolId = item.relationships?.top_pools?.data?.[0]?.id;
    const topPool = topPoolId ? includedPools.get(topPoolId) : undefined;
    map.set(a.address, {
      address: a.address,
      name: a.name,
      symbol: a.symbol,
      decimals: a.decimals ?? 6,
      imageUrl: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
      coingeckoCoinId: a.coingecko_coin_id || null,
      priceUsd: parseNum(a.price_usd) ?? 0,
      fdvUsd: parseNum(a.fdv_usd),
      marketCapUsd: parseNum(a.market_cap_usd),
      volume24hUsd: parseNum(a.volume_usd?.h24),
      totalReserveUsd: parseNum(a.total_reserve_in_usd),
      topPoolAddress: topPool?.address || null,
      topPoolDex: topPool?.dex || null,
    });
  }

  return {
    data: map,
    provenance: {
      provider: 'GeckoTerminal',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

interface GtPoolsRaw {
  data?: Array<{
    id: string;
    attributes: {
      address: string;
      name: string;
      base_token_price_usd?: string | null;
      reserve_in_usd?: string | null;
      fdv_usd?: string | null;
      pool_created_at?: string | null;
      price_change_percentage?: { h1?: string | null; h24?: string | null };
      volume_usd?: { h24?: string | null };
      transactions?: { h24?: { buys?: number; sells?: number } };
    };
    relationships?: {
      dex?: { data?: { id?: string } };
      base_token?: { data?: { id?: string } };
    };
  }>;
}

export async function fetchGeckoTerminalTokenPools(
  mint: string,
): Promise<{ data: DexPoolInfo[]; provenance: DataProvenance }> {
  const endpoint = `/api/v2/networks/solana/tokens/${mint}/pools?page=1`;
  const cached = await sharedCache.getOrFetch<GtPoolsRaw>(`gt:token_pools:${mint}`, 90_000, async () => {
    const res = await fetchJsonWithRetry<GtPoolsRaw>(
      `${GT_BASE}/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
    );
    return { value: res.data, latencyMs: res.latencyMs };
  });

  const pools: DexPoolInfo[] = (cached.value.data || []).slice(0, 8).map((p) => {
    const a = p.attributes;
    const baseId = p.relationships?.base_token?.data?.id || '';
    const baseTokenAddress = baseId.replace(/^solana_/, '');
    const baseSymbol = a.name.split('/')[0]?.trim() || 'SPL';
    return {
      poolAddress: a.address,
      name: a.name,
      dex: formatDexName(p.relationships?.dex?.data?.id || 'solana-dex'),
      reserveUsd: parseNum(a.reserve_in_usd) ?? 0,
      volume24hUsd: parseNum(a.volume_usd?.h24) ?? 0,
      priceChange24hPct: parseNum(a.price_change_percentage?.h24),
      txns24hBuys: a.transactions?.h24?.buys ?? 0,
      txns24hSells: a.transactions?.h24?.sells ?? 0,
      poolCreatedAt: a.pool_created_at ?? null,
      baseTokenAddress,
      baseTokenSymbol: baseSymbol,
    };
  });

  return {
    data: pools,
    provenance: {
      provider: 'GeckoTerminal',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

export async function fetchGeckoTerminalPoolOhlcv(
  poolAddress: string,
): Promise<{ data: OhlcvCandle[]; provenance: DataProvenance }> {
  const endpoint = `/api/v2/networks/solana/pools/${poolAddress}/ohlcv/hour?limit=48`;
  const cached = await sharedCache.getOrFetch<OhlcvCandle[]>(`gt:ohlcv:${poolAddress}`, 120_000, async () => {
    try {
      const res = await fetchJsonWithRetry<{
        data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
      }>(`${GT_BASE}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/hour?limit=48`, {}, { retries: 1 });
      const raw = res.data.data?.attributes?.ohlcv_list || [];
      const candles = raw
        .map(([ts, o, h, l, c, v]) => ({
          timestamp: ts,
          open: Number(o),
          high: Number(h),
          low: Number(l),
          close: Number(c),
          volume: Number(v),
        }))
        .sort((a, b) => a.timestamp - b.timestamp);
      return { value: candles, latencyMs: res.latencyMs };
    } catch {
      return { value: [], latencyMs: 0 };
    }
  });

  return {
    data: cached.value,
    provenance: {
      provider: 'GeckoTerminal',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

export interface TrendingPoolRaw {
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
  buys24h: number;
  sells24h: number;
}

export async function fetchGeckoTerminalTrendingPools(): Promise<{
  data: TrendingPoolRaw[];
  provenance: DataProvenance;
}> {
  const endpoint = '/api/v2/networks/solana/trending_pools?page=1';
  const cached = await sharedCache.getOrFetch<GtPoolsRaw>('gt:trending:solana', 120_000, async () => {
    const res = await fetchJsonWithRetry<GtPoolsRaw>(`${GT_BASE}/networks/solana/trending_pools?page=1`);
    return { value: res.data, latencyMs: res.latencyMs };
  });

  const pools: TrendingPoolRaw[] = (cached.value.data || []).slice(0, 16).map((p) => {
    const a = p.attributes;
    const baseId = p.relationships?.base_token?.data?.id || '';
    const baseMint = baseId.replace(/^solana_/, '');
    const baseSymbol = a.name.split('/')[0]?.trim() || 'SPL';
    return {
      poolAddress: a.address,
      poolName: a.name,
      dex: formatDexName(p.relationships?.dex?.data?.id || 'solana-dex'),
      baseMint,
      baseSymbol,
      priceUsd: parseNum(a.base_token_price_usd) ?? 0,
      priceChange1hPct: parseNum(a.price_change_percentage?.h1) ?? 0,
      priceChange24hPct: parseNum(a.price_change_percentage?.h24) ?? 0,
      volume24hUsd: parseNum(a.volume_usd?.h24) ?? 0,
      reserveUsd: parseNum(a.reserve_in_usd) ?? 0,
      fdvUsd: parseNum(a.fdv_usd),
      buys24h: a.transactions?.h24?.buys ?? 0,
      sells24h: a.transactions?.h24?.sells ?? 0,
    };
  });

  return {
    data: pools,
    provenance: {
      provider: 'GeckoTerminal',
      endpoint,
      fetchedAt: cached.fetchedAt,
      cacheHit: cached.cacheHit,
      ageSeconds: cached.ageSeconds,
      latencyMs: cached.latencyMs,
    },
  };
}

function parseNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function formatDexName(raw: string): string {
  const cleaned = raw.replace(/_/g, ' ').replace(/-/g, ' ');
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
}
