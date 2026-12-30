import notifications from '../services/notification.js';
import express from 'express';
import rateLimit from 'express-rate-limit';
import access from '../services/accessKeyService.js';
import { requireOwner, policy, requestAccess, pending, changeNetwork } from '../services/networks.js';

const router = express.Router();
const limit = rateLimit({ windowMs: 600000, max: 5, keyGenerator: (req,res) => res.locals.clientIP || req.ip });

router.post('/request', limit, async (req,res) => {
  if (req.get('x-access-key')?.trim().toLowerCase() !== access.guestKey) return res.sendStatus(403);
  try {
    const result = await requestAccess(res.locals.clientIP);
    if (!result) return res.sendStatus(409);
    res.json({requested:true});
    if (result.notify) void notifications.sendEmail('Spa Wi-Fi access requested',
      'A guest requested network access. Confirm they are on the Redding Wi-Fi before approving. Review within one hour at https://spa.anujtewari.net/admin/');
  } catch { return res.sendStatus(503); }
});

router.use(requireOwner);
router.get('/', async (req,res) => {
  try {
    const state = await policy(res.locals.clientIP);
    res.json({...state, pending: state.enabled ? await pending() : []});
  }
  catch { res.sendStatus(503); }
});
router.post('/', async (req,res) => {
  try {
    const result = await changeNetwork(res.locals.clientIP, req.body);
    return result ? res.json(result) : res.sendStatus(409);
  } catch { return res.sendStatus(503); }
});
export default router;
