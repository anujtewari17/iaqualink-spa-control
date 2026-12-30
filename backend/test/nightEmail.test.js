import test from 'node:test';
import assert from 'node:assert/strict';

test('night checks send mail only on persistent problems and record provider failure', async t => {
  Object.assign(process.env, {
    IAQUALINK_USERNAME:'test', IAQUALINK_PASSWORD:'test', RESEND_API_KEY:'fake',
    NOTIFY_EMAIL:'test@example.invalid', NOTIFY_PHONE:'', UPSTASH_REDIS_REST_URL:'',
    ACCESS_KEY:'admin-test', RESEND_FROM:''
  });
  const emails = [];
  let accept = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    emails.push(JSON.parse(options.body));
    return accept ? Response.json({id:'example'}) : new Response(null,{status:403});
  });
  const spa = (await import('../src/services/iaqualink.js')).default;
  const { nightReport, monitorNight } = await import('../src/services/nightMonitor.js');
  const { equipmentState } = await import('../src/services/nightCheck.js');
  let reading = {connected:true,equipment:equipmentState({spa_pump:'0',spa_heater:'0',pool_pump:'0'},0)};
  t.mock.method(spa,'getSpaStatus',async () => reading);
  t.mock.method(spa,'turnOffAllEquipment',async () => assert.fail('read-only check'));
  await monitorNight(false);
  assert.equal(emails.length,0);
  reading.equipment.jets = 'on';
  const run = () => monitorNight(false, async () => {});
  await run();
  assert.equal(emails.length,1);
  assert.match(emails[0].text,/Still on: jets/);
  assert.deepEqual(emails[0].to,['test@example.invalid']);
  assert.equal((await nightReport()).history[0].email,'Email accepted');
  reading.connected = false;
  accept = false;
  await run();
  assert.match(emails[1].subject,/could not be confirmed/);
  assert.equal((await nightReport()).history[0].email,'Email failed');
  assert.equal(spa.turnOffAllEquipment.mock.callCount(),0);
});

test('email test endpoint requires admin and limits repeat submissions', async t => {
  process.env.ACCESS_KEY = 'admin-test';
  const notifications = (await import('../src/services/notification.js')).default;
  t.mock.getter(notifications,'channels',()=>['Email']);
  t.mock.method(notifications,'sendEmail',async()=>true);
  const router = (await import('../src/routes/keys.js')).default;
  const handler = router.stack.find(layer => layer.route.path === '/test-email').route.stack[0].handle;
  const call = key => handler({get:()=>key},{sendStatus:code=>code});
  assert.equal(await call('guest'),403);
  assert.equal(await call('admin-test'),200);
  assert.equal(await call('admin-test'),429);
  assert.equal(notifications.sendEmail.mock.callCount(),1);
});
