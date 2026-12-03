import { Router, type Request, type Response } from 'express';
import { SOL_MINT, USDC_MINT, KNOWN_TOKEN_BY_MINT } from '../../shared/tokens.js';
import { getPublicBaseUrl } from '../services/agent.js';
import { buildJupiterBlinkTransaction, getOracleCheckedJupiterQuote } from '../services/jupiter.js';
import { isValidSolanaAddress } from '../services/solana.js';

/**
 * Official Solana Actions / Blinks v2.2 CORS + Specification Headers
 * https://solana.com/docs/advanced/actions
 */
export const ACTIONS_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.2',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

function applyActionHeaders(res: Response): void {
  for (const [k, v] of Object.entries(ACTIONS_CORS_HEADERS)) {
    res.setHeader(k, v);
  }
}

export const actionsRouter = Router();

actionsRouter.options('/actions.json', (_req, res) => {
  applyActionHeaders(res);
  res.status(204).end();
});

actionsRouter.get('/actions.json', (_req, res) => {
  applyActionHeaders(res);
  res.json({
    rules: [
      { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
      { pathPattern: '/rebalance', apiPath: '/api/actions/rebalance' },
    ],
  });
});

actionsRouter.options('/api/actions/rebalance', (_req, res) => {
  applyActionHeaders(res);
  res.status(204).end();
});

actionsRouter.get('/api/actions/rebalance', async (req: Request, res: Response) => {
  applyActionHeaders(res);
  try {
    const inputMint = String(req.query.inputMint || SOL_MINT).trim();
    const outputMint = String(req.query.outputMint || USDC_MINT).trim();
    const amountRaw = Number(req.query.amount || 0.25);
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 0.25;
    const slippageBps = Math.min(500, Math.max(10, Number(req.query.slippageBps || 50)));
    const reason = String(req.query.reason || 'autonomous_rebalance').replace(/[^a-z0-9_-]/gi, '');

    if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
      res.status(400).json({ message: 'Invalid inputMint or outputMint Solana address' });
      return;
    }

    const baseUrl = getPublicBaseUrl();
    const inKnown = KNOWN_TOKEN_BY_MINT.get(inputMint);
    const outKnown = KNOWN_TOKEN_BY_MINT.get(outputMint);

    let quoteLine = `Swap ${amount} ${inKnown?.symbol || 'SPL'} -> ${outKnown?.symbol || 'USDC'} via Jupiter with CoinGecko oracle verification.`;
    let inSym = inKnown?.symbol || inputMint.slice(0, 6);
    let outSym = outKnown?.symbol || outputMint.slice(0, 6);

    try {
      const { quote } = await getOracleCheckedJupiterQuote({
        inputMint,
        outputMint,
        amountUi: amount,
        slippageBps,
      });
      inSym = quote.inputSymbol;
      outSym = quote.outputSymbol;
      const cgSpotStr = quote.coingeckoInputPriceUsd
        ? `CoinGecko spot $${quote.coingeckoInputPriceUsd < 0.01 ? quote.coingeckoInputPriceUsd.toFixed(6) : quote.coingeckoInputPriceUsd.toFixed(2)}`
        : 'CoinGecko verified';
      const deltaStr =
        quote.oracleDivergencePct !== null
          ? `Oracle delta: ${quote.oracleDivergencePct >= 0 ? '+' : ''}${quote.oracleDivergencePct.toFixed(2)}% [${quote.oracleStatus}]`
          : `Price impact: ${quote.jupiterPriceImpactPct}%`;
      quoteLine = `Swap ${amount} ${inSym} -> ~${quote.outputAmountUi.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${outSym} via ${quote.routeLabels.join(' + ') || 'Jupiter'}. ${cgSpotStr} · ${deltaStr}. Powered by CoinGecko API.`;
    } catch {
      // Keep clean default quoteLine if upstream quote times out
    }

    const presetAmounts =
      inSym === 'SOL'
        ? [0.1, 0.25, 1]
        : inSym === 'USDC' || inSym === 'USDT'
          ? [25, 100, 500]
          : [amount, Number((amount * 2).toFixed(4))];

    const baseHref = `/api/actions/rebalance?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&slippageBps=${slippageBps}&reason=${encodeURIComponent(reason)}`;

    res.json({
      type: 'action',
      icon: `${baseUrl}/geckopilot-icon.svg`,
      title: `GeckoPilot: Rebalance ${inSym} -> ${outSym}`,
      description: quoteLine,
      label: `Swap ${amount} ${inSym}`,
      links: {
        actions: [
          ...presetAmounts.map((amt) => ({
            type: 'transaction',
            label: `${amt} ${inSym}`,
            href: `${baseHref}&amount=${amt}`,
          })),
          {
            type: 'transaction',
            label: `Custom ${inSym}`,
            href: `${baseHref}&amount={amount}`,
            parameters: [
              {
                name: 'amount',
                label: `Amount of ${inSym} to swap`,
                required: true,
              },
            ],
          },
        ],
      },
    });
  } catch (err) {
    res.status(500).json({ message: err instanceof Error ? err.message : 'Failed to build Solana Action metadata' });
  }
});

actionsRouter.post('/api/actions/rebalance', async (req: Request, res: Response) => {
  applyActionHeaders(res);
  try {
    const account = String(req.body?.account || '').trim();
    if (!account || !isValidSolanaAddress(account)) {
      res.status(400).json({ message: 'Valid Solana signer public key is required in JSON body { "account": "..." }' });
      return;
    }

    const inputMint = String(req.query.inputMint || SOL_MINT).trim();
    const outputMint = String(req.query.outputMint || USDC_MINT).trim();
    const amountRaw = Number(req.query.amount || 0.25);
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 0.25;
    const slippageBps = Math.min(500, Math.max(10, Number(req.query.slippageBps || 50)));

    if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
      res.status(400).json({ message: 'Invalid inputMint or outputMint address' });
      return;
    }

    const built = await buildJupiterBlinkTransaction({
      userPublicKey: account,
      inputMint,
      outputMint,
      amountUi: amount,
      slippageBps,
    });

    res.json({
      type: 'transaction',
      transaction: built.transaction,
      message: built.message,
      // Additional non-breaking metadata for GeckoPilot Blinks Studio verification
      geckopilot: {
        mode: built.mode,
        quote: built.quote,
      },
    });
  } catch (err) {
    res.status(500).json({
      message: err instanceof Error ? err.message : 'Failed to construct Solana Action transaction',
    });
  }
});
