'use strict';
(() => {
  const button = $('#changeArt');
  if (!button || window.ODA_CATALOG_OFFLINE) return;
  const links = [...document.querySelectorAll('.showcase-links [data-piece^="can-"]')];
  const frames = [...document.querySelectorAll('.canvas-wall [data-wall]')];
  const original = links.map(link => link.dataset.piece);
  const sets = [
    ['can-a90d4cbf-2d6b-40af-b760-badcc036ca0b','can-823307a2-5f2a-4d24-bb1d-baf6186caa5c'],
    ['can-4d78c444-b561-4b68-a0a6-875458c904b8','can-9fa2848a-0390-4d50-a787-14bf74db1a0e'],
    original
  ].filter(ids => ids.every(id => productFor(id)?.category === 'lienzo'));
  if (!sets.length) return;

  const svg = (name, attrs) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg',name);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    return node;
  };
  // Decode both works before changing the visible pair and the two product links.
  async function loadFrame(id) {
    const piece = productFor(id);
    const photo = new Image();
    photo.src = productImage(displayPhoto(piece));
    let timeout;
    try {
      await Promise.race([photo.decode(),new Promise((_,reject) => timeout=setTimeout(reject,8000))]);
    } finally {
      clearTimeout(timeout);
    }
    const group = svg('g',{class:'painting'});
    group.append(svg('rect',{width:420,height:420,fill:'#c7acf5'}),
      svg('image',{href:photo.src,x:-16,y:-15,width:435,height:435,preserveAspectRatio:'xMidYMid slice'}),
      svg('rect',{width:420,height:420,fill:'url(#canvas-glaze)'}));
    return group;
  }
  let current = -1;
  async function change() {
    if (button.disabled) return;
    button.disabled = true;
    const previous = sets[current];
    let next, ids, art;
    try {
      // Skip pairs with an unavailable image instead of trapping the controls.
      while (sets.length) {
        next = (sets.indexOf(previous)+1) % sets.length;
        ids = sets[next];
        if (ids === original) { art = []; break; }
        if (ids === previous) break;
        try {
          art = await Promise.all(ids.map(loadFrame));
          break;
        } catch {
          sets.splice(next,1);
        }
      }
      if (!art) {
        if (previous) toast('No se cargaron los otros cuadros. Inténtalo más tarde.');
        return;
      }
      ids.forEach((id,i) => {
        const name = productFor(id).name;
        const link = links[i];
        frames[i].replaceChildren(...(art[i] ? [art[i]] : []));
        link.dataset.detail = link.dataset.piece = id;
        link.href = 'tienda.html?producto='+encodeURIComponent(id);
        link.setAttribute('aria-label','Ver '+name);
        link.querySelector('span').textContent = name+' ↗';
        link.hidden = false;
      });
      const names = ids.map(id => productFor(id).name).join(' y ');
      $('img[data-showcase]').alt = 'Cinco figuras de memes de ARTBAN con los lienzos '+names;
      $('#artCount').textContent = (next+1)+' / '+sets.length;
      if (current >= 0) $('#artNames').textContent = names;
      current = next;
    } finally {
      button.hidden = sets.length < 2;
      button.disabled = false;
    }
  }
  button.addEventListener('click',change);
  change();
})();
