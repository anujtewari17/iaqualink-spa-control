import notifications from '../services/notification.js';
import { nightReport } from '../services/nightMonitor.js';
import express from 'express';
import sessionService from '../services/sessionService.js';
import usageLogger from '../services/usageLogger.js';

const router = express.Router();

// Return the currently active session and monthly stats
router.get('/', async (req, res) => {
  const key = req.headers['x-access-key'];
  if (key !== process.env.ACCESS_KEY) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // The guest key is always 'katmaiguest' now
  const guestKey = 'katmaiguest';

  const session = await sessionService.getSession(guestKey);
  const monthlyStats = usageLogger.getMonthlyStats();

  res.json({
    night: await nightReport(),
    guestStatus: {
      code: guestKey,
      active: !!session,
      endTime: session ? session.endTime : null,
    },
    monthlyStats
  });
});

// Return all logged sessions for the last 60 days (requires admin key)
router.get('/sessions', async (req, res) => {
  const key = req.headers['x-access-key'];
  if (key !== process.env.ACCESS_KEY) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  await usageLogger.ready;
  
  // Sort sessions by start date descending (most recent first)
  const sortedSessions = [...usageLogger.sessions].sort(
    (a, b) => new Date(b.start).getTime() - new Date(a.start).getTime()
  );
  
  res.json(sortedSessions);
});

let nextTest = 0;
router.post('/test-email', async (req, res) => {
  if (req.get('x-access-key') !== process.env.ACCESS_KEY) return res.sendStatus(403);
  if (!notifications.channels.includes('Email')) return res.sendStatus(503);
  if (Date.now() < nextTest) return res.sendStatus(429);
  nextTest = Date.now() + 60000;
  const accepted = await notifications.sendEmail('Spa alert test',
    'Your spa alert email is working. This test did not operate any equipment.');
  return res.sendStatus(accepted ? 200 : 502);
});

export default router;
