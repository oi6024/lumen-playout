'use strict';
// Lumen Playout arayüzü. Görüntüler yayın motorundan gelir; bu dosya yalnızca ekranı çizer ve komut gönderir.
(async()=>{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const I=await lumen.call('init');
let FD=I.feeds,F=I.folders,thumbs=I.thumbs||{},miss=new Set(I.missing),live=null,nxt=null,now=0,set=I.set,eng=I.engine,MD=I.modes,health=I.health||{dl:'wait'};
const root=document.documentElement,theme=()=>{root.dataset.theme=set.theme=='light'?'light':'dark'};theme();
const uid=p=>p+crypto.randomUUID().slice(0,13);
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
// Eski sürümden gelen klasörlere üst klasör (p) ve açık/kapalı (open) bilgisi eklenir
for(const f of F){if(f.p===undefined||!F.some(x=>x.id==f.p))f.p=null;f.open=!!f.open}
const SR=[{id:'s1',n:'Renk çubuğu',k:'s'},{id:'s2',n:'Siyah',k:'s'}],BARS=['#bfbfbf','#bfbf00','#00bfbf','#00bf00','#bf00bf','#bf0000','#0000bf'];
let cur=(F.find(f=>!f.p)||F[0]).id,sel=null,anc=null,mk=new Set,fs=new Set([cur]),pane='c',cb=null,srs=null,pv=null,back=null,tm,dsel=null,blink=false;
const save=()=>lumen.send('lib',F);
const one=id=>{sel=anc=id;mk=new Set(id?[id]:[])};
const gone=c=>c&&c.k!='s'&&c.k!='r'&&miss.has(c.p);
const okFeed=x=>x?.k!='r'||!!(x.u&&x.on&&x.st=='ok');
// Klasör ağacı
const kids=id=>F.filter(f=>(f.p||null)==(id||null)),ups=id=>{const o=[];let f=F.find(x=>x.id==id);while(f?.p){f=F.find(x=>x.id==f.p);if(f)o.push(f)}return o};
const desc=id=>kids(id).flatMap(k=>[k,...desc(k.id)]);
const visF=()=>{const o=[];const w=(p,d)=>{for(const f of kids(p)){o.push([f,d]);if(f.open)w(f.id,d+1)}};w(null,0);return o};
const go2=id=>{cur=id;fs=new Set([id]);dsel=null;one(null);ups(id).forEach(f=>f.open=true)};
const fo=()=>F.find(f=>f.id==cur);
// Arama: bütün klasörlerdeki görüntülerin adında arar (büyük-küçük harf ve Türkçe harf farkı gözetmez: “sukru” yazınca “Şükrü” bulunur)
let q='',sf=null;const nrm=t=>String(t).toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const hits=()=>{const n=nrm(q);return F.flatMap(f=>f.c.filter(c=>nrm(c.n).includes(n)).map(c=>[c,f]))};
const hitF=()=>{const n=nrm(q);return F.filter(f=>nrm(f.n).includes(n))};
const path=f=>[...ups(f.id).reverse(),f].map(x=>x.n).join(' › ');
const hl=t=>{const n=nrm(q),i=nrm(t).indexOf(n);return i<0||!n?esc(t):esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'+esc(t.slice(i+q.length))};
const fdc=id=>{const x=FD.find(y=>y.id==id);return x?.u?{...x,k:'r'}:null};
const item=(id,k,f)=>k=='s'?SR.find(x=>x.id==id):k=='r'?fdc(id):F.find(x=>x.id==f)?.c.find(c=>c.id==id);
const clip=()=>pane=='s'?SR.find(x=>x.id==srs):pane=='r'?fdc(srs):q?F.find(f=>f.id==sf)?.c.find(c=>c.id==sel):fo().c.find(c=>c.id==sel);
const snap=()=>{const o=F.map(f=>[f,[...f.c],f.srt,f.p,f.open]),c=cur,x=sel;return()=>{F=o.map(([f,a,t,p,op])=>{f.c=a;f.srt=t;f.p=p;f.open=op;return f});cur=F.some(f=>f.id==c)?c:F[0].id;one(x);fs=new Set([cur]);save();all()}};
const p2=n=>String(n).padStart(2,'0'),ms=s=>{s=Math.max(0,s);const h=Math.floor(s/3600);return(h?h+':':'')+p2(Math.floor(s/60)%60)+':'+p2(Math.floor(s%60))},tc=s=>{const f=Math.round(Math.max(0,s)*25);return ms(Math.floor(f/25))+':'+p2(f%25)};
const toast=(s,u)=>{$('tt').textContent=s;back=u;$('undo').hidden=!u;$('toast').hidden=false;clearTimeout(tm);tm=setTimeout(()=>$('toast').hidden=true,7000)};
const LOOP='<svg class="ic" viewBox="0 0 20 20"><path d="M6 4h8V1l5 4-5 4V6H6a3 3 0 0 0-3 3v1H1V9a5 5 0 0 1 5-5zm8 12H6v3l-5-4 5-4v3h8a3 3 0 0 0 3-3v-1h2v1a5 5 0 0 1-5 5z"/></svg>';
const CHEV='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const DIR='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h7l2 2h9v12H3z" fill="currentColor" opacity=".85"/></svg>';
const MW=()=>MD.find(x=>x.k==set.mode)||{w:1920,h:1080,n:set.mode};

// --- Klasörler ve liste
function tabs(){const lf=live?.f,inLive=f=>!f.open&&lf&&desc(f.id).some(x=>x.id==lf);
 $('tabs').innerHTML=visF().map(([f,d])=>{const has=kids(f.id).length;return `<div class="tr2" style="--d:${d}"><button class="tw${has?'':' no'}" data-t="${f.id}" aria-expanded="${!!f.open}" aria-label="${esc(f.n)} klasörünü ${f.open?'kapat':'aç'}" tabindex="-1">${CHEV}</button><button data-f="${f.id}" draggable="true" aria-pressed="${f.id==cur&&pane!='r'}" class="${lf==f.id?'live':inLive(f)?'live2':''}${fs.has(f.id)&&pane!='r'?' also':''}"><span>${esc(f.n)}</span><small>${f.c.length}</small></button></div>`}).join('');
 $('fn').innerHTML=ups(cur).reverse().map(f=>`<button class="crumb" data-go="${f.id}">${esc(f.n)}</button><i>›</i>`).join('')+`<span>${esc(fo().n)}</span>`;$('del').textContent=fs.size>1?fs.size+' klasörü sil':'Klasörü sil'}
function rsc(c){if(!c.r)return '<span class="rs num rsc"></span>';const M=MW(),off=c.k=='v'&&c.r!=M.w+'×'+M.h;return `<span class="rs num rsc${off?' off':''}"${off?` title="Yayın formatından (${M.w}×${M.h}) farklı, motor ölçekler"`:''}>${c.r}</span>`}
function list(){const top=$('list').scrollTop;$('box').classList.toggle('srch',!!q);$('sclr').hidden=!q;
 if(q){const h=hits(),hf=hitF();$('fn').textContent=`“${q}” için ${h.length} görüntü${hf.length?', '+hf.length+' klasör':''}`;
  $('list').innerHTML=hf.map(f=>`<li class="dir" tabindex="0" data-go="${f.id}" title="Klasörü açmak için tıkla"><div class="th">${DIR}</div><b>${hl(f.n)}<span class="pth">${esc(path(f))}</span></b><span>Klasör</span><span class="rsc"></span><span class="t io"></span><span class="t io"></span><span class="t num">${f.c.length} öğe</span><span></span></li>`).join('')+
  h.map(([c,f])=>{const v=c.k=='v',m=gone(c),t=thumbs[c.p];return `<li class="${v?'':'foto'}" tabindex="0" data-c="${c.id}" data-sf="${f.id}"><div class="th">${t&&!m?`<img src="${t}" alt="" draggable="false">`:''}</div><b title="${esc(c.n)}">${hl(c.n)}${m?' <span class="bad">dosya bulunamadı</span>':''}<span class="pth">${esc(path(f))}</span></b><span>${v?'Video':'Fotoğraf'}</span>${rsc(c)}<span class="t io num">${v?ms(c.i):''}</span><span class="t io num">${v?ms(c.o):''}</span><span class="t num">${v?ms(c.o-c.i):''}</span>${v?`<button data-l aria-pressed="${!!c.l}" aria-label="Loop: ${esc(c.n)}" title="Loop">${LOOP}</button>`:'<span></span>'}</li>`}).join('')||`<li class="none">“${esc(q)}” adında bir görüntü ya da klasör bulunamadı.</li>`;
  marks();return}
 const dirs=kids(cur).map(f=>`<li class="dir${dsel==f.id?' dsel':''}" tabindex="0" draggable="true" data-d="${f.id}" title="Açmak için çift tıkla, taşımak için sürükle"><div class="th">${DIR}</div><b>${esc(f.n)}</b><span>Klasör</span><span class="rsc"></span><span class="t io"></span><span class="t io"></span><span class="t num">${f.c.length+kids(f.id).length} öğe</span><span></span></li>`).join('');
 $('list').innerHTML=dirs+fo().c.map(c=>{const v=c.k=='v',m=gone(c),t=thumbs[c.p];return `<li class="${v?'':'foto'}" tabindex="0" draggable="true" data-c="${c.id}"><div class="th">${t&&!m?`<img src="${t}" alt="" draggable="false">`:''}</div><b title="${esc(c.n)}">${esc(c.n)}${m?' <span class="bad">dosya bulunamadı, atlanır</span>':''}</b><span>${v?'Video':'Fotoğraf'}</span>${rsc(c)}<span class="t io num">${v?ms(c.i):''}</span><span class="t io num">${v?ms(c.o):''}</span><span class="t num">${v?ms(c.o-c.i):''}</span>${v?`<button data-l aria-pressed="${!!c.l}" aria-label="Loop: ${esc(c.n)}" title="Loop">${LOOP}</button>`:'<span></span>'}</li>`}).join('')||(dirs?'':(set.nest?'<li class="none">Bu klasör boş. “Dosya ekle” ile görüntü, “+ Alt klasör” ile klasör ekleyebilirsin.</li>':'<li class="none">Bu klasör boş. “Dosya ekle” ile görüntü ekleyebilirsin.</li>'));
 $('list').scrollTop=top;marks()}
const loopSel=()=>pane=='c'&&mk.size>1?fo().c.filter(c=>mk.has(c.id)&&c.k=='v'):[];
function marks(){
 document.querySelectorAll('.fd[data-r]').forEach(d=>{const i=d.dataset.r;d.classList.toggle('sel',pane=='r'&&i==srs);d.classList.toggle('air',i==live?.id);d.classList.toggle('pw',i==pw?.id)});
 document.querySelectorAll('#src button').forEach(b=>{const i=b.dataset.r;b.classList.toggle('sel',pane=='s'&&i==srs);b.setAttribute('aria-pressed',pane=='s'&&i==srs);b.classList.toggle('air',i==live?.id)});
 const f=fo();$('list').classList.toggle('many',mk.size>1);
 document.querySelectorAll('#list li[data-c]').forEach(l=>{const i=l.dataset.c;l.classList.toggle('sel',pane!='s'&&pane!='r'&&mk.has(i));l.classList.toggle('main',i==sel);l.classList.toggle('air',i==live?.id&&live?.f==cur)});
 document.querySelectorAll('#hdr [data-s]').forEach(b=>{if(f.srt?.k==b.dataset.s)b.dataset.d=f.srt.d;else delete b.dataset.d});
 $('side').classList.toggle('on',pane=='f');$('box').classList.toggle('on',pane=='c');
 $('cnt').textContent=pane=='f'&&fs.size>1?fs.size+' klasör seçili':pane=='c'&&mk.size>1?mk.size+' görüntü seçili':'';
 $('rm').disabled=pane!='c'||!mk.size;loopBtn();takeBtn()}

// --- Canlı yayın kutuları
const CN={ok:['ok','Bağlı'],wait:['wait','Bağlanıyor'],bad:['bad','Bağlantı yok'],none:['bad','Bağlantı yok'],off:['off','Kapalı'],empty:['off','Kapalı']};
const FB={};// kutuların son karesi
let fvLast=null;const fvSend=()=>{const v=pane=='r'||$('fdd').open;if(v!==fvLast){fvLast=v;lumen.send('feedView',v)}};
function feeds(){setTimeout(fvSend,0);$('lvn').textContent='8 kutu · '+FD.filter(x=>x.u&&x.on).length+' açık';const show=pane=='r';$('lvb').setAttribute('aria-pressed',show);
 for(const id of ['act','hdr','list'])$(id).hidden=show;$('feeds').hidden=!show;if(!show)return;
 $('feeds').innerHTML=FD.map(x=>{if(!x.u)return `<div class="fd empty" data-r="${x.id}"><button data-e>+ Canlı yayın ekle</button></div>`;const[sc,tx]=CN[x.on?x.st:'off']||CN.wait,ok=x.on&&x.st=='ok',oa=live?.id==x.id,inf=x.info||{};
  return `<div class="fd" data-r="${x.id}" tabindex="0"><div class="tp"><b title="${esc(x.u)}">${esc(x.n)}</b>${oa?`<span class="oa"><span class="dot${blink&&!still?' blink':''}"></span>Yayına veriliyor</span>`:''}<span class="cn ${sc}" title="Bağlantı: ${tx}"><i></i>${tx}</span></div>
  <div class="th">${ok?'<canvas width="480" height="270"></canvas>':`<em>${x.on?(x.st=='wait'?'Bağlanıyor…':'Ajans yayınına ulaşılamıyor, yeniden deneniyor'):'Kapalı'}</em>`}</div><div class="vm"><div></div></div>
  <div class="bb"><span class="mt num">${ok&&inf.res?`${inf.res}${inf.fps?' · '+inf.fps+' fps':''}`:''}</span><button class="sw" data-o aria-pressed="${!!x.on}">${x.on?'Açık':'Kapalı'}</button><button data-e>Düzenle</button></div></div>`}).join('');
 for(const x of FD)if(FB[x.id])drawFeed(x.id,FB[x.id]);marks()}
function drawTo(cv,bm){if(!cv||!bm)return;const x=cv.getContext('2d'),W=cv.width,H=cv.height,s=Math.min(W/bm.width,H/bm.height),w=bm.width*s,h=bm.height*s;x.fillStyle='#000';x.fillRect(0,0,W,H);x.drawImage(bm,(W-w)/2,(H-h)/2,w,h)}
function drawFeed(id,bm){drawTo(document.querySelector(`.fd[data-r="${id}"] canvas`),bm);if(ex?.id==id&&$('fdd').open)drawTo($('fdCv'),bm)}
lumen.on('feeds',v=>{const was=Object.fromEntries(FD.map(x=>[x.id,x.st+'|'+x.on+'|'+x.u+'|'+x.n+'|'+JSON.stringify(x.info||{})]));FD=v;
 for(const x of FD)if(!(x.on&&x.st=='ok')&&FB[x.id]){FB[x.id].close?.();delete FB[x.id]}
 if(FD.some(x=>was[x.id]!=x.st+'|'+x.on+'|'+x.u+'|'+x.n+'|'+JSON.stringify(x.info||{})))feeds();
 // Önizlemedeki kutu bağlanınca önizlemeye gelir, koparsa önizlemede bilgi yazar
 if(pw?.k=='r'){const x=fdc(pw.id);if(!x){pw=null;lumen.send('pvClear')}else if(okFeed(x)!=pw.ok){pw.ok=okFeed(x);lumen.send(pw.ok?'pvSet':'pvClear',{id:pw.id,f:null})}}
 if(ex)fdPaint();pwPaint();air()});
let fbBusy={};
lumen.on('feedThumb',async(id,b)=>{if(fbBusy[id])return;fbBusy[id]=1;try{const bm=await createImageBitmap(new Blob([b],{type:'image/jpeg'}));FB[id]?.close?.();FB[id]=bm;if(pane=='r'||ex?.id==id)drawFeed(id,bm)}catch{}fbBusy[id]=0});
lumen.on('feedLv',o=>{if(pane!='r')return;document.querySelectorAll('.fd[data-r] .vm div').forEach(d=>{const x=FD.find(y=>y.id==d.closest('.fd').dataset.r);d.style.width=(x?.on&&x.st=='ok'?Math.round(Math.min(1,o[x.id]||0)*100):0)+'%'})});
// Üstteki “Dosyalar” bilgisi: listelerdeki dosyaların kaçı bulunamıyor
function mfPaint(){const m=F.flatMap(f=>f.c.filter(c=>gone(c)).map(c=>[c,f]));
 $('mfp').innerHTML=m.length?`<h3>Bulunamayan dosyalar (${m.length})</h3><p class="mi">Bu dosyalar bulundukları yerde yok. Silinmiş, taşınmış ya da bulunduğu server kapalı olabilir. Yayına verilmeye çalışılırsa atlanırlar. Program birkaç saniyede bir yeniden bakar; dosya yerine gelince uyarı kendiliğinden kalkar.</p><ul>${m.map(([c,f])=>`<li><b title="${esc(c.n)}">${esc(c.n)}</b><small>Programdaki yeri: ${esc(path(f))}</small><small title="${esc(c.p)}">Dosyanın yeri: ${esc(c.p)}</small><button data-show="${c.id}" data-f="${f.id}">Göster</button></li>`).join('')}</ul>`
  :`<h3>Bütün dosyalar yerinde</h3><p class="mi">Listelerdeki bütün dosyalara ulaşılabiliyor. Program bunu birkaç saniyede bir kontrol eder.</p>`}
function mfPos(){const r=$('hf').getBoundingClientRect(),w=$('mfp').offsetWidth;$('mfp').style.top=(r.bottom+6)+'px';$('mfp').style.left=Math.max(12,Math.min(innerWidth-w-12,r.left+r.width/2-w/2))+'px'}
function mfOpen(v){$('mfp').hidden=!v;$('hf').setAttribute('aria-expanded',v);if(v){mfPaint();mfPos()}}
$('hf').onclick=e=>{e.stopPropagation();mfOpen($('mfp').hidden)};
$('mfp').onclick=e=>{e.stopPropagation();const b=e.target.closest('[data-show]');if(!b)return;mfOpen(false);if(q)srClear();if(pane=='r'){pane='c';feeds()}go2(b.dataset.f);pane='c';all();pick(b.dataset.show);document.querySelector('#list .main')?.scrollIntoView({block:'nearest'})};
addEventListener('click',e=>{if(!$('mfp').hidden&&!e.target.closest('#mfp'))mfOpen(false)});
addEventListener('keydown',e=>{if(e.key=='Escape'&&!$('mfp').hidden){e.stopImmediatePropagation();mfOpen(false);$('hf').focus()}},true);
addEventListener('resize',()=>{if(!$('mfp').hidden)mfPos()});
function files(){if(!$('mfp').hidden)mfPaint();const a=[...new Set(F.flatMap(f=>f.c.map(c=>c.p)))],m=a.filter(p=>miss.has(p)).length;$('hfv').textContent=!a.length?'liste boş':!m?'hepsi yerinde':m==a.length?'hiçbirine ulaşılamıyor':m+' dosya bulunamadı';$('hfv').className=m?'warn':''}
const all=()=>{tabs();list();feeds();air();pwPaint();files()};

// --- Yayın
function send(c,f=cur){if(!c)return;if(c.k=='r'){if(!c.on)return toast('Önce kutuyu aç.');if(c.st!='ok')return toast(`“${c.n}” bağlı değil, yayına verilemez.`);return lumen.send('play',{id:c.id,f:null})}
 if(gone(c))return toast('Bu dosya yerinde bulunamadı, yayına verilemez.');lumen.send('play',{id:c.id,f:c.k=='s'?null:f})}
const vid=()=>live?.k=='v';
function air(){const on=!!live,v=vid(),s=live?.s,r=live?.k=='r';$('air').classList.toggle('on',on);$('air').classList.toggle('lost',r&&s=='lost');
 $('st').textContent=!on?'Boş':r&&s=='lost'?'Görüntü durdu':{end:'Son karede',stop:'İlk karede',pause:'Duraklatıldı'}[s]||'Yayında';
 $('nm').textContent=on?live.n:'ATEM’e siyah gidiyor';
 $('rt').hidden=!(r&&(live.back||s!='lost'&&live.lag));$('rt').textContent=s=='lost'?'Yeniden yayına al':'Canlıya yetiş';
 $('nx').textContent=!on?'Önizlemeden ya da Alt + Space ile yayına ver.':r?(s=='lost'?(live.back?'Ajans yayını geri geldi. Yeniden almak için düğmeye bas.':'Ajans yayını kesildi, son kare ekranda tutuluyor. Bağlantı gelince haber verilecek.'):live.lag?'Gecikme büyüdü. Uygun anda “Canlıya yetiş”e bas.':'Canlı yayın. Sen değiştirene kadar yayında kalır.'):live.k=='s'?'Sen değiştirene kadar yayında kalır.':v&&live.l?'Loop açık, sen değiştirene kadar döner.':v&&set.end=='hold'?'Video bitince son karede kalır.':v&&set.end=='black'?'Video bitince siyaha geçer.':nxt?(v?'Sırada: ':'Sen geçince: ')+nxt.n:'Klasörde sonraki görüntü yok, son kare kalır.';
 $('pause').disabled=!v;$('stop').disabled=!v||s=='stop';$('next').disabled=!nxt;
 const p=v&&s!='play';$('pl').textContent=!p?'Duraklat':s=='pause'?'Devam':'Oynat';$('pi').setAttribute('d',p?'M5 3l12 7-12 7z':'M4 3h4v14H4zM12 3h4v14h-4z');
 $('pause').classList.toggle('act',v&&s=='pause');$('stop').classList.toggle('act',v&&s=='stop');loopBtn();paint();upPaint()}
function paint(){const v=vid(),r=v?Math.max(0,live.o-now):0;
 $('pos').textContent=!live?'00:00':v?ms(Math.floor(now+.02)):live.k=='s'?live.n:live.k=='r'?'Canlı':'Fotoğraf';$('rem').textContent=v?'-'+ms(Math.ceil(r-.02)):'';
 $('left').className='num'+(v||!live?'':' txt');
 // Son saniyelerde kalan süre yanıp söner; loop açık videolarda da
 const soon=v&&r<=(set.warn||10)&&r>0&&live.s=='play';$('rem').classList.toggle('blink',soon&&blink&&!still);
 $('pr').style.width=!live?0:v?Math.max(0,Math.min(1,(now-live.i)/Math.max(.01,live.o-live.i)))*100+'%':'100%'}
lumen.on('status',s=>{const a=live?.id+'|'+live?.f,fresh=s.live?.tok!=live?.tok;live=s.live;nxt=s.next;if(fresh&&vid())now=live.i;if(a!=live?.id+'|'+live?.f){tabs();if(pane=='r')feeds()}marks();air()});
$('rt').onclick=()=>lumen.send('retake');$('pause').onclick=()=>lumen.send('ctl','pause');$('stop').onclick=()=>lumen.send('ctl','stop');$('next').onclick=()=>lumen.send('playNext');
function loopBtn(){const a=loopSel(),v=vid();$('loop').disabled=!a.length&&!v;$('loop').setAttribute('aria-pressed',a.length?a.every(c=>c.l):!!(v&&live.l));$('loop').title=a.length?a.length+' seçili videoya uygulanır':''}
$('loop').onclick=()=>{const a=loopSel();
 if(a.length){const on=!a.every(c=>c.l),n=a.filter(c=>!!c.l!=on).length;a.forEach(c=>c.l=on);save();list();air();pwPaint();toast(on?`${n} videoda loop açıldı${a.length>n?', zaten açık olanlar aynen kaldı':''}.`:`${a.length} videoda loop kapatıldı.`);return}
 const c=F.find(f=>f.id==live.f)?.c.find(c=>c.id==live.id);if(c){c.l=!c.l;save();list();pwPaint()}};

// --- Monitörler: kareler yayın motorundan gelir (1: yayın, 2: önizleme)
const MON={1:$('lvCv'),2:$('pwCv')},monAt={1:0,2:0},monBusy={1:0,2:0};let pwLocal=0;
lumen.on('mon',async(ch,b)=>{if(monBusy[ch]||document.hidden){if(document.hidden)monAt[ch]=performance.now();return}monBusy[ch]=1;try{const bm=await createImageBitmap(new Blob([b],{type:'image/jpeg'}));monAt[ch]=performance.now();
 if(ch==2&&(!pw||pwBlocked()||performance.now()<pwLocal)){bm.close();return}drawTo(MON[ch],bm);bm.close()}catch{}finally{monBusy[ch]=0}});
const blank=cv=>{const x=cv.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,cv.width,cv.height)};blank(MON[1]);blank(MON[2]);

// --- Önizleme (motorun 2. kanalı; sessizdir, yayına gitmez)
let pw=null,pvS=null;// pw: önizlemedeki öğe; pvS: motorun bildirdiği konum ve durum
const pwC=()=>pw&&item(pw.id,pw.k,pw.f);
const pwBlocked=()=>{const c=pwC();return!c||gone(c)||c.k=='r'&&!okFeed(c)};
function pwSet(c,f=cur){if(!c)return;if(pw&&pw.id==c.id&&pw.k==c.k&&pw.f==(c.k=='v'||c.k=='f'?f:null)){marks();return pwPaint()}
 pw={id:c.id,k:c.k,f:c.k=='v'||c.k=='f'?f:null,ok:okFeed(c)};pvS=null;blank(MON[2]);
 if(pwBlocked())lumen.send('pvClear');else lumen.send('pvSet',{id:c.id,f:pw.f});marks();pwPaint()}
function pwClear(){pw=null;pvS=null;lumen.send('pvClear');blank(MON[2]);marks();pwPaint()}
const pT=()=>pvS&&pw&&pvS.id==pw.id?pvS.t:pwC()?.i||0;
function pwPaint(){const c=pwC();if(pw&&!c){pw=null}const has=!!pw,v=c?.k=='v',f=c?.k=='f';$('pw').classList.toggle('on',has);$('pwn').textContent=has?c.n:'Boş';
 $('pwV').hidden=f;$('pwF').hidden=!f;$('pwMon').classList.toggle('crop',f);$('pwSnd').hidden=!(v&&c.a===false);
 if(f){const z=Z(c);$('pzr').value=Math.round(z.s*100);$('pzo').textContent='%'+Math.round(z.s*100);$('pfr').textContent='Fotoğraf'+(c.r?' · '+c.r:'');$('pfFit').setAttribute('aria-pressed',z.fit=='fit');$('pfFill').setAttribute('aria-pressed',z.fit=='fill');$('pfBlur').setAttribute('aria-pressed',z.bg=='blur');$('pfBlur').disabled=z.fit=='fill';$('pfKb').setAttribute('aria-pressed',!!z.kb)}
 const em=!has?'Listeden bir görüntü seç':gone(c)?'Bu dosya yerinde bulunamadı. Silinmiş, taşınmış ya da bulunduğu server kapalı olabilir.':c.k=='r'&&!okFeed(c)?(!c.on?'Kutu kapalı':c.st=='wait'?'Bağlanıyor…':'Ajans yayınına ulaşılamıyor'):'';
 $('pwEm').textContent=em;$('pwEm').hidden=!em;if(em)blank(MON[2]);
 for(const id of ['pwPlay','pwRw','pwIn','pwOut','pwLoop'])$(id).disabled=!v||!!em;$('pwClr').disabled=$('pwClr2').disabled=!has;
 const on=v&&pvS?.id==pw.id&&pvS.s=='play';
 $('pwLoop').setAttribute('aria-pressed',!!(v&&c.l));$('pwPl').textContent=on?'Duraklat':'Oynat';$('pwPi').setAttribute('d',on?'M4 3h4v14H4zM12 3h4v14h-4z':'M5 3l12 7-12 7z');$('pwPlay').classList.toggle('act',on);
 $('ptr').style.visibility=v?'visible':'hidden';const t=pT();
 if(v&&c.d){$('prg').style.left=c.i/c.d*100+'%';$('prg').style.width=(c.o-c.i)/c.d*100+'%';$('phd').style.left=Math.min(1,t/c.d)*100+'%'}
 $('ptp').textContent=v?tc(t):'–';$('pti').textContent=v?ms(c.i):'–';$('pto').textContent=v?ms(c.o):'–';$('ptd').textContent=v?ms(c.o-c.i):has?(c.k=='r'?'Canlı':c.k=='s'?c.n:'Fotoğraf'):'–';takeBtn()}
lumen.on('pvtick',x=>{pvS=x.pv;vuSet(vb2,lv2,pk2,pw&&!pwBlocked()?x.lv:[0,0]);const c=pwC();if(c?.k=='v')pwPaint()});
const pwCut=w=>{const c=pwC();if(c?.k!='v')return;const t=pT();if(w=='i'){if(t<c.o-.2)c.i=t;else return toast('In noktası Out’tan önce olmalı.')}else{if(t>c.i+.2)c.o=Math.min(c.d,t);else return toast('Out noktası In’den sonra olmalı.')}save();list();pwPaint();air()};
$('pwPlay').onclick=()=>lumen.send('pvCtl','toggle');
$('pwRw').onclick=()=>{const c=pwC();if(c?.k!='v')return;if(pvS)pvS={...pvS,t:c.i};lumen.send('pvCtl','seek',c.i);pwPaint()};
$('pwIn').onclick=()=>pwCut('i');$('pwOut').onclick=()=>pwCut('o');
$('pwLoop').onclick=()=>{const c=pwC();if(c?.k!='v')return;c.l=!c.l;save();list();pwPaint();air()};
$('pwClr').onclick=$('pwClr2').onclick=()=>{one(null);pwClear()};
{let lastSk=0,skT;const sk=e=>{const c=pwC();if(c?.k!='v'||!c.d)return;const r=$('ptr').getBoundingClientRect(),t=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*c.d;if(pvS)pvS={...pvS,t,s:'pause'};pwPaint();
  clearTimeout(skT);const go=()=>{lastSk=performance.now();lumen.send('pvCtl','seek',t)};if(performance.now()-lastSk>80)go();else skT=setTimeout(go,90)};
 $('ptr').onpointerdown=e=>{$('ptr').setPointerCapture(e.pointerId);sk(e)};$('ptr').onpointermove=e=>{if(e.buttons)sk(e)}}

// --- Fotoğraf: kendi en-boy oranıyla sığdır ya da doldur; isteğe bağlı bulanık kenar ve yavaş yakınlaşma
const Z=c=>c.z=Object.assign({s:1,x:0,y:0,fit:'fit',bg:'black',kb:false},c.z||{});
const plain=z=>Math.abs(z.s-1)<.001&&!z.x&&!z.y&&z.fit=='fit'&&z.bg=='black';
const IM={};function img(p){if(!IM[p]){const i=new Image;i.decoding='async';i.src=url(p);IM[p]=i}return IM[p]}
function photoDraw(x,im,z,W,H){const iw=im.naturalWidth,ih=im.naturalHeight;x.fillStyle='#000';x.fillRect(0,0,W,H);if(!iw)return;const cov=z.fit=='fill',a=iw/ih,R=W/H;
 if(!cov&&z.bg=='blur'&&Math.abs(a-R)>.02){const f=Math.max(W/iw,H/ih)*1.15;x.save();x.filter=`blur(${Math.round(W/60)}px) brightness(.55)`;x.drawImage(im,(W-iw*f)/2,(H-ih*f)/2,iw*f,ih*f);x.restore()}
 const f=(cov?Math.max(W/iw,H/ih):Math.min(W/iw,H/ih))*z.s,dw=iw*f,dh=ih*f;x.imageSmoothingQuality='high';x.drawImage(im,(W-dw)/2+z.x*W,(H-dh)/2+z.y*H,dw,dh)}
async function drawLocal(cv,c){const im=img(c.p);if(!im.complete)try{await im.decode()}catch{return}photoDraw(cv.getContext('2d'),im,Z(c),cv.width,cv.height)}
const zT={};
function setZ(c,z){Object.assign(Z(c),z);c.z.s=Math.max(.5,Math.min(3,c.z.s));
 if(pwC()===c){pwLocal=performance.now()+1500;drawLocal(MON[2],c)}if(pv?.c===c)pvp();pwPaint();
 clearTimeout(zT[c.id]);zT[c.id]=setTimeout(()=>zsave(c),350)}
// Yayında ve önizlemede kullanılacak hali yayın boyutunda çizilip kaydedilir; orijinal dosya değişmez
async function zsave(c){delete zT[c.id];const z=Z(c);if(plain(z)){if(c.zf){delete c.zf}save();return}
 try{const im=img(c.p);if(!im.complete)await im.decode();const M=MW(),cv=document.createElement('canvas');cv.width=M.w;cv.height=M.h;photoDraw(cv.getContext('2d'),im,z,M.w,M.h);
  const b=await new Promise(r=>cv.toBlob(r,'image/png'));c.zf=await lumen.call('zoomfile',new Uint8Array(await b.arrayBuffer()));pwLocal=performance.now()+700;save()}catch(e){toast('Fotoğrafın yayın hali hazırlanamadı.')}}
$('pzr').oninput=e=>setZ(pwC(),{s:e.target.value/100});
$('pfFit').onclick=()=>setZ(pwC(),{fit:'fit',s:1,x:0,y:0});$('pfFill').onclick=()=>setZ(pwC(),{fit:'fill',s:1,x:0,y:0});
$('pfBlur').onclick=()=>{const c=pwC();setZ(c,{bg:Z(c).bg=='blur'?'black':'blur'})};
$('pfKb').onclick=()=>{const c=pwC();Z(c).kb=!c.z.kb;pwPaint();save()};
{let d=null;const P=$('pwMon');P.onpointerdown=e=>{const c=pwC();if(c?.k!='f'||pwBlocked())return;P.setPointerCapture(e.pointerId);d={x:e.clientX,y:e.clientY,z:{...Z(c)}}};
 P.onpointermove=e=>{if(!d)return;const r=P.getBoundingClientRect();setZ(pwC(),{x:d.z.x+(e.clientX-d.x)/r.width,y:d.z.y+(e.clientY-d.y)/r.height})};
 P.onpointerup=P.onpointercancel=()=>d=null;P.onwheel=e=>{const c=pwC();if(c?.k!='f'||pwBlocked())return;e.preventDefault();setZ(c,{s:Z(c).s*(e.deltaY<0?1.06:1/1.06)})}}

// --- Ortadaki düğme ve Alt+Space: önizlemedekini In noktasından yayına verir
const ready=()=>!!pw&&!pwBlocked();
function takeBtn(){$('take').disabled=!ready();const c=pwC();$('tk').textContent=!pw?'Listeden bir görüntü seç':c?.n||'';const v=c?.k=='v';$('tkw').hidden=!v;if(v)$('tkw').textContent=c.i>0.05?'In noktasından ('+ms(c.i)+') başlar':'Baştan başlar'}
function take(){if(!ready())return;send(pwC(),pw.f)}
$('take').onclick=take;
$('trn').onclick=e=>{const b=e.target.closest('button');if(b)put({trans:b.dataset.v})};
const dlgOpen=()=>['ay','fdd','nk','hk'].some(id=>$(id).open);
function doAir(){if(dlgOpen())return;if(pv){const c=pv.c,f=pv.f;$('pv').close();send(c,f);return}take()}
lumen.on('air',doAir);

// --- Ses göstergeleri, DeckLink ve ses denetimi
const vb=[...document.querySelectorAll('#vu div')],vb2=[...document.querySelectorAll('#vu2 div')],lv=[0,0],pk=[0,0],lv2=[0,0],pk2=[0,0],vt={};
function vuSet(bars,L,P,x){const k=bars==vb?1:2,n=performance.now(),dt=Math.min(.3,(n-(vt[k]||n))/1000);vt[k]=n;
 bars.forEach((b,i)=>{const v=x[i]||0;L[i]=v>L[i]?v:Math.max(v,L[i]-dt*.9);P[i]=Math.max(L[i],P[i]-dt*.2);b.firstChild.style.height=(1-L[i])*100+'%';b.lastChild.style.bottom=P[i]*100+'%';b.lastChild.hidden=P[i]<.01})}
let quiet=0,lastTick=performance.now(),rawLv=[0,0];
lumen.on('tick',t=>{if(t.t!=null)now=t.t;rawLv=t.lv||[0,0];vuSet(vb,lv,pk,rawLv);paint()});
const hasSnd=()=>!!live&&live.s=='play'&&(live.k=='v'&&live.a!==false||live.k=='r');
function checks(){const n=performance.now(),dt=Math.min(1,(n-lastTick)/1000);lastTick=n;fvSend();
 const fm=MW().n,dl=health.dl,O=set.out||{},hs=health.outs||{};const on=[['dl','DeckLink'],['hdmi','HDMI'],['ndi','NDI']].filter(([k])=>O[k]?.on);
 $('hdv').textContent=dl=='wait'?'bağlanıyor':dl=='bad'?(health.name?health.name+' yanıt vermiyor':'yanıt vermiyor, yeniden bağlanıyor'):on.map(([,n])=>n).join(', ')+', '+fm;$('hdv').className=dl=='ok'?'':dl=='wait'?'mute':'bad';$('hdl').title=health.why||'Program açık çıkışların çalıştığını birkaç saniyede bir kontrol eder.';
 const exp=hasSnd(),lvl=Math.max(...rawLv);quiet=exp&&lvl<.02?quiet+dt:0;const warn=quiet>=3;
 const t=!live?'yayın yok':!exp?(live.s!='play'?'durduruldu':live.k=='v'?'dosyada ses yok':live.k=='f'?'fotoğraf, ses yok':'bu görüntüde ses yok'):warn?'yayında ses yok':'geliyor';
 if($('hsv').textContent!=t){$('hsv').textContent=t;$('hsv').className=warn?'warn':exp?'':'mute'}
 const card=/DeckLink kartı/.test(health.why||''),o=health.out;
 const a=dl=='bad'&&o=='hdmi'?['bad','Ekran kartından HDMI çıkışı açılamadı. Seçili ekranın bağlı ve açık olduğundan emin ol; Ayarlar → Çıkışlar’dan kontrol et.']:dl=='bad'&&o=='ndi'?['bad',/Runtime/.test(health.why)?'NDI çıkışı açık ama bu bilgisayarda NDI Runtime kurulu değil. ndi.video adresinden indirip kurduktan sonra programı yeniden başlat.':'NDI çıkışı açılamadı. Ayarlar → Çıkışlar’dan kontrol et.']:dl=='bad'?['bad',card?'DeckLink kartına bağlanılamadı. Başka bir yayın programı açıksa kapat; Blackmagic Desktop Video sürücüsünün kurulu olduğundan emin ol. Program yeniden bağlanmayı deniyor.':'DeckLink çıkışı yanıt vermiyor. Yayın gitmiyor olabilir. Program yeniden bağlanmayı deniyor; ATEM’deki görüntüyü kontrol et.']:warn?['warn',live.k=='r'?'Ajans yayınından 3 saniyedir ses gelmiyor. Ajansın sesi kesilmiş olabilir.':'Yayındaki videodan 3 saniyedir ses çıkmıyor. Dosyanın bu bölümü sessiz olabilir; sorun sürerse dosyayı kontrol et.']:null;
 $('alrt').hidden=!a;if(a){$('alrt').className=a[0];$('alrt').textContent=a[1]}
 // Motordan 3 saniyedir kare gelmiyorsa yayın ekranında bilgi yazar
 const st=dl!='wait'&&n-monAt[1]>3000;$('lvEm').hidden=!st;if(st){$('lvEm').textContent='Yayın motorundan görüntü gelmiyor';blank(MON[1])}}
setInterval(checks,250);
lumen.on('health',h=>{const was=health;health=h;if(h.dl=='ok'&&was.dl=='bad'&&$('alrt').classList.contains('bad'))toast((was.name||'Çıkış')+' yeniden çalışıyor.');checks();if($('ay').open&&!document.querySelector('#ay .sp[data-p=out]').hidden)outPaint()});
lumen.on('cpu',({all:c,mine:m})=>{$('cv').textContent='%'+c;$('cb').style.width=c+'%';$('cpu').classList.toggle('hot',c>=80);$('cm').textContent=m==null?'–':'%'+m;$('cpu').title=`Bilgisayarın toplam işlemci kullanımı %${c}`+(m==null?'':`, bunun %${m}’i Lumen Playout`)});
lumen.on('toast',s=>toast(s));
lumen.on('missing',m=>{miss=new Set(m);list();files();pwPaint();if(pw&&pw.k!='r'&&pw.k!='s'){const c=pwC();if(c&&!gone(c)&&!pvS)lumen.send('pvSet',{id:c.id,f:pw.f})}});
lumen.on('engine',o=>{eng=o});
// Yanıp sönme: yarım saniye açık, yarım saniye kapalı
setInterval(()=>{const b=Date.now()%1000<500;if(b==blink)return;blink=b;document.querySelectorAll('.fd .dot').forEach(d=>d.classList.toggle('blink',blink&&!still));paint()},100);

// --- Renk çubuğu ve Siyah
$('src').innerHTML=SR.map(x=>`<button data-r="${x.id}"><span class="th">${x.id=='s1'?`<span class="bars">${BARS.map(c=>`<i style="background:${c}"></i>`).join('')}</span>`:''}</span>${x.n}</button>`).join('');
$('src').onclick=e=>{const b=e.target.closest('button');if(b){pane='s';srs=b.dataset.r;marks();pwSet(clip())}};
$('lvb').onclick=()=>{if(q)srClear();pane='r';srs=srs&&FD.some(x=>x.id==srs)?srs:FD[0].id;tabs();feeds();marks()};
// Kutunun görüntüsü sürekli yenilendiği için seçim, tıklama bitmeden, fareye basıldığı anda yapılır
$('feeds').onpointerdown=e=>{if(e.button||e.target.closest('button'))return;const d=e.target.closest('[data-r]');if(!d)return;const x=fdc(d.dataset.r);if(!x)return;pane='r';srs=x.id;pwSet(x)};
$('feeds').onclick=e=>{const d=e.target.closest('[data-r]');if(!d)return;const x=FD.find(y=>y.id==d.dataset.r);pane='r';srs=x.id;
 if(e.target.closest('[data-e]'))return edit(x);
 if(e.target.closest('[data-o]')){if(live?.id==x.id&&x.on)return toast('Yayındaki canlı yayın kapatılamaz. Önce başka bir görüntüye geç.');lumen.send('feedOn',x.id,!x.on);return}
 marks()};
let ex=null;function edit(x){if(live?.id==x.id)return toast('Yayındaki canlı yayın değiştirilemez. Önce başka bir görüntüye geç.');ex=x;$('fn1').value=x.n||'';$('fu1').value=x.u||'';$('fm1').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v==(x.m||'mid')));$('fx').hidden=!x.u;fdPaint();$('fdd').showModal();fvSend();$(x.u?'fn1':'fu1').focus()}
function fdPaint(){if(!ex)return;const x=FD.find(y=>y.id==ex.id)||ex,ok=x.u&&x.on&&x.st=='ok';const m=ok?'':!x.u?'Adresi kaydedip kutuyu açınca görüntü burada görünür':!x.on?'Kutu kapalı':x.st=='wait'?'Bağlanıyor…':'Ajans yayınına ulaşılamıyor';$('fdEm').textContent=m;$('fdEm').hidden=!m;if(!ok)blank($('fdCv'));else if(FB[x.id])drawTo($('fdCv'),FB[x.id])}
$('fm1').onclick=e=>{const b=e.target.closest('button');if(b)$('fm1').querySelectorAll('button').forEach(y=>y.setAttribute('aria-pressed',y==b))};
$('fc').onclick=()=>$('fdd').close();$('fdd').onclose=()=>{ex=null;fvSend()};
$('fk').onclick=()=>{const u=$('fu1').value.trim();if(u&&!/^(rtmps?|srt):\/\/\S+$/i.test(u)){toast('Adres rtmp://, rtmps:// ya da srt:// ile başlamalı.');return}const nw=!ex.u&&u,id=ex.id;
 lumen.send('feedEdit',id,{n:$('fn1').value,u,m:$('fm1').querySelector('[aria-pressed=true]')?.dataset.v||'mid'});$('fdd').close();if(nw)setTimeout(()=>lumen.send('feedOn',id,true),50)};
$('fx').onclick=()=>{if(pw?.k=='r'&&pw.id==ex.id)pwClear();lumen.send('feedEdit',ex.id,{n:'',u:'',m:'mid'});$('fdd').close()};

// --- Ayrıntılı kesme penceresi (çift tık)
const IMG=/\.(jpe?g|png|webp|bmp|gif|tiff?)$/i,url=p=>p.startsWith('\\\\')?'file:'+p.replace(/\\/g,'/').split('/').map(encodeURIComponent).join('/'):'file:///'+p.replace(/\\/g,'/').split('/').map((x,i)=>i==0&&/^[a-z]:$/i.test(x)?x:encodeURIComponent(x)).join('/').replace(/^\//,'');
let pt;
function open(c,f=cur){if(!c||c.k=='s'||c.k=='r')return;if(gone(c))return toast('Bu dosya yerinde bulunamadı, açılamaz.');const v=c.k=='v';
 pv={c,f,m:null};$('pn').textContent=c.n;$('vid').hidden=!v;$('fot').hidden=v;$('pvMon').classList.toggle('crop',!v);
 if(v){const m=document.createElement('video');m.muted=true;m.src=url(c.p);pv.m=m;$('pvMon').replaceChildren(m);m.addEventListener('loadedmetadata',()=>{m.currentTime=c.i;m.play().catch(()=>{})},{once:true});
  m.addEventListener('error',()=>{const e=document.createElement('em');e.textContent='Bu video bu pencerede gösterilemiyor, ama In ve Out’u önizlemede ayarlayabilirsin. Yayında sorun olmaz.';$('pvMon').append(e)},{once:true});pt=setInterval(pvp,40)}
 else{const cv=document.createElement('canvas');cv.width=960;cv.height=540;const fr=document.createElement('div');fr.className='fr';$('pvMon').replaceChildren(cv,fr);pv.cv=cv}
 pvp();$('pv').showModal();$(v?'pp':'pc').focus()}
function pvp(){if(!pv)return;const{c,m}=pv;
 if(c.k=='f'){Z(c);$('zr').value=Math.round(c.z.s*100);$('zo').textContent='%'+Math.round(c.z.s*100);drawLocal(pv.cv,c);return}
 const t=m.currentTime;if(!m.paused&&t>=c.o){m.pause();m.currentTime=c.o}
 $('rg').style.left=c.i/c.d*100+'%';$('rg').style.width=(c.o-c.i)/c.d*100+'%';$('hd').style.left=Math.min(1,t/c.d)*100+'%';
 $('ti').textContent=tc(c.i);$('to').textContent=tc(c.o);$('tp').textContent=tc(t);$('pp').textContent=m.paused?'Oynat':'Duraklat'}
const cut=w=>{const{c,m}=pv,t=m.currentTime;m.pause();if(w=='i'){if(t<c.o-.2)c.i=t;else return toast('In noktası Out’tan önce olmalı.')}else if(t>c.i+.2)c.o=t;else return toast('Out noktası In’den sonra olmalı.');pvp();save()};
const jump=t=>{const{c,m}=pv;m.pause();m.currentTime=Math.max(0,Math.min(c.d,t));pvp()};
$('pp').onclick=()=>{const{c,m}=pv;if(m.paused){if(m.currentTime>=c.o-.05)m.currentTime=c.i;m.play().catch(()=>{})}else m.pause();pvp()};
$('si').onclick=()=>cut('i');$('so').onclick=()=>cut('o');$('rs').onclick=()=>{pv.c.i=0;pv.c.o=pv.c.d;pvp();save()};
const seek=e=>{const r=$('tr').getBoundingClientRect();jump((e.clientX-r.left)/r.width*pv.c.d)};
$('tr').onpointerdown=e=>{$('tr').setPointerCapture(e.pointerId);seek(e)};$('tr').onpointermove=e=>{if(e.buttons)seek(e)};
$('pc').onclick=()=>$('pv').close();$('pg').onclick=()=>{const c=pv.c,f=pv.f;$('pv').close();send(c,f)};
$('zr').oninput=e=>setZ(pv.c,{s:e.target.value/100});$('zf').onclick=()=>setZ(pv.c,{fit:'fit',s:1,x:0,y:0});$('zd').onclick=()=>setZ(pv.c,{fit:'fill',s:1,x:0,y:0});$('zs').onclick=()=>setZ(pv.c,{fit:'fit',bg:'black',s:1,x:0,y:0});
{let d=null;const P=$('pvMon');P.onpointerdown=e=>{if(pv?.c.k!='f')return;P.setPointerCapture(e.pointerId);d={x:e.clientX,y:e.clientY,z:{...Z(pv.c)}}};
 P.onpointermove=e=>{if(!d)return;const r=P.getBoundingClientRect();setZ(pv.c,{x:d.z.x+(e.clientX-d.x)/r.width,y:d.z.y+(e.clientY-d.y)/r.height})};P.onpointerup=P.onpointercancel=()=>d=null;
 P.onwheel=e=>{if(pv?.c.k!='f')return;e.preventDefault();setZ(pv.c,{s:Z(pv.c).s*(e.deltaY<0?1.06:1/1.06)})}}
$('pv').onclose=()=>{clearInterval(pt);if(pv?.m){pv.m.pause();pv.m.removeAttribute('src');pv.m.load()}$('pvMon').replaceChildren();pv=null;list();air();pwPaint()};

// --- Seçim ve fare
const pick=id=>{one(id);marks();pwSet(clip())};
const range=id=>{const a=fo().c.map(c=>c.id),i=a.indexOf(anc),j=a.indexOf(id);mk=new Set(a.slice(Math.min(i<0?j:i,j),Math.max(i,j)+1));sel=id;marks();pwSet(clip())};
const toggle=id=>{if(mk.has(id)&&mk.size>1){mk.delete(id);if(sel==id)sel=[...mk].pop()}else{mk.add(id);sel=anc=id}marks();pwSet(clip())};
$('side').addEventListener('pointerdown',e=>{if(e.target.closest('#lvb,#dvb'))return;if(pane=='r'){pane='f';feeds()}pane='f';marks()});$('box').addEventListener('pointerdown',e=>{if(pane=='r')return;pane='c';marks()});
$('list').onclick=e=>{if(q){const g=e.target.closest('li[data-go]');if(g){const id=g.dataset.go;srClear();go2(id);all();return}
  const l=e.target.closest('li[data-c]');if(!l)return;const f=F.find(x=>x.id==l.dataset.sf),c=f?.c.find(x=>x.id==l.dataset.c);if(!c)return;
  if(e.target.closest('[data-l]')){c.l=!c.l;save();list();air();pwPaint();return}
  pane='c';sf=f.id;one(c.id);marks();pwSet(c,f.id);return}
 const d=e.target.closest('li[data-d]');if(d){pane='c';dsel=d.dataset.d;one(null);document.querySelectorAll('#list li.dir').forEach(x=>x.classList.toggle('dsel',x==d));marks();return}
 dsel=null;document.querySelector('#list li.dsel')?.classList.remove('dsel');const l=e.target.closest('li[data-c]');if(!l)return;const id=l.dataset.c,c=fo().c.find(c=>c.id==id);
 if(e.target.closest('[data-l]')){c.l=!c.l;save();list();air();pwPaint();return}
 if(e.shiftKey)return range(id);
 if(e.ctrlKey||e.metaKey)return toggle(id);
 pick(id)};
const V={n:(a,b)=>a.n.localeCompare(b.n,'tr',{numeric:true}),k:(a,b)=>(a.k=='f')-(b.k=='f')||V.n(a,b),d:(a,b)=>(a.k=='f'?1e9:a.o-a.i)-(b.k=='f'?1e9:b.o-b.i)||V.n(a,b)};
$('hdr').onclick=e=>{const k=e.target.closest('[data-s]')?.dataset.s;if(!k)return;const f=fo(),u=snap(),d=f.srt?.k==k?-f.srt.d:1;f.c=[...f.c].sort((a,b)=>V[k](a,b)*d);f.srt={k,d};save();list();air();toast('Liste sıralandı. Yayın da bu sırayı izler.',u)};
// Mac'te Ctrl + tık sağ tık sayılır; listede ve klasörlerde çoklu seçim olarak çalışsın
$('list').oncontextmenu=e=>{const l=e.target.closest('li[data-c]');if(!l||!e.ctrlKey)return;e.preventDefault();pane='c';toggle(l.dataset.c)};
$('tabs').oncontextmenu=e=>{const b=e.target.closest('button[data-f]');if(!b||!e.ctrlKey)return;e.preventDefault();if(pane=='r'){pane='f';feeds()}pane='f';const id=b.dataset.f,t=new Set(fs);if(t.has(id)&&t.size>1){t.delete(id);if(cur==id)go2([...t].pop())}else{t.add(id);go2(id)}fs=t;all()};
$('list').ondblclick=e=>{if(q){const l=e.target.closest('li[data-c]');if(l&&!e.target.closest('button')){const c=clip();if(c)open(c,sf)}return}const d=e.target.closest('li[data-d]');if(d){go2(d.dataset.d);all();return}const l=e.target.closest('li[data-c]');if(l&&!e.ctrlKey&&!e.shiftKey&&!e.target.closest('button')){pick(l.dataset.c);open(clip())}};
let drag=null,dragF=null;
const clearDrop=()=>{document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));$('sideh').classList.remove('dz','drop')};
// Klasör taşıma: bir klasörü başka bir klasörün üstüne bırakınca onun içine girer; “Klasörler” başlığına bırakınca en üste çıkar
function moveF(id,to){const f=F.find(x=>x.id==id);to=to||null;if(!f||(f.p||null)==to)return;if(to&&!set.nest)return toast('Klasör içinde klasör kapalı. Ayarlar → Genel’den açabilirsin.');
 if(to==id||desc(id).some(x=>x.id==to))return toast('Bir klasör kendi içine taşınamaz.');
 const u=snap(),T=F.find(x=>x.id==to);f.p=to;if(T)T.open=true;save();all();toast('“'+f.n+'” '+(T?'“'+T.n+'” klasörünün içine':'en üste')+' taşındı.',u)}
$('tabs').ondragstart=e=>{const b=e.target.closest('button[data-f]');if(!b)return;dragF=b.dataset.f;drag=null;e.dataTransfer.setData('text/plain','x');$('sideh').classList.add('dz')};
$('tabs').ondragend=()=>{dragF=null;clearDrop()};
$('sideh').ondragover=e=>{if(!dragF)return;e.preventDefault();$('sideh').classList.add('dz','drop')};
$('sideh').ondragleave=()=>$('sideh').classList.remove('drop');
$('sideh').ondrop=e=>{e.preventDefault();const id=dragF;dragF=null;clearDrop();if(id)moveF(id,null)};
$('list').ondragstart=e=>{const dd=e.target.closest('li[data-d]');if(dd){dragF=dd.dataset.d;drag=null;e.dataTransfer.setData('text/plain','x');$('sideh').classList.add('dz');return}drag=e.target.closest('li[data-c]')?.dataset.c;if(!drag){e.preventDefault();return}e.dataTransfer.setData('text/plain','x')};
$('list').ondragover=e=>{e.preventDefault();document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));if(!isFile(e))e.target.closest('li')?.classList.add('drop')};
// Görüntüleri bir klasöre sürükleyip bırakınca o klasöre taşınır
function moveTo(fid){const f=fo(),g=mk.has(drag)?mk:new Set([drag]),to=F.find(x=>x.id==fid);if(!to||to==f)return;const mv=f.c.filter(c=>g.has(c.id));if(mv.some(c=>c.id==live?.id&&live?.f==f.id))return toast('Yayındaki görüntü taşınamaz.');
 const u=snap();f.c=f.c.filter(c=>!g.has(c.id));to.c=[...to.c,...mv];to.srt=null;if(pw&&pw.f==f.id&&mv.some(c=>c.id==pw.id))pw.f=to.id;one(null);save();all();toast((mv.length>1?mv.length+' görüntü':mv[0].n)+' “'+to.n+'” klasörüne taşındı.',u)}
$('tabs').ondragover=e=>{if(!drag&&!dragF)return;e.preventDefault();document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));e.target.closest('button[data-f]')?.classList.add('drop')};
$('tabs').ondragleave=e=>{e.target.closest('button[data-f]')?.classList.remove('drop')};
$('tabs').ondrop=e=>{e.preventDefault();const b=e.target.closest('button[data-f]');clearDrop();if(b&&dragF)moveF(dragF,b.dataset.f);else if(b&&drag)moveTo(b.dataset.f);drag=null;dragF=null};
$('list').ondragend=()=>{drag=null;dragF=null;clearDrop()};
$('list').ondrop=e=>{if(isFile(e))return;e.preventDefault();e.stopPropagation();const dd=e.target.closest('li[data-d]');if(dragF){const id=dragF;dragF=null;clearDrop();if(dd)moveF(id,dd.dataset.d);return}if(dd&&drag){clearDrop();moveTo(dd.dataset.d);drag=null;return}const f=fo(),to=e.target.closest('li')?.dataset.c;if(!drag)return;const g=mk.has(drag)?mk:new Set([drag]);if(g.has(to))return;
 const mv=f.c.filter(c=>g.has(c.id)),re=f.c.filter(c=>!g.has(c.id)),j=re.findIndex(c=>c.id==to);re.splice(j<0?re.length:j,0,...mv);f.c=re;f.srt=null;clearDrop();save();list();air()};
const name=f=>{const b=document.querySelector(`[data-f="${f.id}"]`);if(!b)return;const i=document.createElement('input');i.value=f.n;i.maxLength=30;i.setAttribute('aria-label','Klasör adı');b.replaceWith(i);i.focus();i.select();let done;
 const end=k=>{if(done)return;done=1;if(k&&i.value.trim())f.n=i.value.trim();save();tabs()};i.onblur=()=>end(1);i.onkeydown=e=>{e.stopPropagation();if(e.key=='Enter')end(1);if(e.key=='Escape')end(0)}};
$('tabs').onclick=e=>{const tw=e.target.closest('[data-t]');if(tw){const f=F.find(x=>x.id==tw.dataset.t);f.open=!f.open;save();tabs();return}const b=e.target.closest('button[data-f]');if(!b)return;if(q){q='';sf=null;$('srch').value=''}if(pane=='r'){pane='f';feeds()}
 const id=b.dataset.f;
 if(e.ctrlKey||e.metaKey){const t=new Set(fs);if(t.has(id)&&t.size>1){t.delete(id);if(cur==id)go2([...t].pop())}else{t.add(id);go2(id)}fs=t;return all()}
 if(e.shiftKey){const a=visF().map(([f])=>f.id),i=a.indexOf(cur),j=a.indexOf(id);fs=new Set(a.slice(Math.min(i,j),Math.max(i,j)+1));return all()}
 go2(id);all();if(e.detail==2)name(fo())};
$('ren').onclick=()=>name(fo());
$('fn').onclick=e=>{const b=e.target.closest('[data-go]');if(b){go2(b.dataset.go);all()}};
function nestUi(){$('sub').hidden=!set.nest;list()}
$('sub').onclick=()=>{if(!set.nest)return;const f={id:uid('f'),n:'Yeni klasör',p:cur,open:false,c:[]};fo().open=true;F.push(f);save();tabs();list();name(f)};
$('nf').onclick=()=>{const f={id:uid('f'),n:'Yeni klasör',p:null,open:false,c:[]};F.push(f);go2(f.id);save();all();name(f)};
// Klasör silinince içindeki alt klasörler de silinir (Geri al ile hepsi geri gelir)
function delF(ids=fs){const g=F.filter(f=>ids.has(f.id));if(!g.length)return;const out=new Set(g.flatMap(f=>[f,...desc(f.id)]).map(f=>f.id));
 if(live?.f&&out.has(live.f))return toast('Yayındaki görüntünün klasörü silinemez.');if(!F.some(f=>!f.p&&!out.has(f.id)))return toast('En az bir klasör kalmalı.');
 const u=snap(),par=g[0].p&&!out.has(g[0].p)?g[0].p:null,subs=out.size-g.length;F=F.filter(f=>!out.has(f.id));if(pw?.f&&out.has(pw.f))pwClear();
 go2(par||(out.has(cur)?kids(null)[0].id:cur));save();all();toast((g.length>1?g.length+' klasör':g[0].n+' klasörü')+(subs?` ve içindeki ${subs} alt klasör`:'')+' silindi. Dosyaların kendisine dokunulmadı.',u)}
$('del').onclick=()=>delF();
function remove(){const f=fo(),g=f.c.filter(c=>mk.has(c.id));if(!g.length)return;if(g.some(c=>c.id==live?.id&&live?.f==f.id))return toast('Yayındaki görüntü listeden çıkarılamaz.');
 const u=snap(),i=f.c.indexOf(g[0]);f.c=f.c.filter(c=>!mk.has(c.id));one((f.c[i]||f.c[f.c.length-1])?.id);save();all();if(clip())pwSet(clip());else if(pw?.f==f.id&&g.some(c=>c.id==pw.id))pwClear();
 toast((g.length>1?g.length+' görüntü':g[0].n)+' listeden çıkarıldı. Dosyanın kendisine dokunulmadı.',u)}
const dup=c=>({...c,id:uid('c')});
const tree=f=>({n:f.n,c:f.c.map(c=>({...c})),k:kids(f.id).map(tree)});
function copy(){if(pane=='f'){const g=F.filter(f=>fs.has(f.id));cb={t:'f',a:g.map(tree)};toast((g.length>1?g.length+' klasör':g[0].n+' klasörü')+' kopyalandı. Ctrl+V ile yapıştır.')}
 else{const g=fo().c.filter(c=>mk.has(c.id));if(!g.length)return;cb={t:'c',a:g.map(c=>({...c}))};toast((g.length>1?g.length+' görüntü':g[0].n)+' kopyalandı. Hedef klasöre geçip Ctrl+V ile yapıştır.')}}
function paste(){if(!cb)return;const u=snap(),n=cb.a.length;
 if(cb.t=='c'){const f=fo(),a=cb.a.map(dup);f.c=[...f.c,...a];f.srt=null;sel=anc=a[0].id;mk=new Set(a.map(c=>c.id));pane='c';save();all();document.querySelector('#list li:last-child')?.scrollIntoView({block:'nearest'});toast(n+' görüntü “'+f.n+'” klasörüne yapıştırıldı.',u)}
 else{const mk2=(x,p,top)=>{const f={id:uid('f'),n:x.n+(top?' kopya':''),p,open:false,c:x.c.map(dup)};F.push(f);(x.k||[]).forEach(y=>mk2(y,f.id,false));return f};const par=fo().p||null,a=cb.a.map(x=>mk2(x,par,true));go2(a[0].id);fs=new Set(a.map(f=>f.id));pane='f';save();all();toast(n+' klasör yapıştırıldı.',u)}}
$('rm').onclick=remove;$('undo').onclick=()=>{back?.();$('toast').hidden=true};

// --- Dosya ekleme: süre, çözünürlük ve ses kanalı motorun ffprobe'uyla okunur; dosya kopyalanmaz
async function probe(p){const n=p.split(/[\\/]/).pop(),c={id:uid('c'),n,p,k:'v',d:0,i:0,o:0,l:false};
 const x=await lumen.call('probe',p);if(!x||!x.w)throw Error('görüntü yok');c.r=x.w+'×'+x.h;
 if(IMG.test(p)||x.d<.2&&!x.a)c.k='f';else{if(!(x.d>0))throw Error('süre yok');c.d=c.o=x.d;c.a=x.a}
 const t=await lumen.call('thumbgen',p,c.k=='v'?Math.min(1,c.d/4):0);if(t){thumbs[p]=t;lumen.send('thumb',p,t)}return c}
let adding=false;
async function add(paths){if(!paths?.length)return;if(adding)return toast('Önceki dosyalar hâlâ ekleniyor.');adding=true;const u=snap(),f=fo(),no=[],ok=[];
 try{for(const[i,p]of paths.entries()){if(paths.length>3)toast(`Ekleniyor: ${i+1} / ${paths.length}`);try{const c=await probe(p);ok.push(c);f.c.push(c);f.srt=null;if(f==fo())list();tabs()}catch{no.push(p.split(/[\\/]/).pop())}}}finally{adding=false}
 if(ok.length){if(f==fo()){one(ok[0].id);pane='c'}save();all();if(f==fo())pwSet(clip())}
 toast((ok.length?ok.length+' görüntü eklendi.':'')+(no.length?` Eklenemedi, biçimi desteklenmiyor olabilir: ${no.slice(0,3).join(', ')}${no.length>3?' ve '+(no.length-3)+' dosya daha':''}.`:''),ok.length?u:null)}
$('add').onclick=async()=>add(await lumen.call('pick'));
const isFile=e=>e.dataTransfer?.types.includes('Files');
addEventListener('dragover',e=>{if(isFile(e)){e.preventDefault();$('box').classList.add('file')}});addEventListener('dragleave',e=>{if(!e.relatedTarget)$('box').classList.remove('file')});
addEventListener('drop',e=>{$('box').classList.remove('file');if(isFile(e)){e.preventDefault();add([...e.dataTransfer.files].map(lumen.pathOf).filter(Boolean))}});
// Eski listelerdeki görüntülerin çözünürlüğü, ses kanalı ve küçük resmi arka planda, sırayla okunur
let fillBusy=false;async function fill2(){if(fillBusy)return;fillBusy=true;let n=0;try{for(;;){const c=F.flatMap(f=>f.c).find(c=>!c.np&&!miss.has(c.p)&&(!c.r||c.k=='v'&&c.a===undefined||!thumbs[c.p]));if(!c)break;
 const x=await lumen.call('probe',c.p);if(x){if(x.w)c.r=x.w+'×'+x.h;if(c.k=='v')c.a=x.a}else c.np=1;
 if(!thumbs[c.p]&&!c.np){const t=await lumen.call('thumbgen',c.p,c.k=='v'?Math.min(1,(c.d||4)/4):0);if(t){thumbs[c.p]=t;lumen.send('thumb',c.p,t)}else c.np=1}
 if(++n%5==0){save();list()}await new Promise(r=>setTimeout(r,120))}}finally{fillBusy=false;if(n){save();list();pwPaint()}}}

// --- Ayarlar
const segs={thm:'theme',siz:'size',trn:'trans',end:'end',wrn:'warn',stt:'start'},DEF={theme:'dark',size:'n',trans:'cut',end:'next',warn:10,start:'black'};
function fillSet(){$('fmt').innerHTML=MD.map(m=>`<option value="${m.k}"${m.k==set.mode?' selected':''}>${m.n}</option>`).join('');$('ask').checked=set.ask!==false;$('nst').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.v=='on')==!!set.nest));
 for(const[id,k]of Object.entries(segs))$(id).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(set[k]??DEF[k])==b.dataset.v))}
$('hlp').onclick=()=>{$('nk').showModal();$('nk').querySelector('.hb').scrollTop=0};$('nkc').onclick=()=>$('nk').close();
const VER='Sürüm '+I.ver.replace(/\.0$/,'');
$('abt').onclick=()=>{$('hkv').textContent=VER;$('hk').showModal()};$('hkc').onclick=()=>$('hk').close();$('lg').onclick=()=>lumen.send('logs');
$('cfg').onclick=()=>{fillSet();upPaint();{const tab=$('cfg').classList.contains('has')?'upd':'gen';$('stabs').querySelectorAll('[role=tab]').forEach(x=>x.setAttribute('aria-selected',x.dataset.p==tab));document.querySelectorAll('#ay .sp').forEach(p=>p.hidden=p.dataset.p!=tab)}$('ay').showModal();outLoad(false)};
$('stabs').onclick=e=>{const b=e.target.closest('[role=tab]');if(!b)return;$('stabs').querySelectorAll('[role=tab]').forEach(x=>x.setAttribute('aria-selected',x==b));document.querySelectorAll('#ay .sp').forEach(p=>p.hidden=p.dataset.p!=b.dataset.p);if(b.dataset.p=='out')outLoad(false)};$('ak').onclick=()=>$('ay').close();
const put=async s=>{set=await lumen.call('settings',s);theme();fillSet();list();air();checks()};
for(const[id,k]of Object.entries(segs))if(id!='trn')$(id).onclick=e=>{const b=e.target.closest('button');if(b)put({[k]:k=='warn'?+b.dataset.v:b.dataset.v})};
$('nst').onclick=e=>{const b=e.target.closest('button');if(!b)return;put({nest:b.dataset.v=='on'}).then(()=>{nestUi();toast(set.nest?'Klasör içinde klasör açıldı.':'Klasör içinde klasör kapatıldı. Var olan alt klasörlerin yerinde.')})};$('ask').onchange=e=>put({ask:e.target.checked});
$('fmt').onchange=async e=>{const v=e.target.value;if(live&&!confirm('Yayın formatını değiştirmek motoru yeniden başlatır ve yayın birkaç saniye kesilir. Devam edilsin mi?')){fillSet();return}put({mode:v});toast('Yayın formatı değişti, motor yeniden başlıyor. Görüntü birkaç saniye kesilebilir.')};

// --- Çıkışlar: DeckLink, ekran kartından HDMI, NDI. HDMI ve NDI değişince motor yeniden başlar (2–3 saniye kesinti)
let OD=null;const SN={ok:'Çalışıyor',bad:'Yanıt vermiyor',wait:'Bağlanıyor',off:'Kapalı',nort:'NDI Runtime yok'};
async function outLoad(rescan){try{OD=await lumen.call('outs',!!rescan)}catch{OD=OD||{screens:[],audio:[],ndi:false}}outPaint()}
const OUTDEF=[['dl','DeckLink kartı','Görüntü ve ses SDI ya da HDMI ile karttan gider. En kararlı yol.'],['hdmi','Ekran kartından HDMI','Ek kart gerekmez: Bilgisayarın ikinci ekran çıkışını ATEM’e ya da miksere bağla. En iyi sonuç için Windows’ta o ekranın yenileme hızını 50 Hz yap. Zamanlama DeckLink kadar kusursuz olmayabilir.'],['ndi','NDI (ağ üzerinden)','Görüntü kablo yerine ağdan gider. Aynı ağdaki vMix, OBS ya da NDI destekli cihazlar bu adla görür.']];
function outPaint(){if(!$('ay').open)return;const O=set.out,hs=health.outs||{},D=OD||{screens:[],audio:[],ndi:false};
 $('outs').innerHTML=OUTDEF.map(([k,n,d],i)=>{const o=O[k],st=o.on?(hs[k]||'wait'):'off';let od='';
  if(k=='dl')od=`<span class="lbl">Kart çıkışı</span><select data-dev>${[1,2,3,4].map(v=>`<option value="${v}"${v==o.dev?' selected':''}>${v}. DeckLink çıkışı</option>`).join('')}</select>`;
  if(k=='hdmi')od=`<span class="lbl">Ekran</span><select data-scr><option value="">Ekran seç</option>${D.screens.map(x=>`<option value="${x.idx}"${x.idx===o.idx?' selected':''}${x.main?' disabled':''}>${esc(x.name)}${x.main?' · Lumen Playout bu ekranda açık':''}</option>`).join('')}</select><span class="lbl">Ses</span><select data-aud><option value="">Windows’un varsayılan ses çıkışı</option>${D.audio.map(a=>`<option${a==o.audio?' selected':''}>${esc(a)}</option>`).join('')}</select>`;
  if(k=='ndi')od=`<span class="lbl">Ağdaki adı</span><input type="text" data-nm value="${esc(o.name||'Lumen Playout')}" maxlength="40">`;
  const warn=k=='ndi'&&!D.ndi?'<p class="warnline">Bu bilgisayarda NDI Runtime kurulu değil. Ücretsiz olarak <button class="lnk" data-ndi>ndi.video</button> adresinden indirip kurduktan sonra “Cihazları yeniden tara”ya bas.</p>':k=='hdmi'&&o.on&&o.idx==null?'<p class="warnline">Görüntünün gideceği ekranı seç.</p>':k=='hdmi'&&D.screens.length<2?'<p class="warnline">Bilgisayarda tek ekran görünüyor. HDMI çıkışı için ikinci bir ekran (ya da ATEM) bağla ve “Cihazları yeniden tara”ya bas.</p>':'';
  return `<div class="oc${o.on?'':' off'}" data-k="${k}"><label class="chk"><input type="checkbox" data-on${o.on?' checked':''}><b>${n}</b></label><span class="st ${st=='nort'?'bad':st}"><i></i>${SN[st]}</span><span></span><div class="od">${od}</div>${warn}<small>${d}</small></div>`}).join('');
 $('otst').disabled=!!live&&live.k!='s'}
const restartAsk=()=>!live||live.k=='s'||confirm('Bu değişiklik yayın motorunu yeniden başlatır. Bütün çıkışlarda görüntü 2–3 saniye kesilir. Devam edilsin mi?');
async function outSet(k,v){const O=set.out,nw={...O[k],...v};if(k!='dl'&&!restartAsk()){outPaint();return}
 await put({out:{[k]:nw}});if(k!='dl')toast('Çıkışlar değişti, yayın motoru yeniden başlıyor. Görüntü birkaç saniye kesilebilir.');outPaint()}
$('outs').onclick=e=>{const c=e.target.closest('.oc');if(!c)return;const k=c.dataset.k,o=set.out[k];
 if(e.target.closest('[data-ndi]')){lumen.send('openNdi');return}
 if(e.target.matches('[data-on]')){const v=e.target.checked;
  if(!v&&['dl','hdmi','ndi'].filter(x=>set.out[x].on).length==1){e.target.checked=true;return toast('En az bir çıkış açık olmalı; yoksa görüntü hiçbir yere gitmez.')}
  if(k=='dl'&&live&&live.k!='s'&&!confirm(v?'DeckLink çıkışı açılsın mı? Yayın bu çıkıştan da gitmeye başlar.':'Yayın şu an DeckLink’ten gidiyor. Kapatılırsa oraya görüntü gitmez. Devam edilsin mi?')){e.target.checked=!v;return}
  if(k=='hdmi'&&v&&o.idx==null){const s=(OD?.screens||[]).find(x=>!x.main);if(!s){e.target.checked=false;return toast('HDMI çıkışı için ikinci bir ekran bağlı olmalı.')}outSet(k,{on:true,idx:s.idx});return}
  if(k=='ndi'&&v&&!OD?.ndi){e.target.checked=false;return toast('Önce NDI Runtime’ı kurman gerekiyor.')}
  outSet(k,{on:v});return}};
$('outs').onchange=e=>{const c=e.target.closest('.oc');if(!c)return;const k=c.dataset.k;
 if(e.target.matches('[data-dev]'))outSet('dl',{dev:+e.target.value});
 if(e.target.matches('[data-scr]')){const v=e.target.value;outSet('hdmi',{idx:v===''?null:+v,on:v!==''&&set.out.hdmi.on})}
 if(e.target.matches('[data-aud]'))outSet('hdmi',{audio:e.target.value});
 if(e.target.matches('[data-nm]'))outSet('ndi',{name:e.target.value.trim()||'Lumen Playout'})};
$('rsc1').onclick=async()=>{await outLoad(true);toast('Cihazlar tarandı.')};
$('otst').onclick=async()=>{if(await lumen.call('outTest'))toast('Bütün açık çıkışlara 5 saniye renk çubuğu gidiyor. ATEM’de görüyorsan bağlantı doğru.');else toast('Yayın sürerken deneme yapılamaz.')};

// --- Güncellemeler: açılışta ve 6 saatte bir kendiliğinden denetlenir; indirme ve kurma yalnızca düğmeyle
let up={st:'idle'};
const hm=d=>new Date(d).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
function upPaint(){const {st}=up,a=st=='avail'||st=='dl'||st=='ready',v=up.ver,cv=I.ver.replace(/\.0$/,'');
 $('upS').innerHTML=st=='check'?'Denetleniyor…':st=='err'?`Güncellemelere şu an bakılamadı. İnternet bağlantısı yok ya da sunucuya ulaşılamıyor olabilir.${up.at?`<small>Son başarılı kontrol: ${hm(up.at)}</small>`:''}`:st=='avail'?`Yeni sürüm var: <b>Lumen Playout ${esc(v)}</b> (kurulu sürüm ${cv})`:st=='dl'?`Lumen Playout ${esc(v)} indiriliyor… %${Math.round(up.pct||0)}`:st=='ready'?(up.later?`Lumen Playout ${esc(v)} indirildi. Programı kapattığında kurulacak.`:`Lumen Playout ${esc(v)} indirildi, kurulmaya hazır.`):`Lumen Playout güncel. Kurulu sürüm: <b>${cv}</b>${up.at?`<small>Son kontrol: ${hm(up.at)}</small>`:''}`;
 $('upN').hidden=!a||!up.notes?.length;$('upN').innerHTML=(up.notes||[]).map(x=>`<li>${esc(x)}</li>`).join('');
 $('upB').hidden=st!='dl';$('upP').style.width=(up.pct||0)+'%';
 $('upC').hidden=a;$('upC').disabled=st=='check';$('upD').hidden=st!='avail';$('upL').hidden=st!='ready'||!!up.later;$('upI').hidden=st!='ready';
 const onAir=!!live&&live.s=='play';$('upW').hidden=!(st=='ready'&&onAir);$('upW').textContent='Şu an yayın sürüyor. Şimdi kurarsan program birkaç saniyeliğine kapanır ve DeckLink’ten görüntü gitmez. Yayın bittikten sonra kurman daha güvenli.';
 $('upI').textContent=onAir?'Yayını kesip şimdi kur':'Şimdi kur ve yeniden başlat';$('cfg').classList.toggle('has',a);$('cfg').title=a?'Yeni sürüm var':''}
lumen.on('upd',u=>{up=u||{st:'idle'};upPaint()});
const upCall=a=>lumen.call('upd',a).then(u=>{if(u){up=u;upPaint()}}).catch(()=>{});
$('upC').onclick=()=>upCall('check');$('upD').onclick=()=>upCall('download');$('upL').onclick=()=>{upCall('later');toast('Yeni sürüm, programı kapattığında kurulacak.')};
$('upI').onclick=()=>{if(live?.s=='play'&&!confirm('Yayın kesilecek ve program birkaç saniyeliğine kapanacak. Şimdi kurulsun mu?'))return;upCall('install')};
upCall('state');

function srClear(){q='';sf=null;$('srch').value='';one(null);list()}
$('srch').oninput=e=>{q=e.target.value.trim();if(pane=='r'){pane='c';feeds()}if(!q){srClear();tabs();return}pane='c';sf=null;one(null);list()};
$('srch').onkeydown=e=>{if(e.key=='Escape'){e.preventDefault();srClear();$('srch').blur()}
 if((e.key=='ArrowDown'||e.key=='Enter')&&q){e.preventDefault();const l=document.querySelector('#list li[data-c]');if(l){l.click();l.focus()}}};
$('sclr').onclick=()=>{srClear();$('srch').focus()};
// --- Klavye
addEventListener('keydown',e=>{
 if(e.altKey&&e.code=='Space'){e.preventDefault();if(!I.keys&&!e.repeat)doAir();return}
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()=='f'&&!dlgOpen()){e.preventDefault();$('srch').focus();$('srch').select();return}
 if(e.target.matches('input,select,textarea')||dlgOpen())return;const k=e.key.toLowerCase();
 if(pv){if(pv.c.k=='v'){if(k=='i'||k=='ı')cut('i');if(k=='o')cut('o');if(k=='arrowleft'||k=='arrowright'){e.preventDefault();jump(pv.m.currentTime+(k=='arrowleft'?-1:1)*(e.shiftKey?1:.04))}}return}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&pwC()?.k=='v'&&!pwBlocked()){if(k=='i'||k=='ı'){pwCut('i');return}if(k=='o'){pwCut('o');return}}
 if((pane=='s'||pane=='r')&&k!='v')return;
 if(q){if(k=='escape'){srClear();return}if(k=='arrowdown'||k=='arrowup'){e.preventDefault();const a=[...document.querySelectorAll('#list li[data-c]')],i=a.findIndex(l=>l.dataset.c==sel),n=a[Math.max(0,Math.min(a.length-1,i+(k=='arrowdown'?1:-1)))];if(n){n.click();n.scrollIntoView({block:'nearest'})}}return}
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&'acv'.includes(k)){e.preventDefault();if(e.repeat)return;
  if(k=='c')copy();if(k=='v')paste();
  if(k=='a'){if(pane=='f'){fs=new Set(F.map(f=>f.id));tabs()}else{mk=new Set(fo().c.map(c=>c.id));sel??=fo().c[0]?.id}marks()}return}
 if(pane=='f'&&(k=='arrowleft'||k=='arrowright')){e.preventDefault();const f=fo();if(k=='arrowright'){if(kids(f.id).length&&!f.open){f.open=true;save();tabs()}}else if(f.open&&kids(f.id).length){f.open=false;save();tabs()}else if(f.p){go2(f.p);all()}return}
 if(k=='arrowdown'||k=='arrowup'){e.preventDefault();const x=pane=='f',a=x?visF().map(([f])=>f):fo().c,i=a.findIndex(c=>c.id==(x?cur:sel)),n=a[Math.max(0,Math.min(a.length-1,i+(k=='arrowdown'?1:-1)))];if(!n)return;
  if(x){go2(n.id);all()}else{e.shiftKey?range(n.id):pick(n.id);document.querySelector('#list .main')?.scrollIntoView({block:'nearest'})}}
 if(k=='delete'||k=='backspace'){e.preventDefault();if(dsel)return delF(new Set([dsel]));pane=='f'?delF():remove()}
 if(k=='enter'&&dsel){go2(dsel);all()}});
const clk=()=>$('clk').textContent=new Date().toLocaleTimeString('tr-TR');clk();setInterval(clk,500);

// --- Açılış
if(I.pv){const x=I.pv,c=item(x.id,x.k,x.f);if(c)pw={id:x.id,k:x.k,f:x.f,ok:okFeed(c)}}
fillSet();nestUi();all();save();setTimeout(fill2,2500);setInterval(fill2,60000);
if(!I.keys)toast('Alt+Space başka bir programda da tanımlı. Lumen Playout penceresi öndeyken çalışır.');
// Dar ya da kısa ekranda alttaki bölüm en az 360 piksel kalır, sayfa aşağı kayar
{const fit=()=>{document.querySelector('main').style.minHeight=($('air').offsetHeight+Math.min(360,innerHeight-140)+$('foot').offsetHeight)+'px'};new ResizeObserver(fit).observe($('air'));addEventListener('resize',fit);fit()}
window.__add=add;
})();
