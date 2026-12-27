import {createRequest,requestAdmin,saveMarketplaces,marketplaces} from '../src/requests.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker,{config,validate,checkout,applyPayment,orderStatus,hmac,signatureValid} from '../src/worker.mjs';
import {admin} from '../src/admin.mjs';

test('payment diagnostic distinguishes sandbox accounts without disclosing credentials',async()=>{
 for(const [tags,expected] of [[['test_user'],true],[[],false],[undefined,null]]){
  const result=await admin('/api/admin/mercadopago','POST',{},env(),async()=>({id:123,tags}));
  assert.equal(result.account_is_test,expected);
  assert.equal(result.collector_matches,true);
  assert.equal(result.collector_id,"123");
  assert.equal(JSON.stringify(result).includes('test-only-not-a-real-token'),false);
 }
});

// SQLite runs the actual migration/trigger SQL; this adapter follows D1's atomic batch contract.
class D1 {
 constructor(){this.sql=new DatabaseSync(':memory:');this.sql.exec('PRAGMA foreign_keys=ON');for(const f of ['0001_orders.sql','0002_catalog.sql','0003_shipping.sql','0004_operations.sql','0006_requests.sql','0009_artban_sales.sql'])this.sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));}
 prepare(sql){const db=this;return {bind(...args){return {sql,args,async first(){return db.sql.prepare(sql).get(...args)||null},async all(){return {results:db.sql.prepare(sql).all(...args)}},async run(){return {meta:db.sql.prepare(sql).run(...args)}}}}};}
 async batch(statements){this.sql.exec('BEGIN IMMEDIATE');try{const r=statements.map(s=>({meta:this.sql.prepare(s.sql).run(...s.args)}));this.sql.exec('COMMIT');return r}catch(e){this.sql.exec('ROLLBACK');throw e}}
}
function env(){return {DB:new D1(),PAYMENTS_ENABLED:'true',SITE_URL:'https://armando858d.github.io/ODA',API_URL:'https://oda.example.com',MP_ACCESS_TOKEN:'test-only-not-a-real-token',MP_WEBHOOK_SECRET:'test-webhook',STATUS_SIGNING_SECRET:'a'.repeat(48),MP_COLLECTOR_ID:'123',MP_MODE:'test',PICKUP_CONFIRMED:'true',SHIPPING_RATES_CONFIRMED:'true'};}
const body=()=>({items:[{id:'venom-001',variant:0,quantity:1}],customer:{name:'Comprador de prueba',email:'test@example.com',method:'pickup'}});
const stock=(e,id='venom-001',n=3)=>e.DB.sql.prepare('UPDATE inventory SET stock=? WHERE product_id=? AND variant=0').run(n,id);
const getStock=(e,id='venom-001')=>e.DB.sql.prepare('SELECT stock FROM inventory WHERE product_id=? AND variant=0').get(id).stock;
const preference=()=>Response.json({id:'pref-test',sandbox_init_point:'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=test'});
const provider=globalThis.fetch;
async function mock(fn,run){globalThis.fetch=fn;try{return await run()}finally{globalThis.fetch=provider}}
const payment=(id,status='approved',updated='2026-10-05T12:00:00Z')=>({id:12345,external_reference:id,currency_id:'MXN',transaction_amount:850,collector_id:123,live_mode:false,status,date_last_updated:updated});

test('configuration fails closed until all secrets, URLs and delivery are ready',()=>{
 const e=env();assert.equal(config(e).enabled,true);delete e.MP_ACCESS_TOKEN;assert.equal(config(e).enabled,false);
 assert.equal(config({}).enabled,false);assert.equal(config({...env(),SHIPPING_LOCAL:'invalid'}).enabled,false);
});
test('server ignores client prices and calculates shipping',()=>{
 const b=body();b.items[0].price=1;assert.equal(validate(b,env()).total,85000);
 Object.assign(b.customer,{method:'shipping',zip:'20000',state:'Aguascalientes',city:'Aguascalientes',colony:'Centro',street:'Prueba 1'});
 assert.equal(validate(b,env()).total,90000);
});
test('invalid quantity, duplicate item and unknown products are rejected',()=>{
 for(const change of [b=>b.items[0].quantity=1.5,b=>b.items[0].variant=-1,b=>b.items.push({...b.items[0]}),b=>b.items[0].id='fake']){const b=body();change(b);assert.throws(()=>validate(b,env()),{status:400})}
});
test('stock reservation rolls back every item and order if one item is missing',async()=>{
 const e=env();stock(e);const b=body();b.items.push({id:'gato-005',variant:0,quantity:1});
 await assert.rejects(checkout(b,crypto.randomUUID(),e),{status:409});assert.equal(getStock(e),3);assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM orders').get().n,0);
});
test('idempotent checkout creates exactly one preference and reserves once',async()=>{
 const e=env();stock(e);let calls=0;await mock(async()=>{calls++;return preference()},async()=>{
 const key=crypto.randomUUID(),a=await checkout(body(),key,e),b=await checkout(body(),key,e);assert.deepEqual(a,b);assert.equal(calls,1);assert.equal(getStock(e),2);
 const changed=body();changed.items[0].quantity=2;await assert.rejects(checkout(changed,key,e),{status:409});
 });
});
test('parallel same-key requests never create a second preference',async()=>{
 const e=env();stock(e);let calls=0;await mock(async()=>{calls++;return preference()},async()=>{
 const key=crypto.randomUUID(),r=await Promise.allSettled([checkout(body(),key,e),checkout(body(),key,e)]);assert.ok(r.some(x=>x.status==='fulfilled'));assert.equal(calls,1);assert.equal(getStock(e),2);
 });
});
test('two buyers cannot oversell the last unit',async()=>{
 const e=env();stock(e,'venom-001',1);await mock(async()=>preference(),async()=>{
 const r=await Promise.allSettled([checkout(body(),crypto.randomUUID(),e),checkout(body(),crypto.randomUUID(),e)]);assert.equal(r.filter(x=>x.status==='fulfilled').length,1);assert.equal(getStock(e),0);
 });
});
test('uncertain provider response retains reservation, blocks duplicate retry',async()=>{
 const e=env();stock(e);let calls=0;await mock(async()=>{calls++;throw new Error('timeout')},async()=>{
 const key=crypto.randomUUID();await assert.rejects(checkout(body(),key,e),{status:503});await assert.rejects(checkout(body(),key,e),{status:409});assert.equal(calls,1);assert.equal(getStock(e),2);assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'needs_review');
 });
});
test('payment amount, currency, collector and mode must match',async()=>{
 const e=env();stock(e);await mock(async()=>preference(),async()=>{
 const r=await checkout(body(),crypto.randomUUID(),e);
 for(const fields of [{transaction_amount:1},{transaction_amount:850.001},{currency_id:'USD'},{collector_id:999},{live_mode:true}])await assert.rejects(applyPayment({...payment(r.order_id),...fields},e),{status:409});
 });
});
test('late rejected attempt cannot erase approval; refund updates same payment',async()=>{
 const e=env();stock(e);await mock(async()=>preference(),async()=>{
 const r=await checkout(body(),crypto.randomUUID(),e);await applyPayment(payment(r.order_id),e);
 await applyPayment({...payment(r.order_id,'rejected','2026-10-05T13:00:00Z'),id:999},e);
 assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'approved');
 await applyPayment(payment(r.order_id,'refunded','2026-10-05T14:00:00Z'),e);
 await applyPayment(payment(r.order_id,'approved','2026-10-05T12:00:00Z'),e);
 assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'refunded');
 });
});
test('webhook received before preference response does not get overwritten',async()=>{
 const e=env();stock(e);await mock(async(_url,options)=>{await applyPayment(payment(JSON.parse(options.body).external_reference),e);return preference()},async()=>{
 await checkout(body(),crypto.randomUUID(),e);assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'approved');
 });
});
test('signed webhook verifies id, request, timestamp and secret',async()=>{
 const e=env(),ts=String(Math.floor(Date.now()/1000)),v1=await hmac(e.MP_WEBHOOK_SECRET,`id:123;request-id:req1;ts:${ts};`);
 assert.equal(await signatureValid(`ts=${ts},v1=${v1}`,'req1','123',e),true);
 assert.equal(await signatureValid(`ts=${ts},v1=${v1}`,'req1','124',e),false);
 assert.equal(await signatureValid(`ts=1000,v1=${v1}`,'req1','123',e),false);
});
test('order status requires token and exposes no address or email',async()=>{
 const e=env();stock(e);await mock(async()=>preference(),async()=>{
 const r=await checkout(body(),crypto.randomUUID(),e);delete e.MP_ACCESS_TOKEN;
 await assert.rejects(orderStatus(r.order_id,'bad',e),{status:404});
 assert.deepEqual(Object.keys(await orderStatus(r.order_id,r.status_token,e)).sort(),['fulfillment_hold','mode','notifications','order_id','payment_test','shipping','status','total']);
 });
});
test('HTTP CORS, invalid bodies, signatures, config and private paths',async()=>{
 const e=env(),base='https://oda.example.com';
 const wrong=await worker.fetch(new Request(base+'/api/checkout',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'application/json'},body:'{}'}),e);assert.equal(wrong.status,403);
 const preflight=await worker.fetch(new Request(base+'/api/checkout',{method:'OPTIONS',headers:{Origin:'https://armando858d.github.io'}}),e);assert.equal(preflight.status,204);
 const tooBig=await worker.fetch(new Request(base+'/api/checkout',{method:'POST',headers:{Origin:'https://armando858d.github.io','Content-Type':'application/json'},body:'x'.repeat(16001)}),e);assert.equal(tooBig.status,413);
 assert.equal((await worker.fetch(new Request(base+'/api/webhooks/mercadopago',{method:'POST',body:'{}'}),e)).status,401);
 assert.equal((await worker.fetch(new Request(base+'/.dev.vars'),e)).status,404);
 const response=await worker.fetch(new Request(base+'/api/config'),{...e,PAYMENTS_ENABLED:'false'});assert.equal((await response.json()).enabled,false);
});


test('admin requires private bearer token and allowed origin',async()=>{
 const e=env();e.ADMIN_TOKEN='s'.repeat(40);
 const call=(token,origin='https://armando858d.github.io')=>worker.fetch(new Request('https://api.example/api/admin/status',{headers:{Origin:origin,Authorization:'Bearer '+token}}),e);
 assert.equal((await call('bad')).status,401);
 assert.equal((await call(e.ADMIN_TOKEN,'https://evil.example')).status,403);
 const r=await call(e.ADMIN_TOKEN);assert.equal(r.status,200);const d=await r.json();assert.equal(d.inventory.length,14);assert.ok(!JSON.stringify(d).includes(e.ADMIN_TOKEN));
});

test('private live checkout keeps public payments closed and requires explicit confirmation',async()=>{
 const e={...env(),MP_MODE:'live',PAYMENTS_ENABLED:'false',ADMIN_TOKEN:'s'.repeat(40)};stock(e);
 const call=(payload,token=e.ADMIN_TOKEN,origin='https://armando858d.github.io')=>worker.fetch(new Request('https://api.example/api/admin/live-checkout',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(payload)}),e);
 assert.equal((await call(body(),'bad')).status,401);
 assert.equal((await call(body(),e.ADMIN_TOKEN,'https://evil.example')).status,403);
 assert.equal((await call(body())).status,400);
 e.MP_MODE='test';assert.equal((await call({...body(),confirm_real_payment:true})).status,409);e.MP_MODE='live';
 e.PICKUP_CONFIRMED='false';assert.equal((await call({...body(),confirm_real_payment:true})).status,409);e.PICKUP_CONFIRMED='true';
 await mock(async()=>Response.json({id:'live-pref',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=live'}),async()=>{
  const result=await call({...body(),confirm_real_payment:true});assert.equal(result.status,200);assert.equal((await result.json()).total,986);
 });
 assert.equal(config(e).enabled,false);assert.equal(getStock(e),2);
});
test('admin saves measured packages and rejects concurrent inventory changes',async()=>{
 const {admin}=await import('../src/admin.mjs');const e=env();
 const b={product_id:'venom-001',variant:0,previous_stock:0,stock:2,weight:1,length:20,width:20,height:30};
 await admin('/api/admin/inventory','POST',b,e);assert.equal(getStock(e),2);
 assert.equal(e.DB.sql.prepare('SELECT weight FROM package_profiles').get().weight,1);
 await assert.rejects(admin('/api/admin/inventory','POST',{...b,weight:9,stock:8},e),{status:409});
 assert.equal(getStock(e),2);assert.equal(e.DB.sql.prepare('SELECT weight FROM package_profiles').get().weight,1);
 await assert.rejects(admin('/api/admin/inventory','POST',{...b,weight:0},e),{status:400});
});

async function shippingEnv(){
 const e=env();Object.assign(e,{SHIPPING_PROVIDER:'envia',ENVIA_TOKEN:'mock-token',ENVIA_MODE:'test',ENVIA_CARRIERS:'fedex',LABEL_PURCHASES_ENABLED:'true'});stock(e);
 e.DB.sql.prepare('INSERT INTO package_profiles VALUES(?,?,?,?,?,?)').run('venom-001',0,0.5,10,10,10);
 const a={name:'Test',email:'test@example.com',phone:'4490000000',street:'Prueba',number:'1',district:'Centro',city:'Aguascalientes',state:'AG',country:'MX',postalCode:'20263',reference:''};
 e.DB.sql.prepare('INSERT INTO store_settings VALUES(?,?)').run('origin',JSON.stringify(a));
 return e;
}
function shippingBody(){return {items:body().items,customer:{name:'Test',email:'test@example.com',method:'shipping',phone:'4490000000',street:'Prueba',number:'1',colony:'Centro',city:'Aguascalientes',state:'Aguascalientes',state_code:'AG',zip:'20263',notes:''}};}
const rateResponse=()=>Response.json({meta:'rate',data:[{carrier:'fedex',service:'ground',totalPrice:150,currency:'MXN',dropOff:0,deliveryEstimate:'2 d?as'}]});
test('quote binds destination, server prices and expiry; checkout charges saved tariff',async()=>{
 const {rates,resolveQuote}=await import('../src/shipping.mjs');const e=await shippingEnv(),b=shippingBody();
 await mock(async url=>url.includes('mercadopago')?preference():rateResponse(),async()=>{
  const v=validate(b,e),r=await rates(v.items,v.customer,e);b.shipping_quote_id=r.quotes[0].id;
  await assert.rejects(resolveQuote(b.shipping_quote_id,v.items,{...v.customer,number:'99'},e),{status:409});
  const key=crypto.randomUUID(),order=await checkout({...b,shipping:1,total:1},key,e);assert.equal(order.total,1000);
  e.DB.sql.prepare('UPDATE shipping_quotes SET expires_at=1').run();
  assert.deepEqual(await checkout(b,key,e),order);
  await assert.rejects(checkout(b,crypto.randomUUID(),e),{status:409});
 });
});
test('label needs approved payment and matching price, concurrent requests buy once',async()=>{
 const {rates,purchaseLabel}=await import('../src/shipping.mjs');const e=await shippingEnv(),b=shippingBody();let purchases=0;
 await mock(async url=>{if(url.includes('mercadopago'))return preference();if(url.includes('generate')){purchases++;return Response.json({data:[{shipmentId:1,trackingNumber:'TEST123',label:'https://labels.example/test.pdf',currency:'MXN',totalPrice:150,carrier:'fedex',service:'ground'}]})}return rateResponse()},async()=>{
  const v=validate(b,e);b.shipping_quote_id=(await rates(v.items,v.customer,e)).quotes[0].id;
  const o=await checkout(b,crypto.randomUUID(),e);
  await assert.rejects(purchaseLabel(o.order_id,15000,e),{status:409});
  await applyPayment({...payment(o.order_id),transaction_amount:850,shipping_amount:150},e);
  await assert.rejects(purchaseLabel(o.order_id,1,e),{status:409});
  const result=await Promise.allSettled([purchaseLabel(o.order_id,15000,e),purchaseLabel(o.order_id,15000,e)]);
  assert.ok(result.some(r=>r.status==='fulfilled'));assert.equal(purchases,1);
  await purchaseLabel(o.order_id,15000,e);assert.equal(purchases,1);
 });
});
test('uncertain label response locks retries to prevent a second charge',async()=>{
 const {rates,purchaseLabel}=await import('../src/shipping.mjs');const e=await shippingEnv(),b=shippingBody();let purchases=0;
 await mock(async url=>{if(url.includes('mercadopago'))return preference();if(url.includes('generate')){purchases++;throw Error('timeout')}return rateResponse()},async()=>{
 const v=validate(b,e);b.shipping_quote_id=(await rates(v.items,v.customer,e)).quotes[0].id;const o=await checkout(b,crypto.randomUUID(),e);await applyPayment({...payment(o.order_id),transaction_amount:850,shipping_amount:150},e);
 await assert.rejects(purchaseLabel(o.order_id,15000,e),{status:503});await assert.rejects(purchaseLabel(o.order_id,15000,e),{status:409});assert.equal(purchases,1);
 });
});

test('Envia token accepts harmless copy formatting but rejects hidden placeholders',async()=>{const {enviaToken}=await import('../src/shipping.mjs');assert.equal(enviaToken('  Bearer abc.def.xyz  '),'abc.def.xyz');assert.equal(enviaToken('"abc.def.xyz"'),'abc.def.xyz');assert.throws(()=>enviaToken('********'),{status:409});assert.throws(()=>enviaToken('abc def'),{status:409});});

test('test preference lets the buyer sign in without prefilled payer email',async()=>{const e=env();stock(e);await mock(async(url,opts)=>{assert.equal(Object.hasOwn(JSON.parse(opts.body),'payer'),false);return preference()},async()=>{await checkout(body(),crypto.randomUUID(),e)});});

test('sandbox account may report live_mode true; real account must not approve test order',async()=>{const e=env();stock(e);let order;await mock(async()=>preference(),async()=>{order=await checkout(body(),crypto.randomUUID(),e)});await mock(async()=>Response.json({id:123,tags:['test_user']}),async()=>{await applyPayment({...payment(order.order_id),live_mode:true},e)});assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'approved');await mock(async()=>Response.json({id:123,tags:[]}),async()=>{await assert.rejects(applyPayment({...payment(order.order_id),live_mode:true},e),{status:409})});});

// CMS: edits must persist and payment validation must use server-side prices.
import {getContent,saveContent,pricedProducts,activePromotions,validateContent} from '../src/content.mjs';
test('catalog edits persist, initialize stock and reject stale writes',async()=>{
 const e=env(),c=await getContent(e);c.products.push({...c.products[0],id:'new-piece',name:'Nueva pieza',price:123});
 const saved=await saveContent(e,c);assert.equal(saved.revision,1);assert.equal((await getContent(e)).products.at(-1).price,123);
 assert.equal(getStock(e,'new-piece'),0);await assert.rejects(()=>saveContent(e,c),/Otra sesión/);
});
test('scheduled collection offers use strongest discount and expire precisely',()=>{
 const c={products:[{id:'p',price:100,variants:[{name:'Pintado',mod:50}],collection:'limited'},{id:'q',price:100,variants:[]}],promotions:[{active:true,title:'Global',percent:10},{active:true,title:'Especial',percent:20,collection:'limited',start:'2026-10-01T00:00:00Z',end:'2026-10-08T00:00:00Z'}]};
 const at=Date.parse('2026-10-07T00:00:00Z');assert.equal(activePromotions(c,at).length,2);const rows=pricedProducts(c,at);assert.equal(rows[0].price,80);assert.equal(rows[0].variants[0].mod,40);assert.equal(rows[1].price,90);assert.equal(pricedProducts(c,Date.parse('2026-10-08T00:00:00Z'))[0].price,90);
});
test('public content and server checkout share current product prices',async()=>{
 const e=env(),c=await getContent(e);c.products[0].price=200;c.promotions=[{id:'offer',title:'Semana especial',active:true,percent:25,collection:'',start:'',end:''}];await saveContent(e,c);
 const response=await worker.fetch(new Request('https://oda.example.com/api/content'),e);assert.equal(response.status,200);const d=await response.json();assert.equal(d.products[0].price,174);assert.equal(validate(body(),{...e,catalog:d.products}).total,17400);
});
test('catalog rejects HTML, executable images, invalid dates and discounts',async()=>{
 const e=env(),c=await getContent(e);c.products[0].image='javascript:alert(1)';assert.throws(()=>validateContent(c));c.products[0].image='ven1.png';c.products[0].name='<script>';assert.throws(()=>validateContent(c));c.products[0].name='Pieza';c.promotions=[{id:'bad',title:'Oferta',active:true,percent:101}];assert.throws(()=>validateContent(c));c.promotions[0].percent=10;c.promotions[0].start='tomorrow';assert.throws(()=>validateContent(c));
});

test('canvas products persist with photos, variants and zero initial stock',async()=>{
 const e=env(),c=await getContent(e);c.products.push({...c.products[0],id:'canvas-test',category:'lienzo',type:'fixed',price:450,variants:[{name:'40 × 60 cm',mod:0},{name:'60 × 80 cm',mod:200}],images:['angel1.png']});
 await saveContent(e,c);const saved=(await getContent(e)).products.at(-1);assert.equal(saved.category,'lienzo');assert.equal(saved.price,450);assert.equal(saved.variants[1].mod,200);assert.deepEqual(saved.images,['angel1.png']);assert.equal(getStock(e,'canvas-test'),0);
 const response=await worker.fetch(new Request('https://oda.example.com/api/content'),e);assert.equal((await response.json()).products.at(-1).category,'lienzo');
});

const skyRateFixture=()=>({id:'sky-rate',success:true,status:'approved',currency_code:'MXN',total:'120.50',provider_name:'fedex',provider_service_code:'ground',provider_display_name:'FedEx',provider_service_name:'Terrestre',days:3,shipment_creation_type:'single',pickup:true});
async function dualEnv(){const e=await shippingEnv();Object.assign(e,{SHIPPING_PROVIDER:'both',SKYDROPX_CLIENT_ID:crypto.randomUUID(),SKYDROPX_CLIENT_SECRET:'mock-only',SKYDROPX_MODE:'live'});return e;}
const skyFetch=async(url,opts)=>{if(url.includes('oauth/token'))return Response.json({access_token:'mock-access',expires_in:7200});if(url.includes('quotations'))return Response.json({id:'sky-quote',is_completed:true,rates:[skyRateFixture()]});return rateResponse();};
test('Skydropx waits for delayed rates without creating duplicate quotations',async()=>{
 const {skyOffers}=await import('../src/skydropx.mjs');const e=await dualEnv();let created=0,polls=0;
 await mock(async(url,o)=>{
  if(url.includes('oauth'))return skyFetch(url,o);
  if(o.body){created++;return Response.json({id:'slow-quote',is_completed:false});}
  polls++;assert.ok(url.endsWith('/quotations/slow-quote'));
  return Response.json({id:'slow-quote',is_completed:polls>=6,rates:polls>=6?[skyRateFixture()]:[]});
 },async()=>{const rates=await skyOffers({state:'AG'},{state:'AG'},[{dimensions:{length:10,width:10,height:10},weight:0.5,declaredValue:550}],e);assert.equal(rates[0].total_cents,12050);});
 assert.equal(created,1);assert.equal(polls,6);
});
test('dual-provider quotes retain provider, exact cents and distinguish live from test',async()=>{
 const {rates,resolveQuote}=await import('../src/shipping.mjs');const e=await dualEnv(),b=shippingBody(),v=validate(b,e);
 await mock(skyFetch,async()=>{const r=await rates(v.items,v.customer,e);assert.equal(r.quotes.length,2);const q=r.quotes.find(q=>q.provider==='skydropx');assert.equal(q.total,120.5);assert.equal(q.payable,false);assert.equal(r.quotes[0].provider,'envia');await assert.rejects(resolveQuote(q.id,v.items,v.customer,e),{status:409});});
});
test('one provider failure preserves rates from the other provider',async()=>{
 const {rates}=await import('../src/shipping.mjs');const e=await dualEnv(),v=validate(shippingBody(),e);
 await mock(async(url,opts)=>url.includes('skydropx')?Response.json({error:'unavailable'},{status:503}):rateResponse(),async()=>{const r=await rates(v.items,v.customer,e);assert.equal(r.partial,true);assert.deepEqual(r.unavailable_providers,['skydropx']);assert.equal(r.quotes[0].provider,'envia');});
 await mock(async(url,opts)=>url.includes('skydropx')?skyFetch(url,opts):Response.json({error:'down'},{status:503}),async()=>{const r=await rates(v.items,v.customer,e);assert.equal(r.quotes[0].provider,'skydropx');assert.equal(r.partial,true);});
});
test('Skydropx request uses real package measurements and ignores incomplete unsafe rates',async()=>{
 const {skyRate,skyOffers}=await import('../src/skydropx.mjs');const e=await dualEnv();
 for(const patch of [{success:false},{status:'pending'},{currency_code:'USD'},{total:-1},{total:'bad'},{requires_origin_verification:true},{shipment_creation_type:'multishipment'}])assert.equal(skyRate({...skyRateFixture(),...patch}),null);
 await mock(async(url,o)=>{if(url.includes('oauth'))return skyFetch(url,o);const b=JSON.parse(o.body);assert.equal(b.quotation.address_from.area_level1,'Aguascalientes');assert.equal(b.quotation.parcels[0].length,11);assert.equal(b.quotation.parcels[0].weight,0.5);assert.equal(b.quotation.parcels[0].package_protected,false);return Response.json({id:'quote',is_completed:true,rates:[skyRateFixture()]});},async()=>{await skyOffers({state:'AG',postalCode:'20263',city:'Aguascalientes',district:'Centro'},{state:'AG'},[{dimensions:{length:10.1,width:10,height:10},weight:0.5,declaredValue:850}],e);});
});
test('Skydropx label purchase requires explicit switch, approved live payment and never duplicates',async()=>{
 const {rates,purchaseLabel,labelRate}=await import('../src/shipping.mjs');const e=await dualEnv();e.MP_MODE='live';e.SKYDROPX_PACKAGE_CODES=JSON.stringify({'venom-001':{consignment_note:'12345678',package_type:'4G'}});let purchases=0;
 await mock(async(url,o)=>{
  if(url.includes('mercadopago'))return Response.json({id:'pref',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=test'});
  if(url.endsWith('/shipments')){purchases++;assert.equal(JSON.parse(o.body).shipment.unique_shipment,true);return Response.json({data:{id:'shipment',attributes:{payment_status:'paid',total:'120.50',carrier_name:'fedex'},relationships:{packages:{data:[{id:'pkg'}]}}},included:[{id:'pkg',attributes:{tracking_number:'TEST',label_url:'https://labels.example/sky.pdf'}}]});}
  return skyFetch(url,o);
 },async()=>{const b=shippingBody(),v=validate(b,e);const quotes=await rates(v.items,v.customer,e);b.shipping_quote_id=quotes.quotes.find(q=>q.provider==='skydropx').id;const o=await checkout(b,crypto.randomUUID(),e);await assert.rejects(purchaseLabel(o.order_id,12050,e),{status:409});e.DB.sql.prepare("UPDATE orders SET state='approved' WHERE id=?").run(o.order_id);await assert.rejects(purchaseLabel(o.order_id,12050,e),{status:409});e.SKYDROPX_LABEL_PURCHASES_ENABLED='true';await assert.rejects(purchaseLabel(o.order_id,1,e),{status:409});assert.equal((await labelRate(o.order_id,e)).provider,'skydropx');const result=await Promise.allSettled([purchaseLabel(o.order_id,12050,e),purchaseLabel(o.order_id,12050,e)]);assert(result.some(r=>r.status==='fulfilled'));assert.equal(purchases,1);await purchaseLabel(o.order_id,12050,e);assert.equal(purchases,1);});
});
test('Skydropx label timeout retains lock and does not fall through to Envia',async()=>{
 const {rates,purchaseLabel}=await import('../src/shipping.mjs');const e=await dualEnv();e.MP_MODE='live';e.SKYDROPX_LABEL_PURCHASES_ENABLED='true';e.SKYDROPX_PACKAGE_CODES=JSON.stringify({'venom-001':{consignment_note:'12345678',package_type:'4G'}});let purchases=0;
 await mock(async(url,o)=>{if(url.includes('mercadopago'))return Response.json({id:'pref',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=test'});if(url.endsWith('/shipments')){purchases++;throw Error('lost response')}return skyFetch(url,o);},async()=>{const b=shippingBody(),v=validate(b,e);b.shipping_quote_id=(await rates(v.items,v.customer,e)).quotes.find(q=>q.provider==='skydropx').id;const order=await checkout(b,crypto.randomUUID(),e);e.DB.sql.prepare("UPDATE orders SET state='approved' WHERE id=?").run(order.order_id);await assert.rejects(purchaseLabel(order.order_id,12050,e),{status:503});await assert.rejects(purchaseLabel(order.order_id,12050,e),{status:409});assert.equal(purchases,1);});
});

test('HTTP config retires Envia even when old Cloudflare variables remain',async()=>{
 const e=await dualEnv();const r=await worker.fetch(new Request('https://oda.example.com/api/config'),e);const d=await r.json();assert.deepEqual(d.shipping_providers,['skydropx']);assert.equal(d.shipping_provider,'skydropx');
});
test('Skydropx sandbox fails closed without separate credentials and confirmed host',async()=>{
 const {skyConfigured,skyCheck}=await import('../src/skydropx.mjs');const e=await dualEnv();e.SKYDROPX_MODE='test';assert.equal(skyConfigured(e),false);
 e.SKYDROPX_TEST_CLIENT_ID='mock-sandbox';e.SKYDROPX_TEST_CLIENT_SECRET='mock-secret';
 for(const u of ['https://api-pro.skydropx.com','https://sandbox.example.com','https://sb-pro.skydropx.com.evil.test','http://sb-pro.skydropx.com','https://sb-pro.skydropx.com/api/v1']){e.SKYDROPX_TEST_API_URL=u;assert.equal(skyConfigured(e),false)}
 e.SKYDROPX_TEST_API_URL='https://sb-pro.skydropx.com';
 await mock(async(url,init)=>{assert.equal(url,'https://sb-pro.skydropx.com/api/v1/oauth/token');assert.equal(init.body.get('client_id'),'mock-sandbox');return Response.json({access_token:'mock-token',expires_in:7200})},async()=>{assert.equal((await skyCheck(e)).mode,'test')});
});
test('sandbox quotes carry test mode and can be used only with test payments',async()=>{
 const {rates,resolveQuote}=await import('../src/shipping.mjs');const e=await dualEnv();Object.assign(e,{SHIPPING_PROVIDER:'skydropx',SKYDROPX_MODE:'test',SKYDROPX_TEST_API_URL:'https://sb-pro.skydropx.com',SKYDROPX_TEST_CLIENT_ID:crypto.randomUUID(),SKYDROPX_TEST_CLIENT_SECRET:'mock'});const v=validate(shippingBody(),e);
 await mock(async url=>{assert(String(url).startsWith('https://sb-pro.skydropx.com/'));return String(url).endsWith('/oauth/token')?Response.json({access_token:'mock-token',expires_in:7200}):Response.json({id:'sandbox-quote',is_completed:true,rates:[{id:'rate1',success:true,status:'approved',currency_code:'MXN',total:120.5,provider_name:'fedex',provider_service_code:'standard',shipment_creation_type:'single'}]})},async()=>{const r=await rates(v.items,v.customer,e);assert.equal(r.quotes[0].mode,'test');assert.equal(r.quotes[0].payable,true);await resolveQuote(r.quotes[0].id,v.items,v.customer,e);e.MP_MODE='live';await assert.rejects(resolveQuote(r.quotes[0].id,v.items,v.customer,e),{status:409})});
});

test('single-provider quotation preserves actionable origin errors without external calls',async()=>{
 const {rates}=await import('../src/shipping.mjs');const e=await dualEnv();e.SHIPPING_PROVIDER='skydropx';e.DB.sql.prepare("DELETE FROM store_settings WHERE key='origin'").run();const v=validate(shippingBody(),e);
 await mock(()=>{throw Error('Must not contact provider without origin')},async()=>{await assert.rejects(rates(v.items,v.customer,e),err=>err.status===409&&/origen/i.test(err.message))});
});

// Operación posterior al pago: reservas tardías, correo y rastreo.
const operations=await import('../src/operations.mjs');
const shopSettings=await import('../src/shop-settings.mjs');
async function reserved(e){stock(e);return mock(async()=>preference(),()=>checkout(body(),crypto.randomUUID(),e));}
function aged(e,id){e.DB.sql.prepare('UPDATE orders SET created_at=? WHERE id=?').run(Math.floor(Date.now()/1000)-90000,id);}
function expirationProvider(id,results=[]){return async(_e,_method,path)=>path.startsWith('/checkout/preferences/')?{external_reference:id,expires:true,expiration_date_to:new Date(Date.now()-7200000).toISOString()}:{results,paging:{total:results.length}};}
test('expired confirmed unpaid reservation releases once even with concurrent scans',async()=>{
 const e=env();e.RESERVATION_RECOVERY_ENABLED='true';const r=await reserved(e);aged(e,r.order_id);assert.equal(getStock(e),2);
 await Promise.all([operations.releaseExpired(e,expirationProvider(r.order_id),applyPayment),operations.releaseExpired(e,expirationProvider(r.order_id),applyPayment)]);
 assert.equal(getStock(e),3);assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'expired');
});
test('pending payment and incomplete provider pagination preserve reservation',async()=>{
 const e=env();e.RESERVATION_RECOVERY_ENABLED='true';const r=await reserved(e);aged(e,r.order_id);
 await operations.releaseExpired(e,expirationProvider(r.order_id,[payment(r.order_id,'pending')]),applyPayment);assert.equal(getStock(e),2);
 e.DB.sql.exec("UPDATE orders SET state='awaiting_payment'");await operations.releaseExpired(e,async(_e,_m,p)=>p.startsWith('/checkout/preferences/')?{external_reference:r.order_id,expires:true,expiration_date_to:new Date(Date.now()-7200000).toISOString()}:{results:[],paging:{total:101}},applyPayment);assert.equal(getStock(e),2);
});
test('late approved payment reacquires stock exactly once',async()=>{
 const e=env(),r=await reserved(e);e.DB.sql.exec("UPDATE orders SET inventory_released=1,state='expired'");assert.equal(getStock(e),3);
 await applyPayment(payment(r.order_id),e);await applyPayment(payment(r.order_id),e);assert.equal(getStock(e),2);assert.equal(e.DB.sql.prepare('SELECT fulfillment_hold FROM orders').get().fulfillment_hold,0);
});
test('late approval with no stock is recorded but cannot buy a label',async()=>{
 const e=env(),r=await reserved(e);e.DB.sql.exec("UPDATE orders SET inventory_released=1,state='expired'");stock(e,'venom-001',0);
 await applyPayment(payment(r.order_id),e);const row=e.DB.sql.prepare('SELECT * FROM orders').get();assert.equal(row.state,'approved');assert.equal(row.fulfillment_hold,1);assert.equal(getStock(e),0);
 stock(e,'venom-001',1);await operations.recoverLateReservation(e,r.order_id);assert.equal(getStock(e),0);assert.equal(e.DB.sql.prepare('SELECT fulfillment_hold FROM orders').get().fulfillment_hold,0);
});
function mailEnv(e){Object.assign(e,{EMAIL_ENABLED:'true',RESEND_API_KEY:'test-key',EMAIL_FROM:'ARTBAN <store@example.com>'});}
test('notification outbox is immutable, deduplicated and safe under parallel sends',async()=>{
 const e=env(),r=await reserved(e);mailEnv(e);e.DB.sql.exec("UPDATE orders SET mode='live'");const row=e.DB.sql.prepare('SELECT * FROM orders').get();
 await operations.queueNotice(e,row,'payment','https://example.com/order');await operations.queueNotice(e,row,'payment','https://example.com/changed');let calls=0;
 await mock(async(url,opts)=>{assert.equal(url,'https://api.resend.com/emails');assert.equal(opts.headers['Idempotency-Key'],r.order_id+'-payment');assert.ok(JSON.parse(opts.body).text.includes('https://example.com/order'));calls++;return Response.json({id:'email-test'})},async()=>{await Promise.all([operations.sendNotices(e),operations.sendNotices(e)]);await operations.sendNotices(e)});
 assert.equal(calls,1);assert.equal(e.DB.sql.prepare('SELECT state FROM notifications').get().state,'sent');
});
test('uncertain email is not retried after provider idempotency window',async()=>{
 const e=env();await reserved(e);mailEnv(e);e.DB.sql.exec("UPDATE orders SET mode='live'");await operations.queueNotice(e,e.DB.sql.prepare('SELECT * FROM orders').get(),'payment','https://example.com');
 await mock(async()=>{throw Error('timeout')},()=>operations.sendNotices(e));e.DB.sql.prepare('UPDATE notifications SET first_attempt=?,lease_until=0').run(Math.floor(Date.now()/1000)-83000);
 await mock(async()=>{assert.fail('Must not resend outside window')},()=>operations.sendNotices(e));assert.equal(e.DB.sql.prepare('SELECT state FROM notifications').get().state,'needs_review');
});
test('email disabled and test orders cannot enqueue customer messages',async()=>{
 const e=env();await reserved(e);const row=e.DB.sql.prepare('SELECT * FROM orders').get();await operations.queueNotice(e,{...row,mode:'live'},'payment','https://example.com');mailEnv(e);await operations.queueNotice(e,row,'payment','https://example.com');assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM notifications').get().n,0);
});
test('customer tracking exposes neither label PDF nor recipient data',async()=>{
 const e=env(),r=await reserved(e);e.DB.sql.prepare("INSERT INTO shipping_quotes(id,fingerprint,payload,carrier,service,description,total_cents,estimate,mode,expires_at) VALUES('q','f','{}','x','x','x',100,'x','test',9999999999)").run();
 e.DB.sql.prepare("INSERT INTO order_shipping(order_id,quote_id,state,label_data) VALUES(?,'q','ready',?)").run(r.order_id,JSON.stringify({labels:[{carrier:'Transportista',tracking:'123456',label_url:'https://private-label.example.com'}]}));
 const d=await operations.publicFulfillment(e,r.order_id);assert.deepEqual(d.shipping.labels,[{carrier:'Transportista',tracking:'123456'}]);assert.ok(!JSON.stringify(d).includes('private-label'));
});
test('shop data requires complete text and publishes validated fields only',async()=>{
 const e=env();assert.equal((await shopSettings.getShop(e)).configured,false);await assert.rejects(shopSettings.saveShop(e,{}),{status:400});
 const data=Object.fromEntries(shopSettings.shopFields.map(k=>[k,k==='contactEmail'?'contact@example.com':'Texto de prueba']));await shopSettings.saveShop(e,{...data,privateKey:'never expose'});const result=await shopSettings.getShop(e);assert.equal(result.configured,true);assert.equal(result.privateKey,undefined);await assert.rejects(shopSettings.saveShop(e,{...data,privacy:'<script>'}),{status:400});
});
test('fulfillment queues approved live orders only, without buying when disabled',async()=>{
 const e=env();await reserved(e);mailEnv(e);e.DB.sql.exec("UPDATE orders SET mode='live',state='approved'");await mock(async()=>{assert.fail('No provider calls with automatic purchase disabled')},()=>operations.fulfill(e,hmac));assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM notifications').get().n,1);
});
test('automatic fulfillment buys one verified label and queues tracking once',async()=>{
 const {rates}=await import('../src/shipping.mjs');const e=await dualEnv();Object.assign(e,{MP_MODE:'live',AUTO_LABELS_ENABLED:'true',SKYDROPX_LABEL_PURCHASES_ENABLED:'true',MAX_LABEL_COST_MXN:'150',SKYDROPX_PACKAGE_CODES:JSON.stringify({'venom-001':{consignment_note:'12345678',package_type:'4G'}})});mailEnv(e);let purchases=0;
 await mock(async(url,o)=>{
  if(url.includes('mercadopago'))return Response.json({id:'pref',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=test'});
  if(url.endsWith('/shipments')){purchases++;return Response.json({data:{id:'shipment',attributes:{payment_status:'paid',total:'120.50',carrier_name:'fedex'},relationships:{packages:{data:[{id:'pkg'}]}}},included:[{id:'pkg',attributes:{tracking_number:'TEST',label_url:'https://labels.example/sky.pdf'}}]});}
  return skyFetch(url,o);
 },async()=>{const b=shippingBody(),v=validate(b,e),quotes=await rates(v.items,v.customer,e);b.shipping_quote_id=quotes.quotes.find(q=>q.provider==='skydropx').id;await checkout(b,crypto.randomUUID(),e);e.DB.sql.exec("UPDATE orders SET state='approved'");await operations.fulfill(e,hmac);await operations.fulfill(e,hmac);assert.equal(purchases,1);assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM notifications').get().n,2);});
});

test('personalized requests are idempotent and admin tracking persists',async()=>{
 const e=env(),key=crypto.randomUUID(),b={name:'QA',email:'qa@example.com',phone:'',piece:'Figura',quantity:1,size:'10 cm',details:'Prueba',website:''};
 const a=await createRequest(b,key,e),again=await createRequest(b,key,e);assert.equal(a.id,again.id);
 await assert.rejects(createRequest({...b,quantity:2},key,e),{status:409});
 await requestAdmin('/api/admin/requests','POST',{id:a.id,status:'quoted',base_cents:15000,quote_cents:17400,internal_notes:'Revisado'},e);
 const rows=await requestAdmin('/api/admin/requests','GET',null,e);assert.equal(rows.requests.length,1);assert.equal(rows.requests[0].quote_cents,17400);assert.equal(rows.requests[0].request_key,undefined);
 await assert.rejects(createRequest({...b,email:'bad'},crypto.randomUUID(),e),{status:400});
});
test('marketplace links permit only official HTTPS hosts',async()=>{
 const e=env();await saveMarketplaces({tiktok:'https://www.tiktok.com/@artb4nn'},e);assert.equal((await marketplaces(e)).amazon,'');
 for(const u of ['https://amazon.com.evil.test','javascript:alert(1)','http://amazon.com','https://user:pass@amazon.com'])await assert.rejects(saveMarketplaces({amazon:u},e),{status:400});
});

// Owner-only $1 diagnostic: the code never grants a public catalog discount.
test('private one-peso coupon is hashed, expires, and requires authenticated owner',async()=>{
 const e={...env(),MP_MODE:'live',ADMIN_TOKEN:'z'.repeat(40)};
 const request=(path,data,auth=true)=>new Request('https://oda.example.com/api/admin/'+path,{method:'POST',headers:{Origin:'https://armando858d.github.io','Content-Type':'application/json',...(auth?{Authorization:'Bearer '+e.ADMIN_TOKEN}:{})},body:JSON.stringify(data)});
 assert.equal((await worker.fetch(request('payment-test-coupon',{},false),e)).status,401);
 assert.equal((await worker.fetch(request('payment-test-checkout',{confirm_real_payment:true},false),e)).status,401);
 const response=await worker.fetch(request('payment-test-coupon',{}),e);assert.equal(response.status,200);const c=await response.json();assert.equal(c.total,1);
 assert.ok(c.expires_at> Date.now()/1000+3500);assert.ok(!JSON.stringify(e.DB.sql.prepare('SELECT * FROM store_settings').all()).includes(c.code));
 const row=e.DB.sql.prepare("SELECT key FROM store_settings WHERE key LIKE 'payment-test:%'").get();
 e.DB.sql.prepare('UPDATE store_settings SET value=? WHERE key=?').run(JSON.stringify({expires_at:1}),row.key);
 assert.equal((await worker.fetch(request('payment-test-checkout',{code:c.code,name:'Prueba',email:'qa@example.com',confirm_real_payment:true}),e)).status,409);
 assert.equal((await worker.fetch(request('payment-test-coupon',{}),{...e,MP_MODE:'test'})).status,409);
});

test('one-peso coupon fixes the amount, claims once, and cannot reserve stock or buy shipping',async()=>{
 const {createPaymentCoupon,paymentCouponCheckout}=await import('../src/worker.mjs');
 const {fulfill}=await import('../src/operations.mjs');const {purchaseLabel}=await import('../src/shipping.mjs');
 const e={...env(),MP_MODE:'live',EMAIL_ENABLED:'true',RESEND_API_KEY:'test',EMAIL_FROM:'test@example.com',AUTO_LABELS_ENABLED:'true',LABEL_PURCHASES_ENABLED:'true',SKYDROPX_LABEL_PURCHASES_ENABLED:'true',SKYDROPX_MODE:'live'};
 stock(e);const c=await createPaymentCoupon(e);const data={code:c.code,name:'Prueba',email:'qa@example.com',confirm_real_payment:true,total:0,shipping_quote_id:'forged',customer:{method:'shipping'}};
 let calls=0;
 await mock(async(url,options)=>{
  calls++;assert.match(url,/checkout\/preferences/);const p=JSON.parse(options.body);assert.equal(p.items[0].unit_price,1);assert.equal(p.items[0].quantity,1);assert.equal(p.shipments.cost,0);assert.equal(p.payment_methods.installments,1);
  return Response.json({id:'live-private',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=private-test'});
 },async()=>{
  const attempts=await Promise.allSettled([paymentCouponCheckout(data,e),paymentCouponCheckout(data,e)]);const a=attempts.find(x=>x.status==='fulfilled').value;
  const retry=await paymentCouponCheckout(data,e);assert.equal(a.order_id,retry.order_id);assert.equal(a.total,1);assert.equal(calls,1);
  assert.equal(getStock(e),3);assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM order_items').get().n,0);assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM order_shipping').get().n,0);
  await assert.rejects(paymentCouponCheckout({...data,email:'other@example.com'},e),{status:409});
  e.DB.sql.prepare("UPDATE orders SET state='approved' WHERE id=?").run(a.order_id);
  await fulfill(e,hmac);assert.equal(calls,1);assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM notifications').get().n,0);
  await assert.rejects(purchaseLabel(a.order_id,100,e),{status:409});assert.equal(calls,1);
  await assert.rejects(paymentCouponCheckout(data,e),{status:409});
 });
 assert.throws(()=>validate({items:[{id:'private-payment-test',variant:0,quantity:1}],customer:{name:'Prueba',email:'qa@example.com',method:'payment_test'}},e),{status:409});
});

test('uncertain one-peso preference cannot consume coupon twice or raise amount',async()=>{
 const {createPaymentCoupon,paymentCouponCheckout}=await import('../src/worker.mjs');const e={...env(),MP_MODE:'live'};const c=await createPaymentCoupon(e);
 const data={code:c.code,name:'Prueba',email:'qa@example.com',confirm_real_payment:true};let calls=0;
 await assert.rejects(paymentCouponCheckout({...data,confirm_real_payment:false},e),{status:400});
 await mock(async()=>{calls++;throw Error('timeout')},async()=>{await assert.rejects(paymentCouponCheckout(data,e),{status:503});await assert.rejects(paymentCouponCheckout(data,e),{status:409});assert.equal(calls,1)});
 assert.equal(e.DB.sql.prepare('SELECT total_cents FROM orders').get().total_cents,100);
});

test('one-peso live payment must match amount and status identifies diagnostic order',async()=>{
 const {createPaymentCoupon,paymentCouponCheckout}=await import('../src/worker.mjs');const e={...env(),MP_MODE:'live'};const c=await createPaymentCoupon(e);let order;
 await mock(async()=>Response.json({id:'p1',init_point:'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=p1'}),async()=>{order=await paymentCouponCheckout({code:c.code,name:'Prueba',email:'qa@example.com',confirm_real_payment:true},e)});
 const paid={...payment(order.order_id),transaction_amount:1,shipping_amount:0,live_mode:true};
 await mock(async url=>Response.json(url.includes('/users/me')?{id:123,tags:[]}:{results:[paid]}),async()=>{
  await assert.rejects(applyPayment({...paid,transaction_amount:2},e),{status:409});
  await applyPayment(paid,e);const result=await orderStatus(order.order_id,order.status_token,e);assert.equal(result.status,'approved');assert.equal(result.payment_test,true);assert.equal(result.total,1);assert.equal(result.shipping.state,'not_required');
 });
});

test('catalog preserves independent home and carousel selections',async()=>{
 const {validateContent}=await import('../src/content.mjs');const {getContent}=await import('../src/content.mjs');const content=await getContent(env());content.products[0].carousel=true;content.products[0].featured=false;const result=validateContent(content);assert.equal(result.products[0].carousel,true);assert.equal(result.products[0].featured,false);assert.equal(result.products[1].carousel,false);
});

test('IVA shown in the catalog matches the checkout after a discount, finish and quantity, ignoring a stale browser price',async()=>{
 const e=env();stock(e);
 const raw=await getContent(e),p=raw.products.find(p=>p.id==='venom-001');
 p.price=100;p.variants[0].mod=10;
 raw.promotions=[{active:true,title:'Promo',percent:10}];
 e.DB.sql.prepare("INSERT OR REPLACE INTO store_settings(key,value) VALUES('content',?)").run(JSON.stringify(raw));
 const catalog=await (await worker.fetch(new Request(e.API_URL+'/api/content'),e)).json();
 const row=catalog.products.find(r=>r.id===p.id);
 assert.equal(row.price,104.4);
 assert.equal(row.variants[0].base_cents,9900);
 const b=body();b.items[0].quantity=2;
 const send=()=>worker.fetch(new Request(e.API_URL+'/api/checkout',{method:'POST',headers:{Origin:new URL(e.SITE_URL).origin,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(b)}),e);
 b.expected_items_cents=19800;
 assert.equal((await send()).status,409);
 assert.equal(getStock(e),3);
 b.expected_items_cents=22968;
 await mock(async(u,o)=>{assert.equal(JSON.parse(o.body).items[0].unit_price,114.84);return preference()},async()=>{
   const result=await send();assert.equal(result.status,200);assert.equal((await result.json()).total,229.68);
 });
 assert.equal(getStock(e),1);
});

test('accepted job becomes a single order and a single payment link for the full IVA-inclusive amount',async()=>{
 const e={...env(),ADMIN_TOKEN:'t'.repeat(40)};
 const b={name:'Client',email:'qa@example.com',phone:'4490000000',piece:'Pintura',quantity:4,size:'50 cm',details:'Azul',website:''};
 const {id}=await createRequest(b,crypto.randomUUID(),e);
 const call=async (path,data,authorized=true)=>worker.fetch(new Request(e.API_URL+'/api/admin/'+path,{method:'POST',headers:{Origin:new URL(e.SITE_URL).origin,Authorization:authorized?'Bearer '+e.ADMIN_TOKEN:'','Content-Type':'application/json'},body:JSON.stringify(data)}),e);
 const payload={id,confirm:true,quote_cents:11600},quote={id,status:'quoted',base_cents:10000,quote_cents:11600,internal_notes:'Confidencial'};
 assert.equal((await call('requests/order',payload,false)).status,401);
 assert.equal((await call('requests/order',payload)).status,409);
 assert.equal((await call('requests',{...quote,quote_cents:10000})).status,400);
 assert.equal((await call('requests',quote)).status,200);
 assert.equal((await call('requests/order',{...payload,quote_cents:1})).status,409);
 const first=await (await call('requests/order',payload)).json();
 const again=await (await call('requests/order',payload)).json();
 assert.equal(first.total_cents,11600);assert.equal(first.order_id,again.order_id);
 assert.equal((await call('requests',quote)).status,409);
 const saved=e.DB.sql.prepare('SELECT * FROM orders').all();
 assert.equal(saved.length,1);assert.equal(saved[0].state,'pending_payment');
 assert.equal(JSON.parse(saved[0].items)[0].iva_cents,1600);
 assert.doesNotMatch(JSON.stringify(saved),/Confidencial/);
 assert.equal(e.DB.sql.prepare('SELECT count(*) n FROM order_items').get().n,0);
 const path='orders/'+first.order_id+'/link';
 let links=0;
 await mock(async (url,init)=>{
  const body=JSON.parse(init.body);links++;
  assert.equal(body.items[0].unit_price,116);assert.equal(body.items[0].quantity,1);
  assert.equal(body.external_reference,first.order_id);assert.doesNotMatch(init.body,/Confidencial/);
  return preference();
 },async()=>{
   assert.equal((await call(path,{})).status,200);
   assert.equal((await call(path,{})).status,200);
 });
 assert.equal(links,1);
 await applyPayment({...payment(first.order_id),transaction_amount:116},e);
 assert.equal(e.DB.sql.prepare('SELECT state FROM orders').get().state,'approved');
 assert.equal((await call(path,{})).status,409);
});

test('existing quoted totals remain unchanged when editing notes',async()=>{
 const e=env(),b={name:'Client',email:'qa@example.com',phone:'',piece:'Pintura',quantity:1,size:'50 cm',details:'Azul'};
 const {id}=await createRequest(b,crypto.randomUUID(),e);
 e.DB.sql.prepare("UPDATE custom_requests SET status='quoted',quote_cents=10000 WHERE id=?").run(id);
 await requestAdmin('/api/admin/requests','POST',{id,status:'quoted',base_cents:null,quote_cents:10000,internal_notes:'OK'},e);
 const r=(await requestAdmin('/api/admin/requests','GET',null,e)).requests[0];
 assert.equal(r.quote_cents,10000);assert.equal(r.base_cents,null);
});

test('a PDF invitation is private, does not create an order on open and stops accepting payments after approval',async()=>{
 const e={...env(),ADMIN_TOKEN:'t'.repeat(40)};
 const {id}=await createRequest({name:'Nombre del cliente',email:'buyer@example.org',phone:'1234567890',
    piece:'Lienzo',size:'30 cm',quantity:3,details:'Información de referencia'},crypto.randomUUID(),e);
 const call=(path,data,auth=false)=>worker.fetch(new Request(e.API_URL+'/api/'+path,{method:'POST',
    headers:{Origin:new URL(e.SITE_URL).origin,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+e.ADMIN_TOKEN}:{})},
    body:JSON.stringify(data)}),e);
 const amount={id,quote_cents:11600};
 const save=(status='quoted',base_cents=10000)=>call('admin/requests',{id,status,base_cents,
    quote_cents:base_cents+Math.round(base_cents*.16),internal_notes:'Notas privadas'},true);
 const generate=()=>call('admin/requests/document',amount,true);
 assert.equal((await call('admin/requests/document',amount)).status,401);
 assert.equal((await generate()).status,409);
 assert.equal((await save()).status,200);
 const doc=await (await generate()).json();
 assert.equal(doc.name,'Nombre del cliente');assert.equal(doc.base_cents,10000);assert.equal(doc.iva_cents,1600);
 assert(!JSON.stringify(doc).includes('Notas privadas'));
 assert.equal(new URL(doc.url).pathname,'/ODA/cotizacion.html');
 const token=new URL(doc.url).hash.slice(1);
 const view=()=>call('quote-payment',{token,action:'view'});
 const accept=()=>call('quote-payment',{token,action:'accept',confirm:true,quote_cents:11600});
 assert.equal((await call('quote-payment',{token:'',action:'view'})).status,404);
 assert.equal((await call('quote-payment',{token,action:'accept',confirm:false,quote_cents:11600})).status,400);
 const preview=await (await view()).json();
 assert.equal(preview.can_pay,true);assert.equal(preview.quote_cents,11600);
 assert.deepEqual(Object.keys(preview).sort(),['base_cents','can_pay','expires','iva_cents','quote_cents','reference','state']);
 assert.equal(e.DB.sql.prepare('SELECT COUNT(*) n FROM orders').get().n,0);
 let links=0;
 await mock(async (url,init)=>{
  assert.equal(JSON.parse(init.body).items[0].unit_price,116);links++;return preference();
 },async()=>{
  const accepted=await (await accept()).json();assert(accepted.checkout_url);
  assert.deepEqual(await (await accept()).json(),accepted);
 });
 assert.equal(links,1);
 const orders=e.DB.sql.prepare('SELECT * FROM orders').all();assert.equal(orders.length,1);
 const order=orders[0];
 assert.equal((await (await generate()).json()).order_id,order.id);
 await applyPayment({...payment(order.id),transaction_amount:116},e);
 assert.equal((await (await view()).json()).can_pay,false);
 assert.equal((await accept()).status,409);
 assert.equal((await (await generate()).json()).url,null);
 e.DB.sql.prepare('DELETE FROM custom_requests WHERE id=?').run(id);
 const archived=await (await generate()).json();
 assert.equal(archived.quote_cents,11600);assert.equal(archived.state,'approved');assert.equal(archived.url,null);
});

test('withdrawn, revised and expired quotations do not open a checkout',async()=>{
 const e={...env(),ADMIN_TOKEN:'f'.repeat(40)};
 const {id}=await createRequest({name:'Cliente',email:'demo@example.org',phone:'',piece:'Gato',size:'15 cm',quantity:1,details:'Azul'},crypto.randomUUID(),e);
 const update=(status='quoted',base_cents=10000)=>requestAdmin('/api/admin/requests','POST',{id,status,base_cents,
   quote_cents:base_cents+Math.round(base_cents*.16),internal_notes:''},e);
 const post=(path,data)=>worker.fetch(new Request(e.API_URL+'/api/'+path,{method:'POST',
   headers:{Origin:new URL(e.SITE_URL).origin,'Content-Type':'application/json',Authorization:'Bearer '+e.ADMIN_TOKEN},body:JSON.stringify(data)}),e);
 await update();
 const d=await (await post('admin/requests/document',{id,quote_cents:11600})).json();
 const accept=()=>post('quote-payment',{token:new URL(d.url).hash.slice(1),action:'accept',confirm:true,quote_cents:11600});
 await update('closed');assert.equal((await accept()).status,409);
 await update('quoted',20000);assert.equal((await accept()).status,409);
 await update();
 const original=Date.now;
 try{Date.now=()=>original()+8*86400000;assert.equal((await accept()).status,410)}
 finally{Date.now=original}
 assert.equal(e.DB.sql.prepare('SELECT count(*) n FROM orders').get().n,0);
});
