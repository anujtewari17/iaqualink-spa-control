import { checkNight, timezone } from './nightCheck.js';
import spa from './iaqualink.js';
import notifications from './notification.js';

let history = [];
const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
const key = 'spa_night_checks';

async function redis(command) {
  const response = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error('Storage error');
  return data.result;
}

const loaded = (async () => {
  if (!url || !token) return;
  try {
    const saved = JSON.parse(await redis(['GET', key]));
    if (Array.isArray(saved)) history = saved.slice(0, 24);
  } catch { console.warn('[Night] Could not restore check history'); }
})();

export async function nightReport() {
  await loaded;
  return { history, channels: notifications.channels };
}

export async function monitorNight(shutdown, wait) {
  const result = await checkNight({ spa, shutdown, wait });
  const time = new Date(result.time).toLocaleString('en-US', { timeZone: timezone });
  const message = result.label + ' at ' + time + ' PT. ' + result.message;
  if (!result.ok) console.error('[Night]', message);
  else console.log('[Night]', message);
  await loaded;
  history = [result, ...history].slice(0, 24);
  if (!result.ok) {
    const subject = result.message.includes('Still on')
      ? 'Spa equipment still on overnight' : 'Spa shutdown could not be confirmed';
    const accepted = await notifications.notify(message + '. Check the official iAquaLink app.', subject);
    if (notifications.channels.includes('Email')) result.email = accepted ? 'Email accepted' : 'Email failed';
  }
  const save = url && token
    ? redis(['SET', key, JSON.stringify(history)]).catch(() => console.error('[Night] History save failed'))
    : null;
  await save;
}
