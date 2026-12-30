import { setTimeout as sleep } from 'node:timers/promises';

export const shutdownSchedule = '0 22,0,1,2,3,4,5 * * *';
export const circulationCheckSchedule = '15 23 * * *';
export const timezone = 'America/Los_Angeles';

// The home screen uses 3 for active spa heat. Treat standby or missing data
// as unconfirmed, never as proof that the equipment is off.
export function equipmentState(home, jet) {
  const state = (value, active) => {
    if ([0, '0', false, 'off', 'OFF'].includes(value)) return 'off';
    return active.includes(value) ? 'on' : 'unknown';
  };
  const on = [1, '1', true, 'on', 'ON'];
  return {
    'spa mode': state(home.spa_pump, on),
    'spa heater': state(home.spa_heater, [3, '3', true, 'on', 'ON']),
    'jets': state(jet, on),
    'filter pump': state(home.pool_pump, on)
  };
}

function problem(status) {
  if (!status?.connected || !status.equipment) return 'Controller status unavailable';
  const names = ['spa mode', 'spa heater', 'jets', 'filter pump'];
  const active = names.filter(name => status.equipment[name] === 'on');
  const unknown = names.filter(name => !['off','on'].includes(status.equipment[name]));
  return [
    active.length && 'Still on: ' + active.join(', '),
    unknown.length && 'Unconfirmed: ' + unknown.join(', ')
  ].filter(Boolean).join('. ');
}

export async function checkNight({ spa, shutdown, wait = sleep }) {
  const label = shutdown ? 'Nightly shutdown' : 'After circulation';
  if (shutdown) {
    try { await spa.turnOffAllEquipment(); }
    catch { console.error('[Night] Shutdown command failed. Checking actual state.'); }
    await wait(30000);
  }
  let issue;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await wait(60000);
    try { issue = problem(await spa.getSpaStatus({ verify: true })); }
    catch { issue = 'Controller status unavailable'; }
    if (!issue) break;
  }
  return { label, time: new Date().toISOString(), ok: !issue,
    message: issue || 'All four circuits reported off' };
}
