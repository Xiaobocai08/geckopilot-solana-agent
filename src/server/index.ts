import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { initHttpTransport } from './lib/http.js';
import { actionsRouter } from './routes/actions.js';
import { apiRouter } from './routes/api.js';
import { agentService } from './services/agent.js';

initHttpTransport();

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Mount Solana Actions / Blinks routes BEFORE generic cors() so OPTIONS preflights
  // preserve X-Action-Version: 2.2 and X-Blockchain-Ids headers per Actions spec.
  app.use(actionsRouter);

  app.use(cors());

  // Core GeckoPilot API routes
  app.use('/api', apiRouter);

  return app;
}

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const app = createApp();

  if (isProd) {
    const clientDist = path.resolve(process.cwd(), 'dist', 'client');
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/|\/actions\.json).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(process.cwd(), 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get(/^(?!\/api\/|\/actions\.json).*/, async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'src', 'client', 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  app.listen(port, () => {
    console.log(`[GeckoPilot] Server listening on http://localhost:${port} (${isProd ? 'production' : 'dev'})`);
    if (process.env.AGENT_AUTO_START !== 'false') {
      agentService.start();
      console.log(`[GeckoPilot] Autonomous Agent loop started for ${agentService.getState().policy.watchAddress}`);
    }
  });
}

// Only start HTTP listener when executed directly (not when imported in tests)
const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('[GeckoPilot] Fatal startup error:', err);
    process.exit(1);
  });
}
