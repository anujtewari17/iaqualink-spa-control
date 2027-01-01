import test from 'node:test';
import assert from 'node:assert/strict';
import { heatForecast } from '../src/services/heatForecast.js';

const now = Date.parse('2026-12-31T10:34:00-08:00');
const guest = { connected: true, spaMode: true, spaHeater: false, spaTemp: 52,
  spaSetPoint: 101, session: { active: true, timeRemainingMs: 175 * 60000 } };
const forecast = (overrides = {}, history = [], rate = null, open = true) =>
  heatForecast({ ...guest, ...overrides }, open, history, rate, now);

test('52°F guest dashboard shows an estimate alongside the timer without a heater signal', () => {
  const result = forecast();
  assert.equal(result.minutes, 98);
  assert.match(result.readyTime, /12:12\sPM/);
  assert.equal(result.conditional, true);
  assert.equal(result.pastShutdown, false);
  assert.equal(forecast({session:null}).minutes,98);
});

test('temperature rise replaces saved estimates even if heater telemetry is absent', () => {
  const history = [{temp:50, time:now-6*60000},{temp:52,time:now}];
  assert.equal(forecast({}, [], 42).minutes,70);
  const result = forecast({},history,42);
  assert.equal(result.source,'Measured');
  assert.equal(result.rate,20);
  assert.equal(result.minutes,147);
  assert.equal(result.conditional,false);
});

test('unconfirmed overnight circulation never displays a heating forecast', () => {
  assert.equal(forecast({}, [], null, false),null);
  assert.equal(forecast({spaHeater:true}, [], null, false).conditional,false);
});

test('off, offline and missing readings hide the projection', () => {
  for (const data of [{spaMode:false},{connected:false},{spaTemp:null},{spaTemp:0}])
    assert.equal(forecast(data),null);
});

test('timer, target reached and implausible jumps', () => {
  assert.equal(forecast({session:{active:true,timeRemainingMs:300000}}).pastShutdown,true);
  assert.equal(forecast({spaTemp:101}).ready,true);
  const spike = [{temp:42,time:now-180000},{temp:52,time:now}];
  assert.equal(forecast({},spike).source,'Estimated');
});
