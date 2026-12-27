import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../',import.meta.url);
const read = file=>readFileSync(new URL(file,root));
const base = 'https://armando858d.github.io/ODA/';
test('only the panel installs, with a standalone start URL and correctly sized icons',()=>{
  const manifest=JSON.parse(read('admin.webmanifest'));
  assert.match(read('admin.html').toString(),/rel="manifest" href="admin.webmanifest"/);
  assert.doesNotMatch(read('index.html').toString(),/rel="manifest"/);
  assert.equal(manifest.display,'standalone');
  for(const key of ['id','scope','start_url'])assert.equal(new URL(manifest[key],base).href,base+'admin.html');
  for(const icon of manifest.icons){
    const png=read(icon.src);
    assert.equal(icon.sizes,png.readUInt32BE(16)+'x'+png.readUInt32BE(20));
  }
});
function setup(windows=[]){
  const events={},opened=[],notifications=[];
  const self={
    location:{href:base+'admin-sw.js'},
    addEventListener:(name,handler)=>events[name]=handler,
    registration:{showNotification:async(title,info)=>notifications.push({title,...info})},
    clients:{matchAll:async()=>windows,openWindow:async url=>opened.push(url)}
  };
  vm.runInNewContext(read('admin-sw.js').toString(),{self,URL});
  async function emit(type,details){
    let done;
    events[type]({...details,waitUntil:promise=>done=promise});
    await done;
  }
  return {opened,notifications,emit};
}
test('notifications ignore extraneous fields, with a fixed destination per event type',async()=>{
  const {opened,notifications,emit}=setup();
  for(const kind of ['requests','sales','test','paid']){
    await emit('push',{data:{json:()=>({kind,customer:'private-data',url:'https://example.org/'})}});
    const note=notifications.at(-1);
    assert.equal(read(note.icon).readUInt32BE(16),192);
    assert.equal(read(note.badge).readUInt32BE(16),96);
    assert.doesNotMatch(JSON.stringify(note),/private-data|example.org/);
    await emit('notificationclick',{notification:{...note,close(){}}});
    assert.equal(opened.at(-1),base+'admin.html#'+(kind==='test'?'overview':kind==='paid'?'sales':kind));
  }
  assert.match(notifications[0].title,/cotización/);
  assert.match(notifications[1].title,/pedido/);
  assert.match(notifications[3].title,/Pago confirmado/);
});
test('an open panel receives navigation without a forced reload',async()=>{
  let focused=false,message;
  const {opened,emit}=setup([{url:base+'tienda.html'},{url:base+'admin.html#catalog',focus:async()=>focused=true,postMessage:data=>message=data}]);
  await emit('notificationclick',{notification:{data:{section:'sales'},close(){}}});
  assert.equal(focused,true);
  assert.equal(message.target,'sales');
  assert.equal(opened.length,0);
});

test('approved alerts show only an opaque short reference and open the corresponding order',async()=>{
  const {notifications,emit,opened}=setup();
  await emit('push',{data:{json:()=>({kind:'paid',reference:'ABC321',email:'private@example.org'})}});
  const note=notifications[0];
  assert.match(note.title,/Pago confirmado · #ABC321/);
  assert.doesNotMatch(JSON.stringify(note),/private/);
  await emit('notificationclick',{notification:{...note,close(){}}});
  assert.equal(opened[0],base+'admin.html#sales/ABC321');
});
