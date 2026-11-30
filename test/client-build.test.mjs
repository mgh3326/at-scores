import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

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

test('built origin protects pages and marks pages and compiled assets no-store', async () => {
  const child = spawn(process.execPath, ['server.mjs'], {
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
    const page = await fetch(`${origin}/`, { signal: AbortSignal.timeout(5_000) });
    assert.equal(page.status, 401);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(await page.text(), 'Access denied');

    const dir = 'build/client/_app/immutable/entry';
    const asset = (await readdir(dir)).find((name) => name.endsWith('.js'));
    assert.ok(asset);
    const response = await fetch(`${origin}/_app/immutable/entry/${asset}`, { signal: AbortSignal.timeout(5_000) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    await response.arrayBuffer();
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
});
