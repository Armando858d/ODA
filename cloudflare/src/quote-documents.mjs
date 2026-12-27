import {APIError} from './errors.mjs';
import {convertQuote,createQuoteLink} from './quote-orders.mjs';

const now=()=>Math.floor(Date.now()/1000);
const validId=/^COT-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=(status,message)=>{throw new APIError(status,message)};
const invalid=()=>fail(404,'Este enlace no es válido. Solicita una nueva cotización al estudio.');
const changed=()=>fail(409,'La cotización cambió o se cerró. Pide al estudio la versión actual.');
const purpose=(e,text)=>'artban:quote:v1:'+e.MP_MODE+':'+text;

// The private and public endpoints deliberately return different fields.
// An accepted job remains available even after its request has been archived.
async function snapshot(e,id){
  if(typeof id!=='string'||!validId.test(id))invalid();
  const order=await e.DB.prepare(`SELECT id,state,total_cents,customer,items,mode
    FROM orders WHERE request_key=?`).bind('custom:'+id).first();
  if(order){
    if(order.mode!==e.MP_MODE)changed();
    const c=JSON.parse(order.customer),item=JSON.parse(order.items)[0];
    return {id,name:c.name,email:c.email,phone:c.phone,piece:item.title,quantity:item.quantity,
      quote_cents:order.total_cents,base_cents:item.base_cents,iva_cents:item.iva_cents,
      state:order.state,order_id:order.id,link_expires:c.link_expires};
  }
  const q=await e.DB.prepare(`SELECT q.id,q.name,q.email,q.phone,q.piece,q.quantity,q.size,q.status,
     q.quote_cents,q.created_at,t.base_cents,t.iva_cents
     FROM custom_requests q LEFT JOIN artban_quote_totals t ON t.request_id=q.id WHERE q.id=?`).bind(id).first();
  if(!q||q.status!=='quoted'||!(q.quote_cents>0))changed();
  return {...q,state:'quoted',piece:q.piece+' · '+q.size};
}

function payable(s){
  return ['quoted','pending_payment'].includes(s.state)||
    (s.state==='awaiting_payment'&&s.link_expires>now());
}

export async function quoteDocument(e,b,{sign,config}){
  const s=await snapshot(e,b?.id);
  if(b?.quote_cents!==s.quote_cents)changed();
  const issued=now();
  let expires=null,url=null;
  if(payable(s)){
    if(!config.enabled)fail(503,'El pago en línea está desactivado. Revisa Configuración.');
    // Never extend an existing preference or promise availability past archiving.
    expires=Math.min(issued+7*86400,s.link_expires||Infinity,s.created_at?s.created_at+30*86400:Infinity);
    if(expires<=issued)changed();
    const text=[s.id,s.quote_cents,expires].join('.');
    const signature=await sign(e.STATUS_SIGNING_SECRET,purpose(e,text));
    url=e.SITE_URL.replace(/\/$/,'')+'/cotizacion.html#'+text+'.'+signature;
  }
  return {id:s.id,name:s.name,email:s.email,phone:s.phone,piece:s.piece,quantity:s.quantity,
    quote_cents:s.quote_cents,base_cents:s.base_cents,iva_cents:s.iva_cents,order_id:s.order_id||null,
    issued,expires,url,state:s.state,mode:e.MP_MODE};
}

export async function customerQuote(e,b,services){
  const {config,sign,equal}=services;
  if(!config.enabled)fail(503,'El pago en línea no está disponible en este momento.');
  if(typeof b?.token!=='string'||b.token.length>180)invalid();
  const parts=b.token.split('.');
  if(parts.length!==4)invalid();
  const [id,amount,expires,signature]=parts;
  if(!validId.test(id)||!/^\d{1,10}$/.test(amount)||!/^\d{10}$/.test(expires)||!/^[a-f0-9]{64}$/.test(signature))invalid();
  const expected=await sign(e.STATUS_SIGNING_SECRET,purpose(e,parts.slice(0,3).join('.')));
  if(!equal(expected,signature))invalid();
  if(Number(expires)<=now())fail(410,'Este enlace venció. Pide al estudio una cotización vigente.');
  const s=await snapshot(e,id);
  if(s.quote_cents!==Number(amount))changed();
  const publicData={reference:id.slice(-8).toUpperCase(),state:s.state,expires:Number(expires),
    base_cents:s.base_cents,iva_cents:s.iva_cents,quote_cents:s.quote_cents,can_pay:payable(s)};
  // Opening a PDF, scanning a QR, link previews and refreshes have no side effects.
  if(b.action==='view')return publicData;
  if(b.action!=='accept'||b.confirm!==true||b.quote_cents!==s.quote_cents)fail(400,'Confirma el total para continuar.');
  if(!payable(s))fail(409,'Este pedido ya tiene un pago registrado o requiere revisión. No repitas el pago.');
  const order=await convertQuote(e,{id,quote_cents:s.quote_cents,confirm:true});
  if(order.total_cents!==s.quote_cents)changed();
  return createQuoteLink(e,order.order_id,services);
}
