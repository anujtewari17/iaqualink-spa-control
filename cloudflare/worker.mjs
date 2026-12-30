const host = 'spa.anujtewari.net';
const backend = 'https://iaqualink-backend.onrender.com';
const cookie = '__Host-spa-check';
const ttl = 4 * 3600;
const encode = value => new TextEncoder().encode(value);

function reply(status, data, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

async function checkBrowser(request, env, ip) {
  if (request.method !== 'POST' || !Number(request.headers.get('content-length')) ||
      Number(request.headers.get('content-length')) > 4096) return reply(400, {});
  const { token } = await request.json().catch(() => ({})) || {};
  if (typeof token !== 'string' || !token || token.length > 2048) return reply(400, {});
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return reply(503, {});
  const result = await res.json();
  if (result.success !== true || result.hostname !== host || result.action !== 'spa_access')
    return reply(403, {});

  const expires = String(Date.now() + ttl * 1000);
  const key = await signingKey(env);
  const signature = await crypto.subtle.sign('HMAC', key, encode(expires));
  const value = expires + '.' + btoa(String.fromCharCode(...new Uint8Array(signature)));
  return reply(200, { verified: true }, {
    'Set-Cookie': cookie + '=' + value + '; Max-Age=' + ttl + '; Path=/; Secure; HttpOnly; SameSite=Strict'
  });
}

function signingKey(env) {
  return crypto.subtle.importKey('raw', encode(env.COOKIE_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function verified(request, env) {
  const pair = (request.headers.get('cookie') || '').split(';')
    .map(part => part.trim()).find(part => part.startsWith(cookie + '='));
  const match = pair?.slice(cookie.length + 1).match(/^(\d{13})\.([A-Za-z0-9+/]{43}=)$/);
  if (!match || Number(match[1]) <= Date.now()) return false;
  const mac = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await signingKey(env), mac, encode(match[1]));
}

async function handle(request, env) {
  const url = new URL(request.url);
  const ip = request.headers.get('CF-Connecting-IP');
  if (url.origin !== 'https://' + host || !url.pathname.startsWith('/api/') || !ip)
    return reply(403, {});
  if (!env.TURNSTILE_SECRET || !env.SITE_KEY || !(env.COOKIE_SECRET?.length >= 32)
      || !(env.ORIGIN_SECRET?.length >= 32)) return reply(503, {});
  const write = request.method === 'POST';
  if (!write && request.method !== 'GET') return reply(405, {});
  if (write && request.headers.get('Origin') !== url.origin) return reply(403, {});
  const { success } = await (write ? env.WRITES : env.READS).limit({ key: ip });
  if (!success) return reply(429, { error: 'Please wait and try again.' });
  if (url.pathname === '/api/verification') {
    if (write) return checkBrowser(request, env, ip);
    return reply(200, { verified: await verified(request, env), sitekey: env.SITE_KEY });
  }
  if (!await verified(request, env)) return reply(403, { error: 'verification_required' });

  // Allow only app headers. Never forward browser cookies or follow redirects with secrets.
  const res = await fetch(backend + url.pathname, {
    method: request.method, redirect: 'manual', body: request.body,
    headers: {
      'Content-Type': 'application/json',
      'X-Access-Key': request.headers.get('X-Access-Key') || '',
      'X-Spa-Origin': env.ORIGIN_SECRET,
      'X-Spa-Client': ip
    }
  });
  if (res.status >= 300 && res.status < 400) return reply(502, {});
  return new Response(res.body, { status: res.status, headers: {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  } });
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch { return reply(503, { error: 'Service temporarily unavailable' }); }
  }
};
