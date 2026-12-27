'use strict';
(()=>{
  const {collections=[], promotions=[]}=window.ODA_CONTENT;
  const available = new Set(CATALOG.map(p=>p.collection));
  function destination(c) {
    if (available.has(c.id)) return 'tienda.html?coleccion='+encodeURIComponent(c.id);
    const form = /lienzo|pintura/i.test(c.name) ? 'crear-lienzo' : 'personalizados';
    return form+'.html?pieza='+encodeURIComponent(c.name);
  }
  if(collections.length){
    const section=document.createElement('section');
    section.className='wrap managed-collections';
    section.innerHTML=`
      <div class="section-head"><h2>Colecciones</h2></div>
      <div class="grid collections">
        ${collections.map(c=>`<a class="collection" href="${destination(c)}">
          <img src="${esc(productImage(c.image))}" alt="" loading="lazy" width="400" height="400">
          <h3>${esc(c.name)} <span>↗</span></h3>
          <p>${esc(c.description)}</p>
          <span class="collection-action">${available.has(c.id)?'Ver piezas':'Pedir cotización'}</span>
        </a>`).join('')}
      </div>`;
    if(page==='index') $('.commissions').after(section);
    else $('.shop').after(section);
  }
  if(promotions.length){
    const promos=document.createElement('section');
    promos.id='promociones';
    promos.className='wrap offers';
    promos.innerHTML=promotions.map(p=>`
       <a href="tienda.html${p.collection?'?coleccion='+encodeURIComponent(p.collection):''}">
         <strong>−${Number(p.percent)}%</strong> ${esc(p.title)}
         <span>${p.end?'Hasta el '+new Date(p.end).toLocaleString('es-MX',{timeZone:'America/Mexico_City'})+' (hora de CDMX)':'Ver piezas en oferta'} ↗</span>
       </a>`).join('');
    (page==='index'?$('.picks'):$('.shop')).before(promos);
  }
})();
