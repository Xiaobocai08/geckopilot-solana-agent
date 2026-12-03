import assert from 'node:assert/strict';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { TtlCache } from '../src/server/lib/cache.js';
import {
  classifyRadarPool,
  computePortfolioHealth,
  computeRealizedVolatilityPct,
  computeRsi14,
  scoreTokenRisk,
} from '../src/server/services/riskEngine.js';
import { DEFAULT_POLICY, evaluatePolicyDeterministic } from '../src/server/services/agent.js';
import { createApp } from '../src/server/index.js';
import { SOL_MINT, USDC_MINT } from '../src/shared/tokens.js';
import type { PortfolioSnapshot, RadarSnapshot } from '../src/shared/types.js';

test('riskEngine: computes RSI-14 and realized volatility from OHLCV closes', () => {
  // Strictly ascending series should yield RSI = 100
  const rising = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
  assert.equal(computeRsi14(rising), 100);

  // Strictly descending series should yield RSI = 0
  const falling = Array.from({ length: 20 }, (_, i) => 200 - i * 2);
  assert.equal(computeRsi14(falling), 0);

  // Alternating volatile series should yield non-zero positive realized volatility
  const choppy = [100, 105, 98, 107, 96, 108, 95, 110];
  const vol = computeRealizedVolatilityPct(choppy);
  assert.ok(vol !== null && vol > 10, `Expected high volatility, got ${vol}`);
});

test('riskEngine: flags FDV overhang, thin DEX liquidity, and sharp 24h drawdown accurately', () => {
  const risky = scoreTokenRisk({
    symbol: 'TNSR',
    category: 'LONG_TAIL',
    priceChange24hPct: -14.2,
    priceChange7dPct: -28.0,
    marketCapUsd: 40_000_000,
    fdvUsd: 210_000_000, // 5.25x FDV overhang
    volume24hUsd: 400_000, // 1% low turnover
    dexReserveUsd: 42_000, // micro liquidity
    weightPct: 12,
  });

  assert.ok(risky.overallScore >= 80, `Expected severe risk >= 80, got ${risky.overallScore}`);
  assert.equal(risky.grade, 'F');
  assert.ok(risky.signals.some((s) => s.label.includes('FDV Overhang')));
  assert.ok(risky.signals.some((s) => s.label.includes('Micro DEX Liquidity')));
  assert.ok(risky.signals.some((s) => s.label.includes('Drawdown')));

  const stable = scoreTokenRisk({
    symbol: 'USDC',
    category: 'STABLE',
    priceChange24hPct: 0.01,
    priceChange7dPct: 0.02,
    marketCapUsd: 68_000_000_000,
    fdvUsd: 68_000_000_000,
    volume24hUsd: 10_000_000_000,
    dexReserveUsd: 250_000_000,
    weightPct: 30,
  });

  assert.equal(stable.grade, 'A');
  assert.ok(stable.overallScore <= 15);
});

test('riskEngine: classifies GeckoTerminal trending breakout vs thin liquidity pools', () => {
  const breakout = classifyRadarPool({
    poolAddress: 'pool1',
    poolName: 'ALPHA / SOL',
    dex: 'Raydium',
    baseMint: 'mint1',
    baseSymbol: 'ALPHA',
    priceUsd: 0.12,
    priceChange1hPct: 6.5,
    priceChange24hPct: 24.3,
    volume24hUsd: 2_400_000,
    reserveUsd: 800_000,
    fdvUsd: 12_000_000,
    buys24h: 1400,
    sells24h: 900,
  });
  assert.equal(breakout.signal, 'BREAKOUT');

  const thin = classifyRadarPool({
    poolAddress: 'pool2',
    poolName: 'MICRO / SOL',
    dex: 'PumpSwap',
    baseMint: 'mint2',
    baseSymbol: 'MICRO',
    priceUsd: 0.0004,
    priceChange1hPct: 12,
    priceChange24hPct: 90,
    volume24hUsd: 95_000,
    reserveUsd: 22_000,
    fdvUsd: 400_000,
    buys24h: 120,
    sells24h: 80,
  });
  assert.equal(thin.signal, 'THIN_LIQUIDITY');
});

test('agent deterministic policy evaluator emits grounded alerts, citations, and Solana Blinks', () => {
  const now = new Date().toISOString();
  const mockPortfolio: PortfolioSnapshot = {
    address: DEFAULT_POLICY.watchAddress,
    fetchedAt: now,
    solanaSlot: 476_990_000,
    rpcEndpoint: 'https://api.mainnet-beta.solana.com',
    totalValueUsd: 100_000,
    solBalance: 1200,
    totalSplAccounts: 12,
    pricedHoldingsCount: 3,
    unpricedLongTailCount: 10,
    allocation: { solPct: 80, stablePct: 5, bluechipPct: 0, longTailPct: 15 },
    healthScore: 58,
    healthGrade: 'C',
    weightedFdvRatio: 2.1,
    holdings: [
      {
        mint: SOL_MINT,
        symbol: 'SOL',
        name: 'Solana',
        imageUrl: null,
        coingeckoId: 'solana',
        category: 'SOL',
        decimals: 9,
        balance: 1200,
        priceUsd: 66.67,
        valueUsd: 80_000,
        weightPct: 80,
        priceChange1hPct: 0.5,
        priceChange24hPct: 1.2,
        priceChange7dPct: 4.5,
        marketCapUsd: 35_000_000_000,
        fdvUsd: 40_000_000_000,
        fdvToMcapRatio: 1.14,
        volume24hUsd: 2_500_000_000,
        volToMcapRatio: 0.071,
        dexReserveUsd: 180_000_000,
        athChangePct: -60,
        sparkline7d: [64, 65, 66.67],
        topPoolAddress: 'poolSol',
        topPoolDex: 'Raydium',
        risk: scoreTokenRisk({
          symbol: 'SOL',
          category: 'SOL',
          priceChange24hPct: 1.2,
          priceChange7dPct: 4.5,
          marketCapUsd: 35_000_000_000,
          fdvUsd: 40_000_000_000,
          volume24hUsd: 2_500_000_000,
          dexReserveUsd: 180_000_000,
          weightPct: 80,
        }),
        priceSource: 'CoinGecko',
      },
      {
        mint: 'TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6',
        symbol: 'TNSR',
        name: 'Tensor',
        imageUrl: null,
        coingeckoId: 'tensor',
        category: 'LONG_TAIL',
        decimals: 9,
        balance: 50_000,
        priceUsd: 0.3,
        valueUsd: 15_000,
        weightPct: 15,
        priceChange1hPct: -1.5,
        priceChange24hPct: -11.4, // triggers DRAWDOWN_GUARD (-8%)
        priceChange7dPct: -18,
        marketCapUsd: 80_000_000,
        fdvUsd: 320_000_000,
        fdvToMcapRatio: 4.0, // triggers FDV_OVERHANG (2.5x)
        volume24hUsd: 5_000_000,
        volToMcapRatio: 0.0625,
        dexReserveUsd: 120_000, // triggers THIN_LIQUIDITY ($250K)
        athChangePct: -85,
        sparkline7d: [0.36, 0.33, 0.3],
        topPoolAddress: 'poolTnsr',
        topPoolDex: 'Orca',
        risk: scoreTokenRisk({
          symbol: 'TNSR',
          category: 'LONG_TAIL',
          priceChange24hPct: -11.4,
          priceChange7dPct: -18,
          marketCapUsd: 80_000_000,
          fdvUsd: 320_000_000,
          volume24hUsd: 5_000_000,
          dexReserveUsd: 120_000,
          weightPct: 15,
        }),
        priceSource: 'CoinGecko',
      },
      {
        mint: USDC_MINT,
        symbol: 'USDC',
        name: 'USD Coin',
        imageUrl: null,
        coingeckoId: 'usd-coin',
        category: 'STABLE',
        decimals: 6,
        balance: 5000,
        priceUsd: 1,
        valueUsd: 5000,
        weightPct: 5,
        priceChange1hPct: 0,
        priceChange24hPct: 0,
        priceChange7dPct: 0,
        marketCapUsd: 68_000_000_000,
        fdvUsd: 68_000_000_000,
        fdvToMcapRatio: 1,
        volume24hUsd: 9_000_000_000,
        volToMcapRatio: 0.13,
        dexReserveUsd: 250_000_000,
        athChangePct: 0,
        sparkline7d: [1, 1, 1],
        topPoolAddress: null,
        topPoolDex: null,
        risk: scoreTokenRisk({
          symbol: 'USDC',
          category: 'STABLE',
          priceChange24hPct: 0,
          priceChange7dPct: 0,
          marketCapUsd: 68_000_000_000,
          fdvUsd: 68_000_000_000,
          volume24hUsd: 9_000_000_000,
          dexReserveUsd: 250_000_000,
          weightPct: 5,
        }),
        priceSource: 'CoinGecko',
      },
    ],
    provenance: [
      {
        provider: 'CoinGecko',
        endpoint: '/api/v3/coins/markets',
        fetchedAt: now,
        cacheHit: false,
        ageSeconds: 0,
        latencyMs: 120,
      },
    ],
  };

  const mockRadar: RadarSnapshot = {
    fetchedAt: now,
    trendingPools: [
      classifyRadarPool({
        poolAddress: 'brk1',
        poolName: 'SURGE / SOL',
        dex: 'Raydium',
        baseMint: 'SurgeMint1111111111111111111111111111111111',
        baseSymbol: 'SURGE',
        priceUsd: 0.42,
        priceChange1hPct: 5.5,
        priceChange24hPct: 22.8,
        volume24hUsd: 3_000_000,
        reserveUsd: 900_000,
        fdvUsd: 25_000_000,
        buys24h: 1800,
        sells24h: 1100,
      }),
    ],
    solanaLeaders: [],
    provenance: [],
  };

  const health = computePortfolioHealth(mockPortfolio.holdings, mockPortfolio.allocation, DEFAULT_POLICY);
  assert.ok(health.healthScore >= 12 && health.healthScore <= 98);

  const result = evaluatePolicyDeterministic({
    portfolio: mockPortfolio,
    radar: mockRadar,
    policy: DEFAULT_POLICY,
  });

  const rules = new Set(result.alerts.map((a) => a.rule));
  assert.ok(rules.has('REBALANCE_DRIFT'), 'Expected REBALANCE_DRIFT alert');
  assert.ok(rules.has('FDV_OVERHANG'), 'Expected FDV_OVERHANG alert');
  assert.ok(rules.has('DRAWDOWN_GUARD'), 'Expected DRAWDOWN_GUARD alert');
  assert.ok(rules.has('THIN_LIQUIDITY'), 'Expected THIN_LIQUIDITY alert');
  assert.ok(rules.has('VOLUME_BREAKOUT'), 'Expected VOLUME_BREAKOUT alert');

  assert.ok(result.draftProposals.length >= 2, 'Expected executable Blink proposals');
  assert.ok(result.draftProposals[0].actionPath.startsWith('/api/actions/rebalance?'));
  assert.ok(result.citations.length >= 5, 'Expected grounded citations');
});

test('TtlCache caches hits and serves stale fallback on upstream error', async () => {
  const cache = new TtlCache();
  let calls = 0;

  const first = await cache.getOrFetch('k1', 100, async () => {
    calls += 1;
    return { value: { price: 101 }, latencyMs: 12 };
  });
  assert.equal(first.cacheHit, false);
  assert.equal(first.value.price, 101);

  const second = await cache.getOrFetch('k1', 100, async () => {
    calls += 1;
    return { value: { price: 202 }, latencyMs: 10 };
  });
  assert.equal(second.cacheHit, true);
  assert.equal(calls, 1);

  await new Promise((r) => setTimeout(r, 120));

  const stale = await cache.getOrFetch<{ price: number }>('k1', 100, async () => {
    throw new Error('429 Rate Limit');
  });
  assert.equal(stale.cacheHit, true);
  assert.equal(stale.value.price, 101);
});

test('Solana Actions spec endpoints & input validation', async () => {
  const app = createApp();
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    // 1. GET /actions.json
    const rActions = await fetch(`${base}/actions.json`);
    assert.equal(rActions.status, 200);
    assert.equal(rActions.headers.get('x-action-version'), '2.2');
    assert.equal(rActions.headers.get('access-control-allow-origin'), '*');
    const rulesBody = (await rActions.json()) as { rules: Array<{ pathPattern: string; apiPath: string }> };
    assert.ok(rulesBody.rules.some((r) => r.apiPath.includes('/api/actions')));

    // 2. OPTIONS /api/actions/rebalance
    const rOpt = await fetch(`${base}/api/actions/rebalance`, { method: 'OPTIONS' });
    assert.equal(rOpt.status, 204);
    assert.equal(rOpt.headers.get('x-action-version'), '2.2');

    // 3. Invalid address rejection
    const rBadPort = await fetch(`${base}/api/portfolio/not-a-solana-pubkey`);
    assert.equal(rBadPort.status, 400);

    const rBadPost = await fetch(`${base}/api/actions/rebalance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'bad' }),
    });
    assert.equal(rBadPost.status, 400);
  } finally {
    server.close();
  }
});
