'use strict';
const page = (location.pathname.split('/').pop() || 'index.html').replace('.html','');
const activePage = ['calculadora','crear-lienzo'].includes(page) ? 'personalizados' : page;
const navigation = [['index','Inicio'],['tienda','Tienda'],['personalizados','Personalizados'],['proyectos','El estudio'],['envios','Envíos']];
const studioLogo = '<img src="assets/images/artban-symbol.png" width="940" height="788" alt="">';
const brand = `<a class="wordmark" href="index.html" aria-label="ARTBAN · ODA Studio, inicio">
  ${studioLogo}<span><b>ARTBAN</b><small>ODA STUDIO</small></span>
</a>`;
// The catalog replaces the interior loading section as soon as its view is ready.
function showStudioIntro() {
  const panel = document.querySelector('main > .loading');
  const home = page === 'index';
  if (!panel && !home) return;
  if (home) {
    if (location.hash || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const navigationType = performance.getEntriesByType('navigation')[0]?.type;
    if (navigationType === 'back_forward') return;
    try {
      if (navigationType !== 'reload' && sessionStorage.getItem('artban-welcome')) return;
      sessionStorage.setItem('artban-welcome','1');
    } catch {}
  }
  const intro = document.createElement('div');
  intro.className = 'studio-intro'+(home?' studio-welcome':'');
  intro.setAttribute('aria-hidden','true');
  intro.innerHTML = `
    <div class="intro-art">
      <svg class="intro-marks" viewBox="0 0 320 238" fill="none" stroke-linecap="round" aria-hidden="true">
        <path class="orbit" pathLength="1" d="M65 203C-70 130 272 -33 300 60S55 268 24 182Q12 150 53 108" />
        <path class="spark" d="M47 19q2 24 22 26-20 1-22 23-2-22-22-23 20-2 22-26Z"/>
        <path class="spark" d="M270 162q1 31 27 32-26 2-27 32-3-30-28-32 25-1 28-32Z"/>
        <path class="ticks" d="M258 30l8-18m6 33 18-15m-9 26 23-3"/>
      </svg>
      <div class="intro-logo">${studioLogo}</div>
    </div>
    <strong>ARTBAN</strong>
    <span>Artesano urbano de México</span>
    <div class="intro-trail"></div>`;
  if (panel) {
    panel.prepend(intro);
    return;
  }
  // The one-off welcome runs alongside the catalog. It never delays a request.
  const controller = new AbortController();
  const dismiss = () => { controller.abort(); intro.remove(); };
  for (const event of ['pointerdown','keydown','wheel','touchmove','pagehide']) {
    window.addEventListener(event,dismiss,{once:true,passive:true,signal:controller.signal});
  }
  intro.addEventListener('animationend',event=>{if(event.target===intro)dismiss()});
  document.body.append(intro);
  setTimeout(dismiss,1600);
}
showStudioIntro();

const heart = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 5.6c-2.6-2.6-6.6-2.1-8.7.6C9.8 3.5 6 3 3.3 5.6c-2.1 2.2-2.2 5.7.3 8.2L12 21.5l8.4-7.7c2.5-2.5 2.4-6 .3-8.2Z"/></svg>';
document.getElementById('header').innerHTML = `
  <div class="frame nav">
    ${brand}
    <nav class="nav-links" id="navLinks" aria-label="Navegación principal">
      ${navigation.map(([id,label])=>`<a href="${id}.html" ${activePage===id?'aria-current="page"':''}>${label}</a>`).join('')}
    <a class="mobile-contact" href="${STORE_CONFIG.socials.whatsapp}" target="_blank" rel="noopener">WhatsApp ↗</a></nav>
    <div class="nav-actions">
      <button class="icon-button" data-theme-switch aria-label="Cambiar tema"></button>
      <a class="icon-button" href="tienda.html?buscar=1" aria-label="Buscar productos"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7.3"/><path d="m16 16 5 5"/></svg></a>
      <a class="icon-button" id="savedLink" href="tienda.html?favoritos=1" aria-label="Mis favoritos">${heart}</a>
      <button id="cartButton" aria-label="Abrir carrito" disabled>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l1 14H3L4 7Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></svg>
        <span class="cart-label">Carrito</span><span id="cartCount">0</span>
      </button>
      <button class="icon-button" id="menuButton" aria-expanded="false" aria-controls="navLinks" aria-label="Abrir menú"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20M2 12h20M2 19h20"/></svg></button>
    </div>
  </div>`;
const menuButton = document.getElementById('menuButton');
const navLinks = document.getElementById('navLinks');
function setMenu(open) {
  navLinks.classList.toggle('open',open);
  menuButton.setAttribute('aria-expanded',String(open));
  menuButton.setAttribute('aria-label',open?'Cerrar menú':'Abrir menú');
}
menuButton.onclick = () => {
  setMenu(!navLinks.classList.contains('open'));
  if(navLinks.classList.contains('open')) navLinks.firstElementChild.focus({preventScroll:true});
};
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && navLinks.classList.contains('open')){setMenu(false); menuButton.focus()}
});
document.addEventListener('focusin',event=>{if (!event.target.closest('#header')) setMenu(false)});
document.addEventListener('click',event=>{if(!menuButton.contains(event.target))setMenu(false)});
matchMedia('(max-width:900px)').addEventListener('change',()=>setMenu(false));

document.getElementById('footer').innerHTML = `
  <div class="frame">
    <div class="footer-top">
      <div>${brand}<p>Semilla + ODA Studio<br>Aguascalientes, México</p></div>
      <div><h3>Explora</h3>
        <a href="tienda.html">Tienda</a>
        <a href="tienda.html?categoria=lienzo">Lienzos</a>
        <a href="personalizados.html">Crea tu figura</a>
        <a href="crear-lienzo.html">Crea tu lienzo</a>
        <a href="proyectos.html">El estudio</a>
      </div>
      <div><h3>Atención</h3>
        <a href="envios.html">Envíos y entregas</a>
        <a href="compra-segura.html#facturacion">Facturación</a>
        <a href="index.html#eventos">Eventos y mayoreo</a>
        <a href="envios.html#preguntas">Preguntas frecuentes</a>
        <a href="compra-segura.html">Pagos y condiciones</a>
        <a href="compra-segura.html#privacidad">Privacidad</a>
        <a href="${STORE_CONFIG.socials.whatsapp}" target="_blank" rel="noopener">WhatsApp ↗</a>
      </div>
      <div id="networks"><h3>Síguenos</h3><div data-channels></div></div>
    </div>
    <div class="footer-bottom"><span>© ${new Date().getFullYear()} ARTBAN · ODA Studio</span><span>Precios en MXN con IVA incluido</span></div>
  </div>`;
