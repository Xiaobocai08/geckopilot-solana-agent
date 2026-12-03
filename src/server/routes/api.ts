import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { PRESET_WALLETS, QUICK_INSPECT_MINTS, SOL_MINT, USDC_MINT } from '../../shared/tokens.js';
import { agentService, getPublicBaseUrl } from '../services/agent.js';
import { pingCoinGecko } from '../services/coingecko.js';
import { getOracleCheckedJupiterQuote } from '../services/jupiter.js';
import {
  fetchLongTailRadar,
  getSolanaSlot,
  inspectSolanaPortfolio,
  inspectTokenContract,
  isValidSolanaAddress,
} from '../services/solana.js';

export const apiRouter = Router();

const policyPatchSchema = z.object({
  watchAddress: z.string().min(32).max(50).optional(),
  intervalSeconds: z.number().min(30).max(3600).optional(),
  targetSolPct: z.number().min(0).max(100).optional(),
  targetStablePct: z.number().min(0).max(100).optional(),
  rebalanceDriftPct: z.number().min(2).max(50).optional(),
  drawdownGuardPct: z.number().min(1).max(50).optional(),
  maxFdvMcapRatio: z.number().min(1.1).max(20).optional(),
  minDexLiquidityUsd: z.number().min(10_000).max(50_000_000).optional(),
  volumeSurgeMinRatio: z.number().min(0.05).max(5).optional(),
});

const askSchema = z.object({
  question: z.string().min(2).max(500),
  address: z.string().optional(),
});

apiRouter.get('/health', async (_req: Request, res: Response) => {
  try {
    const [cg, sol] = await Promise.all([
      pingCoinGecko().catch((err: unknown) => ({
        ok: false,
        message: err instanceof Error ? err.message : 'CoinGecko unreachable',
        provenance: null,
      })),
      getSolanaSlot().catch(() => ({ slot: 0, provenance: null })),
    ]);

    const state = agentService.getState();
    res.json({
      ok: true,
      service: 'GeckoPilot',
      timestamp: new Date().toISOString(),
      coingecko: cg,
      solana: {
        slot: sol.slot,
        network: 'mainnet-beta',
        provenance: sol.provenance,
      },
      agent: {
        running: state.running,
        totalRuns: state.totalRuns,
        watchAddress: state.policy.watchAddress,
        nextTickAt: state.nextTickAt,
      },
      presets: PRESET_WALLETS,
      quickInspectMints: QUICK_INSPECT_MINTS,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Health check failed' });
  }
});

apiRouter.get('/portfolio/:address', async (req: Request, res: Response) => {
  try {
    const address = String(req.params.address || '').trim();
    if (!isValidSolanaAddress(address)) {
      res.status(400).json({ error: 'Invalid Solana Mainnet wallet address (must be valid base58 public key)' });
      return;
    }
    const policy = agentService.getState().policy;
    const snapshot = await inspectSolanaPortfolio(address, policy);
    res.json(snapshot);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to inspect Solana portfolio',
    });
  }
});

apiRouter.get('/token/:mint', async (req: Request, res: Response) => {
  try {
    const mint = String(req.params.mint || '').trim();
    if (!isValidSolanaAddress(mint)) {
      res.status(400).json({ error: 'Invalid SPL token mint address' });
      return;
    }
    const inspection = await inspectTokenContract(mint);
    res.json(inspection);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to inspect SPL token contract',
    });
  }
});

apiRouter.get('/radar', async (_req: Request, res: Response) => {
  try {
    const policy = agentService.getState().policy;
    const radar = await fetchLongTailRadar(policy.volumeSurgeMinRatio);
    res.json(radar);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load Solana long-tail radar',
    });
  }
});

apiRouter.get('/agent/state', (_req: Request, res: Response) => {
  res.json(agentService.getState());
});

apiRouter.put('/agent/policy', async (req: Request, res: Response) => {
  try {
    const parsed = policyPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid policy payload', issues: parsed.error.issues });
      return;
    }
    const result = await agentService.updatePolicy(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update policy' });
  }
});

apiRouter.post('/agent/tick', async (_req: Request, res: Response) => {
  try {
    const run = await agentService.runTick('manual');
    res.json({ run, state: agentService.getState() });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Autonomous tick failed' });
  }
});

apiRouter.post('/agent/toggle', (req: Request, res: Response) => {
  const enable = req.body?.running;
  const current = agentService.getState().running;
  const next = typeof enable === 'boolean' ? enable : !current;
  if (next) agentService.start();
  else agentService.stop();
  res.json(agentService.getState());
});

apiRouter.post('/agent/ask', async (req: Request, res: Response) => {
  try {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a question (2-500 characters)' });
      return;
    }
    const answer = await agentService.askAgent(parsed.data.question, parsed.data.address);
    res.json(answer);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Agent Q&A failed' });
  }
});

apiRouter.get('/blink-preview', async (req: Request, res: Response) => {
  try {
    const inputMint = String(req.query.inputMint || SOL_MINT).trim();
    const outputMint = String(req.query.outputMint || USDC_MINT).trim();
    const amountRaw = Number(req.query.amount || 0.25);
    const amount = Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 0.25;
    const slippageBps = Math.min(500, Math.max(10, Number(req.query.slippageBps || 50)));

    if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
      res.status(400).json({ error: 'Invalid mint address' });
      return;
    }

    const { quote } = await getOracleCheckedJupiterQuote({
      inputMint,
      outputMint,
      amountUi: amount,
      slippageBps,
    });

    const baseUrl = getPublicBaseUrl();
    const actionPath = `/api/actions/rebalance?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${amount}&slippageBps=${slippageBps}`;
    const actionUrl = `${baseUrl}${actionPath}`;

    res.json({
      actionPath,
      actionUrl,
      solanaActionUri: `solana-action:${actionUrl}`,
      dialToUrl: `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}`,
      quote,
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch Blink preview quote' });
  }
});
