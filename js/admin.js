'use strict';
(()=>{
 const $=id=>document.getElementById(id),base='https://oda-pagos.oda-pagos-cloudflare.workers.dev';let token='',generation=0;
 let timer;
 const say=s=>{
   clearTimeout(timer);
   $('message').textContent=s;
   if (!$('panel').hidden) timer=setTimeout(()=>$('message').textContent='',6500);
 };
 const desk=document.querySelector('.desk');
 const {date,money}=window.odaTools;
 $('showKey').onclick=()=>{
   const show=$('key').type==='password';
   $('key').type=show?'text':'password';
   $('showKey').textContent=show?'Ocultar':'Mostrar';
   $('showKey').setAttribute('aria-pressed',String(show));
 };

 async function callAdmin(url,body){const session=generation;if(!token)throw Error('Vuelve a iniciar sesión.');const r=await fetch(url,{redirect:'error',method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});let d;try{d=await r.json()}catch{throw Error('El servidor no respondió correctamente. Vuelve a intentar.')}if(session!==generation)throw Error('La sesión cambió.');if(!r.ok)throw Error(d.error||'No se pudo completar la operación.');return d;}
 async function downloadQuoteArchive(id) {
  const session = generation;
  const response = await fetch(base+'/api/admin/quote-archives/'+encodeURIComponent(id),{
   headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},
   cache:'no-store',
   signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) {
   const error = await response.json().catch(()=>null);
   throw new Error(error?.error || 'No se pudo descargar el PDF.');
  }
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/pdf') {
   throw new Error('El servidor no entregó un PDF.');
  }
  const pdf = await response.blob();
  if (session !== generation) return null;
  if (!pdf.size) throw new Error('El archivo PDF está vacío.');
  return pdf;
 }
 function api(path,body){return callAdmin(base+'/api/admin/'+path,body)}
 function push(action,body){
  if(!['status','test','subscribe','remove'].includes(action)) throw Error('Acción no disponible.');
  return callAdmin('https://oda-avisos.oda-pagos-cloudflare.workers.dev/push/'+action,body);
 }
 window.odaAdmin={api,push,load:()=>load(),say,downloadQuoteArchive};
 const manager=window.createContentManager(api,say,()=>load(false));
 window.odaAdmin.manager=manager;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const launch=el('section');launch.id='launchReadiness';launch.append(el('h2','Estado de la tienda'),el('p','Comprueba los servicios disponibles para tus clientes.'));const launchList=el('div');launch.append(launchList);launch.dataset.panel='settings';desk.append(launch);
 const shopSection=el('section');shopSection.id='shopSettings';shopSection.append(el('h2','Datos y condiciones de tu negocio'),el('p','Estos datos se publican en Pagos, privacidad y ayuda. Escribe tus condiciones reales; no publiques claves ni datos privados de clientes.'));
 const shopForm=el('form');shopForm.className='editor-grid';const shopLabels={businessName:'Nombre del responsable o negocio',contactEmail:'Correo público de atención',contactPhone:'Teléfono público',businessAddress:'Domicilio público de atención',production:'Tiempos de elaboración y disponibilidad',shipping:'Condiciones y tiempos de entrega',changes:'Cambios y devoluciones',cancellations:'Cancelaciones y piezas personalizadas',damages:'Procedimiento por daños en transporte',privacy:'Aviso de privacidad completo'};
 for(const [name,title] of Object.entries(shopLabels)){const label=el('label',title),input=el(['businessName','contactEmail','contactPhone'].includes(name)?'input':'textarea');input.name=name;input.required=true;input.maxLength=name==='privacy'?12000:4000;if(name==='contactEmail')input.type='email';label.append(input);shopForm.append(label)}const shopSave=el('button','Publicar condiciones');shopForm.append(shopSave);shopSection.append(shopForm);shopSection.dataset.panel='policies';desk.append(shopSection);
 const opsSection=el('section');opsSection.append(el('h2','Envíos, correos y pendientes'));const opsList=el('div');opsSection.append(opsList);opsSection.dataset.panel='origin';desk.append(opsSection);
 async function loadOperations(g){
  try{const [shop,ops]=await Promise.all([api('shop'),api('operations')]);if(g!==generation)return;for(const name of Object.keys(shopLabels))shopForm.elements.namedItem(name).value=shop[name]||'';opsList.replaceChildren();
   for(const i of ops.issues||[])opsList.append(el('p',i.order_id+' · '+i.message));
   for(const n of ops.notifications||[])opsList.append(el('p',n.order_id+' · '+(n.kind==='shipping'?'Guía':'Pago')+' · '+({queued:'En cola',sending:'Enviando',sent:'Aceptado por el proveedor de correo',retry:'Reintentando',needs_review:'Requiere revisión'}[n.state]||n.state)+(n.last_error?' · '+n.last_error:'')));
   if(!ops.issues?.length&&!ops.notifications?.length)opsList.append(el('p','No hay incidencias ni notificaciones registradas.'));
  }catch{if(g===generation)opsList.textContent='El servidor todavía no tiene estas funciones o no responde. Aplica la actualización y la migración 0004 antes de habilitar ventas.';}
 }
 shopForm.onsubmit=async event=>{event.preventDefault();shopSave.disabled=true;try{await api('shop',Object.fromEntries(new FormData(shopForm)));say('Condiciones publicadas.');}catch(e){say(e.message)}finally{shopSave.disabled=false}};
 const testSection=el('section');testSection.append(el('h2','Compra de prueba en Mercado Pago'),el('p','Usa el correo de tu comprador de prueba. Se reservará un corazón pintado del inventario para este pedido de prueba, sin envío. No uses tarjetas reales. Tras comprobar el resultado, el estudio deberá revisar y reponer esa unidad en el inventario.'));
 const testForm=el('form'),testLabel=el('label','Correo del comprador de prueba'),testEmail=el('input'),testButton=el('button','Crear pedido de prueba'),testResult=el('div');testEmail.type='email';testEmail.required=true;testLabel.append(testEmail);testForm.append(testLabel,testButton);testSection.append(testForm,testResult);testSection.dataset.panel='testing';desk.append(testSection);let testKey='',testPayload='';
 testForm.onsubmit=async event=>{event.preventDefault();testButton.disabled=true;const body={items:[{id:'corazon-007',variant:1,quantity:1}],customer:{name:'Comprador de prueba ODA',email:testEmail.value.trim(),method:'pickup'}};const encoded=JSON.stringify(body);if(encoded!==testPayload){testPayload=encoded;testKey=crypto.randomUUID();}try{const r=await fetch(base+'/api/admin/test-checkout',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':testKey},body:encoded});const data=await r.json();if(!r.ok)throw Error(data.error);const u=new URL(data.checkout_url);if(u.protocol!=='https:'||!['www.mercadopago.com.mx','sandbox.mercadopago.com.mx'].includes(u.hostname))throw Error('Enlace no válido.');testResult.replaceChildren();const link=el('a','Abrir Mercado Pago para completar la prueba');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';testResult.append(link,el('p','Pedido: '+data.order_id));say('Pedido de prueba preparado. Ábrelo e inicia sesión como comprador de prueba.');}catch(e){say(e.message)}finally{testButton.disabled=false}};
 function showLabels(r,target){for(const label of r.labels||[]){let url;try{url=new URL(label.label_url)}catch{continue}if(url.protocol!=='https:')continue;const a=el('a','Descargar guía PDF · '+label.tracking);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';target.append(el('p',label.carrier),a)}if(r.cost_warning)say('La paquetería reportó un importe superior al cotizado. Revisa el cargo en Skydropx.');}
 async function load(full=true){const g=generation;const [s,o,c]=await Promise.all([api('status'),api('orders'),fetch(base+'/api/config',{cache:'no-store',signal:AbortSignal.timeout(20000)}).then(async r=>{if(!r.ok)throw Error('No se pudo comprobar la configuración de cobros.');return r.json()}),full?manager.load():null]);if(g!==generation)return;
 window.odaStock.set(s.inventory||[],manager.products);manager.render();
 $('connections').textContent=`Mercado Pago: ${s.mode==='live'?'real':'prueba'} · Cobros ${c.enabled?'habilitados':'desactivados'} · Skydropx: ${s.skydropx_mode==='test'?'pruebas':'producción'} · ${s.skydropx_configured?'configurado; comprueba la conexión':'pendiente de configurar'}.`;
 launchList.replaceChildren();for(const [label,ok] of [['Cobros de producción',c.enabled&&s.mode==='live'],['Skydropx de producción',s.skydropx_configured&&s.skydropx_mode==='live'],['Remitente guardado',!!s.origin],['Catálogo con existencias y paquetes',(s.inventory||[]).some(i=>i.stock>0)&&(s.inventory||[]).filter(i=>i.stock>0).every(i=>i.weight>0&&i.length>0&&i.width>0&&i.height>0)],['Recuperación de reservas',s.reservation_recovery],['Datos y condiciones publicados',s.shop_configured]]){const line=el('p',(ok?'Configurado · ':'Pendiente · ')+label);line.className=ok?'launch-ok':'launch-pending';launchList.append(line)}
 launchList.append(el('p','Revisa y compra guías desde Pedidos. La automatización no es necesaria para abrir la tienda.'),el('p',s.email_ready?'Correo automático configurado.':'Correo automático opcional: pendiente de configurar. El cliente puede consultar su pedido en la página de estado.'));
 if(full)loadOperations(g);
 if(full&&s.origin)for(const [k,v] of Object.entries(s.origin)){const input=$('origin').elements.namedItem(k);if(input)input.value=v;}

 $('orders').replaceChildren();
 const states={approved:'Pagado',pending:'Pendiente',in_process:'Procesando',rejected:'Rechazado',expired:'Vencido',cancelled:'Cancelado',refunded:'Reembolsado',charged_back:'Contracargo',pending_payment:'Pendiente',awaiting_payment:'Por pagar',needs_review:'Revisar',created:'Creado',creating:'En proceso',failed:'Fallido',reserved:'Reservado'};
 for(const x of o.orders){
  const test=x.mode==='test'||x.customer.method==='payment_test';
  const needsReview=x.fulfillment_hold||x.shipping_issue||['charged_back','needs_review'].includes(x.state);
  const paid=x.state==='approved';
  const label=!!x.labels?.length;
  const ship=paid&&!x.fulfillment_hold&&!x.inventory_released&&x.customer.method==='shipping';
  const pending=['created','creating','pending','in_process','pending_payment','awaiting_payment','reserved'].includes(x.state);
  const row=el('details');row.className='record order';
  row.dataset.id=x.id;
  row.dataset.groups=test?'test':[x.customer.method==='custom'?'custom':'',needsReview?'review':'',paid?'approved':'',pending?'pending':'',ship&&!label&&!needsReview?'ready':'',label?'shipped':''].join(' ');
  const head=el('summary'),title=el('div'),amount=el('div');
  title.className='summary-copy';amount.className='order-amount';
  const state=el('span',test?'Prueba':needsReview?'Revisar':label?'Con guía':states[x.state]||x.state);
  state.className='flag '+(test?'':needsReview?'bad':paid?'ok':pending?'warn':'');
  title.append(el('strong',x.customer.name),el('small',date(x.created_at)+' · #'+x.id.slice(-6).toUpperCase()));
  amount.append(el('strong',money(x.total_cents/100)),state);head.append(title,amount);
  const d=el('div');d.className='record-body';
  const contact=el('a',x.customer.email);
  contact.href='mailto:'+encodeURIComponent(x.customer.email)+'?subject='+encodeURIComponent('Pedido ARTBAN '+x.id);
  d.append(el('small',x.id),el('h3',states[x.state]||x.state),contact);
  if(test)d.append(el('p',x.customer.method==='payment_test'?'Prueba privada con cobro real de $1. Sin fabricación ni envío.':'Pedido de prueba.'));
  if(x.fulfillment_hold)d.append(el('p','Pago confirmado sin existencias reservadas. Revisa el inventario antes de actualizar el pago.'));
  if(x.inventory_released)d.append(el('p','Reserva liberada.'));
  if(x.shipping_issue==='needs_review')d.append(el('p','Revisa la guía con la paquetería antes de continuar.'));
  for(const item of x.items)d.append(el('p',item.quantity+' × '+item.title));
  const customer=x.customer;
  if(customer.method==='shipping'){
    const address=[customer.street,customer.number,customer.colony,customer.city,customer.state,customer.zip].filter(Boolean);
    if(address.length)d.append(el('p',address.join(', ')));
    if(customer.phone)d.append(el('p','Teléfono '+customer.phone));
  }else if(customer.method==='pickup')d.append(el('p','Recolección en estudio'));
  if(customer.notes)d.append(el('p',customer.notes));
  if(customer.method==='custom')d.append(window.artbanSales.orderBox(x));
  else {
    if(x.items.every(item=>Number.isSafeInteger(item.base_cents))){
      const base=x.items.reduce((sum,item)=>sum+item.base_cents*item.quantity,0);
      d.append(window.artbanSales.breakdown(base,x.total_cents-x.shipping_cents));
    }
    d.append(el('p','Piezas '+money((x.total_cents-x.shipping_cents)/100)+' · Envío '+money(x.shipping_cents/100)+' MXN'));
  }
  const checkPayment=el('button','Actualizar pago');d.append(checkPayment);checkPayment.onclick=async()=>{checkPayment.disabled=true;try{const p=await api('orders/'+x.id+'/payment',{});say('Estado del pago: '+(states[p.status]||p.status));await load(false);window.odaAdmin.reopenOrder(x.id)}catch(e){say(e.message);checkPayment.disabled=false}};if(x.state==='approved'&&!x.fulfillment_hold&&!x.inventory_released&&x.customer.method==='shipping'){
 if(x.shipping_issue==='quote_only')d.append(el('p','PDF no generado: Envia.com solo permitió cotizar este servicio de prueba y no creó una guía. No repitas esa compra.'));if(x.labels?.length)showLabels({labels:x.labels},d);else if(!x.shipping_issue){const b=el('button','Consultar guía y precio');d.append(b);b.onclick=async()=>{b.disabled=true;try{const r=await api('orders/'+x.id+'/rate',{});if(r.state==='ready'){showLabels(r,d);return;}const buy=el('button',`Comprar guía por $${r.total.toFixed(2)} MXN`);d.append(el('p',r.description+' / '+r.estimate),buy);buy.onclick=async()=>{if(!confirm(`Comprar esta guía por $${r.total.toFixed(2)} MXN con tu saldo de Skydropx? La paquetería puede aplicar ajustes por peso o medidas incorrectas.`))return;buy.disabled=true;try{const result=await api('orders/'+x.id+'/label',{expected_cents:r.total_cents});showLabels(result,d);say('Guía generada. Descarga el PDF para imprimir.')}catch(e){say(e.message)}}}catch(e){say(e.message);b.disabled=false}};
 }}row.append(head,d);$('orders').append(row)}
 window.dispatchEvent(new CustomEvent('oda-admin-data',{detail:{status:s,orders:o.orders,full}}));
 $('panel').hidden=false;$('login').hidden=true;$('logout').hidden=false;
 }
 const loginButton=$('login').querySelector('[type=submit]');
 $('login').onsubmit=async e=>{e.preventDefault();if(loginButton.disabled)return;loginButton.disabled=true;token=$('key').value;$('key').value='';say('Abriendo panel…');if($('key').type==='text')$('showKey').click();try{await load();say('')}catch(e){window.dispatchEvent(new Event('oda-admin-logout'));token='';generation++;manager.clear();$('panel').hidden=true;$('orders').replaceChildren();opsList.replaceChildren();launchList.replaceChildren();$('login').hidden=false;$('logout').hidden=true;say(e.message)}finally{loginButton.disabled=false}};
 $('logout').onclick=()=>{window.dispatchEvent(new Event('oda-admin-logout'));generation++;manager.clear();token='';$('panel').hidden=true;$('panel').querySelectorAll('input,textarea').forEach(i=>{if(i.type==='checkbox')i.checked=false;else i.value=''});$('orders').replaceChildren();opsList.replaceChildren();launchList.replaceChildren();$('login').hidden=false;$('logout').hidden=true;testResult.replaceChildren();testKey=testPayload='';$('connections').textContent='';$('key').focus();say('Sesión cerrada.')};
 $('origin').onsubmit=async e=>{e.preventDefault();try{await api('origin',Object.fromEntries(new FormData(e.currentTarget)));say('Origen privado guardado.')}catch(e){say(e.message)}};
 $('refresh').onclick=async()=>{
   if(!$('panel').hidden&&window.odaAdmin.unsaved()&&!confirm('Hay cambios sin guardar. ¿Descartarlos y actualizar?'))return;
   $('refresh').disabled=true;
   try{await load();say('Datos actualizados.')}catch(e){say(e.message)}finally{$('refresh').disabled=false}
 };

 const skyCheck=el('button','Comprobar Skydropx (sin comprar guía)');$('verify').after(skyCheck);skyCheck.onclick=async()=>{skyCheck.disabled=true;try{const r=await api('skydropx-test',{});say(r.note)}catch(e){say(e.message)}finally{skyCheck.disabled=false}};
 $('verify').onclick=async()=>{say('Consultando Mercado Pago…');try{const d=await api('mercadopago',{});say((d.collector_matches?'Credencial válida y vendedor coincidente. ':'La credencial funciona, pero el vendedor no coincide con MP_COLLECTOR_ID. ')+d.message)}catch(e){say(e.message)}};
})();
