import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync,randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker,{dispatch} from '../src/push.mjs';

function pair() {
  const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'});
  const publicKey=Buffer.concat([Buffer.from([4]),Buffer.from(k.x,'base64url'),Buffer.from(k.y,'base64url')]).toString('base64url');
  return {privateKey:k.d,publicKey};
}
function fixture() {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE orders(id TEXT PRIMARY KEY,mode TEXT,customer TEXT,preference_id TEXT,created_at INTEGER,request_key TEXT,state TEXT);CREATE TABLE payments(order_id TEXT,status TEXT); CREATE TABLE custom_requests(id TEXT PRIMARY KEY,created_at INTEGER);');
  db.exec(readFileSync(new URL('../migrations/0009_artban_sales.sql',import.meta.url),'utf8'));
  db.exec(readFileSync(new URL('../push-schema.sql',import.meta.url),'utf8'));
  function prepare(sql,...params) {
    const st=db.prepare(sql);
    return { bind:(...args)=>prepare(sql,...args),run:()=>({meta:st.run(...params)}),first:()=>st.get(...params),all:()=>({results:st.all(...params)}) };
  }
  const SITE_URL='https://armando858d.github.io/ODA', Origin=new URL(SITE_URL).origin;
  const env={DB:{prepare,batch:list=>list.map(s=>s.run())},VAPID_KEYS:JSON.stringify(pair()),SITE_URL,
    STORE:{fetch:(url,init)=>{
      assert.equal(new URL(url).pathname,'/api/admin/marketplaces');
      assert.equal(init.headers.Origin,Origin);
      return new Response('{}',{status:init.headers.Authorization==='Bearer fixture'?200:401});
    }}};
  const sub={endpoint:'https://web.push.apple.com/test',keys:{auth:randomBytes(16).toString('base64url'),p256dh:pair().publicKey}};
  const call=(action,body=sub,headers={})=>worker.fetch(new Request('https://example.org/push/'+action,{method:'POST',body:JSON.stringify(body),headers:{Origin,Authorization:'Bearer fixture','Content-Type':'application/json',...headers}}),env);
  return {db,env,call,sub};
}
test('only the verified admin can add a device, only push services are accepted',async()=>{
  const {call,sub,db}=fixture();
  assert.equal((await call('subscribe',sub,{Origin:'https://example.org'})).status,403);
  assert.equal((await call('subscribe',sub,{Authorization:'Bearer stale'})).status,401);
  assert.equal((await call('subscribe',{...sub,endpoint:'https://fake.example/test'})).status,400);
  assert.equal((await call('subscribe',{...sub,keys:{}})).status,400);
  assert.equal(db.prepare('SELECT count(*) n FROM artban_push_devices').get().n,0);
  assert.equal((await call('subscribe')).status,200);
  const {active,key}=await (await call('status')).json();
  assert.ok(active && key.length===87);
  assert.equal((await call('remove')).status,200);
  assert.equal((await (await call('status')).json()).active,false);
});
test('alerts once for a real checkout and a quote, skips tests, older records and incomplete checkouts',async()=>{
  const {env,db,call}=fixture();
  assert.equal((await call('subscribe')).status,200);
  const t=db.prepare('SELECT started FROM artban_push_devices').get().started+2;
  db.prepare('INSERT INTO custom_requests VALUES(?,?),(?,?)').run('old',t-30,'new',t);
  const add=db.prepare('INSERT INTO orders(id,mode,customer,preference_id,created_at) VALUES(?,?,?,?,?)');
  add.run('1','live','{}','ok',t);
  add.run('2','test','{}','ok',t);
  add.run('3','live','{"method":"payment_test"}','ok',t);
  add.run('4','live','{}',null,t);
  const packets=[];
  const transport=async (endpoint,init)=>{packets.push({endpoint,...init});return new Response(null,{status:201})};
  await dispatch(env,t+15,transport);
  await dispatch(env,t+75,transport);
  assert.equal(packets.length,2);
  for(const p of packets){
    assert.equal(p.headers['content-encoding'],'aes128gcm');
    assert.equal(p.redirect,'manual');
    assert.ok(p.body.byteLength>100);
    assert.match(p.headers.authorization,/^vapid /);
  }
  assert.deepEqual(db.prepare('SELECT kind FROM artban_push_jobs ORDER BY kind').all().map(r=>r.kind),['requests','sales']);
  db.exec("UPDATE orders SET preference_id='ok' WHERE id='4'");
  await dispatch(env,t+135,transport);
  assert.equal(packets.length,3);
});
test('retry after failure, remove expired devices and pending deliveries',async()=>{
  const {env,db,call,sub}=fixture();
  await call('subscribe',{...sub,endpoint:'https://fcm.googleapis.com/fcm/send/dummy'});
  const t=db.prepare('SELECT started FROM artban_push_devices').get().started+2;
  db.prepare('INSERT INTO custom_requests VALUES(?,?)').run('new',t);
  let attempts=0;
  const transport=async()=>new Response(null,{status:++attempts===1?503:410});
  await dispatch(env,t,transport);
  await dispatch(env,t+5,transport);
  assert.equal(attempts,1);
  await dispatch(env,t+62,transport);
  assert.equal(attempts,2);
  assert.equal(db.prepare('SELECT count(*) n FROM artban_push_devices').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM artban_push_jobs').get().n,0);
});

test('a verified payment on an old order sends one new alert, excluding fixtures, failed orders and refunds',async()=>{
  const {env,db,call}=fixture();
  await call('subscribe');
  db.exec("UPDATE artban_push_devices SET started=unixepoch()-10");
  const add=db.prepare("INSERT INTO orders(id,mode,customer,created_at,state) VALUES(?,?,?,unixepoch()-90000,'pending')");
  for (const id of ['real','refunded','sandbox','coupon','unconfirmed']){
    add.run(id,id==='sandbox'?'test':'live',JSON.stringify({method:id==='coupon'?'payment_test':'shipping'}));
    if(id!=='unconfirmed')db.prepare("INSERT INTO payments VALUES(?,'approved')").run(id);
    db.prepare("UPDATE orders SET state='approved' WHERE id=?").run(id);
  }
  db.exec("UPDATE orders SET state='refunded' WHERE id='refunded'");
  let sent=0;
  const transport=async()=>{sent++;return new Response(null,{status:201})};
  const t=Math.floor(Date.now()/1000);
  await dispatch(env,t,transport);
  db.exec("UPDATE orders SET state='approved' WHERE id='real'");
  await dispatch(env,t+65,transport);
  assert.equal(sent,1);
  assert.deepEqual([...db.prepare('SELECT kind,event_id FROM artban_push_jobs').all()].map(r=>[r.kind,r.event_id]),[['paid','real']]);
});
