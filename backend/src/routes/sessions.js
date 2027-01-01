import express from 'express';
import sessionService from '../services/sessionService.js';
import iaqualinkService from '../services/iaqualink.js';

const router = express.Router();

router.get('/status', async (req, res) => {
    try {
        const key = req.headers['x-access-key'];
        if (!key) return res.status(401).json({ error: 'Missing access key' });

        const session = await sessionService.getSession(key);
        
        // Admin logic
        if (key === process.env.ACCESS_KEY) {
             return res.json({ 
                 active: true, 
                 admin: true,
                 timeRemainingMs: null 
             });
        }

        if (session) {
            res.json({
                active: true,
                admin: false,
                durationHours: session.durationHours,
                timeRemainingMs: session.timeRemainingMs,
                endTime: session.endTime
            });
        } else {
            res.json({ active: false });
        }
    } catch (err) {
        console.error('Session Status Error:', err);
        res.status(500).json({ error: err.message });
    }
});

router.post('/shutdown-and-clear', async (req, res) => {
    try {
        const key = req.headers['x-access-key'];
        if (!key) return res.status(401).json({ error: 'Missing access key' });
        
        // Ensure only admin can clear sessions manually
        if (key !== process.env.ACCESS_KEY) {
            return res.status(403).json({ error: 'Only admins can clear sessions.' });
        }

        // Ending a runtime timer must not cancel its shutdown protection.
        if (await sessionService.getSession('katmaiguest')) {
            await iaqualinkService.turnOffAllEquipment();
        }
        // Clear the guest session
        await sessionService.clearSession('katmaiguest');
        res.json({ success: true, message: 'Session cleared successfully.' });
    } catch (err) {
        console.error('Session Clear Error:', err);
        res.status(500).json({ error: err.message });
    }
});

export default router;
