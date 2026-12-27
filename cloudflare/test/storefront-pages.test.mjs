import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const pages = ['index','tienda','personalizados','crear-lienzo','calculadora','envios','proyectos','checkout','pago','compra-segura'];

test('the header, loading screen and quote use the same transparent ARTBAN artwork',()=>{
  const symbol='assets/images/artban-symbol.png';
  const png=readFileSync(new URL(symbol,root));
  assert.equal(png[25],6,'RGBA artwork');
  for(const file of ['js/nav.js','admin.html','cotizacion.html','js/admin-quote-pdf.js']){
    assert.ok(read(file).includes(symbol),file);
  }
  const nav=read('js/nav.js');
  assert.match(nav,/class="wordmark"[^>]*>\s*\$\{studioLogo\}/);
  assert.match(nav,/class="intro-logo">\$\{studioLogo\}/);
});

test('ODA X SEMILLA appears below ARTBAN and on the home and loading screens',()=>{
  for (const file of ['js/nav.js','admin.html','cotizacion.html']) {
    assert.ok(read(file).includes('<b>ARTBAN</b><small>ODA X SEMILLA</small>'), file);
  }
  assert.ok(read('index.html').includes('<div class="studio-tag">ODA X SEMILLA</div>'));
  assert.match(read('js/nav.js'), /<strong>ARTBAN<\/strong>\s*<span>ODA X SEMILLA<\/span>/);
  assert.ok(read('js/admin-quote-pdf.js').includes('ODA X SEMILLA'));
});

test('every storefront page includes local assets and loads navigation before the catalog', () => {
  for (const page of pages) {
    const html = read(page+'.html');
    const nav = html.indexOf('src="js/nav.js');
    assert.ok(nav >= 0 && nav < html.indexOf('src="js/catalog-loader.js'), page);
    const scripts = JSON.parse(html.match(/data-scripts='([^']+)'/)[1]);
    const assets = [...html.matchAll(/(?:href|src)="((?:js|css|assets)\/[^"]+)"/g)].map(m=>m[1]);
    for (const asset of [...scripts,...assets]) assert.ok(existsSync(new URL(asset,root)), page+' '+asset);
    assert.match(scripts[0], /^js\/store\.js/);
    if (page==='checkout') {
      const modules = scripts.map(s=>s.split('?')[0]);
      const payment = modules.indexOf('js/experience.js');
      assert.ok(payment > 0 && modules.indexOf('js/shipping-checkout.js') > payment);
    }
  }
});

test('offline cards and product details never offer fallback amounts for purchase', () => {
  const source = read('js/store.js');
  const product = {id:'p',name:'Ejemplo',category:'figura',type:'fixed',price:989,variants:[{name:'Base',mod:0}],tags:[],image:'a.png'};
  const dialog = {};
  const ctx = vm.createContext({
    CATALOG:[product],localStorage:{getItem:()=>null},document:{querySelector:q=>q==='#productDialog'?dialog:null},
    productImage:x=>x,openDialog:()=>{},page:'tienda',heart:'',ODA_CATALOG_OFFLINE:true
  });
  vm.runInContext('window=globalThis',ctx);
  vm.runInContext(source.slice(0,source.indexOf('const subtotal=')),ctx);
  vm.runInContext(source.slice(source.indexOf('function shopCard('),source.indexOf('function updateResultCount(')),ctx);
  vm.runInContext(source.slice(source.indexOf('function showProduct('),source.indexOf('function showCart(')),ctx);
  const card = vm.runInContext('shopCard({product:CATALOG[0],price:989},0)',ctx);
  assert.doesNotMatch(card,/989/);
  vm.runInContext("showProduct('p')",ctx);
  assert.doesNotMatch(dialog.innerHTML,/989|detailAdd/);
  assert.match(dialog.innerHTML,/personalizados\.html\?pieza=Ejemplo/);
});
