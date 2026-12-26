'use strict';
// Ajans yayınları için yerel aktarıcı (MediaMTX).
// Her açık kutu için ajansa TEK bir bağlantı açılır; kutudaki görüntü, önizleme ve yayın
// bu bağlantının bilgisayardaki yerel kopyasını okur. Böylece ajans tek izleyici görür.
// Aktarıcı yalnızca bu bilgisayardan (127.0.0.1) erişilebilir; ağdaki başka bir cihaz bağlanamaz.
const {spawn}=require('child_process'),fs=require('fs'),path=require('path'),http=require('http'),{EventEmitter}=require('events');

const RTMP=19360,API=19997;
const local=id=>`rtmp://127.0.0.1:${RTMP}/${id}`;

class FeedServer extends EventEmitter{
 constructor({dir,data,log}){super();Object.assign(this,{dir,data,log});this.proc=null;this.want=new Map();this.ok=false;this.stopping=false;this.fails=[]}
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
 // Kutu açılınca ajans adresi yerel bir kanala bağlanır; aktarıcı kopmalarda kendisi yeniden bağlanır
 async add(id,u){this.want.set(id,u);if(!this.ok)return;const b={source:u,sourceOnDemand:false};
  try{await this.api('POST','/v3/config/paths/add/'+id,b)}catch(e){try{await this.api('PATCH','/v3/config/paths/patch/'+id,b)}catch(e2){this.log('Aktarıcıya eklenemedi',id,e2.message)}}}
 async remove(id){this.want.delete(id);if(!this.ok)return;try{await this.api('DELETE','/v3/config/paths/delete/'+id)}catch{}}
 // Ajansa bağlı mı (yerel kopya hazır mı)
 async ready(id){if(!this.ok)return false;try{return JSON.parse(await this.api('GET','/v3/paths/get/'+id)).ready===true}catch{return false}}
 stop(){this.stopping=true;try{this.proc?.kill()}catch{}}
 pid(){return this.proc?.pid}
}
module.exports={FeedServer,local};
