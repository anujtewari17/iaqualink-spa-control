import { guestNetwork } from '../services/networks.js';
import dotenv from 'dotenv';
import accessKeyService from '../services/accessKeyService.js';

dotenv.config();

if (!process.env.ACCESS_KEY) {
  console.error('ACCESS_KEY environment variable must be set for security');
  process.exit(1);
}

export const authMiddleware = async (req, res, next) => {
  let key = req.headers['x-access-key'];
  if (!key) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  key = String(key).trim().toLowerCase();

  // Validate the key first
  const valid = await accessKeyService.validateKey(key);
  if (!valid) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (key !== accessKeyService.guestKey) return next();

  // A timer limits equipment runtime. It never grants dashboard access.
  return guestNetwork(req, res, () => {
    const sessionRoute = req.baseUrl === '/api/sessions';
    const readStatus = req.method === 'GET' && req.path === '/status';
    const control = !sessionRoute && req.method === 'POST' &&
      (req.path.startsWith('/toggle/') || req.path === '/set-heating-rate');
    if (!readStatus && !control) return res.sendStatus(403);
    res.locals.guestKey = key;
    return next();
  });
};
