(async () => {
  const entry = document.currentScript;
  const scripts = JSON.parse(entry.dataset.scripts);
  const main = document.querySelector('main');
  // Start downloads while waiting for the catalog, and execute in the specified order below.
  const declared = new Set([...document.querySelectorAll('link[rel="preload"][as="script"]')].map(link => link.href));
  for (const src of scripts) {
    const href = new URL(src, document.baseURI).href;
    if (declared.has(href)) continue;
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'script';
    preload.href = href;
    document.head.append(preload);
    declared.add(href);
  }

  window.ODA_CONTENT = { collections: [], promotions: [] };
  const optimizedImages = new Set(["bebe1.png", "sen1.png", "ven1.png", "mujer1.png", "conejo1.png", "cat-sit.png", "elena1.png", "angel1.png", "jan2.png", "hello1.png", "sofiplano1.png", "elefante1.png", "corazon1.png", "jan1.png", "snoppy.png", "camaraplano1.png"]);
  window.productImage = s => {
    if(typeof s !== 'string') return 'assets/images/artban-symbol.png';
    if(optimizedImages.has(s)) return 'assets/optimized/' + s.replace(/\.png$/,'.webp');
    if(/^https:\/\//.test(s) || /^data:image\/(png|jpeg|webp);base64,/.test(s)) return s;
    return /^[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/.test(s) ? 'assets/images/' + s : 'assets/images/artban-symbol.png';
  };
  try {
    const r = await fetch(window.STORE_CONFIG.apiBase + '/api/content', { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!r.ok) throw Error();
    const c = await r.json();
    if (!Array.isArray(c.products) || !c.products.every(p => p && typeof p.id==='string' && typeof p.name==='string' && Array.isArray(p.variants) && Array.isArray(p.tags) && (p.type==='custom' || (Number.isFinite(p.price) && p.price>=0 && p.variants.length && p.variants.every(v=>typeof v.name==='string'&&Number.isFinite(v.mod)))))) throw Error();
    CATALOG.splice(0, CATALOG.length, ...c.products);
    window.ODA_CONTENT = {
      ...c,
      collections: Array.isArray(c.collections) ? c.collections : [],
      promotions: Array.isArray(c.promotions) ? c.promotions : []
    };
  } catch { window.ODA_CATALOG_OFFLINE = true; }
  // Traduce el texto original del catálogo; conserva los datos comerciales.
  const spanishCatalogCopy = {"Elefante Art Toy": "Elefante de diseño", "Snoopy Figure": "Figura de Snoopy", "Figura decorativa con diseño cute. Perfecta para regalo.": "Figura decorativa con diseño tierno. Perfecta para regalo.", "Art Toy minimalista con acabado premium. Edición de estudio.": "Figura de diseño minimalista con acabado de alta calidad. Edición de estudio.", "Art Toy custom de coleccion. Pieza anatómica detallada.": "Figura de colección personalizada. Pieza anatómica detallada.", "Coleccionable custom con nivel de detalle artesanal.": "Coleccionable personalizado con nivel de detalle artesanal.", "CUSTOM": "PERSONALIZADO", "PREMIUM": "ALTA CALIDAD", "CUTE": "TIERNO", "ART TOY": "FIGURA DE DISEÑO"};
  for (const product of CATALOG) {
    for (const key of ['name', 'description']) product[key] = spanishCatalogCopy[product[key]] || product[key];
    product.tags = (product.tags || []).map(tag => spanishCatalogCopy[tag] || tag);
  }
  try {
    for (const src of scripts) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        const timeout = setTimeout(() => reject(new Error('Script timeout')), 12000);
        s.onload = () => { clearTimeout(timeout); resolve(); };
        s.onerror = () => { clearTimeout(timeout); reject(new Error('Script unavailable')); };
        document.body.append(s);
      });
    }
    if (window.ODA_CATALOG_OFFLINE && ['index','tienda','checkout'].includes(page)) {
      const notice = document.createElement('p');
      notice.className = 'catalog-notice';
      notice.textContent = 'Catálogo de referencia: no se pudo consultar la actualización del estudio. Confirma precio y disponibilidad antes de pagar.';
      main.prepend(notice);
    }
  } catch {
    if (main) {
      main.innerHTML = '<section class="wrap"><p role="alert">No pudimos cargar la tienda. Revisa tu conexión.</p><button class="btn" id="reloadCollection">Volver a cargar</button></section>';
      document.getElementById('reloadCollection').onclick = () => location.reload();
    }
  }
  // El contenido de las páginas interiores llega después de la navegación.
  const target = document.getElementById(location.hash.slice(1));
  if (target) target.scrollIntoView();
})();
