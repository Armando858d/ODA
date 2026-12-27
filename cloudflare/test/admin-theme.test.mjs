import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../', import.meta.url);
const read = name => readFileSync(new URL(name,root),'utf8');

test('admin loads its dependencies in order and the old inventory link opens the same workspace',()=>{
  const html=read('admin.html');
  const scripts=[...html.matchAll(/<script src="([^"?]+).*?"/g)].map(m=>m[1]);
  for(const path of scripts){
    assert.ok(existsSync(new URL(path,root)));
    new vm.Script(read(path),{filename:path});
  }
  const order=['js/admin-inventario.js','js/admin.js','js/admin-sections.js'].map(path=>scripts.indexOf(path));
  assert.ok(order[0]>=0&&order[0]<order[1]&&order[1]<order[2]);
  assert.match(read('admin-inventario.html'),/url=admin\.html#inventory/);
  assert.match(html,/id="panel" hidden/);
});

test('theme defaults to dark, updates browser colors, and works when browser storage is unavailable',()=>{
  for(const restricted of [false,true]){
    const handlers={},root={dataset:{}},hero={},store=new Map();
    const document={
      readyState:'loading',documentElement:root,currentScript:{hasAttribute:()=>false},
      querySelector:s=>s==='meta[name=theme-color]'?hero:null,querySelectorAll:()=>[],
      addEventListener:(key,fn)=>{handlers[key]=fn}
    };
    const window={addEventListener:(key,fn)=>{handlers[key]=fn}};
    const localStorage={
      getItem:k=>{if(restricted)throw Error();return store.get(k)},
      setItem:(k,v)=>{if(restricted)throw Error();store.set(k,v)}
    };
    vm.runInNewContext(read('js/theme.js'),{document,window,localStorage});
    document.readyState='interactive';
    handlers.DOMContentLoaded();
    assert.equal(root.dataset.theme,'dark');
    assert.equal(hero.content,'#111113');
    handlers.click({target:{closest:()=>true}});
    assert.equal(root.dataset.theme,'light');
    assert.equal(hero.content,'#fbfaf6');
    if(!restricted)assert.equal(store.get('artban-theme'),'light');
    handlers.storage({key:'artban-theme',newValue:'dark'});
    assert.equal(root.dataset.theme,'dark');
  }
});

test('all three responsive images exist for the hero and existing campaign assets',()=>{
  for(const mode of ['estudio','noche','barrio']) for(const width of [720,1200,1536]){
    assert.ok(existsSync(new URL('assets/optimized/'+mode+'-'+width+'.webp',root)));
  }
});
