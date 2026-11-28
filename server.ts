import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = parseInt(process.argv[portFlagIndex + 1], 10);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  return parseInt(process.env.PORT || '3000', 10);
}

const app = express();
const PORT = resolvePort();

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'nbe-rcsa-platform' });
});

const dynamicAppRouter = express.Router();
let bootstrapError: Error | null = null;

async function bootstrapServices() {
  const { initDatabase } = await import('./src/server/db.js');
  initDatabase();

  const { apiRouter } = await import('./src/server/api.js');
  dynamicAppRouter.use('/api', apiRouter);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false as const,
        ws: false as const,
        watch: null,
      },
      appType: 'spa',
    });
    dynamicAppRouter.use(vite.middlewares);
    console.log('[Server] Vite middleware mounted in development mode (HMR disabled)');
  } else {
    dynamicAppRouter.use(express.static(path.resolve(__dirname, 'dist')));
    dynamicAppRouter.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
    console.log('[Server] Serving production static assets from dist/');
  }
}

const readyPromise = bootstrapServices().catch((err) => {
  bootstrapError = err instanceof Error ? err : new Error(String(err));
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});

app.use(async (req, res, next) => {
  await readyPromise;
  if (bootstrapError) {
    res.status(500).json({ error: 'Server failed to initialize' });
    return;
  }
  dynamicAppRouter(req, res, next);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] NBE RCSA Platform running at http://localhost:${PORT}`);
});
