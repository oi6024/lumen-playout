'use strict';
// Ajans yayınları için yerel aktarıcı (MediaMTX).
// Her açık kutu için ajansa TEK bir bağlantı açılır; kutudaki görüntü, önizleme ve yayın
// bu bağlantının bilgisayardaki yerel kopyasını okur. Böylece ajans tek izleyici görür.
// Aktarıcı yalnızca bu bilgisayardan (127.0.0.1) erişilebilir; ağdaki başka bir cihaz bağlanamaz.
// Ajansa aktarıcının kendisi değil, FFmpeg bağlanır ve görüntüyü olduğu gibi (yeniden kodlamadan) aktarıcıya iletir.
// Sebep: Bazı ajans sunucuları standart dışı RTMP iletileri gönderiyor; aktarıcı bunlarda bağlantıyı kesiyor, FFmpeg ise sorunsuz geçiyor.
const {spawn}=require('child_process'),fs=require('fs'),path=require('path'),http=require('http'),{EventEmitter}=require('events');

const RTMP=19360,API=19997;
const local=id=>`rtmp://127.0.0.1:${RTMP}/${id}`;

class FeedServer extends EventEmitter{
 constructor({dir,data,log,ffmpeg}){super();Object.assign(this,{dir,data,log,ffmpeg});this.pull=new Map();this.proc=null;this.want=new Map();this.ok=false;this.stopping=false;this.fails=[]}
 config(){return `logLevel: warn
logDestinations: [stdout]
api: yes
apiAddress: 127.0.0.1:${API}
rtsp: no
rtmp: yes
rtmpAddress: 127.0.0.1:${RTMP}
hls: no
webrtc: no
srt: no
metrics: no
pprof: no
playback: no
paths: {}
`}
 start(){this.stopping=false;const exe=path.join(this.dir,process.platform=='win32'?'mediamtx.exe':'mediamtx');
  if(!fs.existsSync(exe)){this.log('Aktarıcı bulunamadı',exe);return}
  const cfg=path.join(this.data,'aktarici.yml');fs.writeFileSync(cfg,this.config());
  const p=this.proc=spawn(exe,[cfg],{cwd:this.data,windowsHide:true,stdio:['ignore','pipe','pipe']});
  const tail=d=>{for(const l of String(d).split('\n'))if(/ERR|WAR/.test(l))this.log('Aktarıcı',l.replace(/^\S+ \S+ /,'').slice(0,200))};
  p.stdout.on('data',tail);p.stderr.on('data',tail);
  p.on('error',e=>this.log('Aktarıcı açılamadı',e.message));
  p.on('exit',c=>{this.ok=false;if(this.proc==p)this.proc=null;if(this.stopping)return;this.log('Aktarıcı kapandı',String(c));
   const n=Date.now();this.fails=this.fails.filter(x=>n-x<60000);this.fails.push(n);setTimeout(()=>{if(!this.stopping)this.start()},Math.min(8000,500*this.fails.length))});
  // Hazır olunca istenen yayınlar yeniden tanımlanır
  const t0=Date.now(),wait=()=>this.api('GET','/v3/config/global/get').then(()=>{this.ok=true;this.log('Aktarıcı hazır');for(const[id,u]of this.want)this.add(id,u);this.emit('ready')}).catch(()=>{if(this.proc==p&&Date.now()-t0<20000)setTimeout(wait,300)});
  setTimeout(wait,300)}
 api(method,url,body){return new Promise((ok,no)=>{const d=body?JSON.stringify(body):null;
  const r=http.request({host:'127.0.0.1',port:API,path:url,method,timeout:3000,headers:d?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(d)}:{}},res=>{let s='';res.on('data',x=>s+=x);res.on('end',()=>res.statusCode<300?ok(s):no(Error(res.statusCode+' '+s.slice(0,200))))});
  r.on('error',no);r.on('timeout',()=>r.destroy(Error('zaman aşımı')));if(d)r.write(d);r.end()})}
 // Kutu açılınca yerel bir kanal açılır ve FFmpeg ajans yayınını bu kanala iletir; koparsa artan aralıklarla yeniden bağlanır
 async add(id,u){const same=this.want.get(id)==u;this.want.set(id,u);if(!same)this.stopPull(id);if(!this.ok)return;
  try{await this.api('POST','/v3/config/paths/add/'+id,{source:'publisher'})}catch(e){if(!/already exists|400/.test(e.message))this.log('Aktarıcıya eklenemedi',id,e.message)}
  this.startPull(id)}
 startPull(id){const u=this.want.get(id);if(!u||this.stopping)return;const old=this.pull.get(id);if(old?.proc||old?.timer)return;
  const r=old||{n:0};this.pull.set(id,r);
  const p=r.proc=spawn(this.ffmpeg,['-hide_banner','-nostdin','-loglevel','error','-rw_timeout','8000000','-i',u,'-map','0:v:0','-map','0:a:0?','-c','copy','-f','flv',local(id)],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let err='';p.stderr.on('data',d=>{err=(err+d).slice(-400)});const t0=Date.now();
  p.on('error',e=>this.log('Ajans bağlantısı açılamadı',id,e.message));
  p.on('exit',c=>{if(r.proc==p)r.proc=null;if(this.stopping||this.pull.get(id)!=r||this.want.get(id)!=u)return;
   if(Date.now()-t0>30000)r.n=0;r.n++;if(r.n<=3||r.n%20==0)this.log('Ajans bağlantısı koptu, yeniden bağlanılıyor',id,err.trim().split('\n').pop()?.slice(0,160)||String(c));
   r.timer=setTimeout(()=>{r.timer=null;this.startPull(id)},Math.min(5000,500*r.n))})}
 stopPull(id){const r=this.pull.get(id);if(!r)return;this.pull.delete(id);clearTimeout(r.timer);try{r.proc?.kill()}catch{}}
 pids(){return [...this.pull.values()].map(r=>r.proc?.pid).filter(Boolean)}
 async remove(id){this.want.delete(id);this.stopPull(id);if(!this.ok)return;try{await this.api('DELETE','/v3/config/paths/delete/'+id)}catch{}}
 // Ajansa bağlı mı (yerel kopya hazır mı)
 async ready(id){if(!this.ok)return false;try{return JSON.parse(await this.api('GET','/v3/paths/get/'+id)).ready===true}catch{return false}}
 stop(){this.stopping=true;for(const id of [...this.pull.keys()])this.stopPull(id);try{this.proc?.kill()}catch{}}
 pid(){return this.proc?.pid}
}
module.exports={FeedServer,local};
