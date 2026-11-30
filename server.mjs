import { createServer } from 'node:http';
import { accessVerifier } from './src/lib/server/access.ts';
import onHeaders from 'on-headers';
import { readConfig } from './src/lib/server/config.ts';

const config = readConfig(process.env);
const verifyAssetAccess = accessVerifier(config);
const { handler } = await import('./build/handler.js');

const server = createServer(async (request, response) => {
  onHeaders(response, () => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
  });
  // Adapter-node serves built assets directly, before SvelteKit calls its hooks.
  // sirv decodes URL paths before matching, including percent-encoded asset names.
  const rawPath = request.url.split('?', 1)[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    response.writeHead(400).end('Bad request');
    return;
  }
  // Liveness for the container runtime: a fixed answer with no Access check and
  // no upstream call. It exposes nothing, so it is the only route served without
  // an assertion.
  if (pathname === '/healthz') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok\n');
    return;
  }
  if (pathname.startsWith('/_app/')) {
    const assertion = request.headers['cf-access-jwt-assertion'];
    if (typeof assertion !== 'string' || !(await verifyAssetAccess(assertion))) {
      response.writeHead(401).end('Access denied');
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
      return;
    }
  }
  handler(request, response);
});
const host = process.env.HOST || '127.0.0.1';
server.listen(Number(process.env.PORT || 8080), host, () => {
  const { port } = server.address();
  const address = host.includes(':') ? `[${host}]` : host;
  console.log(`Listening on http://${address}:${port}`);
});
