'use strict';
window.createContentManager=function(api,say,reloadInventory){
  const {el,clean,money,image}=window.odaTools;
  const root=document.getElementById('contentManager');
  const sections={products:'Piezas',canvases:'Lienzos',collections:'Colecciones',promotions:'Ofertas'};
  const names={products:'pieza',canvases:'lienzo',collections:'colección',promotions:'oferta'};
  let selected='products',data=null,generation=0;
  const productSection=()=>selected==='products'||selected==='canvases';
  const storageKey=()=>productSection()?'products':selected;
  const tabs=el('div',undefined,'admin-tabs'),bar=el('div',undefined,'filters');
  const search=el('input'),filter=el('select'),add=el('button'),list=el('div',undefined,'content-list');
  const count=el('p',undefined,'count'),editor=el('dialog',undefined,'content-editor');
  count.setAttribute('role','status');
  editor.setAttribute('aria-labelledby','editTitle');
  search.type='search';search.placeholder='Buscar por nombre';search.setAttribute('aria-label','Buscar en el catálogo');
  filter.setAttribute('aria-label','Filtrar catálogo');
  for(const [key,title] of Object.entries(sections)){
    const button=el('button',title);button.dataset.section=key;
    button.onclick=()=>{selected=key;search.value='';filter.value='all';render()};
    tabs.append(button);
  }
  for(const [key,name] of Object.entries({all:'Todos',active:'Visibles',hidden:'Ocultos',featured:'Destacados',empty:'Sin stock'})) filter.append(new Option(name,key));
  search.oninput=filter.onchange=()=>render();
  add.onclick=()=>edit(null);
  bar.append(search,filter,add);
  root.append(tabs,bar,count,list,editor);
  async function load(){
    const current=generation;
    const result=await api('content');
    if(current!==generation)return;
    data=result;
  }
  function render(){
    if(!data)return;
    for(const b of tabs.children)b.setAttribute('aria-pressed',b.dataset.section===selected);
    add.textContent='＋ Agregar '+names[selected];
    filter.hidden=!productSection();
    list.replaceChildren();
    const rows=data[storageKey()].filter(x=>!productSection()||((x.category==='lienzo')===(selected==='canvases')));
    for(const row of rows){
      if(!clean(row.name||row.title).includes(clean(search.value)))continue;
      const inventory=window.odaStock.available(row.id);
      const stock=inventory.reduce((sum,i)=>sum+i.stock,0);
      const fixed=row.type==='fixed';
      if(productSection()&& !({all:true,active:row.active!==false,hidden:row.active===false,featured:row.featured,empty:fixed&&!stock})[filter.value])continue;
      const article=el('article',undefined,'content-row');
      if(row.image){
        const img=el('img');img.src=image(row.image);img.alt='';img.loading='lazy';img.decoding='async';article.append(img);
      }else article.append(el('strong',row.percent+'%','offer'));
      const info=el('div',undefined,'summary-copy');
      const isPromo=selected==='promotions';
      const state=isPromo?(!row.active?'Pausada':Date.parse(row.start)>Date.now()?'Programada':Date.parse(row.end)<=Date.now()?'Finalizada':'Activa'):row.active===false?'Oculto':'Visible';
      info.append(el('strong',row.name||row.title),el('small',state+(row.featured?' · Destacado':'')));
      if(productSection()){
        const prices=(row.variants||[]).map(v=>window.artbanSales.total(Math.round(row.price*100)+Math.round(v.mod*100))/100);
        const min=Math.min(...prices);
        info.append(el('b',fixed?(prices.some(n=>n!==min)?'Desde ':'')+money(min)+' con IVA':'Por cotización'));
      }
      const controls=el('div',undefined,'row-actions'),button=el('button','Editar','minor');
      button.setAttribute('aria-label','Editar '+(row.name||row.title));button.onclick=()=>edit(row);
      if(fixed){
        const units=el('button',stock?stock+' uds.':'Sin stock','text'+(!stock?' attention':''));
        units.setAttribute('aria-label','Inventario de '+row.name);
        units.onclick=()=>window.odaStock.jump(row.id);
        controls.append(units);
      }
      controls.append(button);article.append(info,controls);list.append(article);
    }
    count.textContent=list.childElementCount+' de '+rows.length+' · '+sections[selected];
    if(!list.childElementCount)list.append(el('p',rows.length?'Sin coincidencias. Cambia el filtro o busca otro nombre.':'Aún no hay elementos en esta sección.','empty-admin'));
  }
  async function encode(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('Usa JPG, PNG o WebP de hasta 15 MB.');
    const bitmap=await createImageBitmap(file);
    try{
      const canvas=el('canvas');
      let scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
      for(let attempt=0;attempt<5;attempt++){
        canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
        canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
        for(let q=.85;q>=.34;q-=.1){
          let encoded=canvas.toDataURL('image/webp',q);
          if (encoded.startsWith('data:image/png') && encoded.length>185000) encoded=canvas.toDataURL('image/jpeg',q);
          if(encoded.length<=185000)return encoded;
        }
        scale*=.75;
      }
      throw Error('Prueba con una foto de menor tamaño.');
    }finally{bitmap.close()}
  }
  function edit(existing){
    if(!data||editor.open)return;
    const current=generation;
    const x=existing||{},product=productSection(),promo=selected==='promotions',canvas=selected==='canvases';
    const form=el('form'),grid=el('div',undefined,'editor-grid'),actions=el('div',undefined,'editor-actions');
    const title=el('h2',existing?'Editar '+names[selected]:(canvas?'Nuevo ':'Nueva ')+names[selected]);
    title.id='editTitle';
    const close=el('button','Cancelar','minor'),submit=el('button','Guardar cambios'),status=el('p',undefined,'edit-status');
    status.setAttribute('role','status');close.type='button';submit.type='submit';
    let dirty=false;
    form.oninput=()=>dirty=true;
    function canClose(){return !submit.disabled&&(!dirty||confirm('¿Descartar los cambios sin guardar?'))}
    close.onclick=()=>{if(canClose())editor.close()};
    editor.oncancel=e=>{if(!canClose())e.preventDefault()};
    actions.append(status,close,submit);form.append(grid,actions);editor.replaceChildren(title,form);
    const fields={};
    function field(key,label,type='text',value='',options=[]){
      const l=el('label',label);
      const input=el(['textarea','select'].includes(type)?type:'input');
      if(type==='select')for(const [v,t] of options)input.append(new Option(t,v));
      else if(type!=='textarea')input.type=type;
      if(type==='checkbox'){input.checked=!!value;l.className='check'}
      else input.value=value??'';
      if(type==='number'){input.inputMode='decimal';input.step='.01'}
      input.name=key;fields[key]=input;l.append(input);grid.append(l);return input;
    }
    const name=field(promo?'title':'name',promo?'Título de la oferta':'Nombre','text',x.name||x.title||'');
    name.required=true;name.maxLength=selected==='collections'?80:100;
    field('active',promo?'Activar oferta':'Visible en la tienda','checkbox',x.active!==false);
    let images=[x.image,...(x.images||[])].filter(Boolean);
    if(!promo){
      field('description','Descripción','textarea',x.description||'').maxLength=product?1500:400;
      const gallery=el('div',undefined,'gallery wide');
      grid.append(gallery);
      const upload=field('upload',product?'Agregar fotos · hasta 5':'Reemplazar portada','file');
      upload.accept='image/jpeg,image/png,image/webp';upload.multiple=product;
      const url=field('image','Portada por URL HTTPS o archivo del sitio','text','');
      url.placeholder='https://…';url.parentElement.className='wide';
      url.oninput=()=>{images[0]=url.value.trim()};
      url.onchange=()=>{if(images[0])paint()};
      function paint(){
        gallery.replaceChildren();
        url.value=images[0]?.startsWith('data:')?'':images[0]||'';
        for(const [index,src] of images.entries()){
          const item=el('div'),img=el('img'),cover=el('button',index?'Usar portada':'Portada','text'),remove=el('button','×','remove-photo');
          img.src=image(src);img.alt='Foto '+(index+1);
          remove.type=cover.type='button';cover.disabled=!index;
          remove.setAttribute('aria-label','Quitar foto '+(index+1));
          cover.onclick=()=>{images.unshift(...images.splice(index,1));dirty=true;paint()};
          remove.onclick=()=>{images.splice(index,1);dirty=true;paint()};
          item.append(img,cover,remove);gallery.append(item);
        }
      }
      paint();
      upload.onchange=async()=>{
        const files=[...upload.files];if(!files.length)return;
        submit.disabled=close.disabled=upload.disabled=url.disabled=gallery.inert=true;
        try{
          if(product&&images.length+files.length>5)throw Error('Máximo cinco fotos. Quita alguna antes de agregar más.');
          const next=[];
          for(const file of files){
            status.textContent='Subiendo foto '+(next.length+1)+' de '+files.length+'…';
            const encoded=await encode(file);
            if(current!==generation)return;
            const result=await api('images',{data:encoded});
            next.push(result.url);
          }
          if(current!==generation)return;
          images=product?[...images,...next]:next;paint();dirty=true;
          status.textContent='Fotos listas. Guarda los cambios para publicarlas.';
        }catch(error){status.textContent=error.message}
        finally{upload.value='';submit.disabled=close.disabled=upload.disabled=url.disabled=gallery.inert=false}
      };
    }
    const collections=data.collections.map(c=>[c.id,c.name]);
    const variants=el('div',undefined,'variants wide');
    if(product){
      field('category','Categoría','select',canvas?'lienzo':x.category||'figura',canvas?[['lienzo','Lienzos']]:[['figura','Figuras'],['art-toy','Figuras de diseño'],['custom','Personalizados']]);
      field('collection','Colección','select',x.collection||'',[['','Sin colección'],...collections]);
      field('type','Forma de venta','select',x.type||'fixed',[['fixed','Precio fijo'],['custom','Por cotización']]);
      const price=field('price','Precio base sin IVA (MXN)','number',x.price??'');
      price.min=1;price.max=1000000;
      const block=el('div',undefined,'finishes wide');
      const plus=el('button','＋ Añadir acabado','minor');
      plus.type='button';
      const updateTotals=()=>{
        for(const line of variants.children){
          const extra=line.querySelector('input[type=number]');
          const base=Math.round(Number(price.value)*100)+Math.round(Number(extra.value)*100);
          extra.nextElementSibling.textContent='Con IVA '+money(window.artbanSales.total(base)/100);
        }
        plus.disabled=variants.childElementCount>=8;
      };
      function addVariant(v={},saved=false){
        const line=el('div',undefined,'finish');
        const label=el('label','Acabado'),title=el('input'),surcharge=el('label','Adicional sin IVA'),extra=el('input');
        title.maxLength=80;title.value=v.name||'';title.placeholder='Ej. Pintado';
        extra.type='number';extra.min='0';extra.max='1000000';extra.step='.01';extra.inputMode='decimal';extra.value=v.mod||0;
        title.required=extra.required=true;
        label.append(title);surcharge.append(extra,el('small'));line.append(label,surcharge);
        if(!saved){
          const remove=el('button','Quitar','text');remove.type='button';
          remove.onclick=()=>{line.remove();dirty=true;updateTotals()};line.append(remove);
        }
        variants.append(line);updateTotals();
      }
      if(x.variants?.length)x.variants.forEach(v=>addVariant(v,true));
      else addVariant({name:'Estándar'});
      plus.onclick=()=>{addVariant();dirty=true;variants.lastChild.querySelector('input').focus()};
      variants.oninput=price.oninput=updateTotals;
      block.append(el('h3',canvas?'Tamaños y acabados':'Acabados'),variants,plus,el('p','Cada acabado mantiene su posición en inventario. Los nuevos empiezan con cero unidades. El total ya incluye IVA. Las promociones se aplican en la tienda.'));
      grid.append(block);
      fields.type.onchange=()=>{
        const custom=fields.type.value==='custom';
        price.disabled=block.hidden=price.parentElement.hidden=custom;
        price.required=!custom;
        for(const input of variants.querySelectorAll('input'))input.disabled=custom;
      };
      fields.type.onchange();
      field('featured','Destacar en inicio','checkbox',x.featured);
      field('carousel','Priorizar en carrusel','checkbox',x.carousel);
    }
    if(promo){
      const pct=field('percent','Descuento (%)','number',x.percent||10);
      pct.min=1;pct.max=90;pct.required=true;
      field('collection','Aplicar a','select',x.collection||'',[['','Todo el catálogo'],...collections]);
      const local=s=>s?new Date(Date.parse(s)-new Date(s).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
      field('start','Inicio local','datetime-local',local(x.start));
      field('end','Fin local (opcional)','datetime-local',local(x.end));
      grid.append(el('p','Si coinciden varias promociones se aplica el descuento mayor a la pieza y sus acabados.','wide'));
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      if(submit.disabled)return;
      submit.disabled=close.disabled=true;status.textContent='Guardando…';
      try{
        const item={...x,id:x.id||selected.slice(0,3)+'-'+crypto.randomUUID(),active:fields.active.checked};
        if(!name.value.trim())throw Error('Indica un nombre.');
        for(const k of ['name','title','description','category','type','collection'])if(fields[k])item[k]=fields[k].value.trim();
        if(!promo){
          if(!images[0]||!images.every(image))throw Error('Agrega una foto válida como portada.');
          item.image=images[0];if(product)item.images=images.slice(1);
        }
        if(product){
          item.price=item.type==='custom'?null:Number(fields.price.value);
          item.featured=fields.featured.checked;item.carousel=fields.carousel.checked;
          item.variants=item.type==='custom'?[]:[...variants.children].map(line=>{
            const [title,extra]=line.querySelectorAll('input');
            return {name:title.value.trim(),mod:Number(extra.value)};
          });
          if(item.type==='fixed'&&(!item.variants.length||item.variants.some(v=>!v.name)))throw Error('Indica al menos un acabado y completa su nombre.');
        }
        if(promo){
          item.percent=Number(fields.percent.value);
          for(const k of ['start','end'])item[k]=fields[k].value?new Date(fields[k].value).toISOString():'';
        }
        const next=structuredClone(data);
        const index=next[storageKey()].findIndex(a=>a.id===item.id);
        if(index<0)next[storageKey()].push(item);else next[storageKey()][index]=item;
        const result=await api('content',next);
        if(current!==generation)return;
        data=result;editor.close();render();
        say(item.type==='fixed'&&index<0?'Producto guardado. Agrega sus existencias en Inventario.':'Cambios guardados en la tienda.');
        reloadInventory().catch(()=>say('Catálogo guardado. Actualiza los datos para ver las existencias.'));
      }catch(error){status.textContent=error.message}
      finally{submit.disabled=close.disabled=false}
    };
    editor.showModal();editor.scrollTop=0;
    if(!existing)name.focus();
  }
  return {load,render,get products(){return data?.products||[]},
    create(){tabs.firstElementChild.click();edit(null)},
    clear(){generation++;data=null;search.value='';filter.value='all';selected='products';list.replaceChildren();editor.close();editor.replaceChildren();count.textContent=''}
  };
};
