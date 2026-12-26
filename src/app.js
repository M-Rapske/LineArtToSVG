{
const $=i=>document.getElementById(i),st=$('stage'),sh=$('sheet'),ink=$('ink');
const DEMO='/*DEMO*/';
let fitted=true,items=[],cur=null,lastV=false,full=true,traced=false,base=null,gray=null,w=0,h=0,name='',res=null,worker=null,job=0,busy=false,busyFull=false,again=false,zoom=1,auto=true,timer,vurl,surl,dl=null,sent=0,seen=0,tool='',loading=0,batch=null,ready=null;
const brush={radierer:24,stift:0};
const de=(v,n=1)=>Number(v).toLocaleString('de-DE',{maximumFractionDigits:n,minimumFractionDigits:0});
const say=(t,e)=>{$('status').textContent=t;$('status').className=e?'err':''};
// Werte in Prozent der mittleren Strichstärke, damit sie für jedes Bild passen
const LAS=['min','dick','abstand','kurz'],STD={min:40,dick:0,abstand:35,kurz:80};

const labels=()=>{$('o-breite').textContent=de($('breite').value)+' px';for(const k of['glatt','ecken'])$('o-'+k).textContent=de($(k).value,2);const s=+$('schwelle').value;$('o-schwelle').textContent=s?(s>0?'+':'')+s:'automatisch';$('o-fleck').textContent=de($('fleck').value)+' px²'};
const mode=()=>$('ausgabe').value,vari=()=>mode()!=='linie'&&$('art').value==='variabel';
const ui=()=>{const m=mode();document.body.dataset.a=m;document.body.dataset.w=$('art').value;for(const k of LAS)$('o-'+k).textContent=(k==='dick'&&+$(k).value>0?'+':'')+de($(k).value)+' %';
 $('farben').innerHTML=(m==='linie'?[['#000','Schwarz: Linien'],['#00f','Blau: Augen und Nasen als Fläche'],['#f00','Rot: deren Umriss']]:[['#00f','Blau: Flächen'],['#f00','Rot: Umriss']]).map(q=>`<li><i style="background:${q[0]}"></i>${q[1]}</li>`).join('')};
const opts=()=>({smooth:+$('glatt').value,cornerRadius:+$('ecken').value,offset:+$('schwelle').value,speck:+$('fleck').value,fills:$('flaechen').checked,variable:vari()});
const lopts=()=>mode()==='druck'?null:{mode:mode(),variable:vari(),px:auto?0:+$('breite').value,min:+$('min').value,dick:+$('dick').value,abstand:+$('abstand').value,kurz:+$('kurz').value};

/* Berechnung im Worker, damit die Seite bedienbar bleibt */
const job1=(d,say)=>{const o=d.o,L=self.LineTracer;if(d.g){if(o.offset)o.threshold=Math.max(5,Math.min(250,L.autoThreshold(d.g)+o.offset));self.last=L.trace(d.g,d.w,d.h,o,say)}const r=self.last;let laser=null;if(d.l){say('Laser-Pfade berechnen');const l=d.l,k=200/r.w,u=r.stats.measured*k/100;laser=self.LaserSVG.build(r.geo,r.w,r.h,{mode:l.mode,variable:l.variable,widthMm:200,strokeMm:l.px?l.px*k:u*100,minStrokeMm:u*l.min,growMm:u*l.dick,minGap:u*l.abstand,minLen:u*l.kurz})}return{svg:r.svg,stats:r.stats,laser}};
const work='const job1='+job1+';onmessage=e=>{const d=e.data,id=d.id;try{postMessage({id,r:job1(d,t=>postMessage({id,t}))})}catch(x){postMessage({id,x:String(x&&x.message||x)})}}';
const workURL=URL.createObjectURL(new Blob([['clipper','engine','laser'].map(i=>$(i).textContent).join('\n;')+'\n;'+work],{type:'text/javascript'}));
let noWorker=false;
const start=()=>{if(noWorker)return null;try{const k=new Worker(workURL);k.onmessage=e=>{const d=e.data;if(d.id!==job)return;if(d.t)say(d.t+' …');else if(d.x)fail(d.x);else finish(d.r)};k.onerror=()=>{noWorker=true;worker=null;if(busy){busy=false;traced=false;run()}};return k}catch(e){noWorker=true;return null}};
const finish=r=>{res=r;busy=false;seen=sent;if(auto)$('breite').value=Math.round(r.stats.measured*10)/10;if(!brush.stift)brush.stift=Math.max(1,Math.round(r.stats.measured));labels();toolUI();show();drawInk();
 const s=r.stats,l=r.laser&&r.laser.stats,kb=de(svg().length/1024,0)+' KB',some=s.paths||s.fills;
 $('info').textContent=!l?`${vari()?'Striche wie im Original. ':''}${de(s.paths)} Linien, ${de(s.fills)} Flächenumrisse, ${de(s.corners)} spitze Ecken. Gemessene Strichstärke ${de(s.measured)} px, Dateigröße ${kb}.`:mode()==='linie'?`${de(l.lines)} Linien. Leerwege um ${de(Math.max(0,100*(1-l.travel/(l.travelBefore||1))),0)} % verkürzt. Weggelassen: ${de(l.removedSmall)} zu kurze Striche und ${de(l.removedDouble)} doppelte Stellen. Dateigröße ${kb}.`:`${de(l.outlines)} geschlossene Umrisse, Dateigröße ${kb}.`;
 say(some?`Fertig. ${w} × ${h} px.`:'Keine Linien gefunden. Erhöhe die Schwarz-Schwelle.',!some);$('save').disabled=$('kopie').disabled=!some;if(again){again=false;run(false)}};
const fail=m=>{busy=false;traced=false;say('Das Bild konnte nicht umgewandelt werden: '+m,true);if(again){again=false;run(false)}};
/* full: Bild neu verfolgen; sonst nur die Laser-Pfade neu berechnen */
const run=(f=true)=>{if(!gray)return;if(f)full=true;
 if(busy){if(worker&&(full||busyFull)){worker.terminate();worker=null;busy=false;full=true}else{again=true;return}}
 busy=true;job++;say('Wird umgewandelt …');const d={w,h,o:opts(),l:lopts(),id:job};busyFull=full||!traced;if(busyFull){d.g=gray;lastV=vari();sent=cur.edits.length}full=false;traced=true;
 worker=worker||start();if(worker)worker.postMessage(d);else setTimeout(()=>{if(d.id!==job)return;try{finish(job1(d,()=>{}))}catch(x){fail(x.message)}},50)};
const later=(f,ms=300)=>{clearTimeout(timer);if(f)full=true;timer=setTimeout(()=>run(false),ms)};

/* Stärke, Farbe und Hintergrund ändern nur den Text der SVG */
const make=(r,W,H,sw,color)=>{if(r.laser)return color?r.laser.svg.replace(/#(000000|0000ff|ff0000)/g,color):r.laser.svg;const c=color||$('farbe').value;let s=r.svg.replace(/stroke-width="[^"]*"/,`stroke-width="${sw}"`).replace(/(fill|stroke)="#000000"/g,`$1="${c}"`);if($('weiss').checked)s=s.replace(/>\n/,`>\n<rect width="${W}" height="${H}" fill="#ffffff"/>\n`);return s};
const svg=c=>make(res,w,h,$('breite').value,c);
const forScreen=c=>{let s=svg(c);if(res.laser){s=s.replace(/stroke-width="[^"]*"/g,'stroke-width="0.4"').replace(/width="[\d.]+mm" height="[\d.]+mm"/,`width="${w}" height="${h}"`)}return s};
const show=()=>{if(!res)return;const both=sh.dataset.v==='both';let s=forScreen(both?'#d3203a':null);if(both)s=s.replace(/<rect[^>]*>\n/,'');const u=URL.createObjectURL(new Blob([s],{type:'image/svg+xml'}));$('vec').src=u;if(vurl)URL.revokeObjectURL(vurl);vurl=u};
const size=()=>{sh.style.width=w*zoom+'px';sh.style.height=h*zoom+'px';$('zv').textContent=Math.round(zoom*100)+' %'};
const fit=()=>{if(!w)return;fitted=true;zoom=Math.max(.05,Math.min((st.clientWidth-32)/w,(st.clientHeight-32)/h));size()};
const zoomTo=(z,cx=st.clientWidth/2,cy=st.clientHeight/2)=>{fitted=false;z=Math.max(.05,Math.min(8,z));const a=sh.getBoundingClientRect(),b=st.getBoundingClientRect(),px=(b.left+cx-a.left)/a.width,py=(b.top+cy-a.top)/a.height;zoom=z;size();const n=sh.getBoundingClientRect();st.scrollLeft+=n.left+px*n.width-b.left-cx;st.scrollTop+=n.top+py*n.height-b.top-cy};

/* ---------- Radierer und Stift: Striche {v: 255 weiß | 0 schwarz, r, p: [[x,y],…]} ---------- */
const burn=(g,W,H,e)=>{const r=e.r,p=e.p;for(let i=0;i<p.length;i++){const a=p[Math.max(0,i-1)],b=p[i],dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy;
 const x0=Math.max(0,Math.floor(Math.min(a[0],b[0])-r-1)),x1=Math.min(W-1,Math.ceil(Math.max(a[0],b[0])+r+1)),y0=Math.max(0,Math.floor(Math.min(a[1],b[1])-r-1)),y1=Math.min(H-1,Math.ceil(Math.max(a[1],b[1])+r+1));
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const u=x+.5-a[0],v=y+.5-a[1],t=L?Math.max(0,Math.min(1,(u*dx+v*dy)/L)):0,c=r+.5-Math.hypot(u-t*dx,v-t*dy);if(c<=0)continue;const k=y*W+x,q=Math.min(1,c);g[k]=e.v?Math.max(g[k],255*q):Math.min(g[k],255*(1-q))}}};
const edited=(b,W,H,ed)=>{if(!ed.length)return b;const g=b.slice();for(const e of ed)burn(g,W,H,e);return g};
const drawInk=()=>{if(!cur||!w)return;if(ink.width!==w||ink.height!==h){ink.width=w;ink.height=h}const x=ink.getContext('2d');x.clearRect(0,0,w,h);x.lineCap=x.lineJoin='round';
 for(const e of cur.edits.slice(sh.dataset.v==='svg'?seen:0).concat(live||[])){x.strokeStyle=x.fillStyle=e.v?'#fff':'#000';x.lineWidth=2*e.r;x.beginPath();if(e.p.length<2){x.arc(e.p[0][0],e.p[0][1],e.r,0,7);x.fill()}else{e.p.forEach((q,i)=>i?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke()}}};
let live=null;
const ring=e=>{const r=$('ring');if(!tool||!e||e.pointerType==='touch'&&!live){r.hidden=true;return}const d=Math.max(4,brush[tool]*zoom);r.hidden=false;r.style.cssText=`width:${d}px;height:${d}px;left:${e.clientX-d/2}px;top:${e.clientY-d/2}px`};
const toolUI=()=>{for(const t of['radierer','stift'])$(t).setAttribute('aria-pressed',tool===t);$('pinsel').hidden=!tool;st.classList.toggle('draw',!!tool);if(tool){$('groesse').value=brush[tool]||4;$('o-groesse').textContent=$('groesse').value+' px'}else $('ring').hidden=true;$('undo').disabled=!cur?.edits.length};
const changed=ms=>{gray=edited(base,w,h,cur.edits);if(seen>cur.edits.length)seen=cur.edits.length;toolUI();drawInk();list();later(true,ms)};
for(const t of['radierer','stift'])$(t).onclick=()=>{tool=tool===t?'':t;toolUI()};
$('groesse').oninput=()=>{brush[tool]=+$('groesse').value;$('o-groesse').textContent=$('groesse').value+' px'};
const undo=()=>{if(!cur?.edits.length||live)return;cur.edits.pop();changed(300)};
$('undo').onclick=undo;
addEventListener('keydown',e=>{if(e.key==='Escape'&&tool){tool='';live=null;toolUI();drawInk()}if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&e.target.type!=='number'){e.preventDefault();undo()}});
const at=e=>{const b=sh.getBoundingClientRect();return[(e.clientX-b.left)/zoom,(e.clientY-b.top)/zoom]};
st.addEventListener('pointerdown',e=>{if(e.button||!e.isPrimary)return;const box=st.getBoundingClientRect();if(e.clientX-box.left>st.clientWidth||e.clientY-box.top>st.clientHeight)return;
 if(tool&&base){e.preventDefault();clearTimeout(timer);st.setPointerCapture(e.pointerId);live={v:tool==='radierer'?255:0,r:brush[tool]/2,p:[at(e)]};drawInk();ring(e);
  const end=ok=>{st.onpointermove=st.onpointerup=st.onpointercancel=null;const s=live;live=null;if(!s||!ok){drawInk();if(full)later(false);return}cur.edits.push(s);changed(700)};
  st.onpointermove=m=>{if(!live)return;for(const q of m.getCoalescedEvents?.().length?m.getCoalescedEvents():[m]){const p=at(q),z=live.p[live.p.length-1];if(Math.hypot(p[0]-z[0],p[1]-z[1])>.7)live.p.push(p)}drawInk()};st.onpointerup=()=>end(true);st.onpointercancel=()=>end(false);return}
 if(e.pointerType!=='mouse')return;const x=e.clientX+st.scrollLeft,y=e.clientY+st.scrollTop;st.classList.add('drag');st.setPointerCapture(e.pointerId);st.onpointermove=m=>{st.scrollLeft=x-m.clientX;st.scrollTop=y-m.clientY};st.onpointerup=st.onpointercancel=()=>{st.onpointermove=null;st.classList.remove('drag')}});
st.addEventListener('pointermove',ring);st.addEventListener('pointerleave',()=>$('ring').hidden=true);

/* ---------- Bilder ---------- */
const decode=async blob=>{const u=URL.createObjectURL(blob);try{const im=new Image();im.src=u;await im.decode();let W=im.naturalWidth||1000,H=im.naturalHeight||1000;const k=Math.min(1,Math.sqrt(16e6/(W*H)));W=Math.max(1,Math.round(W*k));H=Math.max(1,Math.round(H*k));
 const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0,W,H);return{g:LineTracer.toGray(x.getImageData(0,0,W,H).data),W,H,u}}catch(e){URL.revokeObjectURL(u);throw e}};
const open=async it=>{const n=++loading;let d;try{d=await decode(it.blob)}catch(e){if(n!==loading)return;it.bad=true;if(items.includes(it)){clearTimeout(timer);if(worker&&busy){worker.terminate();worker=null}job++;busy=again=false;cur=it;base=gray=res=null;w=h=0;live=null;$('vec').removeAttribute('src');$('src').removeAttribute('src');size();$('save').disabled=$('kopie').disabled=true;$('info').textContent='';ui();toolUI()}list();say(`„${it.name}“ lässt sich nicht als Bild öffnen. Nimm PNG, JPG oder WebP.`,true);return}
 if(n!==loading||!items.includes(it)){URL.revokeObjectURL(d.u);return}clearTimeout(timer);cur=it;base=d.g;w=d.W;h=d.H;name=it.name;gray=edited(base,w,h,it.edits);traced=false;seen=0;auto=true;res=null;live=null;brush.stift=0;$('vec').removeAttribute('src');$('save').disabled=$('kopie').disabled=true;$('src').src=d.u;if(surl)URL.revokeObjectURL(surl);surl=d.u;ui();toolUI();fit();drawInk();list();run()};
const take=fs=>{const a=[...fs||[]];if(!a.length)return;items=items.filter(i=>!i.demo);const used=new Set(items.map(i=>i.name));
 const add=a.map(f=>{const b=(f.name||'bild').replace(/\.[^.]*$/,'')||'bild';let n=b;for(let k=2;used.has(n);k++)n=b+'-'+k;used.add(n);return{name:n,blob:f,edits:[],thumb:URL.createObjectURL(f)}});items.push(...add);list();open(add[0])};
const list=()=>{$('bilder').hidden=items.length<2;const box=$('liste');box.textContent='';for(const it of items){const b=document.createElement('button'),im=document.createElement('img'),t=document.createElement('span');im.onerror=()=>im.style.visibility='hidden';im.src=it.thumb||'';im.alt='';t.textContent=it.name+(it.bad?' (nicht lesbar)':it.edits.length?' (bearbeitet)':'');b.title=it.name;b.setAttribute('aria-pressed',it===cur);b.append(im,t);b.onclick=()=>it!==cur&&open(it);box.append(b)}batchUI()};
$('weg').onclick=()=>{const i=items.indexOf(cur);if(i<0||items.length<2)return;if(cur.thumb)URL.revokeObjectURL(cur.thumb);items.splice(i,1);list();open(items[Math.min(i,items.length-1)])};

/* ---------- Alle Bilder umwandeln und als ZIP speichern ---------- */
const crcT=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n});
const crc=b=>{let c=~0;for(let i=0;i<b.length;i++)c=crcT[(c^b[i])&255]^c>>>8;return~c>>>0};
const zip=files=>{const out=[],dir=[],E=new TextEncoder(),t=new Date(),dt=(t.getHours()<<11|t.getMinutes()<<5|t.getSeconds()>>1),dd=((t.getFullYear()-1980)<<9|(t.getMonth()+1)<<5|t.getDate());let pos=0,dl=0;
 const head=(sig,f,n,extra)=>{const v=new DataView(new ArrayBuffer(sig===0x04034b50?30:46));let p=0;const u2=x=>{v.setUint16(p,x,true);p+=2},u4=x=>{v.setUint32(p,x,true);p+=4};u4(sig);if(extra)u2(20);u2(20);u2(0x800);u2(0);u2(dt);u2(dd);u4(f.c);u4(f.b.length);u4(f.b.length);u2(n.length);u2(0);if(extra){u2(0);u2(0);u2(0);u4(0);u4(f.pos)}return new Uint8Array(v.buffer)};
 for(const q of files){const n=E.encode(q.name),f={b:E.encode(q.text)};f.c=crc(f.b);f.pos=pos;out.push(head(0x04034b50,f,n),n,f.b);pos+=30+n.length+f.b.length;const c=head(0x02014b50,f,n,true);dir.push(c,n);dl+=c.length+n.length}
 const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,dl,true);e.setUint32(16,pos,true);return new Blob([...out,...dir,e.buffer],{type:'application/zip'})};
const suffix=()=>mode()!=='druck'?`-laser-${vari()?'variabel':mode()}`:vari()?'-variabel':'';
const state=()=>JSON.stringify([opts(),lopts(),$('farbe').value,$('weiss').checked,auto||$('breite').value,items.map(i=>[i.name,i.edits.map(e=>[e.v,e.r,e.p.length,e.p[0]])])]);
const batchUI=()=>{const ok=ready&&ready.key===state();$('alle').textContent=batch?'Abbrechen':ok?'ZIP speichern':`Alle ${items.length} als ZIP speichern`};
const trace1=(d,b)=>new Promise((yes,no)=>{if(noWorker){setTimeout(()=>{const keepLast=self.last;try{yes(job1(d,()=>{}))}catch(e){no(e)}self.last=keepLast},20);return}const k=b.worker=b.worker||new Worker(workURL);b.stop=()=>{k.terminate();no(new Error('stop'))};k.onmessage=e=>{if(e.data.x)no(new Error(e.data.x));else if(e.data.r)yes(e.data.r)};k.onerror=()=>no(new Error('Worker'));k.postMessage(d)});
$('alle').onclick=async()=>{if(batch){batch.off=true;batch.stop?.();return}
 if(ready&&ready.key===state()){store('linienbilder.zip',ready.blob);return}
 const b=batch={},key=state(),todo=items.slice(),files=[],bad=[],o=opts(),l=lopts(),sfx=suffix(),sw=auto?0:$('breite').value;batchUI();
 for(let i=0;i<todo.length&&!b.off;i++){const it=todo[i];$('stand').textContent=`Bild ${i+1} von ${todo.length}: ${it.name}`;try{const d=await decode(it.blob);URL.revokeObjectURL(d.u);if(b.off)break;const r=await trace1({g:edited(d.g,d.W,d.H,it.edits),w:d.W,h:d.H,o:{...o},l,id:0},b);if(!r.stats.paths&&!r.stats.fills)throw new Error('leer');files.push({name:it.name.replace(/[\\/:*?"<>|]/g,'_')+sfx+'.svg',text:make(r,d.W,d.H,sw||Math.round(r.stats.measured*10)/10)})}catch(e){if(!b.off)bad.push(it.name)}}
 b.worker?.terminate();batch=null;
 if(b.off)$('stand').textContent='Abgebrochen.';else{$('stand').textContent=`${files.length} von ${todo.length} umgewandelt.`+(bad.length?` Ohne Ergebnis: ${bad.join(', ')}.`:'');if(files.length){ready={key,blob:zip(files)};store('linienbilder.zip',ready.blob)}}batchUI()};

/* ---------- Bild aus dem Netz ---------- */
let netz=null;
const netzAuf=z=>{$('netz').hidden=!z;$('url').setAttribute('aria-expanded',z)},tell=(t,e)=>{netzAuf(true);$('netz-info').textContent=t;$('netz-info').className=e?'warn':''};
/* Im PC-Programm lädt das Programm selbst, dort gilt die Browser-Sperre nicht */
const netzBild=async(u,signal)=>{if(!window.desktop||u.protocol==='data:')return fetch(u,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 const r=await window.desktop.bild(u.href);if(r.fehler)throw new Error(r.fehler);return{ok:r.status>=200&&r.status<300,status:r.status,blob:async()=>new Blob([r.daten],{type:r.typ})}};
const fromURL=async text=>{let u;try{u=new URL(/^[a-z][a-z0-9+.-]*:/i.test(text.trim())?text.trim():'https://'+text.trim())}catch(e){}
 if(!u||!/^(https?|data):$/.test(u.protocol)){tell('Das ist keine gültige Adresse. Sie beginnt mit https://',true);return}
 netz?.abort();const c=netz=new AbortController(),t=setTimeout(()=>c.abort('zeit'),30000);tell('Bild wird aus dem Netz geladen …');$('laden').disabled=true;
 try{const r=await netzBild(u,c.signal);if(netz!==c)return;if(!r.ok){tell(`Die Webseite liefert dieses Bild nicht (Fehler ${r.status}). Prüfe die Adresse.`,true);return}
  const b=await r.blob();if(netz!==c)return;if(/^text\/html/i.test(b.type)){tell('Das ist die Adresse einer Webseite, nicht die des Bildes. Halte das Bild gedrückt und kopiere die Bildadresse.',true);return}
  let n='bild';if(u.protocol!=='data:')try{n=decodeURIComponent(u.pathname.split('/').pop())}catch(e){}n=n.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(-80)||'bild';
  take([new File([b],n,{type:b.type})]);$('adresse').value='';tell('');netzAuf(false)
 }catch(e){if(netz!==c)return;tell(c.signal.aborted||e.message==='zeit'?'Die Webseite antwortet nicht.':e.message==='groesse'?'Das Bild ist zu groß (über 60 MB).':window.desktop?'Die Adresse ist nicht erreichbar. Prüfe die Adresse und deine Internetverbindung.':window.claude?.use?'In dieser Ansicht sind Bilder aus dem Netz gesperrt. Nutze die Datei index.html oder speichere das Bild und wähle es aus.':'Diese Webseite lässt das direkte Laden nicht zu, oder es gibt keine Verbindung. Speichere das Bild und wähle es über „Bilder wählen“ aus.',true)
 }finally{clearTimeout(t);if(netz===c){netz=null;$('laden').disabled=false}}};
$('url').onclick=()=>{const z=$('netz').hidden;netzAuf(z);if(z){tell('');$('adresse').focus()}};
$('netz').onsubmit=e=>{e.preventDefault();if($('adresse').value.trim())fromURL($('adresse').value)};

/* ---------- Bedienung ---------- */
const view=v=>{sh.dataset.v=v;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===v));show();drawInk()};
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view));view('svg');
$('datei').onchange=e=>{take(e.target.files);e.target.value=''};
addEventListener('paste',e=>{const f=e.clipboardData.files,t=e.clipboardData.getData('text').trim();if(f.length)take(f);else if(!e.target.closest?.('input')&&/^https?:\/\/\S+$/i.test(t))fromURL(t)});
addEventListener('dragover',e=>{e.preventDefault();st.classList.add('over')});addEventListener('dragleave',()=>st.classList.remove('over'));
addEventListener('drop',e=>{e.preventDefault();st.classList.remove('over');take(e.dataTransfer.files)});
for(const i of['breite','farbe','weiss'])$(i).addEventListener('input',()=>{if(i==='breite')auto=false;labels();batchUI();if(i==='breite'&&mode()!=='druck')later(false);else show()});
for(const i of['glatt','ecken','schwelle','fleck','flaechen'])$(i).addEventListener('input',()=>{labels();batchUI();later(true)});
for(const i of LAS)$(i).addEventListener('input',()=>{ui();batchUI();later(false,350)});
// variable Breite braucht die Originalumrisse, also neu verfolgen
for(const i of['ausgabe','art'])$(i).addEventListener('input',()=>{ui();batchUI();run(vari()!==lastV)});
$('reset').onclick=()=>{for(const[i,v]of Object.entries({...STD,glatt:.45,ecken:.8,schwelle:0,fleck:6}))$(i).value=v;$('flaechen').checked=true;$('weiss').checked=false;$('farbe').value='#000000';auto=true;labels();ui();batchUI();run()};
$('plus').onclick=()=>zoomTo(zoom*1.4);$('minus').onclick=()=>zoomTo(zoom/1.4);$('fit').onclick=fit;
st.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const b=st.getBoundingClientRect();zoomTo(zoom*Math.exp(-e.deltaY*.004),e.clientX-b.left,e.clientY-b.top)},{passive:false});

if(window.claude?.use)claude.use('downloads').then(d=>dl=d).catch(()=>{});
const store=async(f,b)=>{if(window.claude?.use){if(!dl){say('Speichern ist in dieser Ansicht nicht verfügbar.',true);return}try{await dl.save({filename:f,data:b});say(f+' gespeichert.')}catch(e){say('Nicht gespeichert.',true)}return}
 if(window.desktop){const r=await window.desktop.speichern(f,new Uint8Array(await b.arrayBuffer()));say(r.abgebrochen?'Nicht gespeichert.':r.fehler?`Speichern fehlgeschlagen (${r.fehler}). Wähle einen anderen Ordner.`:r.name+' gespeichert.',!!r.fehler);return}
 const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=f;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);say(f+' gespeichert.')};
$('save').onclick=()=>store(name+suffix()+'.svg',new Blob([svg()],{type:'image/svg+xml'}));
$('kopie').onclick=async()=>{try{await navigator.clipboard.writeText(svg());say('SVG-Code kopiert.')}catch(e){say('Kopieren wurde vom Browser blockiert.',true)}};

/* ---------- Versionsprüfung ---------- */
{const V='/*VERSION*/',REPO='/*REPO*/',info=(t,e)=>{$('v-info').textContent=t;$('v-info').className=e?'warn':''};let ziel='';
$('v-text').textContent='Version '+V;
if(!REPO||window.claude?.use)for(const i of['v-suche','v-info'])$(i).hidden=true;
if(!REPO||window.claude?.use)$('v-auto').parentNode.hidden=true;
else{const suche=async laut=>{if(laut){$('v-suche').disabled=true;info('Wird geprüft …')}const r=await Version.pruefen(REPO,V);$('v-suche').disabled=false;
 if(r.neu){ziel=r.url;$('neu-text').textContent=`Version ${r.version} ist da. Du hast ${V}.`;$('neu').hidden=false;info(`Version ${r.version} ist verfügbar.`)}else if(laut)info(r.fehler||'Du hast die neueste Version.',!!r.fehler)};
 let an=true;try{an=localStorage.getItem('update-pruefen')!=='nein'}catch(e){}$('v-auto').checked=an;$('v-auto').onchange=()=>{try{localStorage.setItem('update-pruefen',$('v-auto').checked?'ja':'nein')}catch(e){}};
 $('v-suche').onclick=()=>suche(true);$('neu-weg').onclick=()=>$('neu').hidden=true;$('neu-laden').onclick=()=>window.open(ziel,'_blank','noopener');if(an)suche(false)}}

labels();ui();toolUI();const ro=new ResizeObserver(()=>{if(fitted&&!live)fit()});ro.observe(st);
{const b=atob(DEMO),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);items=[{name:'beispiel',blob:new Blob([a],{type:'image/png'}),edits:[],demo:true}];const q=new URLSearchParams(location.search).get('bild');open(items[0]).then(()=>q&&fromURL(q))}
}
