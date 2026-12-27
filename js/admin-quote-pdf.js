'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const dialog=$('pdfDialog'),actions=$('pdfActions'),note=$('pdfNote');
  const format=new Intl.NumberFormat('es-MX',{currency:'MXN',style:'currency'});
  const cash=c=>format.format(c/100);
  const date=(s,time=false)=>new Date(s*1000).toLocaleString('es-MX',{
    dateStyle:'medium',...(time?{timeStyle:'short'}:{}),timeZone:'America/Mexico_City'
  });
  let job=0,objectURL;
  const scripts=new Map();
  function load(path){
    if(!scripts.has(path))scripts.set(path,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.onload=resolve;
      script.onerror=()=>{scripts.delete(path);reject(Error('Revisa tu conexión y vuelve a generar el PDF.'))};
      script.src='js/vendor/'+path+'.min.js';document.head.append(script);
    }));
    return scripts.get(path);
  }
  const validTarget=address=>{
    const url=new URL(address);
    if(url.origin!=='https://armando858d.github.io'||url.pathname!=='/ODA/cotizacion.html'||url.username||url.password||
       url.search||!/^#[a-zA-Z0-9.-]+$/.test(url.hash))throw Error('Revisa el enlace de pago antes de compartir.');
    return url.href;
  };
  function message(s){
    return ({approved:'Pago confirmado',pending:'Pago en revisión',in_process:'Pago en revisión',creating:'Pago en preparación',
      refunded:'Reembolso registrado',charged_back:'Pago en aclaración',rejected:'Pago rechazado',cancelled:'Pago cancelado'})[s]||'Enlace no disponible';
  }
  // Stamped lettering uses the same local display fonts as the storefront.
  async function lettering(doc,value,font,px,ink){
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    await document.fonts.load(px+'px '+font,value);
    ctx.font=px+'px '+font;
    canvas.width=Math.ceil(ctx.measureText(value).width+px*.4);
    canvas.height=Math.ceil(px*1.45);
    ctx.font=px+'px '+font;ctx.fillStyle=ink;
    ctx.fillText(value,px*.15,px*1.08);
    return doc.embedPng(canvas.toDataURL());
  }
  async function generate(data){
    const address=data.url?validTarget(data.url):null;
    await Promise.all([load('pdf-lib'),load('qrcode')]);
    const {PDFDocument,PDFName,PDFString,StandardFonts,rgb,degrees}=window.PDFLib;
    const doc=await PDFDocument.create();
    const number=data.id.slice(-8).toUpperCase();
    doc.setTitle('ARTBAN · Cotización '+number);
    doc.setAuthor('ARTBAN · ODA X SEMILLA');
    doc.setLanguage('es-MX');
    const [regular,bold,logo,word,title]=await Promise.all([
      doc.embedFont(StandardFonts.Helvetica),doc.embedFont(StandardFonts.HelveticaBold),
      fetch('assets/images/artban-symbol.png').then(r=>r.arrayBuffer()).then(bytes=>doc.embedPng(bytes)),
      lettering(doc,'ARTBAN','Knewave',178,'#fffcf5'),lettering(doc,'COTIZACIÓN','Anton',174,'#e1ff57')
    ]);
    const page=doc.addPage([612,792]);
    const color=s=>rgb(...s.match(/../g).map(h=>parseInt(h,16)/255));
    const black=color('111114'),paper=color('FBFAF6'),mute=color('52515B'),lime=color('E1FF57'),
      lilac=color('D6B8FF'),violet=color('623991'),rule=color('D7D4D0'),white=color('FFFFFF');
    const box=(x,y,w,h,c)=>page.drawRectangle({x,y,width:w,height:h,color:c});
    const line=(x,y,x2,y2,c=rule,w=1)=>page.drawLine({start:{x,y},end:{x:x2,y:y2},thickness:w,color:c});
    function text(value,x,y,size=12,font=regular,ink=black,right=false){
      const t=String(value);
      page.drawText(t,{x:right?x-font.widthOfTextAtSize(t,size):x,y,size,font,color:ink});
    }
    function label(t,x,y){text(t,x,y,9,bold,violet)}
    // Keep normal text selectable. Preserve names outside WinAnsi as local glyphs.
    async function fit(value,x,y,width,size,font=regular,maxLines=2){
      const t=String(value||'').normalize().replace(/\s+/g,' ').trim();
      try{font.encodeText(t)}catch{
        const stamp=await lettering(doc,t,'sans-serif',80,'#111114');
        const w=Math.min(width,stamp.width*size/80);
        page.drawImage(stamp,{x,y:y-size*.4,width:w,height:size*1.45});return;
      }
      for(let scale=size;scale>=8;scale-=.5){
        const lines=[];let current='';
        for(const char of t){
          if(font.widthOfTextAtSize(current+char,scale)>width){
            const last=current.lastIndexOf(' ');
            const cut=last>current.length*.6?last+1:current.length;
            lines.push(current.slice(0,cut).trim());current=current.slice(cut);
          }
          current+=char;
        }
        if(current)lines.push(current);
        if(lines.length<=maxLines||scale===8){
          lines.forEach((row,i)=>text(row,x,y-i*(scale+3),scale,font));break;
        }
      }
    }
    function link(x,y,w,h,url){
      const annotation=doc.context.register(doc.context.obj({
        Type:'Annot',Subtype:'Link',Rect:[x,y,x+w,y+h],Border:[0,0,0],
        A:{Type:'Action',S:'URI',URI:PDFString.of(url)}
      }));
      page.node.addAnnot(annotation);
    }
    function star(x,y,r,c){
      for(let i=0;i<4;i++){
        const a=i*Math.PI/4;
        line(x-r*Math.cos(a),y-r*Math.sin(a),x+r*Math.cos(a),y+r*Math.sin(a),c,3.5);
      }
    }
    box(0,0,612,792,paper);
    box(0,662,612,130,black);
    box(0,656,612,6,lilac);
    page.drawImage(logo,{x:22,y:685,width:100,height:100*logo.height/logo.width});
    page.drawImage(word,{x:119,y:702,width:158,height:158*word.height/word.width,rotate:degrees(3)});
    const studio='ODA X SEMILLA';
    text(studio,196-bold.widthOfTextAtSize(studio,11)/2,693,11,bold,lilac);
    page.drawImage(title,{x:360,y:705,width:216,height:216*title.height/title.width});
    text(data.mode==='test'?'MUESTRA  /  SIN VALOR COMERCIAL':'ESTUDIO  /  AGUASCALIENTES, MX',570,691,9,bold,white,true);
    for(let i=0;i<6;i++)line(287+i*7,655,298+i*7,663,black,3);
    label('FOLIO',42,624);label('EMISIÓN',227,624);label(address?'VÁLIDA HASTA':'ESTADO',399,624);
    text('#'+number,42,601,16,bold);text(date(data.issued),227,601,13,bold);
    text(address?date(data.expires):message(data.state),399,601,12,bold);
    line(42,580,570,580);
    label('CLIENTE',42,555);
    await fit(data.name,42,530,510,18,bold);
    await fit(data.email,42,489,362,11.5,regular,3);
    await fit(data.phone||'',417,489,150,11.5,bold);
    box(42,405,528,32,black);
    text('PIEZA Y MEDIDA',55,417,10,bold,white);
    text('CANT.',464,417,10,bold,white,true);
    text(data.base_cents==null?'IMPORTE':'BASE MXN',558,417,10,bold,white,true);
    const hasIVA=Number.isSafeInteger(data.base_cents)&&Number.isSafeInteger(data.iva_cents)&&data.base_cents+data.iva_cents===data.quote_cents;
    await fit(data.piece,55,380,363,13,bold,4);
    text(data.quantity,460,380,12,bold,black,true);
    text(cash(hasIVA?data.base_cents:data.quote_cents),558,380,11,bold,black,true);
    line(42,311,570,311);
    star(53,279,10,violet);text('HECHO A MANO',74,275,11,bold);
    text(hasIVA?'Ya incluye IVA. Facturamos.':'Facturamos. Importes en pesos mexicanos.',42,250,11,bold,black);
    text('El envío se cotiza aparte según tu destino.',42,232,11,regular,mute);
    text('Revisar opciones por WhatsApp',42,215,11,bold,violet);
    line(42,213,211,213,violet,0.8);
    if(hasIVA){
      text('Subtotal',331,281,12,regular,mute);text(cash(data.base_cents),559,281,13,bold,black,true);
      text('IVA',331,257,12,regular,mute);text(cash(data.iva_cents),559,257,13,bold,black,true);
    }else text('Importe acordado sin desglose previo',331,264,11,regular,mute);
    box(318,196,252,44,lilac);
    text('TOTAL MXN',331,214,11,bold);text(cash(data.quote_cents),558,211,18,bold,black,true);
    box(42,60,528,116,black);
    if(address){
      const qr=window.qrcode(0,'M');qr.addData(address);qr.make();
      const n=qr.getModuleCount(),unit=96/(n+8);
      box(464,70,96,96,white);
      for(let r=0;r<n;r++)for(let c=0;c<n;c++){
        if(qr.isDark(r,c))box(464+(c+4)*unit,70+(n+3-r)*unit,unit+.06,unit+.06,black);
      }
      text('Toca el botón o escanea el QR para revisar tu encargo.',60,151,11,regular,white);
      box(60,98,290,38,lime);
      text('PAGAR CON MERCADO PAGO',74,112,13,bold);
      line(320,109,334,123,black,2);line(321,123,334,123,black,2);line(334,123,334,110,black,2);
      link(60,98,290,38,address);link(464,70,96,96,address);
      text('Vigencia hasta el '+date(data.expires,true)+' · Hora del centro de México',60,77,10,regular,lilac);
    }else{
      text(message(data.state),60,124,20,bold,lime);
      text('Consulta al estudio para conocer los siguientes pasos de tu pedido.',60,97,11,regular,white);
    }
    link(42,208,182,18,'https://wa.me/524492795557?text='+encodeURIComponent('Hola, ARTBAN. Quiero revisar el envío de mi cotización #'+number+'.'));
    text('ARTBAN    /    ODA X SEMILLA',42,31,9,bold);
    text('WhatsApp  +52 449 279 5557',306,31,10,bold);
    link(303,22,148,24,'https://wa.me/524492795557');
    text('@artb4nn',570,31,10,bold,violet,true);link(521,22,52,24,'https://www.instagram.com/artb4nn/');
    return new File([await doc.save()],'ARTBAN-Cotizacion-'+number+'.pdf',{type:'application/pdf'});
  }

  function release(){
    job++;
    if(objectURL)URL.revokeObjectURL(objectURL);
    objectURL=null;
    actions.replaceChildren();note.textContent='';$('pdfClient').textContent='';
  }
  dialog.addEventListener('close',release);
  $('closePdf').onclick=()=>dialog.close();
  window.addEventListener('oda-admin-logout',()=>{dialog.close();release()});
  function display(file,data){
    objectURL=URL.createObjectURL(file);
    const el=window.odaTools.el;
    const save=el('a','Descargar PDF','pdf-download'),view=el('a','Ver PDF ↗','pdf-download');
    save.href=view.href=objectURL;save.download=file.name;view.target='_blank';view.rel='noopener';
    let canShare=false;
    try{canShare=!!(navigator.share&&navigator.canShare?.({files:[file]}))}catch{}
    const fallback='Descarga el PDF y adjúntalo como documento en el chat de WhatsApp.';
    $('pdfClient').textContent=data.name+' · '+cash(data.quote_cents)+' MXN';
    note.textContent=(data.url?'Incluye un botón y un QR para pagar. ':message(data.state)+'. ')+
      (canShare?'Elige WhatsApp y confirma el contacto antes de enviar.':fallback);
    if(canShare){
      const share=el('button','Compartir PDF por WhatsApp ↗','pdf-share');
      share.onclick=async()=>{
        share.disabled=true;
        try{await navigator.share({files:[file],title:'Cotización ARTBAN'})}
        catch(e){if(e.name!=='AbortError'&&dialog.open)note.textContent=fallback}
        finally{share.disabled=false}
      };
      actions.append(share);
    }
    actions.append(view,save);
    if(!canShare)actions.append(window.artbanSales.chat(data.phone,'Hola, '+data.name+'. Te comparto tu cotización de ARTBAN.','Abrir WhatsApp ↗'));
  }
  function button(id,cents){
    const b=window.odaTools.el('button','Generar cotización PDF','make-pdf');
    b.type='button';
    b.onclick=async()=>{
      release();const current=job;
      dialog.showModal();note.textContent='Preparando cotización y verificando el pago…';
      try{
        const data=await window.odaAdmin.api('requests/document',{id,quote_cents:cents});
        if(current!==job)return;
        const file=await generate(data);
        if(current===job&&dialog.open)display(file,data);
      }catch(e){if(current===job)note.textContent=e.name==='Error'?e.message:'No se pudo preparar la cotización. Vuelve a intentarlo.'}
    };
    return b;
  }
  window.artbanPdf={button};
})();
