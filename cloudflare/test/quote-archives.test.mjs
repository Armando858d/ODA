import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import worker from '../src/worker.mjs';
import {runQuoteArchives,listQuoteArchives} from '../src/quote-archives.mjs';

const now = 1795867200;
const cutoff = now - 30 * 86400;
const site = 'https://armando858d.github.io';
const adminKey = 'test-archive-key-only-'.repeat(3);

function fixture(scope='both') {
  const conn = new DatabaseSync(':memory:');
  conn.exec('PRAGMA foreign_keys=ON');
  const directory = new URL('../migrations/',import.meta.url);
  for (const file of readdirSync(directory).sort()) conn.exec(readFileSync(new URL(file,directory),'utf8'));
  const DB = {
    prepare(query) {return {bind(...params) {
      const args=params.map(value=>value instanceof ArrayBuffer ? new Uint8Array(value) : value);
      const statement=conn.prepare(query);
      return {async first(){return statement.get(...args)},async all(){return {results:statement.all(...args)}},run(){return {meta:statement.run(...args)}}};
    }}},
    async batch(statements) {
      conn.exec('BEGIN IMMEDIATE');
      try {
        const result = statements.map(statement=>statement.run());
        conn.exec('COMMIT');
        return result;
      } catch (e) {
        conn.exec('ROLLBACK');
        throw e;
      }
    }
  };
  const custom = (id,time) => conn.prepare(
    "INSERT INTO custom_requests(id,request_key,fingerprint,name,email,phone,piece,quantity,size,details,created_at) VALUES(?,?,'a','Cliente ficticio','prueba@example.com','','Corazón 3D',1,'10 cm','Pieza de prueba',?)"
  ).run(id,id,time);
  const shipping = (id,time) => conn.prepare(
    "INSERT INTO shipping_quotes VALUES(?,'hash','{}','Carrier','Servicio','Envío de prueba',1000,'1 día','test',?)"
  ).run(id,time);
  const collect = table => conn.prepare('SELECT id FROM '+table+' ORDER BY id').all().map(row=>row.id);
  return {env:{DB,QUOTE_ARCHIVE_SCOPE:scope,SITE_URL:site+'/ODA',ADMIN_TOKEN:adminKey},conn,custom,shipping,collect};
}

test('archives only selected eligible quotes and leaves quotes attached to orders alone',async()=>{
  const {env,conn,custom,shipping,collect} = fixture('shipping');
  custom('custom-old',cutoff);
  shipping('expired',cutoff);
  shipping('linked',cutoff-1);
  shipping('recent',cutoff+1);
  conn.exec("INSERT INTO orders (id,request_key,fingerprint,mode,state,total_cents,shipping_cents,customer,created_at,items) VALUES ('order','key','hash','test','approved',1000,1000,'{}',0,'[]')");
  conn.exec("INSERT INTO order_shipping(order_id,quote_id) VALUES('order','linked')");
  assert.equal(await runQuoteArchives(env,now),1);
  assert.deepEqual(collect('shipping_quotes'),['linked','recent']);
  assert.deepEqual(collect('custom_requests'),['custom-old']);
  assert.deepEqual(collect('orders'),['order']);
  assert.equal(await runQuoteArchives(env,now),0);
  assert.equal((await listQuoteArchives(env)).archives[0].kind,'shipping');
});

test('preserves quotes if saving the archive or deleting the originals fails',async()=>{
  for (const [table,op] of [['quote_archives','INSERT'],['custom_requests','DELETE']]) {
    const {env,conn,custom,collect} = fixture();
    custom('old',cutoff);
    conn.exec("CREATE TRIGGER archive_failure BEFORE "+op+" ON "+table+" BEGIN SELECT RAISE(ABORT,'failed'); END");
    await assert.rejects(runQuoteArchives(env,now),/No se completó/);
    assert.deepEqual(collect('custom_requests'),['old']);
    assert.deepEqual(collect('quote_archives'),[]);
  }
});

test('leaves a concurrently edited quote to retry with the updated snapshot',async()=>{
  const {env,conn,custom,collect} = fixture('custom');
  custom('old',cutoff);
  const batch = env.DB.batch;
  env.DB.batch = statements=>{
    conn.exec("UPDATE custom_requests SET quote_cents=23500 WHERE id='old'");
    return batch(statements);
  };
  assert.equal(await runQuoteArchives(env,now),0);
  assert.deepEqual(collect('custom_requests'),['old']);
  assert.deepEqual(collect('quote_archives'),[]);
  assert.equal(await runQuoteArchives(env,now),1);
  assert.deepEqual(collect('custom_requests'),[]);
});

test('PDF download requires authorized admin and returns a private attachment',async()=>{
  const {env,custom} = fixture('custom');
  custom('old',cutoff);
  custom('recent',cutoff+1);
  assert.equal(await runQuoteArchives(env,now),1);
  const url='https://worker.example/api/admin/quote-archives';
  const headers={Origin:site,Authorization:'Bearer '+adminKey};
  const list=await worker.fetch(new Request(url,{headers}),env);
  assert.equal(list.status,200);
  const {archives} = await list.json();
  assert.equal(archives.length,1);
  assert.equal(archives[0].count,1);
  assert.equal(archives[0].created_at,now);
  assert.deepEqual(Object.keys(archives[0]).sort(),['count','created_at','id','kind']);
  const path=url+'/'+archives[0].id;
  assert.equal((await worker.fetch(new Request(path,{headers:{Origin:site}}),env)).status,401);
  assert.equal((await worker.fetch(new Request(path,{headers:{...headers,Origin:'https://other.example'}}),env)).status,403);
  const file=await worker.fetch(new Request(path,{headers}),env);
  assert.equal(file.status,200);
  assert.equal(file.headers.get('content-type'),'application/pdf');
  assert.equal(file.headers.get('cache-control'),'no-store');
  assert.match(file.headers.get('content-disposition'),/^attachment;/);
  assert.match(await file.text(),/^%PDF-/);
});
