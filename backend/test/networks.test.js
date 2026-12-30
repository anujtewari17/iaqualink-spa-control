import test from 'node:test';
import assert from 'node:assert/strict';
import { network, settings, guestNetwork, changeNetwork } from '../src/services/networks.js';

test('network accepts exact public IPv4 or the same IPv6 /64 only', () => {
  const prefix = network('2601:abc:123:456::1');
  const values = ['1','8.8.8.8',prefix,null,null];
  const allowed = ip => settings(network(ip),values).matched;
  assert.ok(allowed('2601:abc:123:456::ffff'));
  assert.ok(!allowed('2601:abc:123:457::1'));
  assert.ok(allowed('::ffff:8.8.8.8'));
  assert.ok(!allowed('8.8.8.9'));
  assert.ok(!allowed('10.0.0.1'));
  assert.ok(!allowed(undefined));
  assert.ok(!allowed('8.8.8.8, 8.8.8.9'));
});

test('guest enforcement uses authenticated Worker IP, including when session exists', async t => {
  const old = {...process.env};
  t.after(() => { process.env = old; });
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN='test';
  let values = [null,null,null,null,null];
  t.mock.method(globalThis,'fetch',async () => Response.json({result:values}));
  const check = clientIP => guestNetwork({ip:'8.8.8.8'}, {
    locals:{clientIP}, status:code=>({json:()=>code})
  },()=>200);
  assert.equal(await check('1.1.1.1'),200);
  assert.equal(await changeNetwork('8.8.8.8',{action:'enable'}),null);
  assert.equal(await changeNetwork('8.8.8.8',{action:'save',location:'Alamo',expected:'1.1.1.1'}),null);
  values=['1','8.8.8.8',null,null,null];
  assert.equal(await check('1.1.1.1'),403);
  assert.equal(await check('8.8.8.8'),200);
  values=null;
  assert.equal(await check('8.8.8.8'),503);
});

test('network administration requires the owner key, even for approved guests', async t => {
  const original = process.env.ACCESS_KEY;
  process.env.ACCESS_KEY='owner-example';
  t.after(()=>{ if(original === undefined) delete process.env.ACCESS_KEY; else process.env.ACCESS_KEY=original; });
  const {requireOwner:guard} = await import('../src/services/networks.js');
  const result=guard({get:()=> 'guest-example'},{sendStatus:code=>code},()=>200);
  assert.equal(result,403);
});

test('pending requests support scored pairs and flat Redis results', async t => {
  const { pending } = await import('../src/services/networks.js');
  const original={...process.env};
  t.after(()=>{process.env=original;});
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN='test';
  let entries=['8.8.8.8','1234'];
  t.mock.method(globalThis,'fetch', async (_,options) => Response.json({
    result:JSON.parse(options.body)[0]==='ZRANGE' ? entries : 0
  }));
  const expected=[{address:'8.8.8.8',time:1234}];
  assert.deepEqual(await pending(),expected);
  entries=[entries];
  assert.deepEqual(await pending(),expected);
});
