'use strict';
// Canlı yayın kutuları (RTMP / SRT).
// Ajansa yalnızca yerel aktarıcı (feedsrv.js) bağlanır. Kutudaki akıcı görüntü, ses seviyesi ve bağlantı durumu
// aktarıcının yerel kopyasından okunur; önizleme ve yayın da aynı yerel kopyayı kullanır.
// Boş ya da kapalı kutu hiçbir şey yapmaz, bilgisayarı yormaz.
// İşlemci tasarrufu: Kutudaki akıcı görüntü yalnızca kutular ekranda görünürken çözülür. Görünmüyorken bağlantı durumu
// yerel aktarıcıdan okunur (ajans yayını aktarıcıya geliyor mu); bunun için görüntü çözülmez.
const {spawn}=require('child_process'),{EventEmitter}=require('events'),{local}=require('./feedsrv');

const MODES={low:{stall:6,lag:1.5},mid:{stall:8,lag:3},safe:{stall:12,lag:8}};
const N=8;

class Feeds extends EventEmitter{
 constructor({ffmpeg,log,srv}){super();this.ffmpeg=ffmpeg;this.log=log;this.srv=srv;this.list=[];this.rt={};this.visible=false;this.poll=setInterval(()=>this.check(),2000)}
 // Kutular ekranda mı? Değilse küçük görüntüler durdurulur
 setVisible(v){v=!!v;if(this.visible==v)return;this.visible=v;for(const x of this.list){if(!x.on||!x.u)continue;if(v)this.start(x.id);else{this.stop(x.id);this.rt[x.id].lv=0}}this.changed()}
 // Görünmeyen kutuların bağlantı durumu: aktarıcıya ajans görüntüsü geliyor mu
 async check(){if(!this.srv||this.checking)return;this.checking=true;let ch=false;try{for(const x of this.list){const r=this.rt[x.id];if(!x.on||!x.u||r.proc||r.timer&&this.visible)continue;let rd=false;try{rd=!!await this.srv.ready(x.id)}catch{}
   const st=rd?'ok':r.st=='ok'?'bad':r.st=='bad'?'bad':'wait';if(st!=r.st){if(st=='bad'&&r.st=='ok'){r.drops++;this.log('Canlı yayın koptu',x.n)}if(st=='ok')this.log('Canlı yayın bağlandı',x.n);r.st=st;ch=true}}}finally{this.checking=false}if(ch)this.changed()}
 load(saved){const a=Array.isArray(saved)?saved:[];this.list=Array.from({length:N},(_,i)=>{const x=a[i]||{};return{id:'r'+(i+1),n:String(x.n||''),u:String(x.u||''),m:MODES[x.m]?x.m:'mid',on:false}});
  // Program açıldığında bütün kutular kapalı başlar
  for(const x of this.list)this.rt[x.id]={st:'off',drops:0,info:{},lv:0,thumb:null,proc:null,timer:null,tries:0,paused:false}}
 saved(){return this.list.map(({n,u,m})=>({n,u,m}))}
 view(){return this.list.map(x=>{const r=this.rt[x.id];return{...x,st:x.u?(x.on?r.st:'off'):'empty',drops:r.drops,info:r.info,lv:r.lv,paused:r.paused}})}
 get(id){return this.list.find(x=>x.id==id)}
 changed(){this.emit('change',this.view())}
 edit(id,{n,u,m}){const x=this.get(id);if(!x)return;const was=x.u;x.n=String(n||'').trim().slice(0,40)||'Canlı yayın';x.u=String(u||'').trim();x.m=MODES[m]?m:'mid';
  if(!x.u){x.on=false;x.n=''}const r=this.rt[x.id];if(was!=x.u){r.drops=0;r.info={};r.audio=undefined}
  if(x.on){this.stop(x.id);this.srv?.add(x.id,x.u);this.start(x.id)}else this.srv?.remove(x.id);this.emit('save');this.changed()}
 setOn(id,on){const x=this.get(id);if(!x||!x.u)return;x.on=!!on;const r=this.rt[id];
  if(on){r.drops=0;r.tries=0;r.st='wait';this.srv?.add(id,x.u);this.start(id)}else{this.stop(id);this.srv?.remove(id);r.st='off';r.thumb=null;r.lv=0}this.changed()}
 // Ajans ikinci bağlantıya izin vermezse yayındaki kutunun izleme bağlantısı geçici olarak durdurulur
 pids(){return Object.values(this.rt).map(r=>r.proc?.pid).filter(Boolean)}
 levels(){const o={};for(const x of this.list)if(x.on)o[x.id]=this.rt[x.id].lv;return o}
 pause(id,p){const r=this.rt[id];if(!r||r.paused==p)return;r.paused=p;const x=this.get(id);if(p){this.stop(id);r.st='ok'}else if(x?.on)this.start(id);this.changed()}
 src(x){return this.srv?local(x.id):x.u}
 url(id){const x=this.get(id);return x?.u?this.src(x):null}
 args(x,audio){const a=['-hide_banner','-nostdin','-loglevel','info','-rw_timeout','8000000'];
  if(/^rtmps?:/i.test(this.src(x)))a.push('-rtmp_live','live');
  // Kutudaki görüntü: saniyede 25 kare, 480 piksel genişlik; akıcı ama hafif
  a.push('-i',this.src(x),'-map','0:v:0','-an','-vf','fps=25,scale=480:-2','-c:v','mjpeg','-q:v','6','-f','image2pipe','pipe:1');
  if(audio)a.push('-map','0:a:0','-vn','-af','astats=metadata=1:reset=12,ametadata=print:key=lavfi.astats.Overall.Peak_level','-f','null','-');
  a.push('-stats','-stats_period','0.5');return a}
 start(id){const x=this.get(id),r=this.rt[id];if(!x?.on||!x.u||r.proc||r.paused||!this.visible)return;clearTimeout(r.timer);
  if(r.st!='bad')r.st='wait';const audio=r.audio!==false,t0=Date.now();let buf=Buffer.alloc(0),err='',prog='',good=false,lastOut=-1,hdr='',inDone=false;r.lastMove=Date.now();
  const p=r.proc=spawn(this.ffmpeg,this.args(x,audio),{windowsHide:true,stdio:['ignore','pipe','pipe']});
  p.on('error',e=>this.log('Canlı yayın aracı açılamadı',e.message));
  const ok=()=>{if(!good){good=true;r.tries=0;if(r.st!='ok'){r.st='ok';this.log('Canlı yayın bağlandı',x.n);this.changed()}}r.lastMove=Date.now()};
  p.stdout.on('data',d=>{buf=Buffer.concat([buf,d]);for(;;){const s=buf.indexOf(Buffer.from([0xff,0xd8]));if(s<0){buf=Buffer.alloc(0);break}const e=buf.indexOf(Buffer.from([0xff,0xd9]),s+2);if(e<0){buf=buf.subarray(s);break}
   r.thumb=buf.subarray(s,e+2);buf=buf.subarray(e+2);ok();this.emit('thumb',id,r.thumb)}});
  p.stderr.setEncoding('utf8');p.stderr.on('data',d=>{err=(err+d).slice(-8000);
   // İlerleme: ffmpeg'in durum satırındaki zaman değişiyorsa akış canlıdır
   const tm=[...d.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();if(tm){const v=tm[1]*3600+tm[2]*60+ +tm[3];if(v!=lastOut){lastOut=v;if(good||v>0)ok()}}
   for(const m of d.matchAll(/Peak_level=(-?[\d.]+|-inf)/g)){const v=m[1]=='-inf'?-120:+m[1];r.lv=Math.max(0,1+v/60)}
   // Yalnızca ajans akışının bilgisi okunur (çıkış satırları değil)
   if(!inDone){hdr+=d;const o=hdr.indexOf('Output #0');const part=o<0?hdr:hdr.slice(0,o);
    const vl=part.split('\n').find(l=>/Stream #0:\d+.*Video:/.test(l));
    if(vl){const z=vl.match(/, (\d{2,5})x(\d{2,5})/),f=vl.match(/([\d.]+) fps/)||vl.match(/([\d.]+) tbr/),k=vl.match(/(\d+) kb\/s/),al=part.split('\n').find(l=>/Stream #0:\d+.*Audio:/.test(l))?.match(/(\d+) kb\/s/);
     if(z){r.info={res:z[1]+'×'+z[2],fps:f?Math.round(+f[1]):null,kbps:k?+k[1]:null,kbpsA:al?+al[1]:0};this.changed()}}
    if(o>=0){inDone=true;hdr=''}}});
  // Donma denetimi: bağlantı açık görünse bile görüntü belirli süre ilerlemezse yeniden bağlan
  r.watch=setInterval(()=>{const lim=MODES[x.m].stall*1000;if(Date.now()-r.lastMove>Math.max(lim,good?0:15000)){this.log('Canlı yayın donmuş görünüyor, yeniden bağlanılıyor',x.n);try{p.kill()}catch{}}},1000);
  p.on('exit',(c)=>{clearInterval(r.watch);if(r.proc==p)r.proc=null;
   if(!good&&audio&&/does not contain any stream|Stream map '0:a:0' matches no streams|matches no streams/i.test(err)){r.audio=false;return this.start(id)}
   if(!x.on||r.paused||!this.visible){return}
   const notfound=/404|not ?found|StreamNotFound|NetStream\.Play\.Failed|Connection refused|Input\/output error|Server error|No such|Invalid data/i.test(err)&&!good;
   if(good){r.drops++;this.log('Canlı yayın koptu',x.n);r.st='bad'}else r.st=notfound?'none':(r.st=='bad'?'bad':'wait');
   r.tries++;const wait=Math.min(10000,1000*2**Math.min(r.tries,4));this.changed();r.timer=setTimeout(()=>this.start(id),wait)});
  this.changed()}
 stop(id){const r=this.rt[id];clearTimeout(r.timer);clearInterval(r.watch);const p=r.proc;r.proc=null;if(p)try{p.kill()}catch{}}
 stopAll(){clearInterval(this.poll);for(const x of this.list)this.stop(x.id)}
}
module.exports={Feeds,MODES};
