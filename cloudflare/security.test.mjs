import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import { cloudflareOnly } from '../backend/src/middleware/cloudflare.js';

const origin = 'https://spa.anujtewari.net';
const ip = '192.0.2.1';
const allow = { limit: async () => ({ success: true }) };
const env = {
  ORIGIN_SECRET: 'a'.repeat(40), COOKIE_SECRET: 'b'.repeat(40),
  TURNSTILE_SECRET: 'mock', SITE_KEY: 'mock', READS: allow, WRITES: allow
};
function call(path, cookie = '', post = false, config = env) {
  const body = post ? JSON.stringify({ token: 'test' }) : undefined;
  return worker.fetch(new Request(origin + '/api/' + path, {
    method: post ? 'POST' : 'GET', body,
    headers: { Origin: origin, Cookie: cookie, 'CF-Connecting-IP': ip,
      'X-Access-Key': 'example', 'Content-Length': String(body?.length || 0) }
  }), config);
}
function guard(headers) {
  const res = { locals: {}, status(code) { return { json: () => code }; } };
  return cloudflareOnly(env.ORIGIN_SECRET)({ get: name => headers.get(name) || undefined },
    res, () => res.locals.clientIP);
}

test('direct API access is rejected', () => {
  assert.equal(guard(new Headers()), 403);
  assert.equal(guard(new Headers({ 'X-Spa-Origin': 'x'.repeat(40), 'X-Spa-Client': ip })), 403);
});
test('missing verification blocks reads and writes', async () => {
  assert.equal((await call('status')).status, 403);
  assert.equal((await call('sessions/start', '', true)).status, 403);
  assert.equal((await call('status', '', false, { ...env, COOKIE_SECRET: '' })).status, 503);
});
test('write budget independent from polling', async () => {
  const config = { ...env, WRITES: { limit: async () => ({ success: false }) } };
  assert.equal((await call('verification', '', true, config)).status, 429);
  assert.equal((await call('verification', '', false, config)).status, 200);
});
test('only matching Turnstile checks yield a short-lived cookie', async t => {
  const result = { hostname: 'other.invalid', action: 'spa_access', success: true };
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(result));
  const verify = () => call('verification', '', true);
  assert.equal((await verify()).status, 403);
  result.hostname = 'spa.anujtewari.net';
  result.success = false;
  assert.equal((await verify()).status, 403);
  result.success = true;
  const header = (await verify()).headers.get('set-cookie');
  assert.match(header, /Secure; HttpOnly; SameSite=Strict/);
  const cookie = header.split(';')[0];
  assert.equal((await call('status', cookie + 'x')).status, 403);
  mock.mock.mockImplementation(async (url, options) => {
    assert.equal(url, 'https://iaqualink-backend.onrender.com/api/status');
    const headers = new Headers(options.headers);
    assert.equal(headers.has('cookie'), false);
    assert.equal(guard(headers), ip);
    return Response.json({ ok: true });
  });
  const res = await call('status', cookie);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const later = Date.now() + 5 * 3600000;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await call('status', cookie)).status, 403);
});
