import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNight, equipmentState, shutdownSchedule, circulationCheckSchedule } from '../src/services/nightCheck.js';

const off = { spa_pump:'0', spa_heater:'0', pool_pump:'0' };
const reading = (home = off, jet = 0) => ({ connected:true, equipment:equipmentState(home, jet) });
const active = reading({...off, spa_pump:'1', spa_heater:'3', pool_pump:'1'}, 'ON');

async function simulate(shutdown, ...readings) {
  const log = [];
  const spa = {
    turnOffAllEquipment() { log.push('shutdown'); },
    getSpaStatus({verify}) {
      log.push(verify ? 'verify' : 'read');
      const result = readings.shift();
      if (!result) throw new Error('offline');
      return result;
    }
  };
  const report = await checkNight({ spa, shutdown, wait: ms => log.push(ms) });
  return { report, log };
}

test('verify after shutdown and allow time for delayed equipment', async () => {
  const {report, log} = await simulate(true, active, reading());
  assert.equal(report.ok, true);
  assert.deepEqual(log,['shutdown',30000,'verify',60000,'verify']);
});

test('no repeat toggles when equipment remains on', async () => {
  const {report, log} = await simulate(true, active, active);
  assert.equal(report.ok,false);
  assert.match(report.message,/Still on: spa mode, spa heater, jets, filter pump/);
  assert.equal(log.filter(x=>x==='shutdown').length,1);
});

test('circulation check only reads and runs after 11:10', async () => {
  assert.equal(shutdownSchedule,'0 22,0,1,2,3,4,5 * * *');
  assert.equal(circulationCheckSchedule,'15 23 * * *');
  const {report,log} = await simulate(false,reading());
  assert.equal(report.ok,true);
  assert.deepEqual(log,['verify']);
});

test('missing readings and connection failures are never classified off', async () => {
  const incomplete = reading({spa_pump:0}, null);
  for (const sample of [incomplete, {...reading(),connected:false}, null]) {
    const {report} = await simulate(false,sample,sample);
    assert.equal(report.ok,false);
    assert.match(report.message,/unavailable|Unconfirmed/);
  }
});
