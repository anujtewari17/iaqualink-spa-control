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

// Only consecutive observations count. A sleeping phone can miss an entire cycle.
export function heatingLabel(status, forecast, history, requestedAt, now = Date.now()) {
  if (!status.connected) return 'Equipment status unavailable';
  if (!status.spaMode) return 'Spa mode off';
  if (forecast?.ready) return '✅ Ready';
  if (!forecast) return status.spaHeater ? '🔥 Heating' : 'Spa mode on';

  const minute = 60000;
  const starting = requestedAt && now - requestedAt < 3 * minute;
  const last = history.at(-1);
  if (last && now - last.time <= 2 * minute) {
    let start = history.length - 1;
    while (start > 0 && history[start].time - history[start - 1].time <= 2 * minute) start--;
    const readings = history.slice(start);
    const baseline = readings.findLast(h => last.time - h.time >= 15 * minute);
    if (baseline && last.temp <= baseline.temp) return '⚠️ Temperature not rising';

    // Require two distinct rises, so one sensor jump cannot indicate heating.
    const recent = readings.filter(h => last.time - h.time <= 10 * minute);
    const first = recent[0];
    const rising = last.temp >= first.temp + 2 && measuredRate(recent) &&
      recent.some(h => h.temp > first.temp && h.temp < last.temp);
    if (status.spaHeater || rising) return '🔥 Heating';
    if (starting) return 'Starting heater…';

    // Describe the readings even when we cannot infer burner activity.
    // Across sleep gaps only compare temperatures from the same timed session.
    const reference = last.timer ? history[0] : first;
    const delta = last.temp - reference.temp;
    const minutes = Math.floor((last.time - reference.time) / minute);
    if (delta) {
      const elapsed = minutes > 0 ? ` in ${minutes} min` : '';
      return `${delta > 0 ? 'Up' : 'Down'} ${Math.abs(delta)}°F${elapsed}`;
    }
    let since = last.time;
    for (let i = readings.length - 2; i >= 0 && readings[i].temp === last.temp; i--) {
      since = readings[i].time;
    }
    const steady = Math.floor((last.time - since) / minute);
    if (steady > 0) return `Steady for ${steady} min`;
  }
  if (status.spaHeater) return '🔥 Heating';
  return starting ? 'Starting heater…' : 'Spa mode on';
}
