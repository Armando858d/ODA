'use strict';
(() => {
  const $ = id=>document.getElementById(id);
  const el = (tag,text,cls)=>{
    const node = document.createElement(tag);
    if(text!==undefined) node.textContent=text;
    if(cls) node.className=cls;
    return node;
  };
  const clean = s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const money = n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:2}).format(n);
  const date = seconds=>seconds ? new Date(seconds*1000).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}) : '';
  const image = src=>{
    if(!src)return '';
    if(/^https:\/\//.test(src)||/^data:image\/(png|jpeg|webp);base64,/.test(src))return src;
    if(!/^[A-Za-z0-9_-]+\.(?:png|jpe?g|webp)$/.test(src)) return '';
    const optimized = ['angel1','bebe1','cat-sit','conejo1','corazon1','elefante1','elena1','hello1','jan1','jan2','mujer1','sen1','snoppy','ven1'];
    return optimized.includes(src.replace(/\.png$/,'')) ? 'assets/optimized/'+src.replace('.png','.webp') : 'assets/images/'+src;
  };
  const inventory=$('inventory');
  let rows=[],products=new Map(),epoch=0;
  function available(id) { return rows.filter(item=>item.product_id===id) }
  function filter() {
    const query=clean($('inventorySearch').value);
    const category=$('inventoryCategory').value;
    let matches=0;
    for(const row of inventory.querySelectorAll('.inventory-item')){
      const {kind,stock}=row.dataset;
      const valid=category==='all'||kind===category||category==='low'&&Number(stock)<=3||category==='empty'&&Number(stock)===0;
      row.hidden=!(valid&&row.dataset.search.includes(query));
      if(!row.hidden)matches++;
    }
    $('inventoryCount').textContent=matches+' de '+rows.length+' acabados · Un paquete por unidad';
  }
  function jump(id,onlyLow=false,variant) {
    $('inventorySearch').value=id||'';
    $('inventoryCategory').value=onlyLow?'low':'all';
    filter();
    window.odaAdmin.select('inventory');
    const options=[...inventory.querySelectorAll('details:not([hidden])')];
    const chosen=options.find(row=>row.dataset.variant===String(variant))||options[0];
    if(id&&chosen){chosen.open=true;chosen.scrollIntoView({block:'nearest'})}
  }
  function render(){
    inventory.replaceChildren();
    for(const item of rows){
      const p=products.get(item.product_id);
      const box=el('details',undefined,'inventory-item record');
      box.dataset.variant=item.variant;
      box.dataset.kind=p.category==='lienzo'?'canvases':'pieces';
      box.dataset.stock=item.stock;
      box.dataset.search=clean(item.title+' '+item.product_id+' '+p.name);
      const head=el('summary'),photo=el('img'),title=el('div',undefined,'summary-copy');
      const stock=el('span');
      function update(){
        stock.textContent=item.stock===0?'Agotado':item.stock+' uds.';
        stock.className='flag '+(item.stock===0?'bad':item.stock<=3?'warn':'ok');
        box.dataset.stock=item.stock;
      }
      update();
      photo.alt='';photo.src=image(p.image);photo.loading='lazy';
      title.append(el('strong',p.name),el('small',p.variants[item.variant].name));
      head.append(photo,title,stock);
      const form=el('form',undefined,'record-body');
      form.append(el('p','Indica el peso y las medidas del paquete cerrado para calcular el envío.'));
      const grid=el('div',undefined,'stock-grid');
      for(const [key,label] of [['stock','Unidades'],['weight','Peso (kg)'],['length','Largo (cm)'],['width','Ancho (cm)'],['height','Alto (cm)']]){
        const l=el('label',label),field=el('input');
        field.name=key;field.type='number';field.required=true;
        field.min=key==='stock'?'0':'0.01';field.max=key==='stock'?'10000':key==='weight'?'100':'300';
        field.step=key==='stock'?'1':'0.01';field.inputMode=key==='stock'?'numeric':'decimal';
        field.value=item[key]|| (key==='stock'?0:'');
        l.append(field);grid.append(l);
      }
      const save=el('button','Guardar inventario');
      form.append(grid,save);box.append(head,form);inventory.append(box);
      form.onsubmit=async event=>{
        event.preventDefault();
        const generation=epoch;
        const data={product_id:item.product_id,variant:item.variant,previous_stock:item.stock};
        for(const [k,v] of new FormData(form)) data[k]=Number(v);
        save.disabled=true;
        try {
          await window.odaAdmin.api('inventory',data);
          if(generation!==epoch)return;
          for(const key of ['stock','weight','length','width','height'])item[key]=data[key];
          update();filter();box.open=false;
          window.dispatchEvent(new Event('oda-stock-saved'));
          window.odaAdmin.say('Inventario guardado para '+p.name+'.');
        }catch(e){if(generation===epoch)window.odaAdmin.say(e.message)}
        finally{save.disabled=false}
      };
    }
    filter();
  }
  $('inventorySearch').oninput=filter;
  $('inventoryCategory').onchange=filter;
  window.addEventListener('oda-admin-logout',()=>{
    epoch++;rows=[];products.clear();inventory.replaceChildren();$('inventorySearch').value='';$('inventoryCategory').value='all';
  });
  window.odaTools={el,clean,money,date,image};
  window.odaStock={
    available,jump,get rows(){return rows},
    set(stock,catalog){
      epoch++;
      products=new Map(catalog.map(p=>[p.id,p]));
      rows=stock.filter(i=>products.get(i.product_id)?.variants[i.variant]);
      render();
    }
  };
})();
