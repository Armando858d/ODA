'use strict';
(() => {
  const key = 'artban-theme';
  const root = document.documentElement;
  const sizes = '(max-width:740px) 104vw, (min-width:1600px) 920px, 60vw';
  const assets = () => {
    const src = 'assets/optimized/' + (root.dataset.theme==='dark' ? 'noche' : 'estudio');
    return [src+'-1200.webp', [720,1200,1536].map(w=>src+'-'+w+'.webp '+w+'w').join(', ')];
  };
  function render() {
    const dark = root.dataset.theme === 'dark';
    const hero = document.querySelector('img[data-campaign]');
    if (hero) {
      const [src,set] = assets();
      hero.sizes = sizes;
      hero.srcset = set;
      hero.src = src;
    }
    for (const button of document.querySelectorAll('[data-theme-switch]')) {
      button.title = dark ? 'Activar modo claro' : 'Activar modo oscuro';
      button.setAttribute('aria-label',button.title);
      button.innerHTML = '<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+
        (dark ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>' :
          '<path d="M21 13a9.5 9.5 0 0 1-10-10 9.2 9.2 0 1 0 10 10Z"/>')+'</svg>';
    }
  }
  function set(value) {
    root.dataset.theme = value==='light' ? 'light' : 'dark';
    const meta = document.querySelector('meta[name=theme-color]');
    if(meta) meta.content = root.dataset.theme === 'dark' ? '#111113' : '#fbfaf6';
    if (document.readyState!=='loading') render();
  }
  try { set(localStorage.getItem(key)) } catch { set('dark') }
  if (document.currentScript.hasAttribute('data-campaign')) {
    const link = document.createElement('link');
    link.rel='preload';
    link.as='image';
    [link.href,link.imageSrcset] = assets();
    link.imageSizes=sizes;
    document.head.append(link);
  }
  document.addEventListener('DOMContentLoaded',render,{once:true});
  document.addEventListener('click',event=>{
    if(!event.target.closest('[data-theme-switch]'))return;
    set(root.dataset.theme==='dark'?'light':'dark');
    try { localStorage.setItem(key,root.dataset.theme) } catch {}
  });
  window.addEventListener('storage',e=>{if(e.key===key)set(e.newValue)});
  window.addEventListener('pageshow',e=>{
    if (e.persisted) try { set(localStorage.getItem(key)) } catch {}
  });
})();
