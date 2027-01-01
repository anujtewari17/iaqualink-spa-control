import test from 'node:test';
import assert from 'node:assert/strict';
import { changeEquipment } from '../src/services/equipment.js';

const off = { connected:true, spaMode:false, spaHeater:false, jetPump:false, filterPump:false };
const on = { ...off, spaMode:true, spaHeater:true, filterPump:true };
function simulate(...states) {
  const sent = [];
  const io = {
    read: async () => states.length > 1 ? states.shift() : states[0],
    toggle: async device => sent.push(device),
    wait: async () => {}
  };
  return {sent, io};
}

test('delayed startup sends one command per circuit', async () => {
  const {io,sent} = simulate(off,off,{...off,spaMode:true},on);
  assert.equal((await changeEquipment('spa',off,io)).confirmed,true);
  assert.deepEqual(sent,['spa-mode','spa-heater']);
});

test('do not send heater commands before spa mode is confirmed', async () => {
  const {io,sent} = simulate(off);
  assert.equal((await changeEquipment('spa',off,io)).confirmed,false);
  assert.deepEqual(sent,['spa-mode']);
});

test('do not toggle heater or filter back on when they follow spa mode', async () => {
  const {io,sent} = simulate(on,off);
  assert.equal((await changeEquipment('spa',on,io)).confirmed,true);
  assert.deepEqual(sent,['spa-mode']);
});

test('offline or failed readings cannot initiate commands', async () => {
  const {io,sent} = simulate({...off,connected:false});
  await assert.rejects(changeEquipment('spa',off,io));
  assert.deepEqual(sent,[]);
});

for (const device of ['jet-pump','filter-pump']) {
  test(device + ' lag retries only reads', async () => {
    const {io,sent} = simulate(off);
    assert.equal((await changeEquipment(device,off,io)).confirmed,false);
    assert.deepEqual(sent,[device]);
  });
}

test('a lost command response does not trigger a resend',async () => {
  const {io,sent}=simulate(off);
  io.toggle=async device => {sent.push(device); throw new Error('timeout');};
  await assert.rejects(changeEquipment('spa',off,io));
  assert.deepEqual(sent,['spa-mode']);
});
