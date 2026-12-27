'use strict';
const panel = new URL('./admin.html',self.location.href);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

// Only handle the admin document. No copies of credentials, order details,
// admin API responses or storefront pages in Cache Storage.
self.addEventListener('fetch',event=>{
  const {request}=event;
  if (request.mode!=='navigate' || request.url.split(/[?#]/)[0]!==panel.href) return;
  event.respondWith(fetch(request).catch(()=>new Response(`<!doctype html>
    <html lang="es-MX"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta charset="utf-8"><title>ARTBAN · Sin conexión</title><link rel="icon" href="data:,">
    <style>body{background:#111114;color:#fcfaf6;font:18px/1.5 system-ui;margin:14vh 9vw}
    b{color:#d3aaff;font:bold italic 2em sans-serif}a{display:inline-block;color:#111114;padding:14px 22px;border-radius:32px;background:#e1ff57;font-weight:700;text-decoration:none}</style>
    <b>ARTBAN</b><h1>Sin conexión</h1><p>Conéctate a internet para consultar los datos del estudio.</p>
    <a href="./admin.html">Volver a intentar</a></html>`,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});

self.addEventListener('push',event=>{
  let kind,reference;
  try { ({kind,reference}=event.data?.json()||{}); } catch {}
  const ref=kind==='paid'&&/^[A-F0-9]{6}$/.test(reference)?reference:'';
  const type=['sales','requests','paid'].includes(kind)?kind:'overview';
  const section=type==='paid'?'sales':type;
  const [title,body]={
    paid:['Pago confirmado'+(ref?' · #'+ref:''),'Mercado Pago aprobó el pago. Toca para revisar el pedido.'],
    sales:['Nuevo pedido','Revisa el estado del pago antes de preparar la pieza.'],
    requests:['Nueva cotización','Alguien pidió una cotización. Abre el panel para responder.'],
    overview:['Avisos activados','Este dispositivo ya puede recibir avisos del estudio.']
  }[type];
  event.waitUntil(self.registration.showNotification('ARTBAN · '+title,{
    body,lang:'es-MX',icon:'assets/app/omega-192.png',badge:'assets/app/omega-badge.png',data:{section,ref}
  }));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const section=event.notification.data?.section;
  const target=['sales','requests'].includes(section)?section:'overview';
  const ref=target==='sales'&&/^[A-F0-9]{6}$/.test(event.notification.data?.ref)?event.notification.data.ref:'';
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const found=windows.find(c=>c.url.split(/[?#]/)[0]===panel.href);
    if(found){
      await found.focus();
      found.postMessage({action:'open-section',target,ref});
    } else {
      await self.clients.openWindow(panel.href+'#'+target+(ref?'/'+ref:''));
    }
  })());
});
