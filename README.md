# GeckoPilot

**Autonomous Solana Long-Tail Portfolio Guardian & Rebalance Agent — grounded in live CoinGecko & GeckoTerminal market intelligence, executable via oracle-verified Solana Actions (Blinks v2.2).**

Built for **Superteam Earn — `Long Tail: AI Agents with Coingecko Data`** by [`Xiaobocai08`](https://github.com/Xiaobocai08) (`@Agrman08`).

> **Powered by CoinGecko API** · Uses CoinGecko REST API v3 & GeckoTerminal Solana DEX API v2 with live per-panel data provenance badges and attribution.

---

## Why GeckoPilot?

Solana traders and DAO treasuries routinely accumulate dozens or hundreds of long-tail SPL tokens alongside core SOL and USDC reserves. Managing those portfolios safely requires continuously answering four data-intensive questions:

1. **Allocation Drift**: Has SOL or stablecoin weight drifted past treasury policy bands?
2. **Unlock Dilution (FDV Overhang)**: Which SPL holdings carry heavy `FDV / Market Cap` overhang (`>= 2.5x`)?
3. **Exit Liquidity Reality**: Does a long-tail SPL token actually have deep on-chain Solana DEX reserves (`Raydium`, `Orca`, `Meteora`), or is its paper value trapped in a thin `<$250K` pool?
4. **Safe Execution**: When rebalancing via Jupiter, does the DEX route match CoinGecko's independent spot oracle without excessive slippage?

**GeckoPilot** solves this with a genuine **Autonomous Agent Loop** that polls live Solana Mainnet-Beta RPC + CoinGecko + GeckoTerminal on a configurable schedule, evaluates deterministic risk/opportunity policies with verifiable endpoint citations on every single claim, and emits ready-to-sign **Solana Actions / Blinks v2.2** transactions.

---

## Architecture

```mermaid
flowchart LR
  subgraph OnChain["Solana Mainnet-Beta"]
    RPC["Solana JSON-RPC\ngetBalance + getTokenAccountsByOwner\n(SPL + Token-2022)"]
    JUP["Jupiter Swap v1\n/quote + /swap\nVersionedTransaction"]
  end

  subgraph MarketData["CoinGecko & GeckoTerminal Data Layer"]
    CG["CoinGecko API v3\n/coins/markets\n/coins/solana/contract/{mint}\n/coins/{id}/ohlc"]
    GT["GeckoTerminal API v2\n/tokens/multi/{mints}\n/tokens/{mint}/pools\n/pools/{pool}/ohlcv/hour\n/trending_pools"]
    CACHE["Unified Per-Coin TTL Cache\n+ In-Flight Dedup\n+ Stale-While-Error Fallback"]
    CG --> CACHE
    GT --> CACHE
  end

  subgraph Agent["GeckoPilot Autonomous Engine (Node/Express TS)"]
    RISK["Deterministic Risk & Momentum Engine\nFDV/MCap · DEX TVL · Vol/MCap · RSI-14"]
    LOOP["Autonomous Scheduler Loop\nPolicy Evaluator + Verifiable Citations\n+ Optional LLM Narrative Polish"]
    BLINK["Solana Actions / Blinks v2.2\nGET /actions.json\nGET & POST /api/actions/rebalance\n+ CoinGecko Oracle Divergence Check"]
    RPC --> RISK
    CACHE --> RISK
    RISK --> LOOP
    LOOP --> BLINK
    JUP --> BLINK
    CACHE --> BLINK
  end

  subgraph UI["GeckoPilot Terminal UI (React 19 + Tailwind + Vite)"]
    DASH["Portfolio Guardian & Copilot Q&A"]
    AUDIT["Autonomous Policy Studio & Audit Log"]
    INSP["SPL Contract & 48h OHLCV Inspector"]
    STUDIO["Long-Tail Radar & Blinks v2.2 Studio"]
    WALLET["Non-Custodial Wallet Connector\n(Phantom · Solflare · Backpack)"]
  end

  Agent <--> UI
  WALLET --> BLINK
```

---

## Screenshots

### 1. Portfolio Guardian & Grounded Agent Copilot
Live Solana Mainnet portfolio inspection (`Toly Public Wallet`, `Solana Mega Treasury`, `Multi-Stable Ops Vault`, or any pasted/connected address), target-vs-actual drift bar, CoinGecko 7d sparklines, FDV/MCap overhang, GeckoTerminal DEX reserves, autonomous policy signals with citations, staged Solana Blinks, and interactive grounded Q&A.

![GeckoPilot Portfolio Guardian](docs/screenshots/01-portfolio-guardian.png)

### 2. Autonomous Agent Loop & Verifiable Execution Audit Log
Live configurable policy studio (SOL/Stable targets, drift trigger, 24h drawdown guard, max FDV/MCap ratio, minimum DEX liquidity floor, volume surge ratio, tick interval) alongside the immutable autonomous run audit log with per-run Solana slot, alerts, emitted Blinks, verifiable citations, and endpoint provenance.

![GeckoPilot Autonomous Agent Loop](docs/screenshots/02-autonomous-agent-loop.png)

### 3. Long-Tail SPL Contract Inspector & 48h OHLCV Analytics
Paste any Solana SPL contract mint to inspect CoinGecko `/coins/solana/contract/{mint}` fundamentals, interactive 48h hourly OHLCV candlesticks + volume histogram, RSI-14 & realized 24h volatility, 4-pillar deterministic risk decomposition, and top Solana DEX pools (`Meteora`, `Orca`, `Raydium`).

![GeckoPilot SPL Contract Inspector](docs/screenshots/03-spl-contract-inspector.png)

### 4. Solana Long-Tail Radar & Blinks v2.2 Studio
Live spec-compliant `GET /actions.json` & `GET/POST /api/actions/rebalance` studio showing the rendered Blink unfurl card, Jupiter vs CoinGecko spot oracle divergence check (`VERIFIED`), live serialized Solana Mainnet Jupiter `VersionedTransaction` builder, GeckoTerminal trending pools radar, and CoinGecko Solana ecosystem leaders.

![GeckoPilot Radar and Blinks Studio](docs/screenshots/04-radar-blinks-studio.png)

---

## How CoinGecko API Is Used

CoinGecko & GeckoTerminal data directly drives every risk score, policy trigger, chart, citation, and Blink oracle check in GeckoPilot:

| Endpoint | Provider | Purpose in GeckoPilot | Cache TTL |
| --- | --- | --- | --- |
| `GET /api/v3/ping` | CoinGecko | Upstream health verification (`/api/health`) | 60s |
| `GET /api/v3/coins/markets` (`category=solana-ecosystem` & batched `ids=...`) | CoinGecko | Spot USD price, Market Cap, FDV (`FDV/MCap` overhang), 24h volume (`Vol/MCap` liquidity), 1h/24h/7d returns, 7d sparklines, ATH drawdown. Seeds unified per-coin cache so portfolio, radar, and Blink oracle checks share fresh quotes. | 180s–300s |
| `GET /api/v3/coins/solana/contract/{mint}` | CoinGecko | Direct SPL contract resolution in the Token Inspector (categories, circulating vs total supply, sentiment, ATH, 30d returns, market verification). | 180s |
| `GET /api/v3/coins/{id}/ohlc?vs_currency=usd&days=7` | CoinGecko | Fallback OHLCV candle series when a token has limited hourly DEX pool history. | 240s |
| `GET /api/v2/networks/solana/tokens/multi/{mints}?include=top_pools` | GeckoTerminal | Batches up to 30 arbitrary SPL mints in 1 call -> live DEX price, on-chain `total_reserve_in_usd` (DEX TVL), 24h DEX volume, FDV, top pool DEX, and automatic `coingecko_coin_id` bridge. | 90s |
| `GET /api/v2/networks/solana/tokens/{mint}/pools` | GeckoTerminal | Top Solana DEX pools (`Raydium`, `Orca`, `Meteora`, `PumpSwap`) with pool TVL, 24h volume, and 24h buy/sell transaction flow. | 90s |
| `GET /api/v2/networks/solana/pools/{pool}/ohlcv/hour?limit=48` | GeckoTerminal | 48-hour hourly OHLCV candles driving the interactive candlestick chart, Wilder's RSI-14, and 24h realized volatility. | 120s |
| `GET /api/v2/networks/solana/trending_pools` | GeckoTerminal | Live Solana long-tail opportunity & rug/thin-liquidity radar (`BREAKOUT`, `MOMENTUM`, `THIN_LIQUIDITY`, `OVERHEATED`). | 120s |

### Rate-Limit Engineering & Attribution
- **Unified Per-Coin Cache + Request Deduplication**: `src/server/services/coingecko.ts` seeds a shared per-coin market cache from `category=solana-ecosystem` first, cutting redundant CoinGecko calls by ~85% so GeckoPilot runs smoothly even on the keyless CoinGecko Public API.
- **Demo & Pro API Key Support**: Set `COINGECKO_API_KEY` and `COINGECKO_API_TIER=demo` (sends `x-cg-demo-api-key`) or `pro` (routes to `pro-api.coingecko.com` with `x-cg-pro-api-key`) in `.env`.
- **Visible Provenance & Attribution**: Every screen displays a live **Verified Live Data Provenance** bar listing exact endpoints, fetch timestamps, cache age / latency ms, and visible **"Powered by CoinGecko API"** attribution in the header, provenance bars, Blink descriptions, and footer.

---

## How Solana Is Used

1. **Real Solana Mainnet-Beta Portfolio Inspection (`src/server/services/solana.ts`)**:
   - Calls live Solana JSON-RPC `getSlot`, `getBalance`, and `getTokenAccountsByOwner` for **both** SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) and **Token-2022** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) programs.
   - Aggregates multi-ATA balances per mint (essential for treasury wallets holding multiple USDC/USDT token accounts) and filters dust/spam mints while reporting exact unpriced SPL counts.
   - Supports instant read-only inspection of **any** valid base58 Solana address (plus 3 live curated Mainnet preset portfolios) **and** connected wallets.
2. **Official Solana Actions / Blinks v2.2 Endpoints (`src/server/routes/actions.ts`)**:
   - `GET /actions.json` returns Solana Actions routing rules with official CORS headers plus `X-Action-Version: 2.2` and `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp` (including `OPTIONS` preflights).
   - `GET /api/actions/rebalance` returns an official `ActionGetResponse` grounded in live Jupiter quote + CoinGecko spot price verification, with preset quick-swap buttons and custom `{amount}` parameter input.
   - `POST /api/actions/rebalance` validates `{ "account": "<pubkey>" }`, queries Jupiter Swap v1 (`/quote` + `/swap`), cross-checks Jupiter's implied execution price against CoinGecko's independent spot oracle (`oracleDivergencePct`), and returns an official `ActionPostResponse` containing a **real serialized base64 Solana Mainnet `VersionedTransaction`** (with a clean on-chain Memo intent fallback if a test signer lacks balance/ATA).
3. **Non-Custodial Wallet Signing (`src/client/src/lib/wallet.ts`)**:
   - Detects injected **Phantom**, **Solflare**, and **Backpack** browser wallets, inspects the user's connected Mainnet portfolio, and signs/sends Blink transactions returned by `POST /api/actions/rebalance` via `@solana/web3.js` `VersionedTransaction.deserialize`.

---

## Quick Start

**Prerequisites**: Node.js `>= 20` (verified on Node `v24.22.3`). Works **100% out of the box with ZERO API keys required** (deterministic grounded reasoning + CoinGecko public API + GeckoTerminal + Solana Mainnet-Beta RPC + keyless Jupiter Lite API).

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure environment variables
cp .env.example .env
# All keys are optional! Add COINGECKO_API_KEY for higher Demo/Pro limits,
# SOLANA_RPC_URL for Helius/QuickNode, or OPENAI_API_KEY for optional LLM polish.

# 3a. Development mode (unified single-port Express + Vite HMR on http://localhost:3000)
npm run dev

# 3b. Production build & run (cross-platform: Windows / macOS / Linux)
npm run build
npm start
```

Open **http://localhost:3000** in your browser.

### Run Automated Verification Suite

```bash
npm run typecheck   # Strict TypeScript check across shared, server, client & tests
npm test            # Unit & integration tests (risk engine, policy evaluator, cache, Solana Actions v2.2)
```

---

## Key API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | CoinGecko `/ping`, live Solana Mainnet slot, and autonomous agent status |
| `GET` | `/api/portfolio/:address` | Live Solana RPC balances enriched with CoinGecko + GeckoTerminal + Risk Matrix |
| `GET` | `/api/token/:mint` | Deep SPL contract inspection (`/coins/solana/contract/{mint}`, DEX pools, 48h OHLCV, RSI-14) |
| `GET` | `/api/radar` | GeckoTerminal Solana trending pools + CoinGecko Solana ecosystem leaders |
| `GET` | `/api/agent/state` | Autonomous agent loop status, policy config, latest run & audit history |
| `PUT` | `/api/agent/policy` | Update watch address & policy thresholds and immediately execute a verified cycle |
| `POST` | `/api/agent/tick` | Manually trigger an autonomous evaluation cycle right now |
| `POST` | `/api/agent/toggle` | Pause or resume the autonomous background scheduler |
| `POST` | `/api/agent/ask` | Ask grounded portfolio/market questions and receive cited answers |
| `GET` | `/actions.json` | Official Solana Actions v2.2 discovery manifest |
| `GET` | `/api/actions/rebalance` | Official Solana Action metadata (`ActionGetResponse`) with CoinGecko oracle check |
| `POST` | `/api/actions/rebalance` | Builds real serialized Jupiter Mainnet `VersionedTransaction` (`ActionPostResponse`) |

---

## Demo Walkthrough Script (<= 3 Minutes)

1. **[0:00 – 0:25] Hook & Problem**: Open **Portfolio Guardian** (`http://localhost:3000`). Show live Solana Mainnet wallet (`Toly Public Wallet` — 1,354.5 SOL + 1,111 SPL accounts, `$93.8K` NAV at live Mainnet slot). Point out the **Health Grade D (49/100)**, **95.3% SOL drift**, and **`BRUV` thin-liquidity `$32.9K` DEX TVL warning** caught automatically from CoinGecko + GeckoTerminal.
2. **[0:25 – 0:55] Multi-Portfolio Live Solana RPC + CoinGecko Grounding**: Switch to **`Solana Mega Treasury`** (14+ blue-chip & long-tail SPLs including SOL, TRUMP `3.4x FDV`, RAY `2.06x FDV`, RENDER, BONK, JUP, PYTH, JTO, KMNO) to show multi-ATA aggregation and real-time CoinGecko sparklines + Provenance badges.
3. **[0:55 – 1:35] Autonomous Agent Loop & Grounded Copilot**: Ask the copilot *"Why is rebalance triggered?"* — highlight the deterministic answer with exact Solana RPC / CoinGecko citations. Switch to **Autonomous Loop**, adjust a guardrail (e.g., max FDV/MCap or SOL target), click **Save & Run Autonomous Tick**, and inspect the newly appended **Verifiable Execution Audit Log** entry showing Run ID, Solana slot, alerts, emitted Blinks, and exact endpoint citations.
4. **[1:35 – 2:15] Long-Tail SPL Contract Inspector**: Switch to **SPL Inspector** (`JUP` or click `Inspect` on any token). Show live `/coins/solana/contract/{mint}` data, hover across the **48h Hourly OHLCV Candlestick Chart**, highlight **RSI-14**, **FDV/MCap `2.07x`**, **Deterministic Risk Decomposition**, and **8 live Meteora/Orca/Zerofi DEX pools**.
5. **[2:15 – 2:55] Solana Actions / Blinks v2.2 & Oracle-Verified Execution**: Click **Stage Blink Swap** -> opens **Radar & Blinks Studio**. Show the live **Blink Unfurl Card**, **CoinGecko Oracle: VERIFIED (`-0.15%` delta vs Jupiter quote)**, toggle `GET /actions.json` and `GET /api/actions/rebalance` JSON payloads (`X-Action-Version: 2.2`), and click **Test `POST /api/actions/rebalance`** to build a real serialized base64 Solana Mainnet Jupiter `VersionedTransaction` live on screen!

---

## License

MIT License © 2026 `Xiaobocai08` (`@Agrman08`).
