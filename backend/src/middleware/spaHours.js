const clock = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Los_Angeles'
});

export function withinGuestHours(date = new Date()) {
  const hour = Number(clock.format(date));
  return hour >= 5 && hour < 22;
}

export function requireGuestHours(req, res, next) {
  if (withinGuestHours() || (process.env.ACCESS_KEY && req.get('x-access-key') === process.env.ACCESS_KEY))
    return next();
  return res.status(403).json({ error: 'Guest controls are available from 5 AM to 10 PM Pacific.' });
}
