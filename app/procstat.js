'use strict';
// Lumen Playout’un kendi işlemci payı: programın bütün parçaları (arayüz, yayın motoru, canlı yayın kutuları)
// Windows'ta arka planda tek bir PowerShell açık tutulur ve her 2 saniyede bir sorulur; Linux'ta /proc okunur.
const fs=require('fs'),{spawn,execFile}=require('child_process');
let ps=null,wait=null,buf='';
function winStart(log){if(ps)return;
 ps=spawn('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',
  "$ErrorActionPreference='SilentlyContinue';while($null -ne ($l=[Console]::In.ReadLine())){$s=0;foreach($i in $l.Split(',')){$p=Get-Process -Id ([int]$i);if($p){$s+=$p.CPU}};[Console]::Out.WriteLine([string]::Format([Globalization.CultureInfo]::InvariantCulture,'{0}',$s))}"],
  {windowsHide:true,stdio:['pipe','pipe','ignore']});
 ps.stdout.setEncoding('utf8');ps.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){const l=buf.slice(0,i).trim();buf=buf.slice(i+1);const w=wait;wait=null;w?.(parseFloat(l)||0)}});
 ps.on('error',e=>{log?.('İşlemci ölçümü başlatılamadı',e.message);ps=null});ps.on('exit',()=>{ps=null;const w=wait;wait=null;w?.(null)})}
// Verilen süreçlerin toplam işlemci süresi (saniye)
function cpuSeconds(pids,log){pids=[...new Set(pids.filter(Boolean))];
 if(process.platform=='win32')return new Promise(ok=>{winStart(log);if(!ps||wait)return ok(null);wait=ok;setTimeout(()=>{if(wait==ok){wait=null;ok(null)}},4000);try{ps.stdin.write(pids.join(',')+'\n')}catch{wait=null;ok(null)}});
 if(process.platform=='linux'){let s=0;for(const p of pids)try{const f=fs.readFileSync(`/proc/${p}/stat`,'utf8').split(') ').pop().split(' ');s+=(+f[11]+ +f[12])/100}catch{}return Promise.resolve(s)}
 return new Promise(ok=>execFile('ps',['-o','time=','-p',pids.join(',')],(e,o)=>{if(!o)return ok(null);ok(o.trim().split('\n').reduce((a,t)=>{const p=t.trim().split(/[-:]/).map(Number);let v=0;for(const x of p)v=v*60+x;return a+v},0))}))}
function stop(){try{ps?.kill()}catch{}ps=null}
module.exports={cpuSeconds,stop};
