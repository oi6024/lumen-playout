'use strict';
// CasparCG yayın motorunu başlatır, komut gönderir ve anlık durumunu okur.
// 1. kanal yayındır (DeckLink'e gider), 2. kanal sessiz önizlemedir (hiçbir yere çıkmaz).
// İki kanal da görüntüsünün küçük bir kopyasını programa yollar; ekrandaki iki monitör bununla beslenir.
// Motor çökerse yeniden başlatılır; program arayüzü bundan etkilenmez.
// Güvenlik: motorun komut kapısına ağdaki başka bir bilgisayar bağlanabilir (CasparCG yalnızca yerel ağ kartını dinlemeyi desteklemiyor).
// Bu yüzden program bağlanır bağlanmaz iki kanalı her açılışta yeniden üretilen gizli bir anahtarla kilitler;
// başka biri yayını değiştiremez, durduramaz, çıkış ekleyip kaldıramaz. Kilidi açma parolası da her açılışta yenidir.
const crypto=require('crypto'),{spawn}=require('child_process'),net=require('net'),dgram=require('dgram'),fs=require('fs'),path=require('path'),{EventEmitter}=require('events');

const MODES={'1080i5000':{w:1920,h:1080,fps:50,n:'1080i50',pv:'576p2500'},'1080p2500':{w:1920,h:1080,fps:25,n:'1080p25',pv:'576p2500'},'1080p5000':{w:1920,h:1080,fps:50,n:'1080p50',pv:'576p2500'},'720p5000':{w:1280,h:720,fps:50,n:'720p50',pv:'576p2500'}};
const PVFPS={'576p2500':25,'720p5000':50,'720p2500':25};
// Monitör görüntüsü: motor her kanalın küçük JPEG kopyasını bu yerel UDP kapılarına gönderir
// Küçük ekranlar: 1 = yayın, 2 = önizleme. Yayın ekranının görüntüsü 3. kanaldan alınır; bu kanal 1. kanalı (yayını) düşük çözünürlükte ve saniyede 25 karede kopyalar.
// Önizleme (2) ve kopya (3) kanalları 576p25'tir (16:9 olarak işlenir). Küçük ekranlar için yeterli; motorun işlemci yükünü yaklaşık %40 azaltır.
const MON={1:7311,2:7312},MONCH={1:3,2:2},monUrl=ch=>`udp://127.0.0.1:${MON[ch]}?pkt_size=65000`;
const MONARGS='-format mjpeg -codec:v mjpeg -filter:v scale=640:360:flags=fast_bilinear,format=yuvj420p -q:v 6 -an';
const q=s=>'"'+String(s).replace(/\\/g,'/').replace(/"/g,'\\"')+'"';

class Engine extends EventEmitter{
 constructor({dir,data,log,port=5250,osc=6250}){super();Object.assign(this,{dir,data,log,port,osc});this.proc=null;this.sock=null;this.queue=[];this.cur=null;this.buf='';this.ready=false;this.stopping=false;this.fails=[];this.out={ok:false,why:'başlatılıyor'}}
 config(mode){const d=this.data,p=x=>path.join(d,x).replace(/\\/g,'/')+'/';for(const x of ['motor-medya','motor-kayit','motor-veri','motor-sablon'])fs.mkdirSync(path.join(d,x),{recursive:true});
  return `<?xml version="1.0" encoding="utf-8"?>
<configuration>
 <paths><media-path>${p('motor-medya')}</media-path><log-path disable="false">${p('motor-kayit')}</log-path><data-path>${p('motor-veri')}</data-path><template-path>${p('motor-sablon')}</template-path></paths>
 <log-level>info</log-level>
 <lock-clear-phrase>${this.clear}</lock-clear-phrase>
 <channels><channel><video-mode>${mode}</video-mode><consumers>${this.consumersXml()}</consumers></channel><channel><video-mode>${MODES[mode]?.pv||'576p2500'}</video-mode><consumers/></channel><channel><video-mode>576p2500</video-mode><consumers/></channel></channels>
 <controllers><tcp><port>${this.port}</port><protocol>AMCP</protocol></tcp></controllers>
 <amcp><media-server><host>localhost</host><port>8000</port></media-server></amcp>
 <osc><default-port>${this.osc}</default-port></osc>
 <ffmpeg><producer><auto-deinterlace>interlaced</auto-deinterlace><threads>4</threads></producer></ffmpeg>
 <html><enable-gpu>false</enable-gpu></html>
</configuration>
`}
 // Ekran kartından HDMI, NDI ve sistem sesi çıkışları motorun ayar dosyasında tanımlanır (yalnızca böyle dikey eşitleme açılabiliyor).
 // Bunlar değişince motor yeniden başlatılır. DeckLink ise çalışırken eklenip çıkarılır.
 consumersXml(){const o=this.output||{},x=t=>String(t).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';');let r='';
  if(o.hdmi?.on&&o.hdmi.idx!=null)r+=`<screen><device>${o.hdmi.idx+1}</device><windowed>false</windowed><borderless>true</borderless><interactive>false</interactive><vsync>true</vsync><always-on-top>true</always-on-top><stretch>uniform</stretch><aspect-ratio>16:9</aspect-ratio><name>Lumen Playout</name></screen>`;
  if(o.hdmi?.on)r+=`<system-audio>${o.hdmi.audio?`<device-name>${x(o.hdmi.audio)}</device-name>`:''}</system-audio>`;
  if(o.ndi?.on)r+=`<ndi><name>${x(o.ndi.name||'Lumen Playout')}</name><allow-fields>false</allow-fields></ndi>`;
  return r}
 start(mode,output){this.mode=mode;this.output=output;this.stopping=false;this.key=crypto.randomBytes(18).toString('hex');this.clear=crypto.randomBytes(18).toString('hex');
  const cfg=path.join(this.data,'motor.config');fs.writeFileSync(cfg,this.config(mode));
  const exe=path.join(this.dir,process.platform=='win32'?'casparcg.exe':'casparcg');
  if(!fs.existsSync(exe)){this.setOut(false,'Yayın motoru bulunamadı. Programı yeniden kurun.');return}
  this.log('Motor başlatılıyor',mode);
  const p=this.proc=spawn(exe,[cfg],{cwd:this.dir,windowsHide:true,stdio:['pipe','ignore','ignore'],env:{...process.env,LANG:'C.UTF-8',LC_ALL:'C.UTF-8'}});
  p.on('error',e=>this.log('Motor açılamadı',e.message));
  p.on('exit',(c,s)=>{this.log('Motor kapandı',String(c),String(s));if(this.proc==p)this.proc=null;this.drop();if(this.stopping)return;
   const n=Date.now();this.fails=this.fails.filter(x=>n-x<60000);this.fails.push(n);
   this.setOut(false,'Yayın motoru yeniden başlatılıyor');this.emit('down');setTimeout(()=>{if(!this.stopping)this.start(this.mode,this.output)},Math.min(8000,500*this.fails.length))});
  this.connect(Date.now())}
 connect(t0){if(this.stopping||!this.proc)return;const s=net.createConnection({host:'127.0.0.1',port:this.port});s.setNoDelay(true);s.setEncoding('utf8');
  s.on('connect',async()=>{this.sock=s;this.buf='';this.log('Motora bağlanıldı');
   try{await this.cmd('VERSION');for(const ch of [1,2,3])await this.cmd(`LOCK ${ch} ACQUIRE ${this.key}`).catch(e=>this.log('Kanal kilitlenemedi',ch,e.message));await this.attach();this.ready=true;this.emit('ready')}catch(e){this.log('Motor hazırlanamadı',e.message)}});
  s.on('data',d=>this.read(d));
  s.on('error',()=>{});
  s.on('close',()=>{const was=this.sock==s;if(was){this.drop()}if(!this.stopping&&this.proc){if(was)this.log('Motor bağlantısı koptu');setTimeout(()=>this.connect(t0),Date.now()-t0<60000?400:2000)}})}
 drop(){this.ready=false;this.sock=null;const q=[...this.queue];this.queue=[];if(this.cur){q.unshift(this.cur);this.cur=null}for(const x of q)x.no(Error('motor bağlantısı yok'))}
 async attach(){this.setOut(false,'çıkış bağlanıyor');const o=this.output;
  try{for(const d of [1,2,3,4])if(d!=o.dl?.dev||!o.dl?.on)await this.cmd('REMOVE 1 DECKLINK '+d).catch(()=>{});await this.cmd('REMOVE 1 DECKLINK '+(o.dl?.dev||1)).catch(()=>{});
   if(o.raw){await this.cmd(o.raw);this.setOut(true,'')}
   else if(o.dl?.on){await this.cmd(`ADD 1 DECKLINK ${o.dl.dev||1} EMBEDDED_AUDIO`);this.setOut(true,'')}
   else this.setOut(true,'')}
  catch(e){this.log('DeckLink bağlanamadı',e.message);this.setOut(false,'DeckLink kartı bulunamadı veya başka bir program kullanıyor')}
  // Monitör kopyaları (DeckLink bağlanamasa bile monitörler çalışsın)
  await this.cmd('PLAY 3-10 route://1').catch(e=>this.log('Yayın kopyası açılamadı',e.message));
  for(const m of [1,2]){const ch=MONCH[m];await this.cmd(`REMOVE ${ch} STREAM ${monUrl(m)}`).catch(()=>{});await this.cmd(`ADD ${ch} STREAM ${monUrl(m)} ${MONARGS}`).catch(e=>this.log('Monitör kopyası açılamadı',m,e.message))}}
 setOut(ok,why){this.out={ok,why};this.emit('out',this.out)}
 read(d){this.buf+=d;
  for(;;){if(!this.cur){const i=this.buf.indexOf('\r\n');if(i<0)return;this.log('Beklenmeyen yanıt',this.buf.slice(0,i));this.buf=this.buf.slice(i+2);continue}
   const i=this.buf.indexOf('\r\n');if(i<0)return;const head=this.buf.slice(0,i),code=+head.slice(0,3);let end=i+2,body='';
   if(code==201){const j=this.buf.indexOf('\r\n',end);if(j<0)return;body=this.buf.slice(end,j);end=j+2}
   else if(code==200){const j=this.buf.indexOf('\r\n\r\n',end);if(j<0)return;body=this.buf.slice(end,j);end=j+4}
   this.buf=this.buf.slice(end);const c=this.cur;this.cur=null;clearTimeout(c.t);
   if(code>=200&&code<300)c.ok(body);else c.no(Error(head));this.pump()}}
 cmd(s){return new Promise((ok,no)=>{if(!this.sock)return no(Error('motor hazır değil'));this.queue.push({s,ok,no});this.pump()})}
 pump(){if(this.cur||!this.queue.length||!this.sock)return;const c=this.cur=this.queue.shift();
  c.t=setTimeout(()=>{if(this.cur==c){this.log('Motor yanıt vermedi',c.s.replace(/ACQUIRE \S+/,'ACQUIRE ***'));this.cur=null;c.no(Error('zaman aşımı'));this.sock?.destroy()}},8000);
  this.sock.write(c.s+'\r\n','utf8')}
 stop(){this.stopping=true;try{this.sock?.write('KILL\r\n')}catch{}const p=this.proc;if(p)setTimeout(()=>{try{p.kill()}catch{}},1500)}
 // Anlık durum: motorun UDP ile gönderdiği OSC paketleri
 listen(){const u=this.udp=dgram.createSocket({type:'udp4',reuseAddr:true});u.on('error',e=>this.log('Durum kanalı hatası',e.message));
  u.on('message',b=>{const o={};try{walk(b,o)}catch{return}this.emit('osc',o)});u.bind(this.osc,'127.0.0.1')}
}
function str(b,i){const j=b.indexOf(0,i);return[b.toString('utf8',i,j),(j+4)&~3]}
function msg(b,o){let[p,i]=str(b,0),[t]=[null];[t,i]=str(b,i);const a=[];
 for(const ch of t.slice(1)){if(ch=='i'){a.push(b.readInt32BE(i));i+=4}else if(ch=='f'){a.push(b.readFloatBE(i));i+=4}else if(ch=='h'){a.push(Number(b.readBigInt64BE(i)));i+=8}else if(ch=='d'){a.push(b.readDoubleBE(i));i+=8}else if(ch=='s'){let v;[v,i]=str(b,i);a.push(v)}else if(ch=='T')a.push(true);else if(ch=='F')a.push(false)}
 o[p]=a}
function walk(b,o){if(b.toString('ascii',0,7)=='#bundle'){let i=16;while(i<b.length){const n=b.readInt32BE(i);walk(b.subarray(i+4,i+4+n),o);i+=4+n}}else msg(b,o)}
module.exports={Engine,MODES,PVFPS,MON,q};
