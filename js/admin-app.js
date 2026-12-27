'use strict';
(()=>{
  const $=id=>document.getElementById(id),dialog=$('appDialog'),bell=$('appBell');
  const {push,say}=window.odaAdmin;
  const standalone=matchMedia('(display-mode: standalone)');
  const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  let promptEvent,installed=false,loggedIn=false,busy=false;
  let manager,sub,serverKey;
  const inApp=()=>standalone.matches||navigator.standalone===true;
  const registration=('serviceWorker' in navigator && isSecureContext)
    ? navigator.serviceWorker.register('./admin-sw.js',{scope:'./admin.html',updateViaCache:'none'})
        .then(()=>navigator.serviceWorker.ready).catch(()=>null)
    : Promise.resolve(null);

  function installUI(){
    const hide=inApp()||installed;
    $('showInstall').hidden=hide;
    $('installBox').hidden=hide;
    $('installApp').hidden=!promptEvent;
    $('afterInstall').hidden=loggedIn;
    $('appTitle').textContent=hide?'Notificaciones':'Panel en tu celular';
    $('installHelp').textContent=promptEvent?'Instala el panel para abrirlo desde la pantalla de inicio.':
      apple?'En Safari, toca Compartir y luego Agregar a pantalla de inicio. Confirma con Agregar y abre ARTBAN desde el ícono.':
      /Android/.test(navigator.userAgent)?'En Chrome, abre el menú ⋮ y elige Agregar a la pantalla principal o Instalar aplicación. Abre ARTBAN desde su ícono.':
      'En el celular, abre esta página en Chrome o Safari. Usa el menú ⋮ en Android o Compartir en iPhone y elige Agregar a pantalla de inicio.';
  }
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;installUI()});
  window.addEventListener('appinstalled',()=>{installed=true;promptEvent=null;installUI()});
  standalone.addEventListener?.('change',installUI);
  $('installApp').onclick=async()=>{
    if(!promptEvent)return;
    const event=promptEvent;
    promptEvent=null;
    try {await event.prompt();await event.userChoice} catch {}
    installUI();
  };
  installUI();

  const buttons=['pushEnable','pushTest','pushDisable','pushRetry'];
  function status(message,...shown){
    $('pushStatus').textContent=message;
    for(const id of buttons)$(id).hidden=!shown.includes(id);
  }
  function active(value){
    bell.dataset.active=String(value);
    bell.setAttribute('aria-label',value?'App y notificaciones activas':'App y notificaciones');
  }
  function blocked(){
    if(apple&&!inApp()){
      status('Abre la app desde la pantalla de inicio para activar avisos. Necesitas iOS o iPadOS 16.4 o posterior.');
    }else if(!('Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator)){
      status('Abre el panel en un navegador actualizado que admita notificaciones.');
    }else if(Notification.permission==='denied'){
      status('Los avisos están bloqueados. Permítelos en la configuración del dispositivo o del sitio y vuelve a intentar.','pushRetry');
    }else return false;
    active(false);
    return true;
  }
  function display(enabled,message){
    active(enabled);
    if(enabled)status(message||'Avisos activos en este dispositivo.','pushTest','pushDisable');
    else status(message||'Avisos desactivados.','pushEnable');
  }
  async function sync(){
    if(blocked())return;
    status('Comprobando avisos…');
    let timeout;
    const reg=await Promise.race([registration,new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),8500)})]);
    clearTimeout(timeout);
    if(!reg?.pushManager)throw Error('No se pudo conectar con la app. Recarga el panel y vuelve a intentar.');
    manager=reg.pushManager;
    sub=await manager.getSubscription();
    const result=await push('status',{endpoint:sub?.endpoint});
    serverKey=Uint8Array.from(atob(result.key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    display(!!sub&&result.active&&Notification.permission==='granted');
  }
  async function enable(){
    const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    if(permission!=='granted'){
      if(!blocked())display(false,'Acepta el permiso del dispositivo para recibir avisos.');
      return;
    }
    status('Activando avisos…');
    if(!sub)sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey});
    await push('subscribe',sub.toJSON());
    display(true,'Listo. Envía una prueba para comprobar que llegue.');
  }
  async function disable(){
    status('Desactivando avisos…');
    await push('remove',{endpoint:sub.endpoint});
    await sub.unsubscribe();
    sub=null;
    display(false);
  }
  async function test(){
    status('Enviando prueba…');
    await push('test',{endpoint:sub.endpoint});
    display(true,'Prueba enviada. Revisa las notificaciones de ARTBAN en tu dispositivo.');
  }
  async function run(action){
    if(busy||!loggedIn)return;
    busy=true;
    try{await action()}
    catch(e){
      if(!blocked()){
        const message=e.name==='Error'?e.message:'No se pudo completar. Revisa la conexión y los permisos del dispositivo.';
        status(message,'pushRetry');
      }
    } finally{busy=false}
  }
  function open(){
    installUI();
    $('pushBox').hidden=!loggedIn;
    dialog.showModal();
    if(loggedIn)run(sync);
  }
  $('showInstall').onclick=bell.onclick=$('manageApp').onclick=open;
  $('appClose').onclick=()=>dialog.close();
  $('pushEnable').onclick=()=>run(enable);
  $('pushDisable').onclick=()=>run(disable);
  $('pushRetry').onclick=()=>run(sync);
  $('pushTest').onclick=()=>run(test);

  window.addEventListener('oda-admin-data',()=>{
    if(loggedIn)return;
    loggedIn=true;
    bell.hidden=false;
    registration.then(r=>r?.pushManager?.getSubscription()).then(s=>{
      if(loggedIn&&s&&window.Notification?.permission==='granted')run(sync);
    }).catch(()=>{});
  });
  window.addEventListener('oda-admin-logout',()=>{
    loggedIn=false;
    bell.hidden=true;
    active(false);
    sub=manager=serverKey=null;
    dialog.close();
  });

  let paymentRef=location.hash.match(/^#sales\/([0-9A-F]{6})$/)?.[1];
  if(paymentRef)history.replaceState(null,'','#sales');
  window.addEventListener('oda-admin-logout',()=>{paymentRef=null});
  window.addEventListener('oda-admin-data',()=>{
    if(!paymentRef)return;
    const ref=paymentRef;paymentRef=null;
    const row=[...$('orders').children].find(r=>r.dataset.id.slice(-6).toUpperCase()===ref);
    if(row)requestAnimationFrame(()=>{if(row.isConnected)window.odaAdmin.reopenOrder(row.dataset.id)});
    else $('orderFilter').value='approved';
    $('orderFilter').dispatchEvent(new Event('change'));
  });
  navigator.serviceWorker?.addEventListener('message',({data})=>{
    if(data?.action!=='open-section'||!['sales','requests','overview'].includes(data.target))return;
    const target=data.target;
    paymentRef=target==='sales'&&/^[A-F0-9]{6}$/.test(data.ref)?data.ref:null;
    if(!loggedIn){location.hash=target;return}
    if(dialog.open)dialog.close();
    if(window.odaAdmin.unsaved()||document.querySelector('dialog[open]')){
      say('Tienes una novedad. Guarda tus cambios y toca Actualizar para verla.');
      return;
    }
    for(const id of ['orderSearch','quoteSearch'])$(id).value='';
    for(const id of ['orderFilter','quoteFilter'])$(id).value='all';
    window.odaAdmin.select(target);
    $('refresh').click();
  });
})();
