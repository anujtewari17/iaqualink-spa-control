// Some controllers report spa circulation and water temperature without
// reporting heater state. Allow projections during guest hours, but never
// infer heating from the nightly circulation cycle.
export function canForecast(status, withinHours) {
  return Boolean(status.connected && status.spaMode && (withinHours || status.spaHeater)
    && Number.isFinite(status.spaTemp) && status.spaTemp > 0);
}

export function measuredRate(history) {
  if (history.length < 2) return null;
  const first = history[0];
  const last = history[history.length - 1];
  const elapsed = last.time - first.time;
  if (elapsed < 180000 || elapsed > 1800000) return null;
  const rate = (last.temp - first.temp) * 3600000 / elapsed;
  return rate >= 5 && rate <= 60 ? rate : null;
}

export function heatForecast(status, withinHours, history, savedRate, now = Date.now()) {
  if (!canForecast(status, withinHours)) return null;
  const target = status.spaSetPoint || 101;
  const remaining = target - status.spaTemp;
  const start = Math.min(history[0]?.temp ?? status.spaTemp, status.spaTemp, target - 1);
  if (remaining <= 0) return { target, start, ready: true };
  const measured = measuredRate(history);
  const prior = Number.isFinite(savedRate) && savedRate >= 5 && savedRate <= 60 ? savedRate : null;
  const rate = measured ?? Math.max(prior || 0, 30);
  const minutes = Math.ceil(remaining * 60 / rate);
  const readyAt = now + minutes * 60000;
  const readyTime = new Date(readyAt).toLocaleTimeString('en-US', {
    timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit'
  });
  const timer = status.session;
  const pastShutdown = timer?.active && minutes * 60000 > timer.timeRemainingMs;
  return {
    target, start, rate, minutes, readyTime, pastShutdown,
    source: measured ? 'Measured' : prior >= 30 ? 'Saved' : 'Estimated',
    conditional: !measured && !status.spaHeater
  };
}
