'use strict';
// Lumen Playout: ana süreç. Kayıt, pencere, yayın sırası ve önizleme burada tutulur.
// Görüntü ve ses CasparCG yayın motoru üzerinden DeckLink kartına (SDI) gider.
// Arayüz kapansa veya donsa bile motor yayına ve sıradaki görüntüye geçişe devam eder.
const {app,BrowserWindow,ipcMain,screen,dialog,globalShortcut,powerSaveBlocker,Menu,shell,session}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const dgram=require('dgram');
const {Engine,MODES,PVFPS,MON,q}=require('./engine');
const {Feeds,MODES:FMODES}=require('./feeds');
const {FeedServer}=require('./feedsrv');
const procstat=require('./procstat');

// Veriler 1.0 ile aynı klasörde kalır; böylece klasörler, canlı yayın kutuları ve ayarlar güncellemede korunur
const DATA=process.env.LUMEN_DATA||path.join(app.getPath('appData'),'Lumen');
fs.mkdirSync(DATA,{recursive:true});app.setPath('userData',DATA);
for(const s of ['disable-renderer-backgrounding','disable-backgrounding-occluded-windows','disable-background-timer-throttling','disable-component-update','disable-background-networking'])app.commandLine.appendSwitch(s);
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion,HardwareMediaKeyHandling,MediaSessionService');

const file=n=>path.join(DATA,n);
function log(...a){const s=new Date().toISOString()+' '+a.map(x=>x instanceof Error?x.stack:typeof x=='string'?x:JSON.stringify(x)).join(' ')+'\n';
 try{const f=file('gunluk.txt');if(fs.existsSync(f)&&fs.statSync(f).size>2e6)fs.renameSync(f,file('gunluk-eski.txt'));fs.appendFileSync(f,s)}catch{}}
process.on('uncaughtException',e=>log('HATA',e));process.on('unhandledRejection',e=>log('HATA',e));

// --- Kayıt: önce geçici dosyaya yazılır, son sağlam hali .yedek olarak durur
function read(n,ok){for(const f of [n,n+'.yedek'])try{const j=JSON.parse(fs.readFileSync(file(f),'utf8'));if(ok(j))return j;log('Geçersiz kayıt',f)}catch(e){if(e.code!='ENOENT')log('Okunamadı',f,e)}return null}
function write(n,j){const f=file(n),t=f+'.tmp';try{const h=fs.openSync(t,'w');fs.writeSync(h,JSON.stringify(j));fs.fsyncSync(h);fs.closeSync(h);if(fs.existsSync(f))fs.copyFileSync(f,f+'.yedek');fs.renameSync(t,f);return true}catch(e){log('Kaydedilemedi',n,e);toUi('toast','Klasörler kaydedilemedi: '+e.message);return false}}
const goodLib=j=>Array.isArray(j?.folders)&&j.folders.length&&j.folders.every(f=>f.id&&Array.isArray(f.c));
let lib=read('klasorler.json',goodLib)||{v:1,folders:[{id:'f1',n:'Genel',c:[]}]};
let set={theme:'dark',size:'n',ask:true,mode:'1080i5000',dev:1,trans:'cut',end:'next',warn:10,start:'black',...(read('ayarlar.json',j=>j&&typeof j=='object')||{})};
delete set.preview;
// Çıkışlar (1.2): eski sürümdeki DeckLink seçimi korunur
{const o=set.out&&typeof set.out=='object'?set.out:{};set.out={dl:{on:true,dev:set.dev||1,...o.dl},hdmi:{on:false,idx:null,audio:'',...o.hdmi},ndi:{on:false,name:'Lumen Playout',...o.ndi}};
 if(!set.out.dl.on&&!set.out.hdmi.on&&!set.out.ndi.on)set.out.dl.on=true}
// Klasör içinde klasör: yeni kurulumda kapalı; 1.1'de alt klasör açmış olanlarda açık kalır
if(typeof set.nest!='boolean')set.nest=lib.folders.some(f=>f.p);
if(!MODES[set.mode])set.mode='1080i5000';
let thumbs=read('resimler.json',j=>j&&typeof j=='object')||{};
let libT,thT;const flush=()=>{if(libT){clearTimeout(libT);libT=null;write('klasorler.json',lib)}if(thT){clearTimeout(thT);thT=null;write('resimler.json',thumbs)}};

let ui,quitting=false,live=null,bg=null,bgArmed=false,lastT=0,missing=new Set(),bad=new Set(),seq=0,busy=Promise.resolve();
const SRC={s1:{id:'s1',n:'Renk çubuğu',k:'s',lab:'Renk çubuğu'},s2:{id:'s2',n:'Siyah',k:'s',lab:'Siyah'}};
const toUi=(...a)=>{if(ui&&!ui.isDestroyed())ui.webContents.send(...a)};
// --- Canlı yayın kutuları
const ENGINE_DIR=process.env.LUMEN_ENGINE_DIR||path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'motor');
const FFMPEG=process.env.LUMEN_FFMPEG||path.join(ENGINE_DIR,process.platform=='win32'?'ffmpeg.exe':'ffmpeg');
const FFPROBE=process.env.LUMEN_FFPROBE||path.join(ENGINE_DIR,process.platform=='win32'?'ffprobe.exe':'ffprobe');
const srv=new FeedServer({dir:process.env.LUMEN_MTX_DIR||path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'aktarici'),data:DATA,log,ffmpeg:FFMPEG});
const feeds=new Feeds({ffmpeg:FFMPEG,log,srv});feeds.load(read('canli.json',Array.isArray));
let fT;feeds.on('save',()=>{clearTimeout(fT);fT=setTimeout(()=>write('canli.json',feeds.saved()),200)});
feeds.on('change',v=>{toUi('feeds',v);if(pv?.c.k=='r'&&v.find(y=>y.id==pv.c.id)?.st!='ok'&&!v.find(y=>y.id==pv.c.id)?.on)pvClear();if(live?.k=='r'){const x=v.find(y=>y.id==live.id);const back=live.s=='lost'&&x?.st=='ok';if(back!=!!live.back){live.back=back;if(back)log('Canlı yayın geri geldi',live.n);status()}}});
feeds.on('thumb',(id,b)=>toUi('feedThumb',id,b));
setInterval(()=>{const o=feeds.levels();if(Object.keys(o).length)toUi('feedLv',o)},150);
const feedClip=id=>{const x=feeds.get(id);return x&&x.u?{id:x.id,k:'r',n:x.n,u:feeds.url(id),m:x.m}:null};

// --- Yayın motoru
const eng=new Engine({dir:ENGINE_DIR,data:DATA,log});
// Motorun çıkışları. NDI, NDI Runtime kurulu değilse eklenmez (motor onu bulamazsa hata verir).
const NDI_DLL='Processing.NDI.Lib.x64.dll';
function ndiDir(){if(process.platform!='win32')return null;for(const v of ['NDI_RUNTIME_DIR_V6','NDI_RUNTIME_DIR_V5']){const d=process.env[v];if(d&&fs.existsSync(path.join(d,NDI_DLL)))return d}return fs.existsSync(path.join(ENGINE_DIR,NDI_DLL))?ENGINE_DIR:null}
const ndiOk=()=>!!ndiDir()||!!process.env.LUMEN_TEST_NDI;
const output=()=>{const o=set.out,b={dl:{...o.dl},hdmi:{...o.hdmi},ndi:{...o.ndi,on:o.ndi.on&&ndiOk()}};if(process.env.LUMEN_TEST_OUT)b.raw=process.env.LUMEN_TEST_OUT;return b};
// Kare birimleri: 1. kanal yayın formatının, 2. kanal önizleme formatının kare hızıyla sayılır
const fps=(ch=1)=>ch==2?PVFPS[MODES[set.mode].pv]||50:MODES[set.mode].fps,fr=(s,ch=1)=>Math.max(0,Math.round(s*fps(ch)));
const BARS=path.join(DATA,'renk-cubugu.png');
try{fs.copyFileSync(path.join(__dirname,'bars.png'),BARS)}catch(e){log('Renk çubuğu kopyalanamadı',e.message)}
// Komutlar sırayla gider; hızlı art arda basışlarda son istenen geçerli olur
const serial=f=>{const p=busy.then(f,f);busy=p.catch(()=>{});return p};

const findClip=(id,f)=>/^r\d$/.test(id)?feedClip(id):lib.folders.find(x=>x.id==f)?.c.find(c=>c.id==id);
const src=c=>c.k=='s'?SRC[c.id]:c;
// Fotoğraf ayarları (yakınlaştırma, konum, doldur, bulanık kenar) arayüzde yayın boyutunda çizilip buraya kaydedilir
const plainZ=z=>!z||(Math.abs((z.s??1)-1)<.001&&!z.x&&!z.y&&(z.fit||'fit')=='fit'&&(z.bg||'black')=='black');
function zoomPath(c){if(c.k!='f'||plainZ(c.z)||!c.zf)return null;return fs.existsSync(c.zf)?c.zf:null}
// Geçiş: ayarlarda “Yumuşak” seçiliyse yarım saniyelik karışım; canlı yayına her zaman doğrudan kesilir
const mix=c=>set.trans=='mix'&&c.k!='r'?' MIX '+Math.round(fps()/2):'';
function clipCmd(c,at){return clipBase(c,at)+mix(c)}
function clipBase(c,at,ch=1){
 if(c.id=='s1')return q(BARS)+' SCALE_MODE FIT';
 if(c.id=='s2')return '"#FF000000"';
 if(c.k=='r')return q(c.u)+' SCALE_MODE FIT';
 if(c.k=='f')return q(zoomPath(c)||c.p)+' SCALE_MODE FIT';
 const full=c.o>=c.d-.02,i=fr(c.i||0,ch);
 return `${q(c.p)} IN ${i} SEEK ${fr(at??c.i??0,ch)}${full?'':' OUT '+fr(c.o,ch)}${c.l?' LOOP':''} SCALE_MODE FIT`}
// Yavaş yakınlaşma: fotoğraf 12 saniyede %8 büyür (motorun katman dönüşümüyle)
const kbCmds=(c,ch)=>c?.k=='f'&&c.z?.kb?[`MIXER ${ch}-10 FILL 0 0 1 1`,`MIXER ${ch}-10 FILL -0.04 -0.04 1.08 1.08 ${12*fps(ch)} linear`]:[`MIXER ${ch}-10 CLEAR`];
const pathOf=c=>c.k=='r'?c.u:c.id=='s1'?BARS:c.id=='s2'?null:c.k=='f'?(zoomPath(c)||c.p):c.p;
function after(){if(!live||live.k!='v'&&live.k!='f')return null;const a=lib.folders.find(f=>f.id==live.f)?.c||[],i=a.findIndex(c=>c.id==live.id);if(i<0)return null;
 return a.slice(i+1).find(c=>!missing.has(c.p)&&!bad.has(c.p))||null}
const status=()=>toUi('status',{live:live&&{...live,u:undefined},next:(n=>n&&{id:n.id,n:n.n,k:n.k})(after())});

function play(c,f,at=null,st='play'){if(!c)return;
 if(c.k=='r'){const x=feeds.view().find(y=>y.id==c.id);if(x?.st!='ok')return toUi('toast',`“${c.n}” bağlı değil, yayına verilemez. Önce kutuyu aç ve bağlanmasını bekle.`)}
 if(c.k!='s'&&c.k!='r'&&missing.has(c.p))return toUi('toast','Bu dosya server’da bulunamadı, yayına verilemez.');
 const want=++seq;bad.delete(c.p);
 return serial(async()=>{if(want!=seq)return;
  bg=null;bgArmed=false;plan.key=null;
  try{playAt={t:Date.now(),from:at??c.i??0,pre:fgNow};fgNow={};await eng.cmd('PLAY 1-10 '+clipCmd(c,at));if(st!='play'&&c.k=='v')await eng.cmd('PAUSE 1-10');for(const k of kbCmds(c,1))await eng.cmd(k).catch(()=>{})}
  catch(e){log('Oynatılamadı',c.p||c.id,e.message);if(c.p)bad.add(c.p);toUi('toast',eng.ready?`“${c.n}” oynatılamadı, yayına girmedi.`:'Yayın motoru hazır değil, birkaç saniye sonra tekrar dene.');plan();return}
  seen(live?.src);live={tok:want,src:pathOf(c),id:c.id,f:c.k=='s'||c.k=='r'?null:f,m:c.m,n:c.n,k:c.k,lab:c.lab,p:c.p,a:c.a,i:c.i||0,o:c.o||0,d:c.d||0,l:!!c.l,s:st,z:c.z,since:Date.now()};
  lastT=at??live.i;rt={t:-1,t0:0,at:Date.now(),base:null};bg=null;bgArmed=false;plan.key=null;log('Yayında',c.n);status();
  if(c.k=='v'||c.k=='f')await waitFg(c,c.k=='v');if(want==seq)await plan(true)})}
// Sıradaki görüntü motora önceden yüklenir; video bitince motor kendisi kesintisiz geçer
function plan(inside){const run=async()=>{if(!live){status();return}
 const c=findClip(live.id,live.f);
 if(c&&live.k=='f'&&(zoomPath(c)||c.p)!=live.src){setImmediate(()=>play(c,live.f));return}
 if(c&&live.k=='v'){live.n=c.n;
  if(c.l!=live.l){live.l=!!c.l;await eng.cmd('CALL 1-10 LOOP '+(c.l?1:0)).catch(e=>log('Loop değişmedi',e.message))}
  if(c.i!=live.i||c.o!=live.o){live.i=c.i;live.o=c.o;await eng.cmd('CALL 1-10 IN '+fr(c.i)).catch(()=>{});await eng.cmd('CALL 1-10 OUT '+(c.o>=c.d-.02?2**31-1:fr(c.o))).catch(()=>{})}}
 // Video bitince: ayara göre sıradaki, siyah ya da hiçbir şey (son karede kalır)
 const n=live.k=='v'&&!live.l&&live.s!='end'?(set.end=='hold'?null:set.end=='black'?SRC.s2:after()):null,key=n?[n.id,n.i,n.o,n.l,n.zf,live.tok].join('|'):'';
 if(key!==plan.key){plan.key=key;bgArmed=false;
  try{const had=bg;bg=null;if(n){await eng.cmd('LOADBG 1-10 '+clipCmd(n)+' AUTO');bg={c:n,f:n.k=='s'?null:live.f,p:pathOf(n)}}else if(had)await eng.cmd('LOADBG 1-10 EMPTY')}
  catch(e){log('Sıradaki yüklenemedi',n?.p,e.message);if(n?.p){bad.add(n.p);toUi('toast',`“${n.n}” açılamadı, sırada atlanacak.`)}plan.key=null;bg=null;setTimeout(()=>plan(),300)}}
 status()};return inside?run():serial(run)}

let lastTAt=0,stuckTok=0,rt={t:-1,at:0,base:null};
// Yayındaki canlı yayın: görüntü durursa son kare tutulur ve uyarılır; gecikme büyürse “Canlıya yetiş” önerilir
setInterval(()=>{if(live?.k!='r'||live.s=='lost')return;const n=Date.now(),lim=FMODES[live.m||'mid'];
 if(n-Math.max(rt.at,live.since)>Math.max(2500,lim.lag*1000)+(rt.t<0?10000:0)){live.s='lost';live.lag=false;log('Yayındaki canlı yayın durdu, son kare tutuluyor',live.n);serial(()=>eng.cmd('PAUSE 1-10').catch(()=>{}));status();return}
 if(rt.base!=null&&n-rt.t0>4000){const lag=(n-rt.t0)/1000-rt.t-rt.base>lim.lag;if(lag!=!!live.lag){live.lag=lag;if(lag)log('Canlı yayın gecikmesi büyüdü',live.n);status()}}},500);
// Oynayan videonun süresi 3 sn boyunca gelmezse nedenini görebilmek için günlüğe yazılır
setInterval(()=>{if(live?.k=='v'&&live.s=='play'&&Date.now()-Math.max(lastTAt,live.since)>3000&&stuckTok!=live.tok){stuckTok=live.tok;log('Süre bilgisi gelmiyor',live.src,'motorun bildirdiği',fgNow.path||'',JSON.stringify(fgNow.clip||''))}},1000);
let tickAt=0,lv=[0,0],levelBusy=false,fgNow={};
const norm=p=>p?String(p).replace(/\\/g,'/').toLowerCase():'';
// Motor dosya yolunu farklı yazabilir (harf büyüklüğü, ters bölü, Türkçe harflerin kodlanışı).
// Bu yüzden yalnızca dosya adının harf ve rakamları karşılaştırılır; olmazsa klibin süresine bakılır.
const loose=p=>p?String(p).split(/[\\/]/).pop().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ı/g,'i').replace(/[^a-z0-9]/g,''):'';
let warned='';const alias=new Map(),recent=[];const seen=p=>{if(p&&recent[0]!=p){recent.unshift(p);recent.length=Math.min(recent.length,4)}};
function same(path,c,clip){if(!c)return false;const want=c.src??pathOf(c);if(!want)return true;if(!path)return false;
 if(norm(path)==norm(want)||loose(path)==loose(want)||alias.get(path)==want)return true;
 if(alias.has(path))return false;
 for(const o of [live?.src,bg?.p,...recent])if(o&&o!=want&&(loose(o)==loose(path)||alias.get(path)==o))return false;
 if(c.k=='v'&&clip&&clip[1]>0){const dur=(c.o>=c.d-.02?c.d:c.o)-(c.i||0);if(Math.abs(clip[1]-dur)<.08&&Math.abs(clip[0]-(c.i||0))<.08){if(warned!=path){warned=path;log('Motor dosya yolunu farklı bildirdi',path,'beklenen',want)}return true}}
 return false}
// Motor yeni görüntüyü gerçekten başlatana kadar bekler (en çok 3 sn); sıradaki ancak bundan sonra yüklenir
let playAt={t:0,from:0,pre:{}};
// Aynı dosya yeniden yayına verildiğinde motordan eski kopyanın bildirimi gelebilir; yeni kopya doğrulanmadan sıradaki yüklenmez
function fresh(g){const p=playAt.pre||{};if(!p.path||p.path!=g.path)return true;
 if(String(p.clip)!=String(g.clip))return true;
 if(p.time!=null&&g.time<p.time-.2)return true;
 return g.time<=playAt.from+(Date.now()-playAt.t)/1000+.3}
function waitFg(c,video){const t0=Date.now();return new Promise(ok=>{const f=()=>{const g=fgNow;
 if(same(g.path,c,g.clip)&&(!video||(g.clip&&g.clip[1]>0&&g.time!=null&&g.time>=g.clip[0]-.01&&g.time<g.clip[0]+g.clip[1]&&g.fl!==0&&fresh(g)))){const w=pathOf(c);if(g.path&&w&&loose(g.path)!=loose(w)&&norm(g.path)!=norm(w))alias.set(g.path,w);return setTimeout(()=>ok(true),60)}
 if(Date.now()-t0>3000){log('Motor başlangıcı doğrulanamadı',pathOf(c)||'','motorun bildirdiği',g.path||'');return ok(false)}setTimeout(f,20)};f()})}
eng.on('osc',o=>{const L='/channel/1/stage/layer/10/',fg=k=>o[L+'foreground/'+k],bgp=o[L+'background/producer']?.[0];
 if(!fg('producer'))return;
 const mp=p=>process.env.LUMEN_TEST_MANGLE&&p?p.toUpperCase().replace(/\//g,'\\').replace(/[^\x00-\x7f]/g,'?'):p;
 fgNow={path:mp(fg('file/path')?.[0]),time:fg('file/time')?.[0],clip:fg('file/clip'),fl:fg('frames_left')?.[0]};
 if(bg){if(bgp&&bgp!='empty')bgArmed=true;
  else if(bgp=='empty'&&(bgArmed||bg.p&&loose(bg.p)!=loose(live?.src))&&same(fgNow.path,bg.c,fg('file/clip'))){const n=bg;bg=null;bgArmed=false;
   seen(live?.src);const wasKb=live?.z?.kb;live={tok:++seq,src:pathOf(n.c),id:n.c.id,f:n.f,n:n.c.n,k:n.c.k,lab:n.c.lab,p:n.c.p,a:n.c.a,i:n.c.i||0,o:n.c.o||0,d:n.c.d||0,l:!!n.c.l,s:'play',z:n.c.z,since:Date.now()};lastT=live.i;plan.key=null;log('Yayında',live.n);
   if(wasKb||n.c.z?.kb)serial(async()=>{for(const k of kbCmds(n.c,1))await eng.cmd(k).catch(()=>{})});plan()}}
 const t=fg('file/time');const cl=fgNow.clip;// Aynı dosya art arda yayına verilince, ilk anlarda eski oynatmanın zamanı gelmesin
 if(t&&live?.k=='v'&&same(fgNow.path,live,cl)&&(!cl||t[0]>=cl[0]-.05&&t[0]<=cl[0]+cl[1]+.05)&&(!cl||Math.abs(cl[0]-live.i)<.06||Date.now()-live.since>3000)){lastT=t[0];lastTAt=Date.now();
  if(live.s=='play'&&!live.l&&!bg&&Date.now()-live.since>500&&lastT>=(live.o>=live.d-.02?live.d:live.o)-1.5/fps()){live.s='end';log('Son karede',live.n);status()}}
 const n=Date.now();if(n-tickAt>=90){tickAt=n;toUi('tick',{t:live?.k=='v'?lastT:null,lv})}});
// --- Motor durumunu okuma: 150 ms'de bir iki kanalın bilgisi sorulur
// Ses seviyesi (sol, sağ), yayındaki canlı yayının ilerleyişi ve DeckLink çıkışının hâlâ bağlı olup olmadığı buradan okunur.
const vol=x=>[...x.matchAll(/<volume>(-?\d+)<\/volume>/g)].slice(0,2).map(m=>+m[1]).map(a=>a>0?Math.max(0,1+20*Math.log10(a/2147483647)/60):0);
let pvLv=[0,0],infoAt=0,dlSeen=0;const outSeen={};
setInterval(async()=>{if(!eng.ready||levelBusy||eng.queue.length||eng.cur)return;levelBusy=true;
 try{const x=await eng.cmd('INFO 1');lv=vol(x);infoAt=Date.now();
  // Çıkış listesinde monitör kopyası dışında bir çıkış (DeckLink) var mı
  // Çıkış listesi: her çıkışın motordaki adı (decklink, screen, ndi, system-audio; testte ffmpeg)
  const out=x.slice(x.indexOf('<output>'),x.indexOf('</output>'));for(const m of out.matchAll(/<consumer>([^<]+)<\/consumer>/g))outSeen[m[1]]=infoAt;
  if(outSeen[process.env.LUMEN_TEST_OUT?'ffmpeg':'decklink']==infoAt)dlSeen=infoAt;
  // Yayındaki canlı yayının ilerleyişi motorun kanal bilgisinden okunur
  if(live?.k=='r'&&live.s=='play'){const L=x.match(/<layer_10>[\s\S]*?<\/layer_10>/)?.[0]||'',fgx=L.slice(L.indexOf('<foreground>')),pth=fgx.match(/<path>([^<]*)<\/path>/)?.[1],m=fgx.match(/<time>([\d.]+)<\/time>/),t=m?+m[1]:null;
   if(pth==live.src&&t>0&&t!=rt.t&&Date.now()-live.since>800&&!/<producer>transition<\/producer>/.test(fgx.slice(0,fgx.indexOf('</foreground>')).replace(/<transition>[\s\S]*?<\/transition>/,''))){const first=rt.t<0;rt.t=t;rt.at=Date.now();if(first)rt.t0=rt.at;const d=(rt.at-rt.t0)/1000-t;if(rt.at-rt.t0<4000)rt.base=rt.base==null?d:Math.min(rt.base,d)}}
  pvLv=vol(await eng.cmd('INFO 2'));
 }catch(e){if(process.env.LUMEN_TEST)log('seviye hata',e.message)}levelBusy=false},150);

// --- DeckLink denetimi: saniyede bir bakılır
// Çıkış eklenemediyse ya da motorun çıkış listesinden DeckLink kaybolduysa uyarır ve artan aralıklarla (6 sn'den 1 dakikaya kadar) yeniden bağlanmayı dener.
// Liste denetimi, bu bilgisayarda DeckLink'in listede bir kez görülmesinden sonra devreye girer; böylece yanlış alarmla çalışan çıkışa dokunulmaz.
// Ekran (HDMI) ve NDI çıkışları motor açılırken kurulur; açıldıktan 6 saniye sonra listede yoksa “yanıt vermiyor” sayılır.
let health={dl:'wait',why:'',outs:{}},reAt=0,reN=0,dlEver=false,readyAt=0;
eng.on('down',()=>{dlEver=false;dlSeen=0;for(const k in outSeen)delete outSeen[k]});eng.on('ready',()=>{readyAt=Date.now()});
setInterval(()=>{const n=Date.now(),O=set.out,outs={};let h;if(dlSeen)dlEver=true;
 // DeckLink
 let dl='off',dlWhy='',lost=0;
 if(O.dl.on||process.env.LUMEN_TEST_OUT){
  if(!eng.ready){dl='wait';dlWhy=eng.out.why||'Yayın motoru başlatılıyor'}
  else if(n-infoAt>3000){dl='bad';dlWhy='Yayın motoru yanıt vermiyor'}
  else if(!eng.out.ok){dl=eng.out.why=='çıkış bağlanıyor'?'wait':'bad';dlWhy=eng.out.why}
  else if(dlEver&&n-dlSeen>3000){dl='bad';dlWhy='DeckLink çıkışı kayboldu';lost=n-dlSeen}
  else dl='ok'}
 outs.dl=dl;
 const chk=(on,name,ok=true)=>!on?'off':!ok?'nort':!eng.ready||n-readyAt<6000?'wait':n-(outSeen[name]||0)<3000?'ok':'bad';
 outs.hdmi=chk(O.hdmi.on&&O.hdmi.idx!=null,'screen');outs.ndi=chk(O.ndi.on,'ndi',ndiOk());
 const bad=[['dl','DeckLink',dlWhy],['hdmi','Ekran kartından HDMI','Ekran çıkışı açılamadı'],['ndi','NDI',outs.ndi=='nort'?'NDI Runtime kurulu değil':'NDI çıkışı açılamadı']].find(([k])=>outs[k]=='bad'||outs[k]=='nort');
 if(!eng.ready)h={dl:'wait',why:eng.out.why||'Yayın motoru başlatılıyor'};
 else if(n-infoAt>3000)h={dl:'bad',why:'Yayın motoru yanıt vermiyor'};
 else if(bad)h={dl:'bad',why:bad[2],out:bad[0],name:bad[1]};
 else h={dl:'ok',why:''};
 h.outs=outs;
 if(dl=='ok')reN=0;
 const retry=O.dl.on&&!process.env.LUMEN_TEST_OUT&&eng.ready&&n-infoAt<3000&&(!eng.out.ok&&eng.out.why!='çıkış bağlanıyor'||lost>10000);
 if(retry&&n-reAt>Math.min(60000,6000*2**reN)){reAt=n;reN++;log('DeckLink yeniden bağlanıyor',dlWhy);serial(()=>eng.attach())}
 const key=JSON.stringify(h),old=JSON.stringify(health);if(key!=old){if(h.dl!=health.dl||h.why!=health.why)log('Çıkış durumu',h.dl,h.why||'');health=h;toUi('health',health)}},1000);

// --- Monitörler: motorun gönderdiği JPEG kareleri ekrana iletilir (kanal başına en çok saniyede 25)
for(const ch of [1,2]){let buf=Buffer.alloc(0),last=0;const u=dgram.createSocket({type:'udp4',reuseAddr:true});
 u.on('error',e=>log('Monitör kanalı hatası',ch,e.message));
 u.on('message',d=>{buf=buf.length?Buffer.concat([buf,d]):d;for(;;){const s0=buf.indexOf(Buffer.from([0xff,0xd8]));if(s0<0){buf=Buffer.alloc(0);break}const e=buf.indexOf(Buffer.from([0xff,0xd9]),s0+2);if(e<0){buf=buf.subarray(s0);if(buf.length>4e6)buf=Buffer.alloc(0);break}
  const f=buf.subarray(s0,e+2);buf=buf.subarray(e+2);const n=Date.now();if(n-last>=36){last=n;if(!ui?.isMinimized?.())toUi('mon',ch,f)}}});
 u.bind(MON[ch],'127.0.0.1')}

// --- Önizleme (2. kanal): sessizdir, hiçbir çıkışa gitmez
let pv=null,pvT=0,pvSeq=0;
const pvState=()=>pv&&{id:pv.c.id,f:pv.f,k:pv.c.k,s:pv.s,t:pvT,i:pv.c.i||0,o:pv.c.o||0,d:pv.c.d||0,l:!!pv.c.l};
function pvPlay(c,f,at=null,st='play'){if(!c)return;const want=++pvSeq;
 return serial(async()=>{if(want!=pvSeq)return;
  try{await eng.cmd('PLAY 2-10 '+clipBase(c,at,2));if(st!='play'&&c.k=='v')await eng.cmd('PAUSE 2-10');for(const k of kbCmds(c,2))await eng.cmd(k).catch(()=>{})}
  catch(e){log('Önizlemede açılamadı',c.p||c.id,e.message);toUi('toast',`“${c.n}” önizlemede açılamadı.`);return}
  pv={c,f,s:c.k=='v'?st:'play',src:pathOf(c)};pvT=at??(c.i||0)})}
function pvCtl(x,t){return serial(async()=>{if(!pv||pv.c.k!='v')return;const c=pv.c;
 try{
  if(x=='toggle'){if(pv.s=='play'){await eng.cmd('PAUSE 2-10');pv.s='pause'}else{if(pv.s=='end'||pvT>=(c.o||c.d)-.05){await eng.cmd('CALL 2-10 SEEK '+fr(c.i||0,2));pvT=c.i||0}await eng.cmd('RESUME 2-10');pv.s='play'}}
  if(x=='seek'){t=Math.max(0,Math.min(c.d||0,t));await eng.cmd('CALL 2-10 SEEK '+fr(t,2));if(pv.s=='play'){await eng.cmd('PAUSE 2-10');pv.s='pause'}else if(pv.s=='end')pv.s='pause';pvT=t}
 }catch(e){log('Önizleme komutu',x,e.message)}})}
// Kütüphanede In/Out ya da Loop değişirse önizlemedeki video da hemen güncellenir
function pvSync(){if(!pv||pv.c.k=='r'||pv.c.k=='s')return;const c=findClip(pv.c.id,pv.f);if(!c){pvClear();return}
 if(c.k=='f'){if(pathOf(c)!=pv.src||!!c.z?.kb!=!!pv.c.z?.kb){pv.c=c;pvPlay(c,pv.f)}else pv.c=c;return}
 const o=pv.c;pv.c=c;serial(async()=>{try{if(!!c.l!=!!o.l)await eng.cmd('CALL 2-10 LOOP '+(c.l?1:0));if(c.i!=o.i||c.o!=o.o){await eng.cmd('CALL 2-10 IN '+fr(c.i,2));await eng.cmd('CALL 2-10 OUT '+(c.o>=c.d-.02?2**31-1:fr(c.o,2)))}}catch(e){log('Önizleme güncellenemedi',e.message)}})}
function pvClear(){pv=null;pvSeq++;serial(()=>eng.cmd('CLEAR 2').catch(()=>{}))}
eng.on('osc',o=>{if(!pv||pv.c.k!='v')return;const L='/channel/2/stage/layer/10/foreground/',t=o[L+'file/time']?.[0];if(t==null)return;const p=o[L+'file/path']?.[0];
 if(p&&!same(p,{...pv.c,src:pv.src},o[L+'file/clip']))return;pvT=t;const c=pv.c,end=(c.o>=c.d-.02?c.d:c.o)-1.5/fps(2);if(pv.s=='play'&&!c.l&&t>=end){pv.s='end'}});
setInterval(()=>{toUi('pvtick',{pv:pvState(),lv:pvLv})},100);
eng.on('out',o=>toUi('engine',o));
// Açılışta ekrana ne gideceği ayarlardan seçilir (siyah ya da renk çubuğu)
let opened=false;
eng.on('ready',()=>{if(!live){if(!opened&&set.start=='bars')play(SRC.s1,null);opened=true;return}opened=true;const c=live.k=='s'?SRC[live.id]:findClip(live.id,live.f);
 if(c&&c.k=='r'){log('Motor yeniden açıldı, canlı yayın yeniden alınıyor');play(c,null);return}
 if(c){log('Motor yeniden açıldı, yayın kaldığı yerden sürüyor');play(c,live.f,live.k=='v'?Math.min(lastT,(live.o||live.d)-.2):null,live.s=='play'?'play':'pause')}else{live=null;status()}});
eng.on('down',()=>{bg=null;bgArmed=false;plan.key=null});
// Motor yeniden açılınca önizlemedeki görüntü de geri yüklenir
eng.on('ready',()=>{if(pv){const c=pv.c,f=pv.f;pv=null;pvPlay(c.k=='r'?feedClip(c.id):c,f,null,'pause')}});

function ctl(x){return serial(async()=>{if(!live||live.k!='v')return;
 try{
  if(x=='pause'){
   if(live.s=='play'){await eng.cmd('PAUSE 1-10');live.s='pause'}
   else if(live.s=='pause'){await eng.cmd('RESUME 1-10');live.s='play'}
   else if(live.s=='stop'){await eng.cmd('RESUME 1-10');live.s='play';live.since=Date.now()}
   else if(live.s=='end'){const c=findClip(live.id,live.f);if(c)setImmediate(()=>play(c,live.f));return}}
  if(x=='stop'&&live.s!='stop'){if(live.s=='end'){const c=findClip(live.id,live.f);if(c){live.s='stop';setImmediate(()=>play(c,live.f,null,'stop'));return}}
   await eng.cmd('PAUSE 1-10');await eng.cmd('CALL 1-10 SEEK '+fr(live.i));live.s='stop';lastT=live.i}
  plan.key=null;await plan(true)}catch(e){log('Kontrol komutu',x,e.message)}status()})}

ipcMain.on('play',(e,{id,f})=>{const c=SRC[id]||findClip(id,f);play(c,SRC[id]||c?.k=='r'?null:f)});
ipcMain.on('feedOn',(e,id,on)=>{if(!on&&live?.id==id)return toUi('toast','Yayındaki canlı yayın kapatılamaz. Önce başka bir görüntüye geç.');feeds.setOn(id,on)});
ipcMain.on('feedEdit',(e,id,x)=>{if(live?.id==id)return toUi('toast','Yayındaki canlı yayın değiştirilemez. Önce başka bir görüntüye geç.');const u=String(x?.u||'').trim();if(u&&!/^(rtmps?|srt):\/\/\S+$/i.test(u))return toUi('toast','Adres rtmp://, rtmps:// ya da srt:// ile başlamalı.');feeds.edit(id,{...x,u})});
ipcMain.on('retake',()=>{if(live?.k=='r'){const c=feedClip(live.id);if(c)play(c,null)}});
ipcMain.on('playNext',()=>{const n=after();if(n)play(n,live.f)});
ipcMain.on('ctl',(e,c)=>ctl(c));
ipcMain.on('pvSet',(e,{id,f})=>{const c=SRC[id]||findClip(id,f);if(!c)return;if(c.k!='s'&&c.k!='r'&&missing.has(c.p)){pvClear();return}if(c.k=='r'&&feeds.view().find(y=>y.id==id)?.st!='ok'){pvClear();return}pvPlay(c,SRC[id]||c.k=='r'?null:f)});
ipcMain.on('pvCtl',(e,x,t)=>pvCtl(x,t));
ipcMain.on('pvClear',()=>pvClear());
ipcMain.on('lib',(e,folders)=>{if(!goodLib({folders}))return;lib={v:2,folders};clearTimeout(libT);libT=setTimeout(()=>{libT=null;write('klasorler.json',lib)},250);plan();pvSync();liveSync()});
// Yayındaki fotoğrafın ayarı (kırpma, doldurma, yavaş yakınlaşma) değişirse yayındaki görüntü de kesme ile yenilenir
function liveSync(){if(live?.k!='f')return;const c=findClip(live.id,live.f);if(!c)return;const p=pathOf(c),kb=!!c.z?.kb;if(p==live.src&&kb==!!live.z?.kb)return;
 const tok=live.tok;serial(async()=>{if(live?.tok!=tok)return;try{await eng.cmd(`PLAY 1-10 ${q(p)} SCALE_MODE FIT`);for(const k of kbCmds(c,1))await eng.cmd(k).catch(()=>{});seen(live.src);live.src=p;live.z=c.z;live.since=Date.now();log('Yayındaki fotoğraf güncellendi',c.n)}catch(e){log('Yayındaki fotoğraf güncellenemedi',e.message)}})}
ipcMain.on('thumb',(e,p,d)=>{thumbs[p]=d;clearTimeout(thT);thT=setTimeout(()=>{thT=null;const used=new Set(lib.folders.flatMap(f=>f.c.map(c=>c.p)));for(const k in thumbs)if(!used.has(k))delete thumbs[k];write('resimler.json',thumbs)},4000)});
// Kırpılmış fotoğraf: arayüz yayın boyutunda çizer, buraya kaydedilir; orijinal dosyaya dokunulmaz
ipcMain.handle('zoomfile',(e,buf)=>{const d=file('kirpma');fs.mkdirSync(d,{recursive:true});const h=crypto.createHash('sha1').update(Buffer.from(buf)).digest('hex').slice(0,16),p=path.join(d,h+'.png');if(!fs.existsSync(p))fs.writeFileSync(p,Buffer.from(buf));
 setTimeout(()=>{try{const used=new Set(lib.folders.flatMap(f=>f.c.map(c=>c.zf)).filter(Boolean));for(const x of fs.readdirSync(d)){const fp=path.join(d,x);if(!used.has(fp)&&fp!=p&&Date.now()-fs.statSync(fp).mtimeMs>864e5)fs.unlinkSync(fp)}}catch{}},5000);return p});

// --- Dosya denetimi (server kapanırsa arayüz ve yayın beklemesin diye sırayla)
let checking=false;
async function checkFiles(){if(checking)return;checking=true;try{const m=new Set();
 for(const p of new Set(lib.folders.flatMap(f=>f.c.map(c=>c.p))))try{await fs.promises.access(p)}catch{m.add(p)}
 if([...m].sort().join()!=[...missing].sort().join()){for(const p of missing)if(!m.has(p))bad.delete(p);missing=m;log('Eksik dosya sayısı',String(m.size));toUi('missing',[...m]);plan()}
 }finally{checking=false}}

ipcMain.handle('init',()=>({health,pv:pvState(),feeds:feeds.view(),folders:lib.folders,thumbs,missing:[...missing],set,modes:Object.entries(MODES).map(([k,v])=>({k,n:v.n,w:v.w,h:v.h})),engine:eng.out,ver:app.getVersion(),keys:globalShortcut.isRegistered('Alt+Space')}));
// Dosya bilgisi: ses kanalı var mı, çözünürlük ve süre (ffprobe ile, motorla birlikte gelir)
ipcMain.handle('probe',(e,p)=>new Promise(ok=>{require('child_process').execFile(FFPROBE,['-v','error','-show_entries','stream=codec_type,width,height:format=duration','-of','json',p],{timeout:15000,windowsHide:true},(err,out)=>{
 if(err)return ok(null);try{const j=JSON.parse(out),v=j.streams?.find(x=>x.codec_type=='video');ok({a:!!j.streams?.some(x=>x.codec_type=='audio'),w:v?.width||0,h:v?.height||0,d:+j.format?.duration||0})}catch{ok(null)}})}));
// Küçük resim: videonun ya da fotoğrafın içinden tek kare (motorun ffmpeg'iyle; tarayıcının açamadığı biçimlerde de çalışır)
ipcMain.handle('thumbgen',(e,p,at)=>new Promise(ok=>{require('child_process').execFile(FFMPEG,['-v','error',...(+at>0?['-ss',String(+at)]:[]),'-i',p,'-frames:v','1','-vf','scale=128:72:force_original_aspect_ratio=decrease,pad=128:72:(ow-iw)/2:(oh-ih)/2,format=yuvj420p','-c:v','mjpeg','-q:v','5','-f','image2pipe','pipe:1'],{timeout:15000,windowsHide:true,encoding:'buffer',maxBuffer:1<<20},(err,out)=>{
 if(err||!out?.length)return ok(null);const u='data:image/jpeg;base64,'+out.toString('base64');ok(u)})}));
ipcMain.handle('pick',async()=>{const r=await dialog.showOpenDialog(ui,{title:'Görüntü ekle',defaultPath:set.dir,properties:['openFile','multiSelections'],filters:[{name:'Video ve fotoğraf',extensions:['mp4','m4v','mov','mxf','webm','mkv','avi','jpg','jpeg','png','webp','bmp','gif','tif','tiff']},{name:'Tüm dosyalar',extensions:['*']}]});
 if(r.canceled||!r.filePaths.length)return[];set.dir=path.dirname(r.filePaths[0]);write('ayarlar.json',set);return r.filePaths});
ipcMain.handle('settings',async(e,s)=>{const old={...set};set={...set,...s};write('ayarlar.json',set);
 if(s.size)ui?.webContents.setZoomFactor(set.size=='l'?1.12:1);
 if(s.out){const o=s.out,ok=v=>v&&typeof v=='object';set.out={dl:{...old.out.dl,...(ok(o.dl)?o.dl:{})},hdmi:{...old.out.hdmi,...(ok(o.hdmi)?o.hdmi:{})},ndi:{...old.out.ndi,...(ok(o.ndi)?o.ndi:{})}};
  if(!set.out.dl.on&&!set.out.hdmi.on&&!set.out.ndi.on)set.out=old.out;
  if(set.out.hdmi.on&&set.out.hdmi.idx!=null&&set.out.hdmi.idx===mainIdx){log('Ana ekran HDMI çıkışı olarak seçilemez');set.out.hdmi.on=false}
  write('ayarlar.json',set);
  const J=x=>JSON.stringify(x),restart=J(old.out.hdmi)!=J(set.out.hdmi)||J(old.out.ndi)!=J(set.out.ndi);
  if(restart){log('Çıkışlar değişti, motor yeniden başlıyor',J({hdmi:set.out.hdmi,ndi:set.out.ndi}));eng.stop();setTimeout(()=>eng.start(set.mode,output()),2000)}
  else if(J(old.out.dl)!=J(set.out.dl)){log('DeckLink çıkışı değişti',J(set.out.dl));eng.output=output();serial(()=>eng.attach())}}
 if(s.trans&&s.trans!=old.trans||s.end&&s.end!=old.end){plan.key=null;plan()}
 if(s.mode&&s.mode!=old.mode){log('Yayın formatı değişti',s.mode);eng.stop();setTimeout(()=>eng.start(set.mode,output()),2000)}
 return set});
// --- Çıkışlar sayfası: ekranlar, ses aygıtları, NDI
let mainIdx=null,audioCache=null;
const ps=cmd=>new Promise(ok=>require('child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',cmd],{timeout:10000,windowsHide:true},(e,o)=>ok(e?'':String(o))));
// Ekranlar: motor ekranları Windows'un sırasıyla (DISPLAY1, DISPLAY2…) tanır; Electron'un ekran bilgisiyle eşleştirilir
async function screensList(){const ds=screen.getAllDisplays(),mine=ui&&!ui.isDestroyed()?screen.getDisplayMatching(ui.getBounds()).id:screen.getPrimaryDisplay().id;let L=[];
 if(process.platform=='win32'){const o=await ps("Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Screen]::AllScreens|%{$_.DeviceName+'|'+$_.Bounds.X+'|'+$_.Bounds.Y+'|'+$_.Bounds.Width+'|'+$_.Bounds.Height+'|'+$_.Primary}");
  for(const line of o.split(/\r?\n/)){const m=line.trim().match(/DISPLAY(\d+)\|(-?\d+)\|(-?\d+)\|(\d+)\|(\d+)\|(\w+)/i);if(!m)continue;const [x,y,w,h]=[+m[2],+m[3],+m[4],+m[5]];
   const d=ds.find(d=>{let r=d.bounds;try{r=screen.dipToScreenRect(null,d.bounds)}catch{}return Math.abs(r.x-x)<8&&Math.abs(r.y-y)<8})||ds.find(d=>Math.round(d.bounds.width*d.scaleFactor)==w&&Math.round(d.bounds.height*d.scaleFactor)==h&&!L.some(l=>l.did==d.id));
   L.push({idx:+m[1]-1,w,h,label:d?.label||'',did:d?.id,main:d?d.id==mine:/true/i.test(m[6])})}}
 // Test için (yalnızca geliştirmede): ikinci bir ekran varmış gibi davran
 if(!L.length&&process.env.LUMEN_TEST_SCREENS=='2')L=[{idx:0,w:1920,h:1080,label:'Ana ekran',main:true},{idx:1,w:1920,h:1080,label:'Deneme ekranı',main:false}];
 if(!L.length)L=ds.map((d,i)=>({idx:i,w:Math.round(d.bounds.width*d.scaleFactor),h:Math.round(d.bounds.height*d.scaleFactor),label:d.label||'',did:d.id,main:d.id==mine}));
 L.sort((a,b)=>a.idx-b.idx);mainIdx=L.find(l=>l.main)?.idx??null;return L.map((l,i)=>({idx:l.idx,main:l.main,name:`${i+1}. ekran${l.label?' · '+l.label:''} · ${l.w}×${l.h}`}))}
// Ses aygıtları: motora olmayan bir aygıt adı verilince, bildiği aygıtları kayıt dosyasına yazar; oradan okunur
async function audioList(){if(audioCache)return audioCache;if(!eng.ready)return[];
 await serial(()=>eng.cmd('ADD 3 AUDIO DEVICE_NAME "lumen-aygit-listesi"').catch(()=>{}));await new Promise(r=>setTimeout(r,700));
 try{const dir=path.join(DATA,'motor-kayit'),f=fs.readdirSync(dir).filter(x=>x.endsWith('.log')).map(x=>path.join(dir,x)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0];if(!f)return[];
  const t=fs.readFileSync(f,'utf8').split(/\r?\n/),j=t.map((l,i)=>l.includes('-------- OpenAL Devices -------')?i:-1).filter(i=>i>=0);if(j.length<2)return[];
  const a=j[j.length-2],b=j[j.length-1];audioCache=t.slice(a+1,b).map(l=>l.replace(/^\[[^\]]*\]\s*\[[^\]]*\]\s*/,'').replace(/^\[[^\]]*\]\s*/,'').trim()).filter(Boolean);return audioCache}catch(e){log('Ses aygıtları okunamadı',e.message);return[]}}
ipcMain.handle('outs',async(e,rescan)=>{if(rescan)audioCache=null;const [scr,aud]=await Promise.all([screensList(),audioList()]);return {screens:scr,audio:aud,ndi:ndiOk(),outs:set.out}});
// Dene: hiçbir şey yayında değilken bütün açık çıkışlara 5 saniye renk çubuğu gönderir, sonra açılıştaki görüntüye döner
ipcMain.handle('outTest',()=>{if(live&&live.id!='s1'&&live.id!='s2')return false;play(SRC.s1,null);const tok=seq;setTimeout(()=>{if(live?.id=='s1')play(set.start=='bars'?SRC.s1:SRC.s2,null)},5000);return true});
ipcMain.on('feedView',(e,v)=>feeds.setVisible(v));
ipcMain.on('openNdi',()=>shell.openExternal('https://ndi.video/tools/'));
ipcMain.on('logs',()=>{const f=path.join(DATA,'gunluk.txt');shell.openPath(fs.existsSync(f)?f:DATA)});

// --- Güncellemeler: GitHub'daki sürümlere açılışta ve 6 saatte bir bakılır.
// Hiçbir şey kendiliğinden indirilmez ya da kurulmaz; indirme ve kurma yalnızca kullanıcının düğmesiyle olur.
// İndirilen kurulum dosyası, yayımlanan sha512 özetiyle karşılaştırılmadan kurulmaz (electron-updater bunu kendisi yapar).
let up={st:'idle',at:null,ver:null,notes:[],pct:0,later:false},upd=null;
const upSend=()=>toUi('upd',up);
const notesOf=r=>{const t=Array.isArray(r)?r.map(x=>x.note||'').join('\n'):String(r||'');return t.replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").split('\n').map(x=>x.replace(/^\s*[-*•]\s*/,'').trim()).filter(Boolean).slice(0,12)};
function updater(){if(upd!==null)return upd;upd=false;if(!app.isPackaged&&!process.env.LUMEN_UPD_TEST)return upd;
 try{const {autoUpdater}=require('electron-updater');upd=autoUpdater;upd.autoDownload=false;upd.autoInstallOnAppQuit=false;upd.allowPrerelease=false;upd.logger={info:()=>{},warn:m=>log('Güncelleme',String(m).slice(0,200)),error:m=>log('Güncelleme hatası',String(m).slice(0,200)),debug:()=>{}};
  upd.on('checking-for-update',()=>{if(up.st!='dl'&&up.st!='ready'){up.st='check';upSend()}});
  upd.on('update-available',i=>{if(up.st=='dl'||up.st=='ready')return;up={...up,st:'avail',at:Date.now(),ver:i.version,notes:notesOf(i.releaseNotes)};log('Yeni sürüm var',i.version);upSend()});
  upd.on('update-not-available',()=>{if(up.st=='dl'||up.st=='ready')return;up={...up,st:'idle',at:Date.now(),ver:null,notes:[]};upSend()});
  upd.on('download-progress',p=>{up.pct=p.percent||0;upSend()});
  upd.on('update-downloaded',i=>{up={...up,st:'ready',pct:100,ver:i.version||up.ver};log('Yeni sürüm indirildi',up.ver);upSend()});
  upd.on('error',e=>{log('Güncelleme hatası',String(e?.message||e).slice(0,200));if(up.st=='dl'){up.st='avail';toUi('toast','Yeni sürüm indirilemedi. İnternet bağlantısını kontrol edip yeniden dene.')}else if(up.st=='check')up.st='err';upSend()})}catch(e){log('Güncelleme sistemi açılamadı',e.message);upd=false}
 return upd}
function upCheck(){const u=updater();if(!u){up={...up,st:'idle',at:Date.now()};upSend();return}if(up.st=='dl'||up.st=='ready')return;up.st='check';upSend();u.checkForUpdates().catch(()=>{})}
ipcMain.handle('upd',(e,a)=>{const u=updater();
 if(a=='check')upCheck();
 if(a=='download'&&u&&up.st=='avail'){up.st='dl';up.pct=0;upSend();u.downloadUpdate().catch(()=>{})}
 if(a=='later'&&u&&up.st=='ready'){up.later=true;u.autoInstallOnAppQuit=true;log('Yeni sürüm kapanışta kurulacak',up.ver)}
 if(a=='install'&&u&&up.st=='ready'){log('Yeni sürüm kuruluyor',up.ver);quitting=true;flush();feeds.stopAll();srv.stop();eng.stop();setTimeout(()=>u.quitAndInstall(true,true),600)}
 return up});
setTimeout(upCheck,20000);setInterval(upCheck,6*3600*1000);

const web=p=>({preload:path.join(__dirname,p),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:false,backgroundThrottling:false,spellcheck:false,devTools:!app.isPackaged});
function makeUi(){const a=screen.getPrimaryDisplay().workArea;
 const w=ui=new BrowserWindow({...a,minWidth:1000,minHeight:640,show:false,backgroundColor:set.theme=='light'?'#e9ecee':'#0e1011',title:'Lumen Playout',icon:path.join(__dirname,'icon.png'),webPreferences:web('ui-preload.js')});
 w.webContents.on('preload-error',(e,p,x)=>log('Ön yükleme hatası',p,x));w.webContents.on('console-message',e=>{if(e.level=='error')log('Sayfa hatası',e.message,(e.sourceId||'')+':'+e.lineNumber)});
 // Pencere hiçbir yere gitmez; yalnızca e-posta adresi ve projenin GitHub sayfası dışarıda (varsayılan e-posta programında / tarayıcıda) açılır
 const ext=u=>{if(/^mailto:lumenplayout@gmail\.com$/i.test(u)||/^https:\/\/github\.com\/oi6024\/lumen-playout(\/[\w\-\/]*)?$/i.test(u))shell.openExternal(u)};
 w.webContents.setWindowOpenHandler(({url})=>{ext(url);return{action:'deny'}});w.webContents.on('will-navigate',(e,u)=>{e.preventDefault();ext(u)});
 w.maximize();w.loadFile(path.join(__dirname,'ui.html'));w.once('ready-to-show',()=>w.show());
 w.webContents.on('did-finish-load',()=>w.webContents.setZoomFactor(set.size=='l'?1.12:1));
 w.webContents.on('before-input-event',(e,k)=>{if(k.alt&&k.code=='Space'){e.preventDefault();if(k.type=='keyDown'&&!k.isAutoRepeat)air()}});
 w.webContents.on('render-process-gone',(e,d)=>{log('Arayüz durdu',d);if(!quitting)setTimeout(()=>{if(!w.isDestroyed())w.webContents.reload()},300)});
 w.on('unresponsive',()=>log('Arayüz yanıt vermiyor'));
 w.on('close',e=>{if(quitting)return;e.preventDefault();
  const r=process.env.LUMEN_TEST||set.ask===false?1:dialog.showMessageBoxSync(w,{type:'warning',title:'Lumen Playout',message:'Program kapatılsın mı?',detail:live?`Yayında: ${live.n}. Kapatırsan DeckLink’ten çıkan görüntü ve ses kesilir.`:'DeckLink çıkışı kapanır.',buttons:['Vazgeç','Kapat'],defaultId:0,cancelId:0,noLink:true});
  if(r==1){quitting=true;flush();feeds.stopAll();srv.stop();eng.stop();setTimeout(()=>app.quit(),300)}})}
let lastAir=0;function air(){const n=Date.now();if(n-lastAir<120)return;lastAir=n;toUi('air')}

if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',()=>{if(ui){if(ui.isMinimized())ui.restore();ui.focus()}});
 app.whenReady().then(()=>{
  log('Başladı',app.getVersion(),os.release(),os.cpus()[0]?.model||'',Math.round(os.totalmem()/2**30)+' GB');
  Menu.setApplicationMenu(null);session.defaultSession.setSpellCheckerEnabled(false);
  powerSaveBlocker.start('prevent-display-sleep');
  if(!globalShortcut.register('Alt+Space',air))log('Alt+Space başka bir program tarafından kullanılıyor');
  eng.listen();eng.start(set.mode,output());srv.start();for(const x of feeds.list)if(x.on&&x.u)srv.add(x.id,x.u);
  makeUi();checkFiles();setInterval(checkFiles,15000);
  const cpu=()=>os.cpus().reduce((a,c)=>{const s=Object.values(c.times).reduce((x,y)=>x+y,0);return[a[0]+s-c.times.idle,a[1]+s]},[0,0]);
  // Alttaki kutu: bilgisayarın toplam işlemci kullanımı ve bunun içinde Lumen Playout’un payı
  let p=cpu(),lp=null,cpuBusy=false;setInterval(async()=>{if(cpuBusy)return;cpuBusy=true;try{const c=cpu(),all=Math.round((c[0]-p[0])/Math.max(1,c[1]-p[1])*100);p=c;
   const s=await procstat.cpuSeconds([process.pid,...app.getAppMetrics().map(m=>m.pid),eng.proc?.pid,srv.pid(),...srv.pids(),...feeds.pids()],log),t=Date.now();let mine=null;
   if(s!=null&&lp)mine=Math.max(0,Math.min(all,Math.round((s-lp.s)/((t-lp.t)/1000*os.cpus().length)*100)));lp=s!=null?{s,t}:null;toUi('cpu',{all,mine})}catch(e){log('CPU ölçümü',e.message)}cpuBusy=false},2000)});
 app.on('child-process-gone',(e,d)=>log('Alt süreç durdu',d));
 app.on('before-quit',()=>{quitting=true;procstat.stop();flush();feeds.stopAll();srv.stop();eng.stop()});
 app.on('window-all-closed',()=>app.quit())}
