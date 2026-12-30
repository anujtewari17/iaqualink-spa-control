import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

const key = 'spa:wifi:v1';
const fields = ['Redding4', 'Redding6', 'Alamo4', 'Alamo6'];
const requests = key + ':pending';
const lifetime = 60 * 60 * 1000;

export function network(ip) {
  if (!isIP(ip) || ip.includes('%')) return null;
  const addr = ipaddr.process(ip);
  if (addr.range() !== 'unicast') return null;
  if (addr.kind() === 'ipv4') return addr.toString();
  // IPv6 privacy addresses change per device on the same LAN.
  return addr.parts.slice(0, 4).map(n => n.toString(16)).join(':') + '::/64';
}

export function configured() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function redis(...command) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Storage not configured');
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  if (!response.ok) throw new Error('Storage offline');
  const data = await response.json();
  if (data.error || !('result' in data)) throw new Error('Storage error');
  return data.result;
}

export function settings(current, values) {
  if (!Array.isArray(values) || values.length !== 5 || ![null,'0','1'].includes(values[0]))
    throw new Error('Invalid network policy');
  const saved = Object.fromEntries(fields.map((field, i) => [field, values[i+1]]));
  return { current, saved, enabled: values[0] === '1',
    matched: Boolean(current && Object.values(saved).includes(current)) };
}

export async function policy(ip) {
  return settings(network(ip), await redis('HMGET', key, 'enabled', ...fields));
}

export async function guestNetwork(req, res, next) {
  if (!configured()) return next();
  try {
    const state = await policy(res.locals.clientIP);
    if (state.enabled && !state.matched) return res.status(403).json({error:'wifi_required'});
  } catch {
    return res.status(503).json({error:'wifi_unavailable'});
  }
  return next();
}

export async function pending() {
  await redis('ZREMRANGEBYSCORE', requests, '-inf', Date.now() - lifetime);
  const entries = (await redis('ZRANGE', requests, 0, -1, 'WITHSCORES')).flat();
  const list = [];
  for (let i = 0; i < entries.length; i += 2)
    list.push({address: entries[i], time: Number(entries[i+1])});
  return list.reverse();
}

export async function requestAccess(ip) {
  const state = await policy(ip);
  if (!state.enabled || !state.current || state.matched) return null;
  const now = Date.now();
  await redis('ZREMRANGEBYSCORE', requests, '-inf', now - lifetime);
  const added = await redis('ZADD', requests, 'NX', now, state.current);
  if (added) {
    await redis('ZREMRANGEBYRANK', requests, 0, -21);
    await redis('EXPIRE', requests, 3600);
  }
  const notify = added && await redis('SET', key + ':alert', '1', 'EX', 1800, 'NX');
  return { notify: Boolean(notify) };
}

export async function changeNetwork(ip, body) {
  const { action, location, expected, field, time } = body || {};
  const state = await policy(ip);
  if (action === 'enable' || action === 'disable') {
    if (action === 'enable' && !Object.values(state.saved).some(Boolean)) return null;
    await redis('HSET', key, 'enabled', action === 'enable' ? '1' : '0');
  } else if (action === 'remove' && fields.includes(field)) {
    // Removing the last address does not reopen access.
    await redis('HDEL', key, field);
  } else if (action === 'save') {
    if (!state.current || expected !== state.current || !['Alamo','Redding'].includes(location)) return null;
    await redis('HSET', key, location + (expected.includes(':') ? '6' : '4'), expected);
    await redis('ZREM', requests, expected);
  } else if (action === 'approve' || action === 'dismiss') {
    if (!state.enabled || typeof expected !== 'string' || !Number.isSafeInteger(time)) return null;
    // Check the exact pending request and replace only Redding's matching IP family.
    const script = `
      local score = redis.call('ZSCORE', KEYS[1], ARGV[1])
      if not score or tonumber(score) ~= tonumber(ARGV[2]) or tonumber(score) <= tonumber(ARGV[3]) then return 0 end
      if ARGV[4] == 'approve' then
        if redis.call('HGET', KEYS[2], 'enabled') ~= '1' then return 0 end
        redis.call('HSET', KEYS[2], ARGV[5], ARGV[1])
      end
      return redis.call('ZREM', KEYS[1], ARGV[1])`;
    const done = await redis('EVAL', script, 2, requests, key, expected, time,
      Date.now() - lifetime, action, expected.includes(':') ? 'Redding6' : 'Redding4');
    if (!done) return null;
  } else return null;
  return policy(ip);
}

export function requireOwner(req,res,next) {
  if (!process.env.ACCESS_KEY || req.get('x-access-key') !== process.env.ACCESS_KEY)
    return res.sendStatus(403);
  if (!configured()) return res.status(503).json({error:'storage_missing'});
  return next();
}
