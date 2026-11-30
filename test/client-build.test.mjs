import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

async function* files(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* files(path);
    else if (item.isFile()) yield path;
  }
}

test('built client excludes the server-only token environment variable', async () => {
  const name = Buffer.from('AUTO_TRADER_READ_TOKEN');
  let clientChunks = 0;
  for await (const path of files('build/client')) {
    if (path.endsWith('.js')) clientChunks++;
    assert.ok(!(await readFile(path)).includes(name), `Private environment name in ${path}`);
  }
  assert.ok(clientChunks > 0, 'adapter produced client JavaScript');

  let configuredOnServer = false;
  for await (const path of files('build/server')) {
    if (path.endsWith('.js') && (await readFile(path)).includes(name)) configuredOnServer = true;
  }
  assert.ok(configuredOnServer, 'built server reads the private environment variable');
});

test('built origin serves health without Access and protects pages and assets no-store', async () => {
  const issuer = 'https://fixture.cloudflareaccess.com';
  const audience = 'fixture-application';
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...await exportJWK(publicKey), kid: 'fixture-key', alg: 'RS256' };
  const assertion = await new SignJWT({ email: 'operator@example.invalid' })
    .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
    .setIssuer(issuer).setAudience(audience).setExpirationTime('5m').sign(privateKey);
  const preload = `globalThis.fetch = async (url) => {
    if (String(url) !== ${JSON.stringify(issuer + '/cdn-cgi/access/certs')}) {
      throw new Error('Unexpected network request in the fixture server');
    }
    return Response.json({ keys: [${JSON.stringify(jwk)}] });
  };`;
  const module = 'data:text/javascript,' + encodeURIComponent(preload);
  const child = spawn(process.execPath, ['--import', module, 'server.mjs'], {
    env: {
      ...process.env, PORT: '0', HOST: '127.0.0.1', AT_SCORES_DEV: '',
      AUTO_TRADER_URL: 'https://trader.example.invalid', AUTO_TRADER_READ_TOKEN: 'fixture-only',
      CF_ACCESS_TEAM_DOMAIN: 'fixture.cloudflareaccess.com', CF_ACCESS_AUD: 'fixture-application',
      CF_ACCESS_ALLOWED_EMAILS: 'operator@example.invalid',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  try {
    const origin = await new Promise((resolve, reject) => {
      let output = '';
      const timeout = setTimeout(() => reject(new Error('Origin startup timed out')), 8_000);
      child.once('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Origin exited with status ${code}`));
      });
      child.stdout.on('data', (chunk) => {
        output += chunk;
        const address = output.match(/Listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
        if (address) {
          clearTimeout(timeout);
          resolve(address);
        }
      });
    });
    const health = await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(5_000) });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('cache-control'), 'no-store');
    assert.equal(await health.text(), 'ok\n');
    const headHealth = await fetch(`${origin}/healthz`, { method: 'HEAD', signal: AbortSignal.timeout(5_000) });
    assert.equal(headHealth.status, 200);
    const healthWrite = await fetch(`${origin}/healthz`, { method: 'POST', signal: AbortSignal.timeout(5_000) });
    assert.equal(healthWrite.status, 405);
    assert.equal(healthWrite.headers.get('allow'), 'GET, HEAD');

    const page = await fetch(`${origin}/`, { signal: AbortSignal.timeout(5_000) });
    assert.equal(page.status, 401);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(await page.text(), 'Access denied');

    const dir = 'build/client/_app/immutable/entry';
    const asset = (await readdir(dir)).find((name) => name.endsWith('.js'));
    assert.ok(asset);
    const url = `${origin}/_app/immutable/entry/${asset}`;
    const unsigned = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    assert.equal(unsigned.status, 401);
    assert.equal(unsigned.headers.get('cache-control'), 'no-store');

    const headers = { 'Cf-Access-Jwt-Assertion': assertion };
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5_000) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok((await response.arrayBuffer()).byteLength > 0);
    const write = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(5_000) });
    assert.equal(write.status, 405);
    assert.equal(write.headers.get('cache-control'), 'no-store');
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
});
