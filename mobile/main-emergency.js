import {installTakeover484} from './takeover484.js?v=484';
/* Main only. Observe existing Firebase data without writing to it. */
export function installBackup(host){
const anchor=document.getElementById('raceTransfer')||document.getElementById('localDataManagement');
if(!anchor||document.getElementById('c3Backups'))return;
anchor.insertAdjacentHTML(anchor.id==='raceTransfer'?'afterbegin':'beforebegin',"<section id=\"c3Backups\" style=\"padding:14px;margin:14px 0;background:#101e2e;color:white;border:1px solid #39526e;border-radius:14px\">\n<h3 style=\"margin:0\">During the race · Emergency backup</h3>\n<p id=\"c3Status\" role=\"status\">Waiting for Main…</p>\n<p>Last 8 changes received on this device. Keep Main open. Save each Marshal backup separately before takeover.</p>\n<select id=\"c3List\" aria-label=\"Emergency snapshots\" style=\"width:100%\"></select>\n<button type=\"button\" id=\"c3Get\" disabled>Download backup</button>\n<button type=\"button\" id=\"c3Folder\" hidden>Choose auto-save folder</button>\n<p id=\"c3Disk\">Browser storage only. Choose a folder again after reloading, or download a copy before leaving Main.</p>\n</section>");
let ref=null,source=null,locks=[],locksReady=false,detach=[];
function bind(){
 const id=host.activeEventId();
 const next=host.online&&host.controlSessionOwner&&host.dbRef?.key===id?host.dbRef:null;
 if(next===ref)return;
 for(const off of detach)off();
 detach=[];source=null;locks=[];locksReady=false;ref=next;
 if(!ref)return;
 function watch(r,set){
  const cb=s=>{if(ref===next){set(s.val());clearTimeout(seq);seq=setTimeout(tick,650)}};
  detach.push(()=>r.off('value',cb));
  r.on('value',cb,fail);
 }
 watch(next,v=>source=v);
 watch(host.app.database().ref('stageLocks/'+id),v=>{locksReady=true;locks=Object.keys(v||{})});
}
function context(){
 const id=host.activeEventId();
 return {id,source:ref&&ref===host.dbRef&&ref.key===id&&host.controlSessionOwner?source:null,
 mode:window.RaceOps?.modeLoaded?.()?(window.RaceOps.modeB()?'B':'A'):'Unverified',
 pending:host.hasPendingForEvent(id)?['Review pending Main edits']:[],locks,
 busy:!!(!locksReady||!host.connectedToServer||host.flushing||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave)};
}
installTakeover484(host,document.getElementById('c3Backups'),context);
const $=id=>document.getElementById('c3'+id);
let disk=Promise.resolve(),previousSource,previousMeta='',database,folder,folderEvent='',serial=Promise.resolve(),last='',latest='',versions=[],refreshId=0,seq=0;
const safe=s=>String(s).replace(/[^A-Za-z0-9_-]/g,'_');
const name=(id,tag)=>'BS-ARA-'+safe(id)+'-'+tag+'.json';
function db(){
 if(!database)database=new Promise((resolve,reject)=>{
  const r=indexedDB.open('BSARA-Main-Emergency',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('snapshots',{keyPath:'key'}).createIndex('event','event');
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
 });
 return database;
}
async function rows(id){
 const d=await db();
 return new Promise((ok,no)=>{
  const r=d.transaction('snapshots').objectStore('snapshots').index('event').getAll(id);
  r.onsuccess=()=>ok(r.result.sort((a,b)=>b.at-a.at));r.onerror=()=>no(r.error);
 });
}
async function save(row){
 const d=await db();
 await new Promise((ok,no)=>{
  const t=d.transaction('snapshots','readwrite'),s=t.objectStore('snapshots');
  s.put(row);t.oncomplete=ok;t.onabort=()=>no(t.error);
 });
}
function fail(e){$('Status').textContent='Backup failed · '+e.message+' · Use Export JSON backup.'}
async function show(){
 const id=context().id,n=++refreshId,list=await rows(id);
 if(n!==refreshId||id!==context().id)return;
 const old=$('List').value,wasFirst=$('List').selectedIndex<=0;
 versions=list;$('List').replaceChildren();
 for(const x of list)$('List').add(new Option(new Date(x.at).toLocaleString()+' · '+x.count+' results · '+x.mode,x.key));
 if(!wasFirst&&list.some(x=>x.key===old))$('List').value=old;
 $('Get').disabled=!list.length;
 $('Status').textContent=list.length?id+' · Last local backup '+new Date(list[0].at).toLocaleString()+' · '+list[0].count+' results':id+' · Waiting for event data from Main';
}
async function writeFolder(row){
 if(!folder||row.event!==folderEvent)return;
 const target=folder;
 try{
  const f=await target.getFileHandle(name(row.event,'emergency-'+row.slot),{create:true});
  const w=await f.createWritable();await w.write(row.body);await w.close();
  if(folder===target)$('Disk').textContent='Folder · '+row.event+' · '+f.name+' · '+new Date(row.at).toLocaleTimeString();
 }catch(e){if(folder===target){folder=null;$('Disk').textContent='Folder write failed. Choose folder again. '+e.message}}
}
function collect(){
 const c=context();
 if(c.id!==latest){latest=c.id;last='';show().catch(fail)}
 if(!c.source||c.source.planCPrimary47?.active||c.source.planCFreeze484||!c.source.drivers||!Object.keys(c.source.drivers).length)return;
 const x=c.source,copy={};
 const signal=JSON.stringify([c.id,c.mode,window.RaceOps?.modeVersion?.(),c.pending,c.locks,c.busy]);
 if(last&&previousSource===x&&signal===previousMeta)return;
 previousSource=x;previousMeta=signal;
 for(const k of ['eventName','eventDate','venue','revision43','scoringFormat','cutoffs','gateTotals','penaltyRules','penaltyTimeUnit','dnfUnclearedGateMinutes','sorrCaBonusPoints','dnfRosterCount','results','penalties','drawOrders','drawLocks','drawFairness','groupRotationV28','raceResetId','lateEntries','firstDriverHistory','firstDriverCounts'])if(x[k]!=null)copy[k]=x[k];
 copy.drivers=Object.fromEntries(Object.entries(x.drivers).map(([id,d])=>[id,{num:d.num,name:d.name}]));
 if(x.registration?.mode==='team'){
  const {size,members}=x.registration;
  copy.registration={mode:'team',size,members:Object.fromEntries(Object.keys(copy.drivers).map(id=>[id,
   Object.fromEntries(Object.entries(members?.[id]||{}).filter(([key,value])=>/^m[1-9]\d?$/.test(key)&&typeof value==='string'))
  ]))};
 }
 const meta={eventId:c.id,format:'BS-ARA-C3',mode:c.mode,modeVersion:window.RaceOps?.modeVersion?.(),source:'Main event listener',pendingPaths:c.pending,activeStages:c.locks,mainBusy:c.busy};
 // Keep payment hints outside the canonical race payload. The laptop organiser
 // must verify Free before preparing the signed takeover.
 const policy=x.registrationInfo47||x.registrationInfo;
 meta.entryChannel=x.entryChannel||'';
 if(policy)meta.registrationInfo47={fee:policy.fee,feeCents:policy.feeCents,paymentMethods:policy.paymentMethods||policy.pay};
 const stamp=JSON.stringify([copy,meta]);if(last===stamp)return;
 const at=Date.now(),count=Object.values(copy.results||{}).reduce((n,v)=>n+Object.values(v||{}).filter(Boolean).length,0);
 copy._syncBackup={...meta,exportedAt:new Date(at).toISOString()};
 const event=c.id,mode=c.mode,body=JSON.stringify(copy);
 last=stamp;
 serial=serial.then(async()=>{
  const list=await rows(event);
  const slot=list.length<8?[1,2,3,4,5,6,7,8].find(i=>!list.some(x=>x.slot===i)):list[list.length-1].slot;
  const row={key:event+':'+slot,slot,body,event,at,count,mode};
  await save(row);await show();
  disk=disk.then(()=>writeFolder(row)).catch(fail);
 }).catch(e=>{last='';fail(e)});
}
function tick(){try{collect()}catch(e){fail(e)}}
$('Get').onclick=()=>{
 const r=versions.find(x=>x.key===$('List').value);
 if(!r||r.event!==context().id)return show().catch(fail);
 const a=document.createElement('a');a.download=name(r.event,r.at);a.href=URL.createObjectURL(new Blob([r.body],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
$('Folder').hidden=!window.showDirectoryPicker;
$('Folder').onclick=async()=>{
 const id=context().id;
 try{
  const chosen=await window.showDirectoryPicker({mode:'readwrite'});
  if(context().id!==id)return;
  folder=await chosen.getDirectoryHandle('BS-ARA-'+safe(id)+'-Backups',{create:true});folderEvent=id;
  $('Disk').textContent='Folder enabled for '+id+' until this page closes.';
  const list=await rows(id);if(list.length)disk=disk.then(()=>writeFolder(list[0])).catch(fail);
 }catch(e){if(e.name!=='AbortError')$('Disk').textContent=e.message}
};
window.addEventListener('pagehide',tick);
document.addEventListener('visibilitychange',tick);
function observe(){try{bind()}catch(e){fail(e)}}
setInterval(observe,800);observe();
setInterval(tick,5000);tick();
}
