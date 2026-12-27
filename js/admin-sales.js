'use strict';
(()=>{
  const {el,money}=window.odaTools;
  const $=id=>document.getElementById(id);
  const cash=cents=>money(cents/100);
  const total=base=>base+Math.round(base*16/100);
  function breakdown(base,gross){
    const box=el('div',undefined,'tax-lines');
    for(const [key,value] of [['Base',base],['IVA',gross-base],['Total MXN',gross]]){
      const line=el('div');line.append(el('span',key),el('strong',cash(value)));box.append(line);
    }
    return box;
  }
  function chat(phone,message,label){
    let n=(phone||'').replace(/\D/g,'');
    if(n.length===10)n='52'+n;
    if(/^521\d{10}$/.test(n))n='52'+n.slice(3);
    if(!/^[1-9]\d{9,14}$/.test(n))n='';
    const link=el('a',n?label:'Elegir chat en WhatsApp ↗','chat-action');
    link.href='https://wa.me/'+n+'?text='+encodeURIComponent(message);
    link.target='_blank';link.rel='noopener noreferrer';
    return link;
  }
  function copy(text,label){
    const b=el('button',label,'minor');
    b.type='button';
    b.onclick=async()=>{
      try{await navigator.clipboard.writeText(text);window.odaAdmin.say('Copiado al portapapeles.')}
      catch{window.odaAdmin.say('Selecciona el texto para copiarlo.')}
    };
    return b;
  }
  function orderBox(x){
    const body=el('div',undefined,'job-payment');
    const job=x.items[0],client=x.customer,ref=x.id.slice(-6).toUpperCase();
    body.append(el('strong','Encargo #'+ref),el('p',job.details),el('small','Entrega por acordar · '+client.quote_id));
    if(job.base_cents!=null)body.append(breakdown(job.base_cents,x.total_cents));
    else body.append(el('p','Importe acordado '+cash(x.total_cents)+' MXN'));
    const payment=el('div',undefined,'job-actions');
    body.append(payment,window.artbanPdf.button(client.quote_id,x.total_cents));
    function showLink(value,expires){
      const url=new URL(value);
      if(!['www.mercadopago.com.mx','sandbox.mercadopago.com.mx'].includes(url.host)||url.protocol!=='https:'||url.username||url.password)throw Error('Enlace no válido.');
      const date=new Date(expires*1000).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});
      const text='Hola, '+client.name+'. Tu pedido de ARTBAN #'+ref+' está listo para pagar.\n'+job.quantity+' × '+job.title+'\nTotal '+cash(x.total_cents)+' MXN.'+(job.base_cents==null?'':' Ya incluye IVA.')+'\nFacturamos. Confirma el envío por separado antes de pagar.\nPaga en Mercado Pago antes del '+date+'\n'+url.href;
      payment.replaceChildren(el('small','Enlace vigente hasta el '+date),chat(client.phone,text,'Compartir pago por WhatsApp ↗'),copy(url.href,'Copiar enlace de pago'));
    }
    if(x.custom_link&&client.link_expires>Date.now()/1000)showLink(x.custom_link,client.link_expires);
    else if(x.state==='pending_payment'){
      const button=el('button','Crear enlace de pago ↗');
      payment.append(el('p','Se cobrará el total acordado. Confirma la entrega con el cliente antes de compartir el enlace.'),button);
      button.onclick=async()=>{
        button.disabled=true;button.textContent='Creando enlace…';
        try{
          const data=await window.odaAdmin.api('orders/'+x.id+'/link',{});
          showLink(data.checkout_url,data.expires_at);
          window.odaAdmin.say('Enlace listo. Tú decides cuándo compartirlo.');
        }catch(e){button.disabled=false;button.textContent='Crear enlace de pago ↗';window.odaAdmin.say(e.message)}
      };
    }else if(x.state==='approved'){
      payment.append(chat(client.phone,'Hola, '+client.name+'. Ya se confirmó tu pago de ARTBAN #'+ref+'. ¿Coordinamos la entrega?','Coordinar entrega ↗'));
    }else if(x.state==='awaiting_payment'||x.state==='expired'){
      payment.append(el('p','El enlace ya no está vigente. Actualiza el pago antes de continuar.'));
    }
    return body;
  }
  function editor(r,onSaved,onOrder){
    const body=el('div',undefined,'quote-tools');
    if(r.order_id){
      const view=el('button','Ver pedido #'+r.order_id.slice(-6).toUpperCase()+' →');
      view.onclick=()=>window.odaAdmin.reopenOrder(r.order_id);
      body.append(el('p','Cotización aceptada · '+cash(r.quote_cents)+' MXN'),view,window.artbanPdf.button(r.id,r.quote_cents));
      if(r.internal_notes)body.append(el('p','Notas internas · '+r.internal_notes));
      return body;
    }
    const form=el('form',undefined,'grid quote-fields'),status=el('select'),price=el('input'),notes=el('textarea');
    for(const [id,label] of Object.entries({new:'Nueva',reviewing:'En revisión',quoted:'Cotizada',closed:'Cerrada'}))status.append(new Option(label,id));
    status.name='status';status.value=r.status;
    price.name='price';price.type='number';price.min='.01';price.max='1000000';price.step='.01';price.inputMode='decimal';
    price.value=r.base_cents==null?'':r.base_cents/100;
    price.placeholder='0.00';
    notes.name='notes';notes.value=r.internal_notes||'';notes.maxLength=2000;notes.rows=2;
    const field=(label,control,cls)=>{const l=el('label',label,cls);l.append(control);form.append(l)};
    field('Estado',status);field('Base sin IVA (MXN)',price);
    const preview=el('div',undefined,'wide quote-preview');
    preview.setAttribute('aria-live','polite');form.append(preview);
    field('Notas internas',notes,'wide');
    const save=el('button','Guardar seguimiento','wide');save.type='submit';form.append(save);
    const reply=el('div',undefined,'reply'),convert=el('button','Convertir en pedido →','convert-order');
    body.append(form,reply,convert);
    function amounts(){
      const base=price.value===''?null:Math.round(Number(price.value)*100);
      const legacy=r.base_cents==null&&r.quote_cents!=null&&base==null;
      const gross=legacy?r.quote_cents:base==null?null:total(base);
      return {base,gross,legacy};
    }
    function paint(){
      const {base,gross,legacy}=amounts();
      const changed=base!==(r.base_cents??null)||gross!==r.quote_cents||status.value!==r.status;
      preview.replaceChildren();
      if(legacy)preview.append(el('p','Cotización anterior · '+cash(gross)+' MXN. Deja la base vacía para respetar el total acordado.'));
      else if(base>0)preview.append(breakdown(base,gross));
      else preview.append(el('small','Captura el importe de todas las piezas. El total se calcula con IVA.'));
      save.textContent=base>0?'Guardar cotización':'Guardar seguimiento';
      const ref=r.id.slice(-6).toUpperCase();
      const intro='Hola, '+r.name+'. Soy de ARTBAN. ';
      const description=r.quantity+' × '+r.piece+' ('+r.size+')';
      const text=gross>0?intro+'Te comparto tu cotización #'+ref+'.\n'+description+'\n'+
        (legacy?'':'Base '+cash(base)+' · IVA '+cash(gross-base)+'\n')+
        'Total '+cash(gross)+' MXN.'+(legacy?'':' Ya incluye IVA.')+'\nFacturamos. El envío se cotiza aparte según tu destino. ¿Revisamos las opciones de entrega?':
        intro+'Recibí tu solicitud para '+description+'. ¿Podemos revisar los detalles de tu pieza?';
      reply.replaceChildren(el('strong','Mensaje para el cliente'),el('p',text));
      if(changed)reply.append(el('small','Guarda los cambios para compartir la respuesta.'));
      else reply.append(chat(r.phone,text,'Responder por WhatsApp ↗'),copy(text,'Copiar respuesta'));
      convert.hidden=changed||r.status!=='quoted'||!(r.quote_cents>0);
      if(!convert.hidden)reply.append(window.artbanPdf.button(r.id,r.quote_cents));
    }
    price.oninput=()=>{if(Number(price.value)>0&&status.value!=='closed')status.value='quoted'};
    form.oninput=paint;
    form.onsubmit=async event=>{
      event.preventDefault();
      if(save.disabled)return;
      const {base,gross}=amounts();
      const payload={id:r.id,status:status.value,base_cents:base,quote_cents:gross,internal_notes:notes.value};
      const controls=[save,price,status,notes,convert];controls.forEach(c=>c.disabled=true);
      try{
        await window.odaAdmin.api('requests',payload);
        if(!form.isConnected)return;
        Object.assign(r,payload);paint();onSaved(form,true);
        window.odaAdmin.say('Guardado. Revisa la respuesta antes de enviarla.');
      }catch(e){if(form.isConnected){onSaved(form,false);window.odaAdmin.say(e.message)}}
      finally{controls.forEach(c=>c.disabled=false)}
    };
    convert.onclick=()=>{
      if(window.odaAdmin.unsaved()){window.odaAdmin.say('Guarda los cambios pendientes antes de crear el pedido.');return}
      const dialog=$('convertDialog'),submit=$('confirmOrder');
      $('convertText').textContent=r.name+' · '+descriptionFor(r);
      $('convertAmount').textContent=cash(r.quote_cents)+' MXN';
      $('convertError').textContent='';
      submit.disabled=false;
      submit.onclick=async()=>{
        if(submit.disabled)return;
        submit.disabled=true;
        try{
          const result=await window.odaAdmin.api('requests/order',{id:r.id,quote_cents:r.quote_cents,confirm:true});
          dialog.close();
          if(!form.isConnected)return;
          await onOrder(result.order_id);
        }catch(e){if(form.isConnected){$('convertError').textContent=e.message;submit.disabled=false}}
      };
      dialog.showModal();
    };
    paint();return body;
  }
  const descriptionFor=r=>r.quantity+' × '+r.piece+' · '+r.size;
  window.addEventListener('oda-admin-logout',()=>$('convertDialog').close());
  $('convertDialog').onclose=()=>{
    $('confirmOrder').onclick=null;
    for(const id of ['convertText','convertAmount','convertError'])$(id).textContent='';
  };
  window.artbanSales={editor,orderBox,breakdown,total,chat};
})();
