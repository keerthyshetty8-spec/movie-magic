import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/routes.ts';
import { addLog, getStore } from './server/store.ts';

dotenv.config();

const NOOP_VITE_CLIENT_SHIM = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay extends HTMLElement {}
`;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  const PORT =
    envPort && (!nginxPort || envPort !== nginxPort)
      ? envPort
      : Number(process.env.DEFAULT_APP_PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Initialize data store on boot
  getStore();

  // Mount API routes
  app.use('/api', createApiRouter());

  // Unmatched /api route JSON 404
  app.use('/api', (_req: express.Request, res: express.Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Error handler for API routes
  app.use('/api', (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    addLog('error', 'api', err.message || 'Unhandled API error');
    res.status(500).json({ error: 'Internal server error.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const isHostedPreview =
      Boolean(process.env.NGINX_PORT) ||
      (Boolean(process.env.APP_URL) &&
        !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(process.env.APP_URL || ''));
    const hmrDisabled = process.env.DISABLE_HMR === 'true' || isHostedPreview;

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(NOOP_VITE_CLIENT_SHIM);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : undefined,
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    addLog('info', 'server', `Movie Magic server listening on http://0.0.0.0:${PORT}`);
    console.log(`Movie Magic running at http://localhost:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  addLog('error', 'process', `Unhandled rejection: ${msg}`);
  console.error('Unhandled rejection:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start Movie Magic server:', err);
  process.exit(1);
});
