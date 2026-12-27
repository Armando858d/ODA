import {emailReady} from './operations.mjs';
import {getShop,saveShop} from './shop-settings.mjs';
import {skyCheck,skyConfigured} from './skydropx.mjs';
import {getContent,saveContent} from './content.mjs';
import {APIError} from './errors.mjs';
import {address} from './shipping.mjs';
import CATALOG from './catalog.mjs';
const sql=(e,s,...a)=>e.DB.prepare(s).bind(...a);
export async function authenticate(request,e){
 if(!e.ADMIN_TOKEN||e.ADMIN_TOKEN.length<32)throw new APIError(503,'El acceso privado necesita ADMIN_TOKEN de al menos 32 caracteres.');
 const actual=request.headers.get('Authorization')||'';
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([hash(actual),hash('Bearer '+e.ADMIN_TOKEN)]);let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];
 if(d)throw new APIError(401,'La clave del panel no es correcta.');
}
export async function admin(path,method,body,e,mp){
 if(path==='/api/admin/content'){if(method==='GET')return getContent(e);if(method==='POST')return saveContent(e,body);}
 if(path==='/api/admin/shop'){if(method==='GET')return getShop(e);if(method==='POST')return saveShop(e,body);}
 if(path==='/api/admin/operations'&&method==='GET'){
  const issues=await sql(e,'SELECT * FROM operation_issues ORDER BY updated_at DESC LIMIT 50').all();
  const notices=await sql(e,'SELECT order_id,kind,state,attempts,last_error FROM notifications ORDER BY created_at DESC LIMIT 50').all();
  return {issues:issues.results,notifications:notices.results};
 }
 const CATALOG=(await getContent(e)).products;
 if(path==='/api/admin/skydropx-test'&&method==='POST')return skyCheck(e);
 if(path==='/api/admin/payment-diagnostic'&&method==='POST'){
  if(!/^4RT-[a-f0-9]{32}$/.test(body?.order_id||''))throw new APIError(400,'Referencia no válida.');
  const order=await sql(e,'SELECT id,total_cents,shipping_cents,mode FROM orders WHERE id=?',body.order_id).first();
  if(!order)throw new APIError(404,'Pedido no encontrado.');
  const data=await mp(e,'GET','/v1/payments/search?'+new URLSearchParams({external_reference:order.id,sort:'date_created',criteria:'desc',limit:'30'}));
  const account=await mp(e,'GET','/users/me');return {account_is_test:Array.isArray(account.tags)&&account.tags.includes('test_user'),account_matches:String(account.id)===e.MP_COLLECTOR_ID,order,payments:(data.results||[]).filter(p=>p.external_reference===order.id).map(p=>({id:p.id,status:p.status,transaction_amount:p.transaction_amount,shipping_amount:p.shipping_amount,total_paid_amount:p.transaction_details?.total_paid_amount,currency:p.currency_id,collector_matches:String(p.collector_id)===e.MP_COLLECTOR_ID,live_mode:p.live_mode}))};
 }
 if(path==='/api/admin/status'&&method==='GET'){
  const inventory=await sql(e,'SELECT i.*,p.weight,p.length,p.width,p.height FROM inventory i LEFT JOIN package_profiles p ON p.product_id=i.product_id AND p.variant=i.variant').all();
  const origin=await sql(e,"SELECT value FROM store_settings WHERE key='origin'").first();
  return {shop_configured:(await getShop(e)).configured,email_ready:emailReady(e),auto_labels:e.AUTO_LABELS_ENABLED==='true'&&e.LABEL_PURCHASES_ENABLED==='true'&&e.SKYDROPX_LABEL_PURCHASES_ENABLED==='true'&&e.MP_MODE==='live'&&e.SKYDROPX_MODE==='live'&&Number(e.MAX_LABEL_COST_MXN)>0,reservation_recovery:e.RESERVATION_RECOVERY_ENABLED==='true',mode:e.MP_MODE,payments_enabled:e.PAYMENTS_ENABLED==='true',skydropx_configured:skyConfigured(e),skydropx_mode:e.SKYDROPX_MODE||'pendiente',origin:origin?JSON.parse(origin.value):null,inventory:inventory.results.map(i=>{const p=CATALOG.find(p=>p.id===i.product_id);return {...i,title:(p?.name||i.product_id)+' / '+(p?.variants[i.variant]?.name||i.variant)}})};
 }
 if(path==='/api/admin/orders'&&method==='GET'){
  const r=await sql(e,`SELECT o.id,o.state,o.total_cents,o.shipping_cents,o.created_at,o.mode,o.items,o.customer,CASE WHEN o.request_key LIKE 'custom:%' AND o.state='awaiting_payment' AND json_extract(o.customer,'$.link_expires')>unixepoch() THEN o.checkout_url END AS custom_link,o.inventory_released,o.fulfillment_hold,s.state shipping_state,s.label_data FROM orders o LEFT JOIN order_shipping s ON s.order_id=o.id ORDER BY o.created_at DESC LIMIT 50`).all();return {orders:r.results.map(o=>(({label_data,...safe})=>{let data;try{data=JSON.parse(label_data)}catch{}return {...safe,items:JSON.parse(o.items),customer:JSON.parse(o.customer),labels:o.shipping_state==='ready'?data?.labels||[]:[],shipping_issue:data?.provider_response?.response?.error?.message==='SERVICE_QUOTE_ONLY'?'quote_only':o.shipping_state==='needs_review'?'needs_review':null}})(o))};
 }
 if(path==='/api/admin/mercadopago'&&method==='POST'){
  const user=await mp(e,'GET','/users/me');const accountIsTest=Array.isArray(user.tags)?user.tags.includes('test_user'):null;
  return {valid:true,collector_id:String(user.id),collector_matches:String(user.id)===e.MP_COLLECTOR_ID,account_is_test:accountIsTest,mode:e.MP_MODE,message:(accountIsTest===true?'La credencial pertenece a una cuenta de prueba; reemplázala por la de producción antes de vender. ':accountIsTest===false?'La cuenta no está marcada como usuario de prueba. ':'El proveedor no informó el tipo de cuenta. ')+'Todavía hace falta comprobar el pago y su notificación antes de habilitar ventas.'};
 }
 if(path==='/api/admin/origin'&&method==='POST'){
  const a=address(body);await sql(e,"INSERT INTO store_settings(key,value) VALUES('origin',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",JSON.stringify(a)).run();return {saved:true};
 }
 if(path==='/api/admin/inventory'&&method==='POST'){
  const p=CATALOG.find(p=>p.id===body?.product_id);
  if(!p?.variants[body?.variant]||!Number.isInteger(body.variant)||!Number.isInteger(body.stock)||body.stock<0||body.stock>10000||!Number.isInteger(body.previous_stock))throw new APIError(400,'Revisa el producto y las unidades disponibles.');
  for(const k of ['weight','length','width','height'])if(typeof body[k]!=='number'||!Number.isFinite(body[k])||body[k]<=0||body[k]>(k==='weight'?100:300))throw new APIError(400,'Indica el peso en kg y las medidas en cm del paquete cerrado.');
  // Compare the stock shown in the panel so a sale made meanwhile cannot be overwritten.
  const r=await e.DB.batch([
   sql(e,'UPDATE inventory SET stock=? WHERE product_id=? AND variant=? AND stock=?',body.stock,body.product_id,body.variant,body.previous_stock),
   sql(e,'INSERT INTO package_profiles(product_id,variant,weight,length,width,height) SELECT ?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(product_id,variant) DO UPDATE SET weight=excluded.weight,length=excluded.length,width=excluded.width,height=excluded.height',body.product_id,body.variant,body.weight,body.length,body.width,body.height)
  ]);
  if(r[0].meta.changes!==1)throw new APIError(409,'Las existencias cambiaron. Recarga el panel antes de guardar.');return {saved:true};
 }
 throw new APIError(404,'Ruta no encontrada.');
}
