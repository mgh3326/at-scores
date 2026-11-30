import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { expect, it, vi } from 'vitest';
import { readConfig } from '../src/lib/server/config';
import { handle, init } from '../src/hooks.server';
import { testEnv } from './config';

vi.mock('$env/dynamic/private', () => ({ env: process.env }));
vi.mock('$app/environment', () => ({ dev: false }));

const issuer = 'https://' + testEnv.CF_ACCESS_TEAM_DOMAIN;

it('passes only signed, current assertions for the configured application and identity', async () => {
  for (const [name, value] of Object.entries(testEnv)) vi.stubEnv(name, value);
  const pair = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...await exportJWK(pair.publicKey), kid: 'fixture-key', alg: 'RS256' };
  const fetchKeys = vi.fn(async (url: string) => {
    expect(url).toBe(issuer + '/cdn-cgi/access/certs');
    return Response.json({ keys: [jwk] });
  });
  vi.stubGlobal('fetch', fetchKeys);
  await init();

  const now = Math.floor(Date.now() / 1000);
  const token = (overrides = {}) => new SignJWT({
    iss: issuer, aud: ['elsewhere', testEnv.CF_ACCESS_AUD], exp: now + 120, nbf: now - 60,
    email: 'OPERATOR@example.invalid', ...overrides,
  }).setProtectedHeader({ alg: 'RS256', kid: 'fixture-key' }).sign(pair.privateKey);

  const resolve = vi.fn(async () => new Response('page', {
    headers: { 'Cache-Control': 'public, max-age=600' },
  }));
  const check = async (assertion?: string, method = 'GET') => {
    const headers = new Headers({ 'Cf-Access-Authenticated-User-Email': 'operator@example.invalid' });
    if (assertion) headers.set('Cf-Access-Jwt-Assertion', assertion);
    const url = new URL('https://scores.example.invalid/watch');
    const event = { request: new Request(url, { method, headers }), url } as Parameters<typeof handle>[0]['event'];
    const response = await handle({ event, resolve });
    expect(response.headers.get('cache-control')).toBe('no-store');
    return response.status;
  };
  const valid = await token();
  expect(await check(valid)).toBe(200);
  for (const bad of [
    await token({ exp: 0 }),
    await token({ aud: 'wrong-audience' }),
    await token({ iss: 'https://another.cloudflareaccess.com' }),
    await token({ email: 'unknown@example.invalid' }),
    await token({ nbf: now + 120 }),
    await token({ exp: undefined }),
    valid.split('.').slice(0, 2).join('.') + '.AQ',
    undefined,
  ]) expect(await check(bad)).toBe(401);
  expect(await check(valid, 'POST')).toBe(405);
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(fetchKeys).toHaveBeenCalledTimes(1);
});

it('rejects partial configuration and a production bypass', () => {
  expect(() => readConfig({ ...testEnv, CF_ACCESS_AUD: undefined })).toThrow();
  expect(() => readConfig({ ...testEnv, CF_ACCESS_ALLOWED_EMAILS: '*@example.invalid' })).toThrow();
  expect(() => readConfig({ ...testEnv, AT_SCORES_DEV: '1' })).toThrow();
});

it('accepts HTTPS or a loopback HTTP upstream and refuses other HTTP upstreams', () => {
  expect(readConfig({ ...testEnv, AUTO_TRADER_URL: 'http://127.0.0.1:8000' }).upstream).toBe('http://127.0.0.1:8000');
  expect(readConfig({ ...testEnv, AUTO_TRADER_URL: 'http://[::1]:8000' }).upstream).toBe('http://[::1]:8000');
  expect(() => readConfig({ ...testEnv, AUTO_TRADER_URL: 'http://trader.example.invalid' })).toThrow();
  expect(() => readConfig({ ...testEnv, AUTO_TRADER_URL: 'http://localhost:8000' })).toThrow();
  expect(() => readConfig({ ...testEnv, AUTO_TRADER_URL: 'http://10.0.0.5:8000' })).toThrow();
});
