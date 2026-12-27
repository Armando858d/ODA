'use strict';
(()=>{
 const base = STORE_CONFIG.apiBase;
 const names = {mercadolibre:'Mercado Libre', amazon:'Amazon', tiktok:'TikTok'};
 const hosts = {mercadolibre:['mercadolibre.com.mx','mercadolibre.com','meli.la'],amazon:['amazon.com.mx','amazon.com','amzn.to'],tiktok:['tiktok.com']};
 function safe(k,value) {
   try {
     const u = new URL(value);
     return u.protocol==='https:' && !u.username && !u.password && hosts[k].some(h=>u.hostname===h||u.hostname.endsWith('.'+h)) ? u.href : '';
   } catch { return '' }
 }
 fetch(base+'/api/marketplaces').then(r=>r.ok ? r.json() : {}).then(links=>{
   for(const [key,label] of Object.entries(names)) {
     const url=safe(key,links[key]);
     if(!url || (key==='tiktok' && url.split('?')[0]===STORE_CONFIG.socials.tiktok.split('?')[0])) continue;
     const a=document.createElement('a');
     a.href=url;
     a.target='_blank';
     a.rel='noopener noreferrer';
     a.textContent=label+' ↗';
     $('[data-channels]').append(a);
   }
 }).catch(()=>{});
 const form=$('#customForm');
 if(!form) return;
 const button=form.querySelector('button');
 button.disabled=false;
 form.oninput=()=>status.replaceChildren();
 const status=$('#customResult');
 let key='', last='';
 form.onsubmit=async e=>{
   e.preventDefault();
   if(button.disabled || !form.reportValidity()) return;
   const body=Object.fromEntries(new FormData(form));
   body.quantity=Number(body.quantity);
   if(body.details.trim()) body.details = (page==='crear-lienzo'?'Lienzo: ':'Figura 3D: ')+body.details.trim();
   const json=JSON.stringify(body);
   if(last!==json){key=crypto.randomUUID(); last=json}
   button.disabled=true;
   status.textContent='Enviando tu solicitud…';
   try {
     const r=await fetch(base+'/api/requests',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:json,signal:AbortSignal.timeout(20000)});
     const d=await r.json();
     if(!r.ok || !d.received || !d.id) throw new Error();
     status.textContent='Solicitud recibida. Guarda tu referencia '+d.id+'. Nos pondremos en contacto contigo.';
     form.reset();
     key=last='';
   } catch {
     status.textContent='No pudimos confirmar tu solicitud. Revisa los datos y vuelve a intentarlo o escríbenos por WhatsApp.';
   } finally {button.disabled=false}
 };
})();
