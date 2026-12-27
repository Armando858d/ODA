import { buildPushPayload } from '@block65/webcrypto-web-push';

const seconds = () => Math.floor(Date.now()/1000);
const actions = ['/push/status','/push/subscribe','/push/remove','/push/test'];
const storeCheck = 'https://oda-pagos.oda-pagos-cloudflare.workers.dev/api/admin/marketplaces';
const devices = 'artban_push_devices', jobs = 'artban_push_jobs';
const sql = (env,query,...values) => values.length ? env.DB.prepare(query).bind(...values) : env.DB.prepare(query);

function keyPair(env) {
  const keys = JSON.parse(env.VAPID_KEYS || '{}');
  if (!/^B[\w-]{86}$/.test(keys.publicKey) || !/^[\w-]{43}$/.test(keys.privateKey)) throw Error('VAPID');
  return {subject:env.SITE_URL+'/',publicKey:keys.publicKey,privateKey:keys.privateKey};
}

function allowed(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length>3072) return false;
  let u;
  try { u = new URL(endpoint); } catch { return false; }
  const h = u.hostname;
  return u.protocol==='https:' && !u.port && !u.username && !u.password && !u.hash &&
    u.pathname.length>1 && (h==='fcm.googleapis.com' || h==='updates.push.services.mozilla.com' ||
    h.endsWith('.push.services.mozilla.com') || h.endsWith('.notify.windows.com') || h.endsWith('.push.apple.com'));
}

async function send(env,device,kind,transport) {
  const sub = JSON.parse(device.subscription);
  if (!allowed(sub.endpoint)) return 410;
  const data = {kind};
  if(kind==='paid' && /^4RT-[a-f0-9]{32}$/.test(device.event_id))data.reference=device.event_id.slice(-6).toUpperCase();
  const payload = await buildPushPayload({data,options:{ttl:kind==='test'?90:21600,urgency:'high'}},sub,keyPair(env));
  const result = await transport(sub.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(8000)});
  if (result.body) await result.body.cancel();
  if ([404,410].includes(result.status)) await sql(env,`DELETE FROM ${devices} WHERE id=?`,device.id).run();
  return result.status;
}

// Repeat a short overlap on each run so a checkout whose payment link was
// assigned after its order row was written still generates a single alert.
export async function dispatch(env,now=seconds(),transport=fetch) {
  keyPair(env);
  const last = await sql(env,'SELECT tick FROM artban_push_clock WHERE id=1').first();
  if (await sql(env,`SELECT 1 FROM ${devices} LIMIT 1`).first()) {
    const since = Math.max(now-86400,(last?.tick || 0)-1800);
    await env.DB.batch([
      sql(env,`INSERT OR IGNORE INTO ${jobs}(device,kind,event_id,created_at)
        SELECT d.id,'sales',o.id,o.created_at FROM ${devices} d JOIN orders o ON o.created_at>d.started
        WHERE o.created_at>=? AND o.mode='live' AND (o.preference_id IS NOT NULL OR o.request_key LIKE 'custom:%')
        AND coalesce(json_extract(o.customer,'$.method'),'')!='payment_test'`,since),
      sql(env,`INSERT OR IGNORE INTO ${jobs}(device,kind,event_id,created_at)
        SELECT d.id,'requests',q.id,q.created_at FROM ${devices} d JOIN custom_requests q ON q.created_at>d.started
        WHERE q.created_at>=?`,since),
      sql(env,`INSERT OR IGNORE INTO ${jobs}(device,kind,event_id,created_at)
        SELECT d.id,'paid',p.order_id,p.confirmed_at FROM ${devices} d
        JOIN artban_paid_events p ON p.confirmed_at>=d.started
        JOIN orders o ON o.id=p.order_id
        WHERE p.confirmed_at>=? AND o.state='approved' AND o.mode='live'`,since),
      sql(env,`DELETE FROM ${jobs} WHERE created_at<?`,now-90000)
    ]);
    const {results} = await sql(env,`SELECT j.*,d.id,d.subscription FROM ${jobs} j JOIN ${devices} d ON d.id=j.device
      WHERE finished IS NULL AND available_at<=? AND attempts<7
      AND (j.kind!='paid' OR EXISTS(SELECT 1 FROM orders o WHERE o.id=j.event_id AND o.state='approved'))
      ORDER BY j.created_at,CASE j.kind WHEN 'paid' THEN 1 ELSE 0 END LIMIT 10`,now).all();
    for (const job of results) {
      const ids = [job.device,job.kind,job.event_id];
      const claim = await sql(env,`UPDATE ${jobs} SET attempts=attempts+1, available_at=?
        WHERE device=? AND kind=? AND event_id=? AND finished IS NULL AND available_at<=?`,
        now+60*2**job.attempts,...ids,now).run();
      if (!claim.meta.changes) continue;
      try {
        const status = await send(env,job,job.kind,transport);
        if (status>=200 && status<300) {
          await sql(env,`UPDATE ${jobs} SET finished=? WHERE device=? AND kind=? AND event_id=?`,now,...ids).run();
        }
      } catch { /* Try later without logging push credentials or endpoints. */ }
    }
  }
  await sql(env,'INSERT INTO artban_push_clock(id,tick) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET tick=max(tick,excluded.tick)',now).run();
}

async function handle(request,env) {
  const path = new URL(request.url).pathname;
  const origin = new URL(env.SITE_URL).origin;
  const headers = {'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  const reply = (data,status=200) => Response.json(data,{headers,status});
  const fail = (error,status) => reply({error},status);
  if (path==='/health' && request.method==='GET') {
    keyPair(env);
    const tick = await sql(env,'SELECT tick FROM artban_push_clock WHERE id=1').first();
    return reply({ok:true,scheduler:!!tick && seconds()-tick.tick<240});
  }
  if (request.headers.get('Origin')!==origin) return fail('Origen no permitido.',403);
  Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'});
  if (!actions.includes(path)) return fail('Ruta desconocida.',404);
  if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (request.method!=='POST') return fail('Usa POST.',405);
  const auth = request.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return fail('Entra al panel.',401);
  // Only the existing payments service holds the admin credential.
  const check = await env.STORE.fetch(storeCheck,{headers:{Origin:origin,Authorization:auth},redirect:'manual'});
  if (check.body) await check.body.cancel();
  if (check.status!==200) return fail('No se pudo validar tu sesión. Vuelve a entrar.',check.status===401?401:503);
  if (!request.headers.get('Content-Type')?.startsWith('application/json') || +request.headers.get('Content-Length')>8192)
    return fail('Formato incorrecto.',400);
  const data = await request.json().catch(()=>null);
  if (!data || typeof data!=='object') return fail('Datos incorrectos.',400);
  const endpoint = data.endpoint;
  if (path==='/push/status' && !endpoint) return reply({active:false,key:keyPair(env).publicKey});
  if (!allowed(endpoint)) return fail('Este servicio de notificaciones no es compatible.',400);
  if (path==='/push/remove') {
    await sql(env,`DELETE FROM ${devices} WHERE endpoint=?`,endpoint).run();
    return reply({active:false});
  }
  if (path==='/push/subscribe') {
    const {auth,p256dh} = data.keys || {};
    if (typeof auth!=='string' || typeof p256dh!=='string' || !/^[\w-]{22}$/.test(auth) || !/^B[\w-]{86}$/.test(p256dh))
      return fail('Suscripción inválida. Inténtalo de nuevo.',400);
    const subscription = {endpoint,keys:{auth,p256dh},expirationTime:null};
    // Validate the browser's keys before saving the device, without sending.
    await buildPushPayload({data:{kind:'test'}},subscription,keyPair(env));
    await sql(env,`INSERT INTO ${devices}(id,endpoint,subscription,started) VALUES(?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription`,
      crypto.randomUUID(),endpoint,JSON.stringify(subscription),seconds()).run();
    return reply({active:true});
  }
  const device = await sql(env,`SELECT id,subscription FROM ${devices} WHERE endpoint=?`,endpoint).first();
  if (path==='/push/status') return reply({active:!!device,key:keyPair(env).publicKey});
  if (!device) return fail('Activa los avisos de nuevo.',404);
  const status = await send(env,device,'test',fetch);
  if ([404,410].includes(status)) return fail('Suscripción caducada. Activa los avisos otra vez.',410);
  if (status<200 || status>=300) return fail('El servicio no aceptó la prueba. Vuelve a intentar.',502);
  return reply({sent:true});
}

export default {
  scheduled(event,env,ctx) { ctx.waitUntil(dispatch(env)); },
  async fetch(request,env) {
    try { return await handle(request,env); }
    catch {
      return Response.json({error:'Avisos no disponibles. Vuelve a intentar en un momento.'},
        {status:503,headers:{'Access-Control-Allow-Origin':new URL(env.SITE_URL).origin,'Cache-Control':'no-store'}});
    }
  }
};
