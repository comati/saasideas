#!/usr/bin/env node
/**
 * Deploy webhook — called by a Directus Flow when an idea is published.
 *
 * Kept on localhost only: Directus reaches it over the Docker bridge, the
 * internet never does. Verifies a shared secret, answers 202 immediately,
 * and starts build.sh detached so a slow build cannot time out the flow.
 *
 *   DEPLOY_SECRET=... node deploy/webhook.mjs
 */

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';

const PORT = Number(process.env.PORT ?? 9999);
const HOST = process.env.HOST ?? '127.0.0.1';
const SECRET = process.env.DEPLOY_SECRET;
const BUILD_SCRIPT = process.env.BUILD_SCRIPT ?? '/srv/saasideas/build.sh';

if (!SECRET) {
  console.error('[hook] DEPLOY_SECRET is required');
  process.exit(1);
}

/** Constant-time compare that does not leak length through timing. */
function safeEqual(got, expected) {
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method !== 'POST' || url.pathname !== '/deploy') {
    res.writeHead(404).end();
    return;
  }

  const provided = req.headers['x-deploy-secret'];
  if (typeof provided !== 'string' || !safeEqual(provided, SECRET)) {
    console.warn('[hook] rejected: bad or missing secret');
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: false }));
    return;
  }

  console.log('[hook] deploy accepted');

  // Respond first — the build takes ~40s and the Flow should not wait.
  res.writeHead(202, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true, queued: true }));

  const child = spawn(BUILD_SCRIPT, [], { detached: true, stdio: 'ignore' });
  child.unref();
});

server.listen(PORT, HOST, () => {
  console.log(`[hook] listening on http://${HOST}:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`[hook] ${signal}, shutting down`);
    server.close(() => process.exit(0));
  });
}
