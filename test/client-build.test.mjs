import assert from 'node:assert/strict';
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
