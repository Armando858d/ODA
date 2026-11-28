'use strict';
(()=>{
 const $=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};let session=0;

 const panel=$('panel'),nav=panel.querySelector('.dashboard-nav');nav.className='admin-nav';nav.replaceChildren();
 const titles=[['overview','Resumen'],['catalog','Catálogo'],['sales','Ventas'],['requests','Cotizaciones'],['origin','Envíos'],['channels','Otras tiendas'],['settings','Configuración']];
 for(const [id,title] of titles){const b=el('button',title);b.type='button';b.dataset.section=id;nav.append(b)}const inventory=el('a','Existencias y paquetes ↗');inventory.href='admin-inventario.html';nav.append(inventory);panel.prepend(nav);
 const overview=el('section');overview.dataset.panel='overview';overview.append(el('h2','Tu estudio, en orden.'));const metrics=el('div');metrics.id='adminMetrics';metrics.className='metrics';overview.append(metrics);panel.append(overview);
 for(const section of panel.querySelectorAll(':scope > section')){if(section.dataset.panel)continue;section.dataset.panel=section.id==='contentManager'?'catalog':section.querySelector('#orders')?'sales':section.querySelector('#origin')?'origin':'settings';}
 function select(id){document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==id);document.querySelectorAll('.admin-nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.section===id?'page':'false'));}
 const archiveSection = el('div');
 archiveSection.className = 'quote-archives';
 const archiveTitle = el('h3','Historial de cotizaciones en PDF');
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
 nav.querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>{
  const id = button.dataset.section;
  select(id);
  if (id === 'requests') loadArchives();
 });
 select('overview');
 async function requests(){const generation=session;const data=await window.odaAdmin.api('requests');if(generation!==session)return;$('requestsList').replaceChildren();if(!data.requests.length)$('requestsList').append(el('p','No hay solicitudes todavía. Las ideas enviadas desde Personalizados aparecerán aquí.'));
 for(const r of data.requests){const card=el('article');card.className='request-card';card.append(el('small',r.id),el('h3',r.piece),el('p',`${r.name} · ${r.email}${r.phone?' · '+r.phone:''}`),el('p',`${r.quantity} pieza(s) · ${r.size}`));const detail=el('p',r.details);detail.style.whiteSpace='pre-wrap';card.append(detail);const form=el('form');form.className='grid';const status=el('select');status.name='status';for(const [v,t] of [['new','Nueva'],['reviewing','En revisión'],['quoted','Cotizada'],['closed','Cerrada']])status.append(new Option(t,v));status.value=r.status;
 const price=el('input');price.type='number';price.min='0';price.max='1000000';price.step='0.01';price.value=r.quote_cents===null?'':r.quote_cents/100;const notes=el('textarea');notes.maxLength=2000;notes.value=r.internal_notes;for(const [name,input] of [['Estado',status],['Cotización total (MXN)',price],['Notas internas',notes]]){const label=el('label',name);label.append(input);form.append(label)}const b=el('button','Guardar seguimiento');form.append(b);form.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await window.odaAdmin.api('requests',{id:r.id,status:status.value,quote_cents:price.value===''?null:Math.round(Number(price.value)*100),internal_notes:notes.value});window.odaAdmin.say('Seguimiento guardado. No se envió ningún mensaje al cliente.')}catch(e){window.odaAdmin.say(e.message)}finally{b.disabled=false}};card.append(form);const contact=el('a','Redactar respuesta por correo ↗');contact.href='mailto:'+encodeURIComponent(r.email)+'?subject='+encodeURIComponent('Tu cotización ODA '+r.id);card.append(contact);$('requestsList').append(card)}
 }
 $('loadRequests').onclick=()=>requests().catch(e=>window.odaAdmin.say(e.message));
 window.addEventListener('oda-admin-data',async e=>{const d=e.detail;$('adminMetrics').replaceChildren();for(const [label,value] of [['Pedidos registrados',d.orders.length],['Pagados',d.orders.filter(o=>o.state==='approved').length],['Unidades disponibles',(d.status.inventory||[]).reduce((n,i)=>n+i.stock,0)],['Modo de pago',d.status.mode==='test'?'Pruebas':'Real']]){const box=el('article');box.append(el('span',label),el('strong',String(value)));$('adminMetrics').append(box)}
 try{await requests();const generation=session;const links=await window.odaAdmin.api('marketplaces');if(generation!==session)return;for(const [key,value] of Object.entries(links))if($('marketplaceForm').elements[key])$('marketplaceForm').elements[key].value=value;}catch(error){window.odaAdmin.say(error.message)}});
 $('marketplaceForm').onsubmit=async e=>{e.preventDefault();try{await window.odaAdmin.api('marketplaces',Object.fromEntries(new FormData(e.currentTarget)));window.odaAdmin.say('Enlaces guardados. Ya se utilizan en la tienda.')}catch(e){window.odaAdmin.say(e.message)}};
 window.addEventListener('oda-admin-logout',()=>{
  session++;
  $('requestsList').replaceChildren();
  $('adminMetrics').replaceChildren();
  archiveList.replaceChildren();
  archiveScope.textContent = '';
  archiveStatus.textContent = '';
  archiveCursor = null;
  archiveOlder.hidden = true;
  archiveOlder.disabled = false;
  archiveRefresh.disabled = false;
  for (const url of outstandingDownloads) URL.revokeObjectURL(url);
  outstandingDownloads.clear();
  select('overview');
 });
})();
