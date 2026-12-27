import {APIError} from './errors.mjs';
import {withIVA} from './tax.mjs';

const query=(e,sql,...params)=>e.DB.prepare(sql).bind(...params);
const fail=(code,text)=>{throw new APIError(code,text)};
const now=()=>Math.floor(Date.now()/1000);
const fields=`SELECT q.id,q.name,q.email,q.phone,q.piece,q.quantity,q.size,q.details,q.created_at,
  q.status,q.quote_cents,q.internal_notes,t.base_cents,t.iva_cents,o.id AS order_id
  FROM custom_requests q LEFT JOIN artban_quote_totals t ON t.request_id=q.id
  LEFT JOIN orders o ON o.request_key='custom:'||q.id`;

export async function listQuotes(e){
  return {requests:(await query(e,fields+' ORDER BY q.created_at DESC LIMIT 100').all()).results};
}

export async function saveQuote(e,b){
  if(!['new','reviewing','quoted','closed'].includes(b?.status)||typeof b.id!=='string'||
     typeof b.internal_notes!=='string'||b.internal_notes.length>2000)fail(400,'Revisa el estado y las notas.');
  const row=await query(e,fields+' WHERE q.id=?',b.id).first();
  if(!row)fail(404,'No encontramos la solicitud.');
  if(row.order_id)fail(409,'Esta cotización ya tiene pedido. Actualiza el panel.');
  const base=b.base_cents;
  const clear=base===null&&b.quote_cents===null;
  const legacy=base===null&&row.base_cents==null&&row.quote_cents!=null&&row.quote_cents===b.quote_cents;
  if(!clear&&!legacy&&(!Number.isSafeInteger(base)||base<1||base>100000000||withIVA(base)!==b.quote_cents))
    fail(400,'Revisa el precio base y el IVA. Si tenías el panel abierto, recarga la página.');
  if(clear&&b.status==='quoted')fail(400,'Captura el precio base antes de marcar como cotizada.');
  const guard="NOT EXISTS(SELECT 1 FROM orders WHERE request_key='custom:'||custom_requests.id)";
  const commands=[query(e,`UPDATE custom_requests SET status=?,quote_cents=?,internal_notes=?
     WHERE id=? AND quote_cents IS ? AND ${guard}`,b.status,b.quote_cents,b.internal_notes,b.id,row.quote_cents)];
  if(!legacy){
    commands.push(clear
      ?query(e,'DELETE FROM artban_quote_totals WHERE request_id=? AND changes()=1',b.id)
      :query(e,`INSERT INTO artban_quote_totals(request_id,base_cents,iva_cents)
          SELECT ?,?,? WHERE changes()=1 ON CONFLICT(request_id) DO UPDATE SET
          base_cents=excluded.base_cents,iva_cents=excluded.iva_cents`,b.id,base,b.quote_cents-base));
  }
  const [updated]=await e.DB.batch(commands);
  if(!updated.meta.changes)fail(409,'La cotización cambió. Actualiza el panel antes de continuar.');
  return {saved:true};
}

export async function convertQuote(e,b){
  if(typeof b?.id!=='string'||b.confirm!==true||!Number.isSafeInteger(b.quote_cents)||b.quote_cents<=0)
    fail(400,'Confirma el importe y la aceptación del cliente.');
  const key='custom:'+b.id;
  const existing=async()=>query(e,'SELECT id AS order_id,total_cents FROM orders WHERE request_key=?',key).first();
  const prior=await existing();
  if(prior)return prior;
  const q=await query(e,fields+' WHERE q.id=?',b.id).first();
  if(!q)fail(404,'No encontramos la solicitud.');
  if(q.status!=='quoted'||q.quote_cents!==b.quote_cents)
    fail(409,'Guarda la cotización con el importe acordado antes de crear el pedido.');
  const id='4RT-'+crypto.randomUUID().replaceAll('-','');
  const customer={name:q.name,email:q.email,phone:q.phone,method:'custom',quote_id:q.id};
  // A quote is a full job, not a stock-keeping unit. Do not reserve catalog stock.
  const item={id:q.id,title:q.piece+' · '+q.size,quantity:q.quantity,job_cents:q.quote_cents,details:q.details,
    base_cents:q.base_cents,iva_cents:q.iva_cents};
  await e.DB.batch([
    query(e,`INSERT INTO orders(id,request_key,fingerprint,items,customer,total_cents,shipping_cents,state,created_at,mode)
      SELECT ?,?,?,?,?,?,0,'pending_payment',?,? FROM custom_requests
      WHERE id=? AND status='quoted' AND quote_cents=? ON CONFLICT(request_key) DO NOTHING`,
      id,key,key,JSON.stringify([item]),JSON.stringify(customer),q.quote_cents,now(),e.MP_MODE,q.id,q.quote_cents),
    query(e,"UPDATE custom_requests SET status='closed' WHERE id=? AND EXISTS(SELECT 1 FROM orders WHERE id=?)",q.id,id)
  ]);
  const result=await existing();
  if(!result)fail(409,'El importe o el estado cambió. Actualiza el panel.');
  return result;
}

export async function createQuoteLink(e,id,services){
  const {mp,sign,config}=services;
  if(!config.enabled)fail(503,'El pago en línea no está disponible.');
  const row=await query(e,"SELECT * FROM orders WHERE id=? AND mode=? AND request_key LIKE 'custom:%'",id,e.MP_MODE).first();
  if(!row)fail(404,'No encontramos el pedido personalizado.');
  const customer=JSON.parse(row.customer);
  if(row.state==='awaiting_payment'&&customer.link_expires>now()&&row.checkout_url)
    return {checkout_url:row.checkout_url,expires_at:customer.link_expires};
  if(row.state!=='pending_payment')fail(409,'Revisa el estado del pago antes de compartir un enlace.');
  const claim=await query(e,"UPDATE orders SET state='creating' WHERE id=? AND state='pending_payment' AND preference_id IS NULL",id).run();
  if(!claim.meta.changes)fail(409,'Ya se está preparando el enlace. Actualiza el panel.');
  try{
    const expires=now()+7*86400;
    const token=await sign(e.STATUS_SIGNING_SECRET,id);
    const callback=e.SITE_URL.replace(/\/$/,'')+'/pago.html?'+new URLSearchParams({order:id,token,custom:'1'});
    const result=await mp(e,'POST','/checkout/preferences',{
      items:[{id:customer.quote_id,title:'ARTBAN · Pedido personalizado #'+id.slice(-6).toUpperCase(),
        currency_id:'MXN',quantity:1,unit_price:row.total_cents/100}],
      external_reference:id,notification_url:e.API_URL.replace(/\/$/,'')+'/api/webhooks/mercadopago',
      back_urls:{success:callback,pending:callback,failure:callback},auto_return:'approved',
      payment_methods:{installments:config.max_installments},expires:true,expiration_date_to:new Date(expires*1000).toISOString(),
      statement_descriptor:'4RTB4N STUDIO'
    });
    const url=new URL(e.MP_MODE==='live'?result.init_point:result.sandbox_init_point);
    const host=e.MP_MODE==='live'?'www.mercadopago.com.mx':'sandbox.mercadopago.com.mx';
    if(!result.id||url.protocol!=='https:'||url.host!==host||url.username||url.password)throw Error();
    customer.link_expires=expires;
    const saved=await query(e,`UPDATE orders SET state='awaiting_payment',checkout_url=?,preference_id=?,customer=?
      WHERE id=? AND state='creating'`,url.href,String(result.id),JSON.stringify(customer),id).run();
    if(!saved.meta.changes)throw Error();
    return {checkout_url:url.href,expires_at:expires};
  }catch{
    // An unreturned link cannot have been shared. A retry keeps the same order.
    await query(e,"UPDATE orders SET state='pending_payment' WHERE id=? AND state='creating' AND preference_id IS NULL",id).run();
    fail(503,'No se pudo obtener el enlace. Actualiza el pedido para revisar su estado antes de reintentar.');
  }
}
