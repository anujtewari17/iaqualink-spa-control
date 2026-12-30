import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

export function cloudflareOnly(secret) {
  if (!secret && process.env.NODE_ENV !== 'production' && !process.env.RENDER)
    return (_req, _res, next) => next();
  if (!secret || secret.length < 32) {
    // Keep shutdown jobs running even when the API must stay closed.
    console.error('API disabled until ORIGIN_SECRET is configured');
    return (_req, res) => res.status(503).json({ error: 'API unavailable' });
  }
  const expected = Buffer.from(secret);
  return (req, res, next) => {
    const supplied = Buffer.from(req.get('X-Spa-Origin') || '');
    const ip = req.get('X-Spa-Client');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied) || !isIP(ip))
      return res.status(403).json({ error: 'Forbidden' });
    res.locals.clientIP = ip;
    return next();
  };
}
