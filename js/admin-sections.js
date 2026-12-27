'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const {el,money,date,clean}=window.odaTools;
 const {api,say,manager}=window.odaAdmin;
 const panel=$('panel'),nav=panel.querySelector('.admin-nav');
 let session=0,requestId=0,orders=[],requests=[],requestsReady=false;
 const sections={
  overview:['Inicio','M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z'],
  catalog:['Productos','M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7 5l9 5'],
  sales:['Pedidos','M5 7h14l2 14H3L5 7ZM8 9V6a4 4 0 0 1 8 0v3'],
  requests:['Cotizaciones','M6 3h9l4 4v14H5V3h1M14 3v5h5M9 12h6m-6 4h4'],
  inventory:['Inventario','M4 7h16v14H4ZM2 3h20v4H2ZM9 11h6'],
  origin:['Envíos','M2 5h12v12H9M5 17H2V5M14 9h5l3 4v4h-2m-4 0h-2M9 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
  channels:['Canales de venta','M5 12a7 7 0 0 1 7-7M5 17H2V7h3m14 10h3V7h-3M7 21h10V10H7Z'],
  policies:['Condiciones','M12 2 3 6v6q1 7 9 10 8-3 9-10V6ZM8 12l3 3 6-6'],
  settings:['Configuración','M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z'],
  testing:['Pruebas de pago','M2 5h20v14H2ZM2 10h20M6 15h4'],
  more:['Más','M4 12h1m6 0h1m6 0h1']
 };
 const other=['inventory','origin','channels','policies','settings','testing'];
 const icon=id=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+sections[id][1]+'"/></svg>';
 function sectionButton(id){
  const b=el('button');b.type='button';b.dataset.section=id;
  b.innerHTML=icon(id);b.append(el('span',sections[id][0]));b.onclick=()=>navigate(id);return b;
 }
 for(const id of Object.keys(sections))nav.append(sectionButton(id));
 for(const id of other)$('otherSections').append(sectionButton(id));
 function select(id,scroll=true){
  if(!Object.hasOwn(sections,id))id='overview';
  for(const section of panel.querySelectorAll('[data-panel]'))section.hidden=section.dataset.panel!==id;
  for(const button of nav.children) {
    button.setAttribute('aria-current',button.dataset.section===id?'page':'false');
    button.classList.toggle('in-more',button.dataset.section==='more'&&other.includes(id));
  }
  $('sectionTitle').textContent=id==='overview'?'Resumen':sections[id][0];
  if(scroll){
    window.scrollTo(0,0);
    $('sectionTitle').focus({preventScroll:true});
  }
 }
 function navigate(id){
  if(location.hash!=='#'+id)history.pushState(null,'','#'+id);
  select(id);
 }
 window.odaAdmin.select=navigate;
 window.addEventListener('popstate',()=>{
   if(panel.hidden)return;
   const editor=document.querySelector('dialog[open]');
   if(editor){
     const cancel=new Event('cancel',{cancelable:true});
     if(!editor.dispatchEvent(cancel)){
       const active=nav.querySelector('[aria-current=page]')?.dataset.section||'catalog';
       history.pushState(null,'','#'+active);
       return;
     }
     editor.close();
   }
   select(location.hash.slice(1));
 });
 document.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>navigate(b.dataset.jump));
 $('newPiece').onclick=()=>{navigate('catalog');manager.create()};
 $('viewLow').onclick=()=>window.odaStock.jump('',true);
 const dirty=new Set();
 panel.addEventListener('input',e=>{
   const f=e.target.closest('form');
   if(f&&!f.closest('dialog'))dirty.add(f);
 });
 panel.addEventListener('submit',e=>dirty.delete(e.target),true);
 window.odaAdmin.unsaved=()=>[...dirty].some(f=>f.isConnected);
 const statuses={new:'Nueva',reviewing:'En revisión',quoted:'Cotizada',closed:'Cerrada'};
 const colors={new:'warn',reviewing:'info',quoted:'ok',closed:''};
 function filterRows(container,search,filter,count,label,max){
   const term=clean($(search).value);
   const choice=$(filter).value;
   const rows=[...$(container).children];
   let shown=0;
   for(const row of rows){
     row.hidden=!clean(row.textContent).includes(term)||(choice!=='all'&&!row.dataset.groups.split(' ').includes(choice));
     if(!row.hidden)shown++;
   }
   $(count).textContent=shown+' de '+rows.length+' '+label+(rows.length>=max?' · últimos '+max:'')+(shown===0&&rows.length?' · Sin coincidencias':'');
 }
 const filterOrders=()=>filterRows('orders','orderSearch','orderFilter','orderCount','pedidos',50);
 const filterQuotes=()=>filterRows('requestsList','quoteSearch','quoteFilter','quoteCount','solicitudes',100);
 $('orderSearch').oninput=$('orderFilter').onchange=filterOrders;
 $('quoteSearch').oninput=$('quoteFilter').onchange=filterQuotes;
 function reveal(id,ref,filter='all'){
   navigate(id);
   const sales=id==='sales';
   $(sales?'orderSearch':'quoteSearch').value='';
   $(sales?'orderFilter':'quoteFilter').value=filter;
   if(sales)filterOrders();else filterQuotes();
   if(!ref)return;
   const row=[...$(sales?'orders':'requestsList').children].find(row=>row.dataset.id===ref);
   if(row){row.open=true;row.scrollIntoView({block:'start'})}
 }
 window.odaAdmin.reopenOrder=ref=>reveal('sales',ref);
 function summaryLink(title,copy,tag,action){
   const button=el('button',undefined,'summary-link'),info=el('div',undefined,'summary-copy');
   info.append(el('strong',title),el('small',copy));
   button.append(info,el('b',tag),el('span','↗'));button.onclick=action;return button;
 }
 function dashboard(){
   const sales=orders.filter(o=>o.mode!=='test'&&o.customer.method!=='payment_test');
   const pending=sales.filter(o=>o.state==='approved'&&o.customer.method==='shipping'&&!o.labels?.length&&!o.inventory_released&&!o.fulfillment_hold&&!o.shipping_issue);
   const open=requests.filter(r=>['new','reviewing'].includes(r.status));
   const stock=window.odaStock.rows;
   const low=stock.filter(i=>i.stock<=3).sort((a,b)=>a.stock-b.stock);
   const stats=[
     ['catalog','Productos',manager.products.length,()=>navigate('catalog')],
     ['sales','Por enviar',pending.length,()=>reveal('sales',null,'ready')],
     ['requests','Por cotizar',requestsReady?open.length:'—',()=>reveal('requests',null,'open')],
     ['inventory','Unidades en stock',stock.reduce((s,i)=>s+i.stock,0),()=>window.odaStock.jump('')]
   ];
   const metrics=$('adminMetrics');metrics.replaceChildren();
   for(const [id,title,value,action] of stats){
     const b=el('button',undefined,'metric');
     b.innerHTML=icon(id);b.append(el('span',title),el('strong',value));b.onclick=action;metrics.append(b);
   }
   const groups=[
     ['lastOrders',sales,'Sin pedidos reales recientes.',o=>summaryLink(o.customer.name,'#'+o.id.slice(-6).toUpperCase()+' · '+date(o.created_at),money(o.total_cents/100),()=>reveal('sales',o.id))],
     ['lastRequests',open,requestsReady?'Estás al día con las cotizaciones.':$('quoteCount').textContent,r=>summaryLink(r.piece,r.name,statuses[r.status],()=>reveal('requests',r.id))],
     ['lowStock',low,'Ningún acabado con tres unidades o menos.',i=>summaryLink(i.title,'Inventario por acabado',i.stock?i.stock+' uds.':'Agotado',()=>window.odaStock.jump(i.product_id,false,i.variant))]
   ];
   for(const [id,items,empty,make] of groups){
     $(id).replaceChildren(...items.slice(0,4).map(make));
     if(!items.length)$(id).append(el('p',empty));
   }
 }
 function requestCard(r){
   const card=el('details',undefined,'record request-card');
   card.dataset.id=r.id;
   const head=el('summary'),info=el('div',undefined,'summary-copy'),badge=el('span');
   info.append(el('strong',r.piece),el('small',r.name+' · '+date(r.created_at)));head.append(info,badge);
   const body=el('div',undefined,'record-body');
   const desc=el('p',r.details);desc.style.whiteSpace='pre-wrap';
   const contact=el('div',undefined,'contacts'),mail=el('a','Correo ↗');
   mail.href='mailto:'+encodeURIComponent(r.email)+'?subject='+encodeURIComponent('Cotización ARTBAN '+r.id);
   contact.append(mail);
   const digits=(r.phone||'').replace(/\D/g,'');
   if(digits.length>=10&&digits.length<=15){
     const wa=el('a','WhatsApp ↗');wa.href='https://wa.me/'+(digits.length===10?'52':'')+digits;
     wa.target='_blank';wa.rel='noopener noreferrer';contact.append(wa);
   }
   const form=el('form',undefined,'grid'),status=el('select'),price=el('input'),notes=el('textarea');
   for(const [id,label] of Object.entries(statuses))status.append(new Option(label,id));
   status.name='status';status.value=r.status;price.type='number';price.min='0';price.max='1000000';price.step='.01';
   price.name='price';price.inputMode='decimal';price.value=r.quote_cents==null?'':r.quote_cents/100;
   notes.name='notes';notes.maxLength=2000;notes.value=r.internal_notes||'';
   for(const [label,control] of [['Estado',status],['Total en MXN',price],['Notas internas',notes]]){
     const l=el('label',label);l.append(control);form.append(l);
   }
   const save=el('button','Guardar seguimiento');form.append(save);
   const reply=el('div',undefined,'reply');
   const draft=el('p'),copy=el('button','Copiar respuesta','minor');
   copy.type='button';
   copy.onclick=async()=>{
     try{await navigator.clipboard.writeText(draft.textContent);say('Respuesta copiada. Puedes pegarla en correo o WhatsApp.')}
     catch{say('Selecciona y copia el texto de la respuesta.')}
   };
   reply.append(el('strong','Borrador para el cliente'),draft,copy);
   function paint(){
     badge.className='flag '+colors[r.status];badge.textContent=statuses[r.status];
     card.dataset.groups=r.status+(['new','reviewing'].includes(r.status)?' open':'');
     reply.hidden=r.quote_cents==null;
     draft.textContent=reply.hidden?'':'Hola, '+r.name+'. Te compartimos la cotización de ARTBAN para '+r.quantity+' × '+r.piece+' ('+r.size+'). El total es de '+money(r.quote_cents/100)+' MXN. Tu referencia es '+r.id+'. ¿Te gustaría que revisemos los detalles de entrega?';
   }
   paint();
   form.oninput=()=>{reply.hidden=true};
   form.onsubmit=async e=>{
     e.preventDefault();save.disabled=true;
     const generation=session;
     const payload={id:r.id,status:status.value,quote_cents:price.value===''?null:Math.round(Number(price.value)*100),internal_notes:notes.value};
     try{
       await api('requests',payload);
       if(generation!==session)return;
       Object.assign(r,payload);paint();filterQuotes();dashboard();
       say('Seguimiento guardado. El cliente no ha recibido ningún mensaje.');
     }catch(error){if(generation===session){dirty.add(form);say(error.message)}}finally{save.disabled=false}
   };
   body.append(el('small',r.id),el('h3',r.quantity+' × '+r.piece+' · '+r.size),desc,el('p',r.email+(r.phone?' · '+r.phone:'')),contact,form);
   body.append(reply);
   card.append(head,body);return card;
 }
 async function loadRequests(){
   const generation=session,job=++requestId;
   try{
     const data=await api('requests');
     if(generation!==session||job!==requestId)return;
     requests=data.requests;requestsReady=true;
     $('requestsList').replaceChildren(...requests.map(requestCard));filterQuotes();
   }catch(error){
     if(generation!==session||job!==requestId)return;
     $('quoteCount').textContent='No se pudieron actualizar las solicitudes. Intenta actualizar de nuevo.';
     say(error.message);
   }
   dashboard();
 }
 window.addEventListener('oda-stock-saved',()=>{manager.render();dashboard()});
 let initialized=false;
 window.addEventListener('oda-admin-data',e=>{
   orders=e.detail.orders;
   if(!initialized){select(location.hash.slice(1),false);initialized=true}
   filterOrders();dashboard();
   if(!e.detail.full)return;
   dirty.clear();loadRequests();
   const generation=session;
   api('marketplaces').then(links=>{
     if(generation!==session)return;
     for(const [key,value] of Object.entries(links)){
       const field=$('marketplaceForm').elements.namedItem(key);
       if(field)field.value=value;
     }
   }).catch(error=>{if(generation===session)say(error.message)});
 });
 $('marketplaceForm').onsubmit=async e=>{
   e.preventDefault();
   try{await api('marketplaces',Object.fromEntries(new FormData(e.currentTarget)));say('Enlaces guardados.')}
   catch(error){say(error.message)}
 };

 const archiveSection = el('details');
 archiveSection.className = 'quote-archives';
 const archiveTitle = el('summary','Historial de cotizaciones en PDF');
 const archiveDescription = el('p','Las cotizaciones que cumplen los criterios al llegar a 30 días se guardan primero en PDF. Los pedidos y pagos quedan fuera del archivo. Los PDF pueden contener datos personales de clientes. Consérvalos en privado.');
 const archiveScope = el('p');
 const archiveStatus = el('p');
 archiveStatus.setAttribute('role','status');
 const archiveList = el('ul');
 archiveList.className = 'quote-archive-list';
 const archiveRefresh = el('button','Actualizar historial');
 archiveRefresh.type = 'button';
 const archiveOlder = el('button','Ver anteriores');
 archiveOlder.type = 'button';
 archiveOlder.hidden = true;
 archiveSection.append(archiveTitle,archiveDescription,archiveScope,archiveRefresh,archiveStatus,archiveList,archiveOlder);
 $('requestsList').after(archiveSection);

 const archiveDate = new Intl.DateTimeFormat('es-MX',{
  dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'
 });
 const archiveKinds = {custom:'Personalizados',shipping:'Envíos'};
 const archiveScopes = {
  custom:'Archivado automático activo para personalizados.',
  shipping:'Archivado automático activo para envíos vencidos sin pedido.',
  both:'Archivado automático activo para personalizados y envíos vencidos sin pedido.',
  off:'Archivado automático pendiente de activar.'
 };
 const outstandingDownloads = new Set();
 let archiveRequest = 0;
 let archiveCursor = null;

 async function downloadArchive(archive,button) {
  const generation = session;
  button.disabled = true;
  archiveStatus.textContent = 'Preparando el PDF…';
  try {
   const pdf = await window.odaAdmin.downloadQuoteArchive(archive.id);
   if (generation !== session || !pdf) return;
   const url = URL.createObjectURL(pdf);
   outstandingDownloads.add(url);
   const anchor = el('a');
   const suffix = archive.id.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,100);
   anchor.href = url;
   anchor.download = 'cotizaciones-artban-'+archive.kind+'-'+suffix+'.pdf';
   document.body.append(anchor);
   try { anchor.click(); } finally { anchor.remove(); }
   setTimeout(()=>{
    URL.revokeObjectURL(url);
    outstandingDownloads.delete(url);
   },1000);
   archiveStatus.textContent = 'Descarga del PDF iniciada.';
  } catch (error) {
   if (generation === session) archiveStatus.textContent = error.message;
  } finally {
   if (generation === session) button.disabled = false;
  }
 }

 async function loadArchives(before = null) {
  const generation = session;
  const request = ++archiveRequest;
  archiveStatus.textContent = 'Cargando historial…';
  archiveRefresh.disabled = true;
  archiveOlder.disabled = true;
  try {
   const query = before ? '?'+new URLSearchParams({before}) : '';
   const {archives,next_cursor,scope} = await window.odaAdmin.api('quote-archives'+query);
   if (generation !== session || request !== archiveRequest) return;
   if (!Array.isArray(archives)) throw new Error('No se pudo leer el historial de cotizaciones.');
   archiveScope.textContent = Object.hasOwn(archiveScopes,scope) ? archiveScopes[scope] : '';
   if (!before) archiveList.replaceChildren();
   const rows = document.createDocumentFragment();
   for (const archive of archives) {
    if (!archive || !Number.isInteger(archive.created_at)) continue;
    const date = new Date(archive.created_at * 1000);
    const kind = Object.hasOwn(archiveKinds,archive.kind) ? archiveKinds[archive.kind] : null;
    if (!kind || typeof archive.id !== 'string' || !archive.id || !Number.isFinite(date.valueOf()) ||
       !Number.isInteger(archive.count) || archive.count < 1) continue;
    const countLabel = archive.count === 1 ? '1 cotización' : archive.count+' cotizaciones';
    const dateLabel = archiveDate.format(date);
    const row = el('li');
    const info = el('div');
    info.append(el('strong',kind),el('p',dateLabel+' · '+countLabel));
    const button = el('button','Descargar PDF');
    button.type = 'button';
    button.setAttribute('aria-label','Descargar PDF de '+kind+' del '+dateLabel);
    button.onclick = ()=>downloadArchive(archive,button);
    row.append(info,button);
    rows.append(row);
   }
   const firstNewButton = rows.querySelector('button');
   archiveList.append(rows);
   archiveCursor = typeof next_cursor === 'string' && next_cursor !== before ? next_cursor : null;
   archiveOlder.hidden = !archiveCursor;
   if (before) firstNewButton?.focus();
   archiveStatus.textContent = archiveList.childElementCount ? '' : 'Todavía no hay cotizaciones archivadas.';
  } catch (error) {
   if (generation === session && request === archiveRequest) archiveStatus.textContent = error.message;
  } finally {
   if (generation === session && request === archiveRequest) {
    archiveRefresh.disabled = false;
    archiveOlder.disabled = false;
   }
  }
 }
 archiveRefresh.onclick = ()=>loadArchives();
 archiveOlder.onclick = ()=>{ if (archiveCursor) loadArchives(archiveCursor); };

 archiveSection.ontoggle=()=>{
   if(archiveSection.open&&!archiveList.childElementCount&&!archiveRefresh.disabled)loadArchives();
 };
 window.addEventListener('oda-admin-logout',()=>{
   session++;requestId++;orders=[];requests=[];requestsReady=initialized=false;dirty.clear();
   for(const id of ['requestsList','adminMetrics','lastOrders','lastRequests','lowStock','orderCount','quoteCount','inventoryCount'])$(id).replaceChildren();
   for(const id of ['orderFilter','quoteFilter'])$(id).value='all';
   $('quoteCount').textContent='Cargando solicitudes…';
   archiveSection.open=false;
   archiveList.replaceChildren();
   archiveScope.textContent=archiveStatus.textContent='';
   archiveCursor=null;archiveOlder.hidden=true;archiveOlder.disabled=archiveRefresh.disabled=false;
   for(const url of outstandingDownloads)URL.revokeObjectURL(url);
   outstandingDownloads.clear();
   select('overview',false);
 });
})();
