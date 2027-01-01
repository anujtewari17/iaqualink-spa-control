import test from 'node:test';
import assert from 'node:assert/strict';

test('approved guests can read the dashboard without starting a timer', async t => {
  const original = {...process.env};
  t.after(() => { process.env = original; });
  process.env.ACCESS_KEY='test-owner';
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN='dummy';
  const {authMiddleware} = await import('../src/middleware/auth.js');
  const {default:access} = await import('../src/services/accessKeyService.js');
  t.mock.method(globalThis,'fetch', async () => Response.json({result:['1','8.8.8.8',null,null,null]}));
  async function check(ip, method, path, baseUrl='/api') {
    const req={headers:{'x-access-key':access.guestKey}, method, path, baseUrl};
    const res={locals:{clientIP:ip},sendStatus:code=>code,status:code=>({json:()=>code})};
    return authMiddleware(req,res,()=>200);
  }
  assert.equal(await check('8.8.8.8','GET','/status'),200);
  assert.equal(await check('8.8.8.8','GET','/status','/api/sessions'),200);
  assert.equal(await check('1.1.1.1','GET','/status'),403);
  assert.equal(await check('8.8.8.8','POST','/start','/api/sessions'),403);
  assert.equal(await check('8.8.8.8','POST','/toggle/spa-mode'),200);
  assert.equal(await check('1.1.1.1','POST','/toggle/spa-mode'),403);
  assert.equal(await check('8.8.8.8','GET','/keys'),403);
});

test('first control arms a three-hour timer, reads and later controls cannot extend it', async t => {
  const {default:service}=await import('../src/services/sessionService.js');
  await service.ready;
  const timers = Object.create(service);
  timers.sessions=[];
  timers.save=async()=>{};
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2026,0,1)});
  assert.equal(await timers.getSession('example'),null);
  assert.equal(await timers.ensureGuestTimer('example'),true);
  t.mock.timers.tick(3600000);
  assert.equal(await timers.ensureGuestTimer('example'),true);
  assert.equal((await timers.getSession('example')).timeRemainingMs,7200000);
  t.mock.timers.tick(7200000);
  assert.equal(await timers.ensureGuestTimer('example'),false);
  assert.equal((await timers.getAndClearNewlyExpiredSessions()).length,1);
  assert.equal((await timers.getAndClearNewlyExpiredSessions()).length,0);
});
