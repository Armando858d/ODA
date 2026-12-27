'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const pay=$('acceptOffer'),retry=$('tryAgain'),note=$('paymentNote');
  const money=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'});
  const token=location.hash.slice(1);
  let total,busy=false;
  async function request(action){
    if(busy)return;
    busy=true;pay.hidden=retry.hidden=true;
    note.textContent=action==='view'?'Verificando la cotización…':'Preparando el pago…';
    try{
      if(token==='muestra'){
        $('folio').textContent='ARTBAN · Muestra';
        note.textContent='Estás viendo un ejemplo de cotización. No hay ningún cobro ni pedido asociado.';
        return;
      }
      if(!token)throw Error('Abre el enlace de pago que aparece en tu PDF.');
      const r=await fetch(window.STORE_CONFIG.apiBase+'/api/quote-payment',{
        method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',redirect:'error',
        body:JSON.stringify({token,action,confirm:action==='accept',quote_cents:total}),
        signal:AbortSignal.timeout(25000)
      });
      const data=await r.json();
      if(!r.ok)throw Error(data.error||'No se pudo comprobar tu cotización.');
      if(action==='accept'){
        const url=new URL(data.checkout_url);
        if(url.protocol!=='https:'||url.username||url.password||!['www.mercadopago.com.mx','sandbox.mercadopago.com.mx'].includes(url.host))
          throw Error('El enlace de pago no está disponible. Consulta al estudio.');
        note.textContent='Abriendo Mercado Pago…';location.assign(url.href);return;
      }
      total=data.quote_cents;
      $('folio').textContent='Cotización #'+data.reference;
      $('askStudio').href=window.STORE_CONFIG.socials.whatsapp+'?text='+encodeURIComponent('Hola, ARTBAN. Tengo una duda sobre mi cotización #'+data.reference+'.');
      const bill=$('bill');bill.replaceChildren();
      for(const [label,value] of [['Base',data.base_cents],['IVA',data.iva_cents],['Total MXN',total]]){
        if(value==null)continue;
        const row=document.createElement('div'),key=document.createElement('span'),val=document.createElement('strong');
        key.textContent=label;val.textContent=money.format(value/100);row.append(key,val);bill.append(row);
      }
      bill.hidden=false;
      $('deliveryTerms').textContent=(data.iva_cents==null?'':'Ya incluye IVA. ')+'Facturamos. El envío se cotiza aparte según tu destino.';
      $('validity').textContent=data.can_pay?'Vigente hasta el '+new Date(data.expires*1000).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Mexico_City'})+' (hora del centro de México).':'';
      pay.hidden=!data.can_pay;
      note.textContent=data.can_pay?'Confirma la entrega con el estudio antes de pagar. Al continuar aceptas el encargo de tu PDF y podrás autorizar el pago en Mercado Pago.':
        data.state==='approved'?'Tu pago ya está confirmado. Gracias por elegir ARTBAN.':
        'Este pedido ya tiene una operación en curso o requiere revisión. Consulta al estudio antes de pagar.';
    }catch(e){
      note.textContent=e.name==='Error'?e.message:'No se pudo consultar el estado. Revisa tu conexión antes de volver a intentar.';
      retry.hidden=!token;
    }finally{busy=false}
  }
  retry.onclick=()=>request('view');
  pay.onclick=()=>request('accept');
  window.addEventListener('pageshow',event=>{if(event.persisted)request('view')});
  request('view');
})();
