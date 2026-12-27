'use strict';
const $ = (s, root=document) => root.querySelector(s);
const mxnFormatter = new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:0,maximumFractionDigits:2});
const money = n => mxnFormatter.format(n);
const esc = value => String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={bag:'<path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',box:'<path d="m3 7 9-4 9 4v11l-9 4-9-4V7Zm0 0 9 4 9-4M12 11v11M7 5l10 4"/>',truck:'<path d="M2 5h12v12H2V5Zm12 5h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',spark:'<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z"/>'};
const icon=n=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[n]}</svg>`;
const categoryName=c=>({'art-toy':'Figuras de diseño',figura:'Figuras',custom:'Personalizados',lienzo:'Lienzos'}[c]);
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{toast('El navegador no permite guardar. Tu selección se conserva durante esta visita.')}}
let cart=read('4rtb4n_cart_v2',[]);
cart=Array.isArray(cart)?cart.filter(x=>x&&CATALOG.some(p=>p.id===x.id&&p.type==='fixed'&&p.variants[x.variant])&&Number.isInteger(x.quantity)&&x.quantity>0).map(x=>({...x,quantity:Math.min(x.quantity,20)})):[];
let favorites=read('4rtb4n_favorites',[]); favorites=Array.isArray(favorites)?favorites.filter(id=>CATALOG.some(p=>p.id===id)):[];
const productFor=id=>CATALOG.find(p=>p.id===id);
const variantPrice=(p,index=0)=>Math.round((p.price+p.variants[index].mod)*100)/100;
const startingPrice=p=>p.type==='fixed'?Math.min(...p.variants.map((_,i)=>variantPrice(p,i))):null;
const unit=x=>variantPrice(productFor(x.id),x.variant);
// Algunas portadas de campaña incluyen texto. Mostramos la foto limpia en la
// cuadrícula y conservamos toda la galería original en la ficha del producto.
function displayPhoto(p) {
  const campaigns = ['6fa7808f2bc3','3b7d66c9217a','1d09040d14ea','04a26e3b9cd4'];
  const isAd = campaigns.some(hash => p.image?.includes('/api/images/'+hash));
  return isAd && p.images?.length ? p.images[0] : p.image;
}

const itemCents=()=>cart.reduce((s,x)=>s+Math.round(unit(x)*100)*x.quantity,0);
const subtotal=()=>itemCents()/100;
function taxSummary(){
  if(!cart.every(x=>Number.isSafeInteger(productFor(x.id).variants[x.variant].base_cents)))return '';
  const base=cart.reduce((sum,x)=>sum+productFor(x.id).variants[x.variant].base_cents*x.quantity,0);
  return `<div class="tax-summary"><div class="summary-row"><span>Piezas sin IVA</span><span>${money(base/100)}</span></div><div class="summary-row"><span>IVA</span><span>${money((itemCents()-base)/100)}</span></div></div>`;
}
const count=()=>cart.reduce((s,x)=>s+x.quantity,0);
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3000)}
function persistCart(){const badge=$('#cartCount');badge.classList.remove('bump');void badge.offsetWidth;badge.classList.add('bump');save('4rtb4n_cart_v2',cart);$('#cartCount').textContent=count();$('#cartButton').setAttribute('aria-label',`Abrir carrito, ${count()} artículos`)}
function addItem(id,variant=0){const p=productFor(id);if(!p||p.type!=='fixed'||!p.variants[variant])return;const item=cart.find(x=>x.id===id&&x.variant===variant);if(item&&item.quantity>=20){toast('Máximo 20 por acabado. Para mayoreo, solicita una cotización.');return}if(item)item.quantity++;else cart.push({id,variant,quantity:1});persistCart();toast(`${p.name} agregado al carrito`)}
const dialogReturnFocus = new WeakMap();
function openDialog(el) {
  if (el.open) return;
  dialogReturnFocus.set(el,document.activeElement);
  el.showModal();
}
document.querySelectorAll('dialog').forEach(el=>{
  el.addEventListener('click',e=>{if(e.target===el){const r=el.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)el.close()}});
  el.addEventListener('close',()=>{
    if (!document.querySelector('dialog[open]')) dialogReturnFocus.get(el)?.focus();
  });
});

const cartButton = $('#cartButton');
cartButton.disabled = false;
cartButton.onclick = showCart;
$('#cartCount').textContent = count();
cartButton.setAttribute('aria-label', 'Abrir carrito, '+count()+' artículos');

function productEntry(product) {
  const price = startingPrice(product);
  return {
    product, price,
    hasPriceRange: price !== null && product.variants.some((_,i) => variantPrice(product,i) !== price),
    searchable: normalizeSearch([product.name,categoryName(product.category),product.description,...product.tags].join(' '))
  };
}

function featuredProducts() {
  const rail = $('#picks');
  const priority = p => p.carousel ? 0 : p.featured ? 1 : 2;
  const ranked = [...CATALOG].sort((a,b)=> priority(a)-priority(b));
  const items = ranked.filter(p=>p.carousel || p.featured);
  const selection = items.length ? items : ranked.slice(0,8);
  // Con la selección automática intercalamos obras y figuras.
  if(!items.some(p=>p.carousel)) {
    const favourites = ['gato-005','can-4d78c444-b561-4b68-a0a6-875458c904b8','retrato-011','pro-18f28f31-dff4-4153-ad0d-e14494a76a67'];
    const rank = p => favourites.includes(p.id) ? favourites.indexOf(p.id) : 4;
    selection.sort((a,b)=>rank(a)-rank(b));
  }
  rail.innerHTML = selection.map(productEntry).map(shopCard).join('');
  rail.setAttribute('aria-busy','false');
  if(!selection.length){$('.picks').hidden=true;return}
  const controls = $('.rail-controls');
  const update = () => {
    controls.hidden = rail.scrollWidth <= rail.clientWidth+1;
    controls.firstElementChild.disabled = rail.scrollLeft < 1;
    controls.lastElementChild.disabled = rail.scrollLeft+rail.clientWidth >= rail.scrollWidth-1;
  };
  controls.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const step = rail.children[1]?.offsetLeft - rail.firstElementChild.offsetLeft;
    rail.scrollBy({left:Number(b.dataset.step)*step});
  });
  rail.addEventListener('scroll',update,{passive:true});
  if('ResizeObserver' in window) new ResizeObserver(update).observe(rail);
  else window.addEventListener('resize',update);
  update();
  const combo = window.ODA_CONTENT.collections.find(c=>c.name.toLowerCase().includes('combo'));
  if(combo?.image) {
    $('#customArt').src=productImage(combo.image);
    $('#customArt').alt=combo.name;
  }
}

const eventChat = STORE_CONFIG.socials.whatsapp+'?text='+encodeURIComponent('Hola, ARTBAN. Quiero revisar opciones y precios por volumen para mi evento. ¿Qué datos necesitan para cotizar?');
const invoiceChat = STORE_CONFIG.socials.whatsapp+'?text='+encodeURIComponent('Hola, ARTBAN. Quiero pedir la factura de mi compra. Mi referencia de pedido es ');
const invoiceLink = `<a href="${invoiceChat}" target="_blank" rel="noopener">Facturamos ↗</a>`;
const eventPanel = () => `<section class="frame events" id="eventos" aria-labelledby="events-title">
  <div>
    <p class="event-tag">Bodas ✦ XV años ✦ Empresas</p>
    <h2 id="events-title">¿Evento <span>grande?</span></h2>
    <p>Negociamos precios por volumen y facturamos. Dinos cuántas piezas necesitas, la fecha y la ciudad para revisar opciones contigo.</p>
  </div>
  <a href="${eventChat}" target="_blank" rel="noopener" class="btn">Cotizar por WhatsApp <span aria-hidden="true">↗</span></a>
</section>`;

const benefits=()=>`<div class="benefits frame">
  <a href="compra-segura.html#pagos">${icon('bag')}Pago con Mercado Pago</a>
  <a href="envios.html">${icon('truck')}Envíos a todo México</a>
  <a href="personalizados.html">${icon('spark')}Piezas personalizadas</a>
</div>`;
const categories = [['todos','Todo'],['art-toy','Figuras de diseño'],['figura','Figuras'],['custom','Personalizados'],['lienzo','Lienzos']];
const catalogParams = new URLSearchParams(location.search);
let filter='todos', search='', sort='featured', onlyFavorites=catalogParams.has('favoritos');
let collection = catalogParams.get('coleccion');
const normalizeSearch = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const catalogBatch = 12;
const byName = new Intl.Collator('es');
let catalogIndex, matches=[], shown=0, lastQuery='';

function catalog() {
  const requested = catalogParams.get('categoria');
  filter = page === 'lienzos' ? 'lienzo' : categories.some(([id]) => id === requested) ? requested : 'todos';
  const collectionName = window.ODA_CONTENT?.collections?.find(item => item.id === collection)?.name;

  return `<section class="wrap shop">
    <div class="page-heading shop-intro">
      <h1>${collectionName ? esc(collectionName) : '<span class="paint-title">Tienda</span>'}</h1>
      <div class="buy-guide">
        <p><strong>El precio ya incluye IVA.</strong> ${invoiceLink}<br>El envío se calcula aparte según tu dirección antes de pagar.</p>
        <a href="#eventos">¿Evento grande? Negociamos por volumen ↘</a>
      </div>
    </div>
    <div class="catalog-controls shop-controls">
      <div class="search shop-search">
        ${icon('search')}
        <input id="search" type="search" aria-label="Buscar en la colección" placeholder="Buscar piezas" maxlength="120">
      </div>
      <details class="catalog-options">
        <summary>Ordenar <span aria-hidden="true">⌄</span></summary>
        <div class="catalog-options-panel">
          <label>Ordenar por<select id="sort">
            <option value="featured">Selección del estudio</option>
            <option value="asc">Precio: menor a mayor</option>
            <option value="desc">Precio: mayor a menor</option>
            <option value="name">Nombre: A–Z</option>
          </select></label>
        </div>
      </details>
      <button id="favoritesOnly" type="button" aria-label="Mostrar solo favoritos" aria-pressed="${onlyFavorites}">${heart}<span class="favorite-caption">Favoritos</span></button>
    </div>
    ${page === 'lienzos' ? '' : `<div class="chips catalog-categories" role="group" aria-label="Filtrar por categoría">${categories.map(([value,text]) => `<button type="button" class="chip ${filter===value?'active':''}" data-filter="${value}" aria-pressed="${filter===value}">${text}</button>`).join('')}</div>`}
    <div class="shop-results">
      <p id="resultCount" class="result-count" role="status"></p>
      <button type="button" id="clearCollection" ${collection?'':'hidden'}>Quitar filtro de colección <span aria-hidden="true">×</span></button>
    </div>
    <div id="canvasLink" class="canvas-actions" ${filter==='lienzo'?'':'hidden'}><a class="btn outline" href="crear-lienzo.html">Crear mi lienzo ↗</a></div>
    <div class="grid" id="catalogGrid"></div>
    <div class="shop-more" id="shopMore" hidden>
      <button class="btn outline" type="button" id="loadMore">Ver más piezas</button>
    </div>
  </section>${eventPanel()}${benefits()}`;
}

function shopCard({ product:p, price, hasPriceRange }, index) {
  const name = esc(p.name);
  const id = esc(p.id);
  const liked = favorites.includes(p.id);
  const visibleFirst = index < 4;
  const priceLabel = window.ODA_CATALOG_OFFLINE ? 'Confirmar precio' : price === null ? 'Por cotización ↗' : `${hasPriceRange?'<small>Desde </small>':''}<strong>${money(price)}</strong> <small>MXN</small><span class="price-tax">Ya incluye IVA</span>`;
  return `<article class="product shop-product">
    <a class="shop-product-link" href="tienda.html?producto=${encodeURIComponent(p.id)}" data-detail="${id}" aria-labelledby="shop-title-${id}">
      <div class="product-image">
        <img src="${esc(productImage(p.carousel && page === 'index' ? p.image : displayPhoto(p)))}" alt="" ${visibleFirst?'':'loading="lazy"'} ${index===0?'fetchpriority="high"':''} decoding="async" width="400" height="400">
        ${p.originalPrice > p.price ? '<span class="shop-offer">Oferta</span>' : ''}
      </div>
      <div class="product-meta">
        <p class="category">${categoryName(p.category) || 'Piezas'}</p>
        <h3 id="shop-title-${id}">${name}</h3>
        <p class="shop-price">${priceLabel}</p>
      </div>
    </a>
    <button class="favorite" type="button" data-fav="${id}" aria-label="Favorito: ${name}" aria-pressed="${liked}">${heart}</button>
  </article>`;
}

function updateResultCount() {
  const total = matches.length;
  $('#resultCount').textContent = `${total === 1 ? '1 pieza' : total + ' piezas'}${shown < total ? ` · ${shown} visibles` : ''}`;
  $('#shopMore').hidden = shown >= total;
}

function renderCatalog() {
  const grid = $('#catalogGrid');
  $('#canvasLink').hidden = filter!=='lienzo';
  const terms = normalizeSearch(search).split(/\s+/).filter(Boolean);
  const liked = new Set(favorites);
  matches = catalogIndex.filter(({ product:p, searchable }) =>
    (filter === 'todos' || p.category === filter) &&
    (!collection || p.collection === collection) &&
    (!onlyFavorites || liked.has(p.id)) &&
    terms.every(term => searchable.includes(term))
  );
  if (sort === 'asc') matches.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (sort === 'desc') matches.sort((a,b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
  if (sort === 'name') matches.sort((a,b) => byName.compare(a.product.name,b.product.name));
  if (sort === 'featured') matches.sort((a,b) => Number(b.product.featured) - Number(a.product.featured));
  shown = Math.min(catalogBatch,matches.length);
  grid.innerHTML = shown ? matches.slice(0,shown).map(shopCard).join('') : `
    <div class="empty shop-empty">
      <h2>${onlyFavorites ? 'Sin favoritos en esta vista' : 'No encontramos piezas'}</h2>
      <p>${onlyFavorites ? 'Cambia los filtros o guarda una pieza con el corazón.' : 'Prueba con otra búsqueda o cambia los filtros.'}</p>

      <button class="btn outline" id="resetFilters" type="button">Limpiar filtros</button>
    </div>`;
  $('#resetFilters')?.addEventListener('click',resetCatalog);
  updateResultCount();
}

function clearCollection() {
  if (!collection) return;
  collection = null;
  const url = new URL(location.href);
  url.searchParams.delete('coleccion');
  history.replaceState(null,'',url);
  $('#clearCollection').hidden = true;
  $('.shop-intro h1').textContent = page === 'lienzos' ? 'Lienzos' : 'Tienda';
}

function resetCatalog() {
  clearCollection();
  filter = page === 'lienzos' ? 'lienzo' : 'todos';
  search = lastQuery = $('#search').value = '';
  sort = $('#sort').value = 'featured';
  onlyFavorites = false;
  $('#favoritesOnly').setAttribute('aria-pressed','false');
  syncFilters();
  renderCatalog();
  $('#search').focus();
}
function syncFilters(){const url=new URL(location.href);if(onlyFavorites)url.searchParams.set('favoritos','1');else url.searchParams.delete('favoritos');if(filter==='todos')url.searchParams.delete('categoria');else url.searchParams.set('categoria',filter);history.replaceState(null,'',url);document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',b.dataset.filter===filter)})}
function showProduct(id) {
  const p = productFor(id);
  if (!p) return;
  const dialog = $('#productDialog');
  const photos = [...new Set([displayPhoto(p), p.image, ...(p.images || [])])];
  const name = esc(p.name);
  const fixed = p.type === 'fixed' && !globalThis.ODA_CATALOG_OFFLINE;
  dialog.innerHTML = `<div class="dialog-head">
    <span class="eyebrow">${categoryName(p.category) || 'Pieza'}</span>
    <button class="close" data-close aria-label="Cerrar detalles">×</button>
  </div>
  <div class="product-detail">
    <div class="product-gallery">
      <img class="product-main-photo" id="productPhoto" src="${esc(productImage(photos[0]))}" alt="${name}" width="400" height="400">
      ${photos.length > 1 ? `<div class="photo-thumbs" role="group" aria-label="Fotos de la pieza">${photos.map((photo,index) => `
        <button type="button" data-photo="${index}" aria-label="Ver foto ${index + 1} de ${photos.length}" aria-pressed="${index === 0}">
          <img src="${esc(productImage(photo))}" alt="" width="56" height="56" decoding="async">
        </button>`).join('')}</div>` : ''}
    </div>
    <div>
      <h2>${name}</h2>
      ${fixed ? `
        <p class="detail-price" id="detailPrice" aria-live="polite"><strong>${money(variantPrice(p))} <small>MXN</small></strong></p>
        <span class="iva-caption">Ya incluye IVA · ${invoiceLink}</span>` : ''}
      <p>${esc(p.description)}</p>
      ${fixed ? `
        ${p.variants.length === 1
          ? `<p class="single-finish"><b>Acabado</b> · ${esc(p.variants[0].name)}</p>`
          : `<label for="variant">Elige el acabado<select id="variant">${p.variants.map((variant,index) => `<option value="${index}">${esc(variant.name)} · ${money(variantPrice(p,index))}</option>`).join('')}</select></label>`}
        <button class="btn full" id="detailAdd">Agregar al carrito</button>
        <p class="muted">El envío se suma aparte. Ingresa tu dirección para ver el costo antes de pagar.</p>` : `
        <a class="btn full" href="${p.category==='lienzo'?'crear-lienzo':'personalizados'}.html?pieza=${encodeURIComponent(p.name)}">Pedir cotización</a>
        <p class="muted">Facturamos y negociamos precios para eventos grandes. El envío se cotiza aparte según tu destino.</p>`}
      <div class="product-links">
        <a class="support-link" href="https://wa.me/524492795557?text=${encodeURIComponent('Hola, ARTBAN. Me interesa '+p.name+'. ¿Podemos revisar opciones de acabado, cantidad y entrega?')}" target="_blank" rel="noopener">Ver más opciones por WhatsApp ↗</a>
        <a class="support-link" href="tienda.html?producto=${encodeURIComponent(p.id)}" id="copyProduct">Copiar enlace</a>
      </div>
    </div>
  </div>`;
  const copy = $('#copyProduct');
  if(copy) copy.onclick = async event => {
    event.preventDefault();
    try {
      await navigator.clipboard.writeText(copy.href);
      copy.textContent = 'Enlace copiado';
    } catch {
      copy.textContent = 'Abrir enlace';
      copy.onclick = null;
    }
  };
  if (fixed) {
    const variant = $('#variant',dialog);
    if (variant) variant.onchange = e => $('#detailPrice').innerHTML = `<strong>${money(variantPrice(p,Number(e.target.value)))} <small>MXN</small></strong>`;
    $('#detailAdd').onclick = () => {
      addItem(id,Number(variant?.value || 0));
      const returnFocus = dialogReturnFocus.get(dialog);
      dialog.close();
      showCart();
      if (returnFocus) dialogReturnFocus.set($('#cartDialog'),returnFocus);
    };
  }
  if (photos.length > 1) {
    const buttons = [...dialog.querySelectorAll('[data-photo]')];
    buttons.forEach((button,index) => button.onclick = () => {
      const photo = $('#productPhoto');
      photo.src = productImage(photos[index]);
      photo.alt = `${p.name}, foto ${index + 1} de ${photos.length}`;
      buttons.forEach((item,i) => item.setAttribute('aria-pressed',String(i === index)));
    });
  }
  openDialog(dialog);
  dialog.scrollTop = 0;
}
function showCart(){
  if(window.ODA_CATALOG_OFFLINE){
    $('#cartDialog').innerHTML='<div class="dialog-head"><h2 id="cartTitle">Tu carrito</h2><button class="close" data-close aria-label="Cerrar carrito">×</button></div><p>Reconéctate para ver tu selección y los precios actuales.</p><button class="btn" id="retryCart">Reintentar</button>';
    $('#retryCart').onclick=()=>location.reload();
  }else renderCart();openDialog($('#cartDialog'))}
function renderCart(){const d=$('#cartDialog');d.innerHTML=`<div class="dialog-head"><h2 id="cartTitle">Tu carrito <small>(${count()})</small></h2><button class="close" data-close aria-label="Cerrar carrito">×</button></div>${cart.length?`<p class="muted" style="font-size:14px">El precio ya incluye IVA. ${invoiceLink}</p>${cart.map((x,i)=>{const p=productFor(x.id);return `<article class="cart-item"><img src="${esc(productImage(displayPhoto(p)))}" alt="${esc(p.name)}"><div><h3>${esc(p.name)}</h3><p>${esc(p.variants[x.variant].name)}</p><b>${money(unit(x)*x.quantity)} MXN</b><div class="qty"><button data-qty="${i}" data-delta="-1" ${x.quantity===1?'disabled':''} aria-label="Reducir cantidad de ${esc(p.name)}">−</button><span aria-label="Cantidad">${x.quantity}</span><button data-qty="${i}" data-delta="1" ${x.quantity===20?'disabled':''} aria-label="Aumentar cantidad de ${esc(p.name)}">+</button><button class="remove" data-remove="${i}">Eliminar</button></div></div></article>`}).join('')}<div class="cart-footer">${taxSummary()}<div class="summary-row"><span>Piezas con IVA</span><b>${money(subtotal())} MXN</b></div><p class="muted" style="font-size:14px;margin-bottom:22px">El envío se suma aparte según tu dirección. Verás el costo antes de pagar. <a href="${STORE_CONFIG.socials.whatsapp}" target="_blank" rel="noopener">Consulta más opciones por WhatsApp ↗</a></p><a href="checkout.html" class="btn full">Continuar con mi pedido →</a><button class="btn outline full" data-close style="margin-top:10px">Seguir explorando</button></div>`:'<div class="empty"><h3>Aquí empieza tu colección.</h3><p>Encuentra una pieza que vaya contigo y agrégala a tu carrito.</p><a class="btn" href="tienda.html">EXPLORAR LA TIENDA ↗</a></div>'}`}
function quoteShipping(zip){if(!/^\d{5}$/.test(zip)||Number(zip)<1000)return null;const n=Number(zip);const rates=window.STORE_SHIPPING_RATES||{local:50,centro:150,nacional:220};return n>=20000&&n<=20999?{zone:'Aguascalientes',cost:rates.local}:n>=10000&&n<=50000?{zone:'Zona centro',cost:rates.centro}:{zone:'Nacional',cost:rates.nacional}}
function shipping(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="index.html">Inicio</a> / Envíos</div><span class="eyebrow">DEL ESTUDIO A TU PUERTA</span><h1>Envíos y entregas</h1><p>El envío se calcula aparte según tu dirección. <a href="${STORE_CONFIG.socials.whatsapp}" target="_blank" rel="noopener">Escríbenos por WhatsApp</a> para revisar más opciones.</p></div><div class="two-col"><div class="steps"><div class="step"><div><h3>Arma tu pedido</h3><p>Elige tus piezas y acabados. El precio ya incluye IVA. ${invoiceLink}</p></div></div><div class="step"><div><h3>Elige tu envío</h3><p>Ingresa tu domicilio al finalizar la compra. El envío se suma aparte según tu destino y la paquetería que elijas. Verás el total antes de pagar. Para encargos personalizados, acuerda el envío con el estudio.</p></div></div><div class="step"><div><h3>Producimos y preparamos</h3><p>Tu pieza pasa por el proceso de fabricación y revisión antes de empacarse para salir del estudio.</p></div></div><div class="step"><div><h3>Recibe el seguimiento</h3><p>Cuando el estudio despache tu pedido, te compartirá la paquetería y la guía para consultar el recorrido directamente con el transportista.</p></div></div></div><div class="panel"><span class="eyebrow">PLANEA TU ENTREGA</span><h2>Consulta tu zona</h2><form id="shippingForm"><label>Código postal de México<input id="shippingZip" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required placeholder="Ej. 20000"></label><button class="btn full" style="margin-top:18px">Ver opciones de entrega →</button></form><div id="shippingResult" class="estimate" role="status"></div><p class="muted">La cobertura y el precio dependen de la dirección y las medidas del paquete. Cotiza la paquetería desde tu pedido antes de pagar.</p><hr style="border:0;border-top:1px solid var(--line);margin:25px 0"><h3>¿Ya hiciste un pedido?</h3><p style="margin:10px 0 20px">Ten a mano tu referencia y solicita el estado al estudio.</p><form id="trackingForm"><label>Referencia de pedido<input name="reference" maxlength="60" required placeholder="Tu referencia"></label><button class="btn outline full" style="margin-top:15px">CONSULTAR POR WHATSAPP ↗</button></form></div></div><section class="faq" id="preguntas"><span class="eyebrow">ANTES DE DAR EL SIGUIENTE PASO</span><h2>Preguntas frecuentes</h2><details><summary>¿Cuánto tarda mi pedido?</summary><p>Depende de la pieza, el acabado y el destino. El estudio confirma por separado el tiempo de elaboración y el de traslado antes de que pagues.</p></details><details><summary>¿Puedo recoger en Aguascalientes?</summary><p>Puedes solicitar recolección al enviar tu pedido. El estudio debe confirmar la ubicación, el horario y la disponibilidad.</p></details><details><summary>¿Cuánto cuesta el envío?</summary><p>La tarifa depende de tu dirección, el peso y las medidas del paquete. En tu pedido puedes comparar las opciones disponibles antes de pagar.</p></details><details><summary>¿Qué hago si mi pieza llega dañada?</summary><p>Conserva el embalaje y contacta al estudio con tu referencia y fotos del producto y el paquete. Te indicarán las opciones para tu caso; confirma las condiciones de cambios antes de pagar.</p></details></section></section>`}
function quotePage() {
  const canvas = page === 'crear-lienzo';
  const piece = catalogParams.get('pieza');
  const source = CATALOG.find(p => p.name===piece && (p.category==='lienzo')===canvas);
  const sample = source || (canvas && CATALOG.find(p => p.category==='lienzo'));
  const photo = sample ? displayPhoto(sample) : canvas ? 'artban-symbol.png' : 'angel1.png';
  const intro = canvas
    ? 'Elige el tema, las medidas y los colores de tu pintura. Podemos partir de la foto de tu mascota o de una idea propia.'
    : 'Un retrato en 3D, un regalo o una serie para tu evento. Cuéntanos qué te gustaría crear.';
  return `<section class="wrap">
    <div class="page-heading">
      <div class="breadcrumb"><a href="index.html">Inicio</a> / Personalizados</div>
      <span class="eyebrow">${canvas?'Pintura a mano':'Impresión 3D'}</span>
      <h1>Crea tu <span class="paint-title">${canvas?'lienzo':'figura'}</span></h1>
      <p>${intro}</p>
      <p class="quote-terms">Facturamos y <a href="${eventChat}" target="_blank" rel="noopener">negociamos precios para eventos grandes ↗</a>. Tu cotización ya incluye IVA. El envío se cotiza aparte según tu destino.</p>
    </div>
    <div class="canvas-actions">
      <a class="btn outline" href="${canvas?'personalizados':'crear-lienzo'}.html">Prefiero ${canvas?'una figura':'un lienzo'} ↗</a>
      <a class="text-link" href="tienda.html${canvas?'?categoria=lienzo':''}">Ver ${canvas?'lienzos':'piezas'} disponibles</a>
    </div>
    <div class="two-col quote-layout">
      <div>
        <img class="quote-picture" src="${esc(productImage(photo))}" alt="${esc(sample?.name || 'Pieza del estudio')}">
        <div class="steps">
          <div class="step"><div><h3>Cuéntanos tu idea</h3><p>Indica el tamaño, la cantidad y la fecha en que la necesitas.</p></div></div>
          <div class="step"><div><h3>Revisamos los detalles</h3><p>Acordamos contigo el diseño, el acabado, el presupuesto y el plazo.</p></div></div>
          <div class="step"><div><h3>Del boceto a tu ${canvas?'pared':'pieza'}</h3><p>Una vez aprobado el diseño, preparamos tu pedido y coordinamos la entrega.</p></div></div>
        </div>
      </div>
      <form id="customForm" class="panel">
        <h2>Solicita tu cotización</h2>
        <p class="muted">Recibe por correo o teléfono el precio y el tiempo de elaboración.</p>
        <div class="form-grid">
          <label class="wide">Tu nombre<input name="name" autocomplete="name" required maxlength="80"></label>
          <label class="wide">Correo electrónico<input name="email" type="email" autocomplete="email" required maxlength="180"></label>
          <label class="wide">Teléfono de contacto (opcional)<input name="phone" type="tel" autocomplete="tel" maxlength="20"></label>
          <label class="request-trap" aria-hidden="true">Sitio web<input name="website" tabindex="-1" autocomplete="off"></label>
          <label class="wide">¿Qué quieres crear?<input id="customPiece" name="piece" value="${esc(piece || (canvas?'Lienzo personalizado':''))}" required maxlength="150" placeholder="${canvas?'Retrato de mi mascota':'Figura de colección'}"></label>
          <label>Cantidad<input name="quantity" type="number" min="1" max="10000" value="1" required></label>
          <label>Tamaño aproximado<input name="size" maxlength="60" placeholder="${canvas?'Ej. 20 × 20 cm':'Ej. 20 cm de alto'}" required></label>
          <label class="wide">Cuéntanos los detalles<textarea name="details" maxlength="1470" required placeholder="${canvas?'Colores, estilo, orientación y fecha deseada':'Estilo, acabado y fecha deseada'}"></textarea></label>
        </div>
        <button class="btn full" disabled>Enviar solicitud →</button>
        <div id="customResult" role="status"></div>
        <p class="muted privacy">Usamos tus datos para responder a tu solicitud. <a href="compra-segura.html#privacidad" target="_blank" rel="noopener">Ver privacidad</a>.</p>
      </form>
    </div>
  </section>`;
}


function studio(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="index.html">Inicio</a> / El estudio</div><span class="eyebrow">AGUASCALIENTES, MÉXICO / ARTBAN</span><h1>El <span class="paint-title">estudio</span></h1><p>Convertimos ideas en objetos que se sienten propios. Diseño, impresión 3D y acabados para coleccionables, regalos y proyectos a medida.</p></div><div class="editorial-grid">${[["corazon1.png","01 / EXPLORAR","Objetos con carácter","Diseño que transforma una idea en una pieza de colección."],["ven1.png","02 / DAR FORMA","Detalle en cada dimensión","Modelado e impresión 3D como punto de partida para crear."],["angel1.png","03 / PERSONALIZAR","Una visión que es tuya","Proyectos a medida, del concepto a la presentación final."]].map(([img,n,title,desc])=>`<article><img src="${esc(productImage(img))}" alt="${title}" loading="lazy"><span class="eyebrow" style="margin-top:24px">${n}</span><h3>${title}</h3><p>${desc}</p></article>`).join('')}</div></section><section class="manifesto"><h2>¿Tienes una idea?</h2><div><p>¿Tienes un proyecto en mente? Hablemos de lo que quieres crear y encontremos la forma de hacerlo realidad.</p><a class="btn lime" href="personalizados.html">EMPEZAR UN PROYECTO ↗</a></div></section>${benefits()}`}
function checkout(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="tienda.html">Tienda</a> / Mi pedido</div><span class="eyebrow">ARTBAN · ODA X SEMILLA</span><h1>Tu pedido</h1><p>Revisa tus piezas y prepara tu solicitud. El estudio confirma disponibilidad, envío y pago antes de cerrar la compra.</p></div>${cart.length?`<div class="two-col"><form id="checkoutForm" class="panel"><h2>DATOS DE ENTREGA.</h2><div class="form-grid"><label class="wide">Nombre completo<input name="name" autocomplete="name" required maxlength="100"></label><label class="wide">Forma de entrega<select name="method" id="deliveryMethod"><option value="shipping">Envío a domicilio</option><option value="pickup">Solicitar recolección en Aguascalientes</option><option value="local">Entrega local en Aguascalientes, Ags. — coordinar por WhatsApp</option></select></label><div id="addressFields" class="wide form-grid" style="margin:0"><label>Código postal<input id="checkoutZip" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="postal-code" required></label><label>Estado<input name="state" autocomplete="address-level1" required maxlength="60"></label><label>Ciudad o municipio<input name="city" autocomplete="address-level2" required maxlength="80"></label><label>Colonia<input name="colony" required maxlength="100"></label><label class="wide">Calle y número<input name="street" autocomplete="street-address" required maxlength="150"></label></div><label class="wide">Notas para el estudio (opcional)<textarea name="notes" maxlength="500" placeholder="Referencias o instrucciones de entrega"></textarea></label></div><label class="check-line"><input type="checkbox" required>Entiendo que esto es una solicitud y que el precio final, la disponibilidad y la entrega se confirman antes del pago.</label><div class="notice">No se realiza ningún cobro aquí. Tus datos se usan para preparar un mensaje al WhatsApp del estudio; solo se comparten cuando tú lo envías.</div><button class="btn full" id="prepareOrder">REVISAR MI SOLICITUD ↗</button><div id="orderResult" role="status"></div></form><aside class="panel"><div class="dialog-head"><h2 style="margin:0">TU SELECCIÓN.</h2><button class="text-link" id="editCart" style="background:none;border:0;border-bottom:1px solid">Editar</button></div><div id="orderSummary"></div><div id="orderTaxes"></div><div class="summary-row"><span>Piezas con IVA</span><b id="orderSubtotal"></b></div><div class="summary-row"><span>Envío</span><span id="orderShipping">Ingresa tu C.P.</span></div><div class="summary-row total"><span>Total</span><span id="orderTotal"></span></div><p class="muted" style="font-size:14px">El precio en MXN ya incluye IVA. ${invoiceLink}</p></aside></div>`:'<div class="empty"><h3>Tu carrito todavía está vacío.</h3><p>Elige una pieza antes de preparar tu pedido.</p><a class="btn" href="tienda.html">IR A LA TIENDA ↗</a></div>'}</section>`}
function updateOrderSummary(){if(!$('#orderSummary'))return;$('#orderSummary').innerHTML=cart.map(x=>{const p=productFor(x.id);return `<div class="summary-product"><img src="${esc(productImage(displayPhoto(p)))}" alt="${esc(p.name)}"><div><b>${esc(p.name)}</b><p>${esc(p.variants[x.variant].name)} · Cantidad: ${x.quantity}</p></div><b>${money(unit(x)*x.quantity)}</b></div>`}).join('');$('#orderTaxes').innerHTML=taxSummary();$('#orderSubtotal').textContent=money(subtotal());const local=$('#deliveryMethod').value==='local';const pickup=local||$('#deliveryMethod').value==='pickup';const quote=quoteShipping($('#checkoutZip').value);$('#orderShipping').textContent=local?'Coordinar por WhatsApp':pickup?'Por confirmar':quote?money(quote.cost):'Ingresa un C.P. válido';$('#orderTotal').textContent=money(subtotal()+(pickup?0:quote?.cost||0))+(pickup||!quote?' + entrega':'');$('#prepareOrder').disabled=!cart.length;if($('#orderResult'))$('#orderResult').replaceChildren()}
function whatsappLink(text,label){return `<a class="btn lime full" style="margin-top:18px" href="https://wa.me/524492795557?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${label} ↗</a>`}

const views = {
  tienda:catalog, envios:shipping, personalizados:quotePage, calculadora:quotePage,
  'crear-lienzo':quotePage, proyectos:studio, checkout
};
if (page==='index') {
  $('.assurance').insertAdjacentHTML('beforebegin',eventPanel());
  featuredProducts();
  for(const link of document.querySelectorAll('.showcase-links a')){
    const item=productFor(link.dataset.piece);
    if(item)link.dataset.detail=item.id;
    else link.hidden=true;
  }
  if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    const appear=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        entry.target.classList.add('on-view');
        appear.unobserve(entry.target);
      }
    },{threshold:.08});
    document.querySelectorAll('.picks .section-head,.commissions,#picks article,.events,.assurance').forEach(el=>appear.observe(el));
  }
}
else if (page==='checkout' && window.ODA_CATALOG_OFFLINE) {
  $('#main').innerHTML='<section class="wrap"><h1>Tu pedido</h1><p>Vuelve a conectarte para confirmar los precios y ver tu carrito.</p><a class="btn" href="checkout.html">Reintentar</a></section>';
} else if (views[page]) $('#main').innerHTML=views[page]();
document.addEventListener('click',e=>{const close=e.target.closest('[data-close]');if(close)close.closest('dialog').close();const detail=e.target.closest('[data-detail]');if(detail&&!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();showProduct(detail.dataset.detail)}const fav=e.target.closest('[data-fav]');if(fav){if(window.ODA_CATALOG_OFFLINE){toast('Vuelve a conectarte para editar tus favoritos.');return}const id=fav.dataset.fav;favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];save('4rtb4n_favorites',favorites);document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>{b.setAttribute('aria-pressed',favorites.includes(id))});if(onlyFavorites&&$('#catalogGrid')){renderCatalog();$('#favoritesOnly').focus()}}const qty=e.target.closest('[data-qty]');const remove=e.target.closest('[data-remove]');if(qty||remove){const focusIndex=qty?.dataset.qty;const delta=qty?.dataset.delta;if(qty){const x=cart[Number(focusIndex)];x.quantity=Math.min(20,Math.max(1,x.quantity+Number(delta)))}else cart.splice(Number(remove.dataset.remove),1);persistCart();renderCart();updateOrderSummary();const next=qty?$(`[data-qty="${focusIndex}"][data-delta="${delta}"]`):null;(next&&!next.disabled?next:$('#cartDialog [data-close]')).focus()}});
if (page === 'tienda' || page === 'lienzos') {
  catalogIndex = CATALOG.map(productEntry);
  renderCatalog();
  const searchInput = $('#search');
  const options = $('.catalog-options');
  searchInput.oninput = e => {
    search = e.target.value;
    const query = normalizeSearch(search);
    if (lastQuery === query || e.isComposing) return;
    lastQuery = query;
    renderCatalog();
  };
  searchInput.oncompositionend = searchInput.oninput;
  $('#sort').onchange = e => {
    sort = e.target.value;
    options.open = false;
    options.querySelector('summary').focus();
    renderCatalog();
  };
  options.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !options.open) return;
    options.open = false;
    options.querySelector('summary').focus();
  });
  document.addEventListener('click', e => {
    if (!options.contains(e.target)) options.open = false;
  });
  document.querySelectorAll('[data-filter]').forEach(button => button.onclick = () => {
    filter = button.dataset.filter;
    syncFilters();
    renderCatalog();
  });
  $('#favoritesOnly').onclick = e => {
    onlyFavorites = !onlyFavorites;
    syncFilters();
    e.currentTarget.setAttribute('aria-pressed',String(onlyFavorites));
    renderCatalog();
  };
  $('#clearCollection').onclick = () => {
    clearCollection();
    renderCatalog();
    searchInput.focus();
  };
  $('#loadMore').onclick = () => {
    const grid = $('#catalogGrid');
    const firstNew = shown;
    const next = matches.slice(firstNew,firstNew + catalogBatch);
    grid.insertAdjacentHTML('beforeend',next.map((entry,i) => shopCard(entry,firstNew+i)).join(''));
    shown += next.length;
    updateResultCount();
    grid.children[firstNew]?.querySelector('a').focus();
  };
  const activeCategory = $('.catalog-categories [aria-pressed="true"]');
  if (activeCategory) {
    const row = activeCategory.parentElement;
    row.scrollLeft = Math.max(0,activeCategory.offsetLeft - row.offsetLeft + activeCategory.offsetWidth - row.clientWidth);
  }
  if (catalogParams.has('buscar')) searchInput.focus();
  if (catalogParams.has('producto')) {
    const id=catalogParams.get('producto');
    if (productFor(id)) showProduct(id);
    else toast('Esta pieza ya no aparece en la tienda.');
    $('#productDialog').addEventListener('close',()=>{
      const url=new URL(location.href);
      url.searchParams.delete('producto');
      history.replaceState(null,'',url);
    },{once:true});
  }
}
if($('#shippingForm')){$('#shippingForm').onsubmit=e=>{e.preventDefault();const quote=quoteShipping($('#shippingZip').value);$('#shippingResult').innerHTML=quote?.zone==='Aguascalientes'?'<b>Confirma tu entrega con el estudio</b><p>Si estás dentro de la ciudad de Aguascalientes, Ags., coordinamos zona, costo y horario por WhatsApp. Para otras localidades, solicita una cotización de paquetería.</p>'+whatsappLink('Hola, ODA X SEMILLA. Quiero consultar la entrega para mi domicilio con CP '+$('#shippingZip').value+'. Mi colonia y localidad son: ','CONSULTAR ENTREGA'):quote?`<b>Cotizamos para tu destino</b><p>El costo depende del paquete, la cobertura y la paquetería. Elige tus piezas para solicitar una tarifa con su peso y medidas.</p><a class="btn outline" href="tienda.html">ELEGIR MIS PIEZAS ↗</a>`:'Introduce un código postal mexicano de cinco dígitos válido.'};$('#shippingZip').oninput=()=>$('#shippingResult').textContent='';$('#trackingForm').onsubmit=e=>{e.preventDefault();const reference=new FormData(e.currentTarget).get('reference');let result=$('#trackingResult');if(!result){result=document.createElement('div');result.id='trackingResult';e.currentTarget.append(result)}result.innerHTML=whatsappLink(`Hola ARTBAN, quiero consultar el estado de mi pedido: ${reference}.`,'ABRIR CONSULTA');};$('#trackingForm input').oninput=()=>$('#trackingResult')?.remove()}
if($('#checkoutForm')){updateOrderSummary();$('#editCart').onclick=showCart;$('#checkoutZip').oninput=updateOrderSummary;$('#deliveryMethod').onchange=e=>{const pickup=['pickup','local'].includes(e.target.value);$('#addressFields').hidden=pickup;$('#addressFields').style.display=pickup?'none':'grid';$('#addressFields').querySelectorAll('input').forEach(i=>{i.disabled=pickup;i.required=!pickup});updateOrderSummary()};$('#checkoutForm').oninput=()=>$('#orderResult').replaceChildren();$('#checkoutForm').onsubmit=e=>{e.preventDefault();if(!cart.length)return;const f=new FormData(e.currentTarget);const local=f.get('method')==='local';const pickup=local||f.get('method')==='pickup';const quote=quoteShipping(String(f.get('zip')||''));if(!pickup&&!quote){$('#orderResult').innerHTML='<p class="error">Revisa el código postal.</p>';return}const text=`Hola ARTBAN, soy ${f.get('name')}. Quiero confirmar disponibilidad y cotizar este pedido:\n\n${cart.map(x=>{const p=productFor(x.id);return `${x.quantity} × ${p.name} / ${p.variants[x.variant].name}: ${money(unit(x)*x.quantity)} MXN`}).join('\n')}\n\nTotal de piezas (ya incluye IVA): ${money(subtotal())} MXN\n${local?'Solicito entrega local dentro de la ciudad de Aguascalientes, Ags. Quiero coordinar zona, costo y horario por WhatsApp.':pickup?'Solicito recolección en Aguascalientes, por confirmar.':`Entrega: ${f.get('street')}, ${f.get('colony')}, ${f.get('city')}, ${f.get('state')}, CP ${f.get('zip')}\nEnvío orientativo: ${money(quote.cost)} MXN\nTotal estimado: ${money(subtotal()+quote.cost)} MXN`}\nNotas: ${f.get('notes')||'Sin notas'}\nSolicito precio final, fecha y forma de pago antes de confirmar.`;$('#orderResult').innerHTML=`<div class="notice"><b>Revisa tu solicitud</b><p style="white-space:pre-line;margin-top:15px">${esc(text)}</p></div>${whatsappLink(text,'ENVIAR SOLICITUD POR WHATSAPP')}<p class="muted" style="margin-top:12px">No se ha creado ni pagado un pedido. El carrito se conserva hasta que tú lo modifiques.</p>`;$('#orderResult').scrollIntoView({behavior:'smooth',block:'nearest'})}}
window.addEventListener('storage',e=>{if(e.key==='4rtb4n_cart_v2'){toast('El carrito cambió en otra pestaña. Recarga para ver la última selección.')}});
