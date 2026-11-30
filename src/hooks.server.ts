import { dev } from '$app/environment';
import { env } from '$env/dynamic/private';
import type { Handle, ServerInit } from '@sveltejs/kit';
import { accessVerifier } from '$lib/server/access';
import { readConfig } from '$lib/server/config';

let bypassAccess = false;
let verify: ReturnType<typeof accessVerifier> | undefined;

export const init: ServerInit = () => {
  const config = readConfig(env, dev);
  bypassAccess = config.dev;
  verify = bypassAccess ? undefined : accessVerifier(config);
};

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export const handle: Handle = async ({ event, resolve }) => {
  const authorized = bypassAccess
    ? event.getClientAddress() === '127.0.0.1' && event.url.hostname === '127.0.0.1'
    : await verify?.(event.request.headers.get('Cf-Access-Jwt-Assertion'));
  if (!authorized) return new Response('Access denied', { status: 401, headers });
  if (event.request.method !== 'GET' && event.request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
  }
  const response = await resolve(event);
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
  return result;
};
