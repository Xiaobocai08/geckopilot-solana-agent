# Superteam Earn Submission — `Long Tail: AI Agents with Coingecko Data`

Copy-paste each field below directly into the Superteam Earn **Submit Now** form.

---

### 1. Link to Your Submission `*`
```text
https://github.com/Xiaobocai08/geckopilot-solana-agent
```
*(Optional: if you also deploy GeckoPilot to Railway/Render/Fly.io, you can swap this field to the live deployed URL while keeping the GitHub URL in field #2.)*

---

### 2. Public GitHub Repository `*`
```text
https://github.com/Xiaobocai08/geckopilot-solana-agent
```

---

### 3. Demo Video (<= 3 min) `*`
Upload the verified 1080p HD H.264 MP4 recorded at:
```text
demo/geckopilot-demo.mp4
```
to **YouTube (Unlisted/Public)**, **Loom**, or **X**, and paste the public video link here.

---

### 4. Project Name and One-Line Pitch `*`
```text
GeckoPilot — Autonomous Solana Long-Tail Portfolio Guardian & Rebalance Agent grounded in live CoinGecko & GeckoTerminal data, executable via oracle-verified Solana Actions (Blinks v2.2).
```

---

### 5. What Role Does CoinGecko API Play in Your Project? `*`
```text
CoinGecko API v3 and GeckoTerminal Solana DEX API v2 are the authoritative market-intelligence backbone that drives every autonomous policy decision, risk grade, chart, citation, and Blink oracle check in GeckoPilot:

1. Portfolio & Long-Tail Risk Scoring: Uses CoinGecko /api/v3/coins/markets (spot USD price, Market Cap, FDV/MCap unlock overhang ratio, 24h Vol/MCap liquidity turnover, 1h/24h/7d returns, 7d sparklines, ATH drawdown) combined with GeckoTerminal /api/v2/networks/solana/tokens/multi/{mints}?include=top_pools (batch-resolving up to 30 arbitrary SPL mints in one request for on-chain DEX reserve TVL, 24h DEX volume, and automatic mint-to-coingecko_coin_id mapping).
2. Direct SPL Contract & OHLCV Analytics: Uses CoinGecko /api/v3/coins/solana/contract/{mint} + /api/v3/coins/{id}/ohlc alongside GeckoTerminal /networks/solana/tokens/{mint}/pools and /pools/{pool}/ohlcv/hour?limit=48 to render interactive 48h OHLCV candlestick charts, calculate Wilder's RSI-14 and 24h realized volatility, and surface real Meteora/Orca/Raydium pool depth.
3. Autonomous Opportunity & Rug Radar: Polls GeckoTerminal /networks/solana/trending_pools on every autonomous agent tick to classify live Solana pools into BREAKOUT, MOMENTUM, THIN_LIQUIDITY, and OVERHEATED signals.
4. Oracle Sanity Check on Solana Blinks: Before emitting any Jupiter swap transaction, GeckoPilot cross-checks Jupiter's implied output against CoinGecko's independent spot USD price (oracleDivergencePct -> VERIFIED vs SLIPPAGE_WARNING).
5. Production Rate-Limit Engineering & Attribution: Implements a unified per-coin TTL cache seeded from category=solana-ecosystem (~85% fewer upstream calls), in-flight deduplication, stale-while-error fallback, optional CoinGecko Demo/Pro API key headers (x-cg-demo-api-key / x-cg-pro-api-key), visible "Powered by CoinGecko API" attribution, and per-screen Verified Live Data Provenance badges citing exact endpoints and timestamps.
```

---

### 6. How Does Your Project Use Solana? `*`
```text
GeckoPilot is deeply native to Solana Mainnet-Beta across portfolio telemetry, contract inspection, wallet signing, and Solana Actions / Blinks v2.2 execution:

1. Live Solana Mainnet-Beta JSON-RPC Portfolio Inspection: Queries getSlot, getBalance, and getTokenAccountsByOwner for both the SPL Token program and Token-2022 program, aggregates multi-ATA balances per mint (critical for treasuries holding multiple USDC/USDT token accounts), filters dust/spam mints, and supports instant read-only inspection of any valid Solana address (plus 3 live Mainnet preset portfolios) or a connected wallet.
2. Official Solana Actions / Blinks v2.2 Specification: Serves GET /actions.json and OPTIONS/GET/POST /api/actions/rebalance with full Actions CORS headers, X-Action-Version: 2.2, and X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp. GET returns official ActionGetResponse cards grounded in live CoinGecko spot + Jupiter quotes; POST validates { "account": "<pubkey>" } and constructs a real serialized base64 Solana Mainnet Jupiter Swap v1 VersionedTransaction (with a verifiable Solana Memo intent fallback if a test account lacks balance/ATA).
3. Non-Custodial Wallet Execution: Detects injected Phantom, Solflare, and Backpack wallets in the browser so users can inspect their own Mainnet portfolio and sign/send oracle-verified Blink rebalance transactions via @solana/web3.js VersionedTransaction.deserialize.
```

---

### 7. Team Members' X Handles `*`
```text
@Agrman08
```

---

### 8. Optional Tweet Draft for `@Agrman08`
```text
Just shipped GeckoPilot for @SuperteamEarn's "Long Tail: AI Agents with CoinGecko Data" track!

An autonomous Solana portfolio guardian & rebalance agent that:
- Scans live Solana Mainnet SPL + Token-2022 portfolios
- Scores FDV overhang, thin DEX TVL & 48h OHLCV/RSI using @coingecko API + @GeckoTerminal
- Runs a deterministic autonomous loop with verifiable endpoint citations (zero hallucinations, zero API keys required)
- Emits oracle-verified Solana Actions / Blinks v2.2 (real Jupiter VersionedTransactions cross-checked vs CoinGecko spot)

Code: https://github.com/Xiaobocai08/geckopilot-solana-agent

Powered by CoinGecko API.
```
