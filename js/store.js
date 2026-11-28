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
const subtotal=()=>cart.reduce((s,x)=>s+unit(x)*x.quantity,0);
const count=()=>cart.reduce((s,x)=>s+x.quantity,0);
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3000)}
function persistCart(){save('4rtb4n_cart_v2',cart);$('#cartCount').textContent=count();$('#cartButton').setAttribute('aria-label',`Abrir carrito, ${count()} artículos`)}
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
const page=(location.pathname.split('/').pop()||'index.html').replace('.html','');
const navigation=[['index','Inicio'],['tienda','Tienda'],['personalizados','Personalizados'],['proyectos','El estudio'],['envios','Envíos']];
$('#header').innerHTML=`<div class="nav"><a class="wordmark" href="index.html" aria-label="Artban · Semilla + ODA, inicio">Artban<small>Semilla + ODA</small></a><nav class="nav-links" id="navLinks" aria-label="Navegación principal">${navigation.map(([id,name])=>`<a href="${id}.html" ${page===id?'aria-current="page"':''}><span>${name}</span></a>`).join('')}</nav><div class="nav-actions"><a class="icon-button" href="tienda.html?buscar=1" aria-label="Buscar productos">${icon('search')}</a><button class="icon-button" id="cartButton" aria-label="Abrir carrito">${icon('bag')}<span class="cart-count" id="cartCount">${count()}</span></button><button class="icon-button menu-toggle" id="menuButton" aria-label="Abrir menú" aria-expanded="false" aria-controls="navLinks">${icon('menu')}</button></div></div>`;
const menuButton=$('#menuButton'),navLinks=$('#navLinks');
function setMenu(open){navLinks.classList.toggle('open',open);menuButton.setAttribute('aria-expanded',String(open));menuButton.setAttribute('aria-label',open?'Cerrar menú':'Abrir menú');}
menuButton.onclick=()=>setMenu(!navLinks.classList.contains('open'));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&navLinks.classList.contains('open')){setMenu(false);menuButton.focus();}});
document.addEventListener('click',event=>{if(!event.target.closest('#header'))setMenu(false);});
navLinks.addEventListener('click',event=>{if(event.target.closest('a'))setMenu(false);});
matchMedia('(max-width:900px)').addEventListener('change',()=>setMenu(false));
$('#cartButton').onclick=showCart;
$('#footer').innerHTML=`<div class="footer-top"><div><a class="wordmark" href="index.html">ARTBAN</a><p>Ideas que salen de la pantalla.<br>Arte que ocupa su propio espacio.<br>Aguascalientes, México.</p></div><div><h3>EXPLORA</h3><a href="tienda.html">Todos los productos</a><a href="personalizados.html">Crea tu pieza</a><a href="proyectos.html">Conoce el estudio</a></div><div><h3>ESTAMOS CERCA</h3><a href="envios.html">Envíos y entregas</a><a href="envios.html#preguntas">Preguntas frecuentes</a><a href="https://wa.me/524492795557" target="_blank" rel="noopener">Hablemos por WhatsApp ↗</a></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} ARTBAN Studio. Arte fuera del molde.</span><span>Precios en MXN · Hecho en México</span></div>`;
function card(p){return `<article class="product reveal"><div class="product-image"><span class="tag">${p.type==='custom'?'A TU MEDIDA':p.featured?'SELECCIÓN DEL ESTUDIO':p.category==='lienzo'?'ARTE EN LIENZO':'COLECCIÓN 3D'}</span><button class="favorite" data-fav="${p.id}" aria-label="Guardar ${esc(p.name)} en favoritos" aria-pressed="${favorites.includes(p.id)}">${favorites.includes(p.id)?'♥':'♡'}</button><button data-detail="${p.id}" aria-label="Ver ${esc(p.name)}"><img src="${esc(productImage(p.image))}" alt="${esc(p.name)}" loading="lazy" width="400" height="440"></button></div><div class="product-meta"><p class="category">${categoryName(p.category)}</p><h3><a href="tienda.html?producto=${p.id}" data-detail="${p.id}">${esc(p.name)}</a></h3><div class="price-line"><span>${p.originalPrice>p.price?`<del>${money(p.originalPrice)}</del> `:''}${p.type==='fixed'?`Desde <b>${money(startingPrice(p))}</b> <small>MXN</small>`:'Hecho para ti'}</span><button class="add" data-detail="${p.id}" aria-label="${p.price?'Elegir acabado de':'Cotizar'} ${esc(p.name)}">↗</button></div></div></article>`}
const benefits=()=>`<section class="benefits" aria-label="Servicios del estudio"><div>${icon('spark')}<div><b>Diseño con identidad</b><p>Figuras y piezas con tu propia visión.</p></div></div><div>${icon('box')}<div><b>Del estudio a tu espacio</b><p>Acabados y presentación por confirmar al pedir.</p></div></div><div>${icon('truck')}<div><b>Planea tu entrega</b><p>Estima el envío antes de solicitar tu pedido.</p></div></div></section>`;
function homeSelection(){const ranked=[...CATALOG].sort((a,b)=>Number(b.featured)-Number(a.featured));const selected=[ranked.find(p=>p.category!=='lienzo'),ranked.find(p=>p.category==='lienzo')].filter(Boolean);return [...selected,...ranked.filter(p=>!selected.some(x=>x.id===p.id))].slice(0,4);}
function home(){return `<section class="hero"><img class="hero-visual" src="assets/optimized/ven1.webp" alt="Esculturas de Venom impresas en 3D, colección de ARTBAN" fetchpriority="high"><div class="hero-content"><span class="eyebrow">DISEÑO INDEPENDIENTE / CULTURA 3D</span><h1>ARTE FUERA<br>DEL <em>MOLDE.</em></h1><p>No es solo una figura. Es una forma de ver el mundo. Figuras de diseño, coleccionables y piezas con actitud.</p><a class="btn lime" href="tienda.html">EXPLORAR LA TIENDA <span>↗</span></a></div><div class="hero-sticker">DISEÑO 3D<br>HECHO EN<br>MÉXICO ↗</div><div class="hero-bottom"><span>01 / LA COLECCIÓN DEL ESTUDIO</span><span>DISEÑO. CARÁCTER. CULTURA.</span><span>DESLIZA PARA DESCUBRIR ↓</span></div></section><div class="ticker" aria-hidden="true"><div>${Array(4).fill('<span>NO SIGAS EL MOLDE</span> ✳ <span>CREA TU PROPIO ESPACIO</span> ✳ <span>ARTBAN STUDIO</span> ✳ ').join('')}</div></div><section class="wrap"><div class="section-head"><div><span class="eyebrow">CURADO POR EL ESTUDIO</span><h2>PIEZAS CON<br>PERSONALIDAD.</h2></div><a class="text-link" href="tienda.html">Ver colección completa <span>↗</span></a></div><div class="grid">${homeSelection().map(card).join('')}</div></section><section class="wrap" style="padding-top:10px"><div class="section-head"><div><span class="eyebrow">ENCUENTRA TU UNIVERSO</span><h2>ELIGE TU LADO.</h2></div></div><div class="collection-grid rollo-grid"><a class="collection" href="tienda.html?categoria=art-toy"><img src="assets/optimized/elefante1.webp" alt="Elefante de diseño 3D" loading="lazy"><div><span class="eyebrow">01 / OBJETOS CON ACTITUD</span><h3>FIGURAS DE DISEÑO Y<br>COLECCIONABLES</h3><span class="text-link">Descubrir piezas ↗</span></div></a><a class="collection" href="personalizados.html"><img src="assets/optimized/angel1.webp" alt="Escultura de ángel personalizada" loading="lazy"><div><span class="eyebrow">02 / TU IDEA, EN OTRA DIMENSIÓN</span><h3>NADA COMO<br>LO TUYO.</h3><span class="text-link">Crear algo único ↗</span></div></a><article class="collection rollo-canvas" id="lienzos"><div class="rollo-frame" aria-hidden="true"><span>FUERA<br>DEL<br>MOLDE.</span></div><div class="rollo-copy"><span class="eyebrow">03 / TU PARED, TU ESTILO</span><h3>ARTE EN<br>LIENZO.</h3><p>Una obra que va contigo. Elige una del estudio o crea la tuya desde cero.</p><div class="rollo-actions"><a class="btn lime" href="crear-lienzo.html">CREAR MI LIENZO ↗</a><a class="text-link" href="tienda.html?categoria=lienzo">VER LIENZOS DISPONIBLES ↗</a></div></div></article></div></section><section class="manifesto"><div><span class="eyebrow">EL MANIFIESTO ARTBAN</span><h2>DE LA IDEA.<br><span>A LO REAL.</span></h2></div><div><p>Somos un estudio de diseño y manufactura de coleccionables en Aguascalientes. Mezclamos diseño digital, impresión 3D y trabajo artesanal para dar forma a piezas que dicen algo de ti.</p><a class="btn lime" href="proyectos.html">CONOCE EL ESTUDIO ↗</a></div></section>${benefits()}`}
const categories = [['todos','Todo'],['art-toy','Figuras de diseño'],['figura','Figuras'],['custom','Personalizados'],['lienzo','Lienzos']];
const catalogParams = new URLSearchParams(location.search);
let filter='todos', search='', sort='featured', onlyFavorites=false;
let collection = catalogParams.get('coleccion');
const normalizeSearch = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const catalogBatch = 12;
const byName = new Intl.Collator('es');
let catalogIndex, matches=[], shown=0, lastQuery='';

function catalog() {
  const requested = catalogParams.get('categoria');
  filter = page === 'lienzos' ? 'lienzo' : categories.some(([id]) => id === requested) ? requested : 'todos';
  const collectionName = window.ODA_CONTENT?.collections?.find(item => item.id === collection)?.name;
  const heading = collectionName || 'Tienda';
  return `<section class="wrap shop">
    <div class="page-heading shop-intro">
      <h1>${esc(heading)}</h1>
      <p>Figuras 3D, lienzos y piezas a medida, hechas en Aguascalientes.</p>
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
      <button id="favoritesOnly" type="button" aria-label="Mostrar solo favoritos" aria-pressed="false"><span aria-hidden="true">♡</span><span class="favorite-caption">Favoritos</span></button>
    </div>
    ${page === 'lienzos' ? '' : `<div class="chips catalog-categories" role="group" aria-label="Filtrar por categoría">${categories.map(([value,text]) => `<button type="button" class="chip ${filter===value?'active':''}" data-filter="${value}" aria-pressed="${filter===value}">${text}</button>`).join('')}</div>`}
    <div class="shop-results">
      <p id="resultCount" class="result-count" role="status"></p>
      <button type="button" id="clearCollection" ${collection?'':'hidden'}>Quitar filtro de colección <span aria-hidden="true">×</span></button>
    </div>
    <div class="grid" id="catalogGrid"></div>
    <div class="shop-more" id="shopMore" hidden>
      <button class="btn outline" type="button" id="loadMore">Ver más piezas</button>
    </div>
  </section>${benefits()}`;
}

function shopCard({ product:p, price, hasPriceRange }, index) {
  const name = esc(p.name);
  const id = esc(p.id);
  const liked = favorites.includes(p.id);
  const visibleFirst = index < 4;
  const priceLabel = price === null ? 'Por cotización' : `${hasPriceRange?'Desde ':''}<strong>${money(price)}</strong> <small>MXN</small>`;
  return `<article class="product shop-product">
    <a class="shop-product-link" href="tienda.html?producto=${encodeURIComponent(p.id)}" data-detail="${id}" aria-labelledby="shop-title-${id}">
      <div class="product-image">
        <img src="${esc(productImage(p.image))}" alt="" ${visibleFirst?'':'loading="lazy"'} ${index===0?'fetchpriority="high"':''} decoding="async" width="400" height="400">
        ${p.originalPrice > p.price ? '<span class="shop-offer">Oferta</span>' : ''}
      </div>
      <div class="product-meta">
        <p class="category">${categoryName(p.category) || 'Piezas'}</p>
        <h3 id="shop-title-${id}">${name}</h3>
        <p class="shop-price">${priceLabel}</p>
      </div>
    </a>
    <button class="favorite" type="button" data-fav="${id}" aria-label="Favorito: ${name}" aria-pressed="${liked}">${liked?'♥':'♡'}</button>
  </article>`;
}

function updateResultCount() {
  const total = matches.length;
  $('#resultCount').textContent = `${total === 1 ? '1 pieza' : total + ' piezas'}${shown < total ? ` · ${shown} visibles` : ''}`;
  $('#shopMore').hidden = shown >= total;
}

function renderCatalog() {
  const grid = $('#catalogGrid');
  const terms = normalizeSearch(search).split(/\s+/).filter(Boolean);
  const liked = new Set(favorites);
  matches = catalogIndex.filter(({ product:p, searchable }) =>
    (page !== 'lienzos' || p.type === 'fixed') &&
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
      ${filter === 'lienzo' ? '<a class="btn" href="crear-lienzo.html">Crear mi lienzo</a>' : ''}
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
function syncFilters(){const url=new URL(location.href);if(filter==='todos')url.searchParams.delete('categoria');else url.searchParams.set('categoria',filter);history.replaceState(null,'',url);document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',b.dataset.filter===filter)})}
function showProduct(id) {
  const p = productFor(id);
  if (!p) return;
  const dialog = $('#productDialog');
  const photos = [p.image, ...(p.images || [])];
  const name = esc(p.name);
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
      <h2>${name}</h2><p>${esc(p.description)}</p>
      ${p.type === 'fixed' ? `
        <label for="variant">Elige el acabado<select id="variant">${p.variants.map((variant,index) => `<option value="${index}">${esc(variant.name)} · ${money(variantPrice(p,index))}</option>`).join('')}</select></label>
        <p class="detail-price" id="detailPrice">${money(variantPrice(p))} <small>MXN</small></p>
        <button class="btn full" id="detailAdd">Agregar al carrito</button>
        <p class="muted">Consulta el costo de envío al revisar tu pedido.</p>` : `
        <a class="btn full" href="${p.category==='lienzo'?'crear-lienzo':'personalizados'}.html?pieza=${encodeURIComponent(p.name)}">Pedir cotización</a>`}
    </div>
  </div>`;
  if (p.type === 'fixed') {
    $('#variant').onchange = e => $('#detailPrice').innerHTML = `${money(variantPrice(p,Number(e.target.value)))} <small>MXN</small>`;
    $('#detailAdd').onclick = () => {
      addItem(id,Number($('#variant').value));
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
}
function showCart(){renderCart();openDialog($('#cartDialog'))}
function renderCart(){const d=$('#cartDialog');d.innerHTML=`<div class="dialog-head"><h2 id="cartTitle">TU CARRITO <small>(${count()})</small></h2><button class="close" data-close aria-label="Cerrar carrito">×</button></div>${cart.length?`<p class="muted" style="font-size:12px">Tus piezas, a un paso de tu espacio.</p>${cart.map((x,i)=>{const p=productFor(x.id);return `<article class="cart-item"><img src="${esc(productImage(p.image))}" alt="${esc(p.name)}"><div><h3>${esc(p.name)}</h3><p>${esc(p.variants[x.variant].name)}</p><b>${money(unit(x)*x.quantity)} MXN</b><div class="qty"><button data-qty="${i}" data-delta="-1" ${x.quantity===1?'disabled':''} aria-label="Reducir cantidad de ${esc(p.name)}">−</button><span aria-label="Cantidad">${x.quantity}</span><button data-qty="${i}" data-delta="1" ${x.quantity===20?'disabled':''} aria-label="Aumentar cantidad de ${esc(p.name)}">+</button><button class="remove" data-remove="${i}">Eliminar</button></div></div></article>`}).join('')}<div class="cart-footer"><div class="summary-row"><span>Subtotal</span><b>${money(subtotal())} MXN</b></div><p class="muted" style="font-size:12px;margin-bottom:22px">Calcula un estimado de envío al continuar. La disponibilidad se confirma con el estudio.</p><a href="checkout.html" class="btn full">CONTINUAR CON MI PEDIDO ↗</a><button class="btn outline full" data-close style="margin-top:10px">SEGUIR EXPLORANDO</button></div>`:'<div class="empty"><h3>Aquí empieza tu colección.</h3><p>Encuentra una pieza que vaya contigo y agrégala a tu carrito.</p><a class="btn" href="tienda.html">EXPLORAR LA TIENDA ↗</a></div>'}`}
function quoteShipping(zip){if(!/^\d{5}$/.test(zip)||Number(zip)<1000)return null;const n=Number(zip);const rates=window.STORE_SHIPPING_RATES||{local:50,centro:150,nacional:220};return n>=20000&&n<=20999?{zone:'Aguascalientes',cost:rates.local}:n>=10000&&n<=50000?{zone:'Zona centro',cost:rates.centro}:{zone:'Nacional',cost:rates.nacional}}
function shipping(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="index.html">Inicio</a> / Envíos</div><span class="eyebrow">DEL ESTUDIO A TU PUERTA</span><h1>EL VIAJE DE<br>TU PIEZA.</h1><p>Conoce el proceso y planea tu entrega antes de hacer tu pedido.</p></div><div class="two-col"><div class="steps"><div class="step"><div><h3>Elige y solicita</h3><p>Arma tu carrito con las piezas y acabados que te gustan. Envía tu solicitud al estudio para confirmar disponibilidad.</p></div></div><div class="step"><div><h3>Confirmamos los detalles</h3><p>Te confirmamos elaboración, costo final, forma de pago y opciones de entrega según tu dirección.</p></div></div><div class="step"><div><h3>Producimos y preparamos</h3><p>Tu pieza pasa por el proceso de fabricación y revisión antes de empacarse para salir del estudio.</p></div></div><div class="step"><div><h3>Recibe el seguimiento</h3><p>Cuando el estudio despache tu pedido, te compartirá la paquetería y la guía para consultar el recorrido directamente con el transportista.</p></div></div></div><div class="panel"><span class="eyebrow">PLANEA TU ENTREGA</span><h2>ESTIMA TU ENVÍO.</h2><form id="shippingForm"><label>Código postal de México<input id="shippingZip" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required placeholder="Ej. 20000"></label><button class="btn full" style="margin-top:18px">CALCULAR ESTIMADO ↗</button></form><div id="shippingResult" class="estimate" role="status"></div><p class="muted">Tarifas orientativas del estudio. No verifican cobertura ni incluyen posibles cargos por peso, dimensiones o zona extendida. El costo y plazo definitivos se confirman antes del pago.</p><hr style="border:0;border-top:1px solid var(--line);margin:25px 0"><h3>¿Ya hiciste un pedido?</h3><p style="margin:10px 0 20px">Ten a mano tu referencia y solicita el estado al estudio.</p><form id="trackingForm"><label>Referencia de pedido<input name="reference" maxlength="60" required placeholder="Tu referencia"></label><button class="btn outline full" style="margin-top:15px">CONSULTAR POR WHATSAPP ↗</button></form></div></div><section class="faq" id="preguntas"><span class="eyebrow">ANTES DE DAR EL SIGUIENTE PASO</span><h2>TODO CLARO.</h2><details><summary>¿Cuánto tarda mi pedido?</summary><p>Depende de la pieza, el acabado y el destino. El estudio confirma por separado el tiempo de elaboración y el de traslado antes de que pagues.</p></details><details><summary>¿Puedo recoger en Aguascalientes?</summary><p>Puedes solicitar recolección al enviar tu pedido. El estudio debe confirmar la ubicación, el horario y la disponibilidad.</p></details><details><summary>¿El precio del envío es definitivo?</summary><p>No. La calculadora muestra una referencia por zona. La cobertura, el embalaje, el peso y las dimensiones se verifican para la cotización final.</p></details><details><summary>¿Qué hago si mi pieza llega dañada?</summary><p>Conserva el embalaje y contacta al estudio con tu referencia y fotos del producto y el paquete. Te indicarán las opciones para tu caso; confirma las condiciones de cambios antes de pagar.</p></details></section></section>`}
function custom(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="index.html">Inicio</a> / Personalizados</div><span class="eyebrow">TU IDEA. NUESTRO OFICIO.</span><h1>SI LO IMAGINAS,<br>DÉMOSLE FORMA.</h1><p>Una figura, un regalo o una colección completa. Cada proyecto empieza con tu idea.</p></div><div class="canvas-actions"><a class="btn outline" href="tienda.html">VER PIEZAS DISPONIBLES ↗</a></div><div class="two-col"><div><img class="quote-picture" src="assets/optimized/angel1.webp" alt="Ángel fabricado en el estudio"><div class="steps"><div class="step"><div><h3>Tu idea primero</h3><p>Comparte el concepto, cantidad y tamaño aproximado.</p></div></div><div class="step"><div><h3>Definimos la pieza</h3><p>Acordamos diseño, acabado, presupuesto y tiempos contigo.</p></div></div><div class="step"><div><h3>Del boceto al objeto</h3><p>Fabricación y entrega una vez aprobados los detalles.</p></div></div></div></div><form id="customForm" class="panel"><h2>HABLEMOS DE TU IDEA.</h2><p class="muted">Completa los detalles para enviar tu idea al estudio.</p><div class="form-grid"><label class="wide">Tu nombre<input name="name" autocomplete="given-name" required maxlength="80"></label><label class="wide">¿Qué quieres crear?<input id="customPiece" name="piece" required maxlength="150" placeholder="Una figura, un regalo, una figura de diseño…"></label><label>Cantidad<input name="quantity" type="number" min="1" max="10000" value="1" required></label><label>Tamaño aproximado<input name="size" maxlength="60" placeholder="Ej. 20 cm de alto" required></label><label class="wide">Cuéntanos los detalles<textarea name="details" maxlength="1500" required placeholder="Estilo, acabado, fecha deseada…"></textarea></label></div><button class="btn full">PREPARAR CONSULTA ↗</button><div id="customResult" role="status"></div><p class="muted" style="margin-top:15px;font-size:11px">Tu solicitud se recibe en el panel privado del estudio.</p></form></div></section>`}
function canvasCatalog() {
  return catalog().replace('<h1>Tienda</h1>','<h1>Lienzos</h1>')
    .replace('Figuras 3D, lienzos y piezas a medida, hechas en Aguascalientes.','Elige una obra del estudio o crea un lienzo a tu medida.')
    .replace('<div class="catalog-controls', '<div class="canvas-actions"><a class="btn lime" href="crear-lienzo.html">Crear mi lienzo</a></div><div class="catalog-controls');
}
function customCanvas(){return custom().replace('<div class="canvas-actions"><a class="btn outline" href="tienda.html">VER PIEZAS DISPONIBLES ↗</a></div>','<div class="canvas-actions"><a class="btn outline" href="tienda.html?categoria=lienzo">VER LIENZOS DISPONIBLES ↗</a></div>').replace('Inicio</a> / Personalizados','Inicio</a> / <a href="tienda.html?categoria=lienzo">Lienzos</a> / Crear mi lienzo').replace('TU IDEA. NUESTRO OFICIO.','TU VISIÓN / EN LIENZO').replace('SI LO IMAGINAS,<br>DÉMOSLE FORMA.','TU IDEA.<br>TU LIENZO.').replace('Una figura, un regalo o una colección completa. Cada proyecto empieza con tu idea.','Elige el tema, las medidas y los colores. Te cotizamos un lienzo pensado para tu espacio.').replace('<img class="quote-picture" src="assets/optimized/angel1.webp" alt="Ángel fabricado en el estudio">','<div class="canvas-preview canvas-custom quote-canvas" aria-hidden="true"><div class="canvas-art"><span>TU<br>VISIÓN.</span><small>ARTBAN / HECHO PARA TI</small></div></div>').replace('Definimos la pieza','Definimos tu lienzo').replace('Del boceto al objeto','Del boceto a tu pared').replace('Una figura, un regalo, una figura de diseño…','Retrato, abstracto, arte urbano…').replace('Ej. 20 cm de alto','Ej. 60 × 80 cm').replace('Estilo, acabado, fecha deseada…','Colores, técnica, orientación, marco y fecha deseada…');}
function studio(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="index.html">Inicio</a> / El estudio</div><span class="eyebrow">AGUASCALIENTES, MÉXICO / ARTBAN</span><h1>DISEÑO DIGITAL.<br>ALMA ARTESANAL.</h1><p>Convertimos ideas en objetos que se sienten propios. Diseño, impresión 3D y acabados para coleccionables, regalos y proyectos a medida.</p></div><div class="editorial-grid">${[["corazon1.png","01 / EXPLORAR","Objetos con carácter","Diseño que transforma una idea en una pieza de colección."],["ven1.png","02 / DAR FORMA","Detalle en cada dimensión","Modelado e impresión 3D como punto de partida para crear."],["angel1.png","03 / PERSONALIZAR","Una visión que es tuya","Proyectos a medida, del concepto a la presentación final."]].map(([img,n,title,desc])=>`<article><img src="${esc(productImage(img))}" alt="${title}" loading="lazy"><span class="eyebrow" style="margin-top:24px">${n}</span><h3>${title}</h3><p>${desc}</p></article>`).join('')}</div></section><section class="manifesto"><h2>MENOS COMÚN.<br><span>MÁS TUYO.</span></h2><div><p>¿Tienes un proyecto en mente? Hablemos de lo que quieres crear y encontremos la forma de hacerlo realidad.</p><a class="btn lime" href="personalizados.html">EMPEZAR UN PROYECTO ↗</a></div></section>${benefits()}`}
function checkout(){return `<section class="wrap"><div class="page-heading"><div class="breadcrumb"><a href="tienda.html">Tienda</a> / Mi pedido</div><span class="eyebrow">01 SELECCIÓN / 02 ENTREGA / 03 CONFIRMACIÓN CON EL ESTUDIO</span><h1>CASI EN<br>TU ESPACIO.</h1><p>Revisa tus piezas y prepara tu solicitud. El estudio confirma disponibilidad, envío y pago antes de cerrar la compra.</p></div>${cart.length?`<div class="two-col"><form id="checkoutForm" class="panel"><h2>DATOS DE ENTREGA.</h2><div class="form-grid"><label class="wide">Nombre completo<input name="name" autocomplete="name" required maxlength="100"></label><label class="wide">Forma de entrega<select name="method" id="deliveryMethod"><option value="shipping">Envío a domicilio</option><option value="pickup">Solicitar recolección en Aguascalientes</option><option value="local">Entrega local en Aguascalientes, Ags. — coordinar por WhatsApp</option></select></label><div id="addressFields" class="wide form-grid" style="margin:0"><label>Código postal<input id="checkoutZip" name="zip" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="postal-code" required></label><label>Estado<input name="state" autocomplete="address-level1" required maxlength="60"></label><label>Ciudad o municipio<input name="city" autocomplete="address-level2" required maxlength="80"></label><label>Colonia<input name="colony" required maxlength="100"></label><label class="wide">Calle y número<input name="street" autocomplete="street-address" required maxlength="150"></label></div><label class="wide">Notas para el estudio (opcional)<textarea name="notes" maxlength="500" placeholder="Referencias o instrucciones de entrega"></textarea></label></div><label class="check-line"><input type="checkbox" required>Entiendo que esto es una solicitud y que el precio final, la disponibilidad y la entrega se confirman antes del pago.</label><div class="notice">No se realiza ningún cobro aquí. Tus datos se usan para preparar un mensaje al WhatsApp del estudio; solo se comparten cuando tú lo envías.</div><button class="btn full" id="prepareOrder">REVISAR MI SOLICITUD ↗</button><div id="orderResult" role="status"></div></form><aside class="panel"><div class="dialog-head"><h2 style="margin:0">TU SELECCIÓN.</h2><button class="text-link" id="editCart" style="background:none;border:0;border-bottom:1px solid">Editar</button></div><div id="orderSummary"></div><div class="summary-row"><span>Subtotal</span><b id="orderSubtotal"></b></div><div class="summary-row"><span>Envío estimado</span><span id="orderShipping">Ingresa tu C.P.</span></div><div class="summary-row total"><span>Estimado</span><span id="orderTotal"></span></div><p class="muted" style="font-size:11px">MXN · El total no es una cotización definitiva. Recolección sujeta a confirmación.</p></aside></div>`:'<div class="empty"><h3>Tu carrito todavía está vacío.</h3><p>Elige una pieza antes de preparar tu pedido.</p><a class="btn" href="tienda.html">IR A LA TIENDA ↗</a></div>'}</section>`}
function updateOrderSummary(){if(!$('#orderSummary'))return;$('#orderSummary').innerHTML=cart.map(x=>{const p=productFor(x.id);return `<div class="summary-product"><img src="${esc(productImage(p.image))}" alt="${esc(p.name)}"><div><b>${esc(p.name)}</b><p>${esc(p.variants[x.variant].name)} · Cantidad: ${x.quantity}</p></div><b>${money(unit(x)*x.quantity)}</b></div>`}).join('');$('#orderSubtotal').textContent=money(subtotal());const local=$('#deliveryMethod').value==='local';const pickup=local||$('#deliveryMethod').value==='pickup';const quote=quoteShipping($('#checkoutZip').value);$('#orderShipping').textContent=local?'Coordinar por WhatsApp':pickup?'Por confirmar':quote?money(quote.cost):'Ingresa un C.P. válido';$('#orderTotal').textContent=money(subtotal()+(pickup?0:quote?.cost||0))+(pickup||!quote?' + entrega':'');$('#prepareOrder').disabled=!cart.length;if($('#orderResult'))$('#orderResult').replaceChildren()}
function whatsappLink(text,label){return `<a class="btn lime full" style="margin-top:18px" href="https://wa.me/524492795557?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${label} ↗</a>`}
$('#main').innerHTML=page==='lienzos'?canvasCatalog():page==='crear-lienzo'?customCanvas():page==='tienda'?catalog():page==='envios'?shipping():page==='personalizados'||page==='calculadora'?custom():page==='proyectos'?studio():page==='checkout'?checkout():home();
document.title='ARTBAN';
document.addEventListener('click',e=>{const close=e.target.closest('[data-close]');if(close)close.closest('dialog').close();const detail=e.target.closest('[data-detail]');if(detail&&!e.defaultPrevented&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();showProduct(detail.dataset.detail)}const fav=e.target.closest('[data-fav]');if(fav){const id=fav.dataset.fav;favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];save('4rtb4n_favorites',favorites);document.querySelectorAll(`[data-fav="${id}"]`).forEach(b=>{b.textContent=favorites.includes(id)?'♥':'♡';b.setAttribute('aria-pressed',favorites.includes(id))});if(onlyFavorites&&$('#catalogGrid')){renderCatalog();$('#favoritesOnly').focus()}}const qty=e.target.closest('[data-qty]');const remove=e.target.closest('[data-remove]');if(qty||remove){const focusIndex=qty?.dataset.qty;const delta=qty?.dataset.delta;if(qty){const x=cart[Number(focusIndex)];x.quantity=Math.min(20,Math.max(1,x.quantity+Number(delta)))}else cart.splice(Number(remove.dataset.remove),1);persistCart();renderCart();updateOrderSummary();const next=qty?$(`[data-qty="${focusIndex}"][data-delta="${delta}"]`):null;(next&&!next.disabled?next:$('#cartDialog [data-close]')).focus()}});
if (page === 'tienda' || page === 'lienzos') {
  catalogIndex = CATALOG.map(product => {
    const price = startingPrice(product);
    return {
      product,
      price,
      hasPriceRange: price !== null && product.variants.some((_,index) => variantPrice(product,index) !== price),
      searchable: normalizeSearch([product.name,product.description,...product.tags].join(' '))
    };
  });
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
  if (catalogParams.has('producto')) showProduct(catalogParams.get('producto'));
}
if($('#shippingForm')){$('#shippingForm').onsubmit=e=>{e.preventDefault();const quote=quoteShipping($('#shippingZip').value);$('#shippingResult').innerHTML=quote?.zone==='Aguascalientes'?'<b>Confirma tu entrega con el estudio</b><p>Si estás dentro de la ciudad de Aguascalientes, Ags., coordinamos zona, costo y horario por WhatsApp. Para otras localidades, solicita una cotización de paquetería.</p>'+whatsappLink('Hola ODA Studio, quiero consultar la entrega para mi domicilio con CP '+$('#shippingZip').value+'. Mi colonia y localidad son: ','CONSULTAR ENTREGA'):quote?`<b>Cotizamos para tu destino</b><p>El costo depende del paquete, la cobertura y la paquetería. Elige tus piezas para solicitar una tarifa con su peso y medidas.</p><a class="btn outline" href="tienda.html">ELEGIR MIS PIEZAS ↗</a>`:'Introduce un código postal mexicano de cinco dígitos válido.'};$('#shippingZip').oninput=()=>$('#shippingResult').textContent='';$('#trackingForm').onsubmit=e=>{e.preventDefault();const reference=new FormData(e.currentTarget).get('reference');let result=$('#trackingResult');if(!result){result=document.createElement('div');result.id='trackingResult';e.currentTarget.append(result)}result.innerHTML=whatsappLink(`Hola ARTBAN, quiero consultar el estado de mi pedido: ${reference}.`,'ABRIR CONSULTA');};$('#trackingForm input').oninput=()=>$('#trackingResult')?.remove()}
if($('#customForm')){$('#customPiece').value=new URLSearchParams(location.search).get('pieza')||(page==='crear-lienzo'?'Lienzo personalizado':'');$('#customForm').onsubmit=e=>{e.preventDefault();$('#customResult').textContent='El formulario no ha terminado de conectarse. Recarga la página para enviar tu solicitud al panel del estudio.'};$('#customForm').oninput=()=>$('#customResult').replaceChildren()}
if($('#checkoutForm')){updateOrderSummary();$('#editCart').onclick=showCart;$('#checkoutZip').oninput=updateOrderSummary;$('#deliveryMethod').onchange=e=>{const pickup=['pickup','local'].includes(e.target.value);$('#addressFields').hidden=pickup;$('#addressFields').style.display=pickup?'none':'grid';$('#addressFields').querySelectorAll('input').forEach(i=>{i.disabled=pickup;i.required=!pickup});updateOrderSummary()};$('#checkoutForm').oninput=()=>$('#orderResult').replaceChildren();$('#checkoutForm').onsubmit=e=>{e.preventDefault();if(!cart.length)return;const f=new FormData(e.currentTarget);const local=f.get('method')==='local';const pickup=local||f.get('method')==='pickup';const quote=quoteShipping(String(f.get('zip')||''));if(!pickup&&!quote){$('#orderResult').innerHTML='<p class="error">Revisa el código postal.</p>';return}const text=`Hola ARTBAN, soy ${f.get('name')}. Quiero confirmar disponibilidad y cotizar este pedido:\n\n${cart.map(x=>{const p=productFor(x.id);return `${x.quantity} × ${p.name} / ${p.variants[x.variant].name}: ${money(unit(x)*x.quantity)} MXN`}).join('\n')}\n\nSubtotal: ${money(subtotal())} MXN\n${local?'Solicito entrega local dentro de la ciudad de Aguascalientes, Ags. Quiero coordinar zona, costo y horario por WhatsApp.':pickup?'Solicito recolección en Aguascalientes, por confirmar.':`Entrega: ${f.get('street')}, ${f.get('colony')}, ${f.get('city')}, ${f.get('state')}, CP ${f.get('zip')}\nEnvío orientativo: ${money(quote.cost)} MXN\nTotal estimado: ${money(subtotal()+quote.cost)} MXN`}\nNotas: ${f.get('notes')||'Sin notas'}\nSolicito precio final, fecha y forma de pago antes de confirmar.`;$('#orderResult').innerHTML=`<div class="notice"><b>Revisa tu solicitud</b><p style="white-space:pre-line;margin-top:15px">${esc(text)}</p></div>${whatsappLink(text,'ENVIAR SOLICITUD POR WHATSAPP')}<p class="muted" style="margin-top:12px">No se ha creado ni pagado un pedido. El carrito se conserva hasta que tú lo modifiques.</p>`;$('#orderResult').scrollIntoView({behavior:'smooth',block:'nearest'})}}
window.addEventListener('storage',e=>{if(e.key==='4rtb4n_cart_v2'){toast('El carrito cambió en otra pestaña. Recarga para ver la última selección.')}});
