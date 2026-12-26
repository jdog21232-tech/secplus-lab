// Tiny static server for Render's free Web Service tier (also fine locally: npm run build && npm start).
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const port = Number(process.env.PORT) || 3000;
const startedAt = Date.now();

const app = express();
app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  );
  next();
});

app.get('/healthz', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) });
});

app.use(
  express.static(distDir, {
    index: false,
    setHeaders(res, filePath) {
      // Vite fingerprints everything under /assets, so it can be cached for a year.
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }),
);

app.get('*', (req, res) => {
  // A missing file under /assets (or any path with a file extension) is a real 404, not a page.
  if (req.path.startsWith('/assets/') || path.extname(req.path)) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  const indexFile = path.join(distDir, 'index.html');
  if (!existsSync(indexFile)) {
    res.status(503).type('text/plain').send('Build output not found. Run "npm run build" first.');
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(indexFile);
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`SecPlus Lab listening on http://localhost:${port}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
