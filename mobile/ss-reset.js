// One multi-location write. ssResets rules compare each observed run, visit,
// race and reset generation at commit time. Never replace an event snapshot.
(function(root){
'use strict';
const entries=x=>Object.entries(x||{});
const check=(ok,why)=>{if(!ok)throw Error(why)};
const ssKey=s=>/^SS([1-9]|1[0-9]|20)$/.test(s);
async function pinDigest(id,pin){
 check(/^\d{6}$/.test(pin),'Enter a six-digit PIN.');
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('BSARA:SS:v2:'+id+':'+pin));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function prepare(s,{id,stage,current,uid,session,switchToken,takeover,phone,nonce,at}){
 const {events:e,raceModes:mode,controlSessions:ctl,marshalSessions:sessions,
  stageLocks:locks,rotationRequests:requests,ssResets:marks}=s;
 const p=e?.groupRotationV28,all=!stage,patch={},stages=new Set();
 check(e?.cutoffs&&!e.planCFreeze484&&!e.planCPrimary47?.active,'Check event or Plan C handover.');
 check(!phone||stage&&!switchToken&&!takeover,'Select one SS.');
 check(phone||takeover||session&&ctl?.activeSessionId===session,'Use the active Main Control.');
 if(switchToken)check(all&&(!mode||mode.mode==='A')&&p?.enabled&&p.phase==='RACING'&&!ctl.runActive,
  'Switch from Plan A during Group Rotation with the Main timer stopped.');
 function add(ss){if(ssKey(ss)&&(all||stage===ss))stages.add(ss)}
 Object.keys(e.cutoffs).forEach(i=>add('SS'+(Number(i)+1)));
 for(const k of [locks,p?.stageOwners,s.marshalStageReservations,s.raceDesk?.registry])Object.keys(k||{}).forEach(add);
 for(const [,r] of entries(requests))add(r.destination);
 for(const [,m] of entries(sessions))add(m.activeLock?.stageName);
 check(stages.size,'Select a valid SS.');
 if(phone){
  const mine=x=>x?.authUid===uid&&(!x.sessionId||x.sessionId===session)&&(!x.marshalSessionId||x.marshalSessionId===session);
  const free=ss=>!locks?.[ss]&&!p?.stageOwners?.[ss];
  for(const [ss,l] of entries(locks))if(ssKey(ss)&&mine(l))stages.add(ss);
  for(const [gid,r] of entries(requests)){
   const ss=r.destination;
   if(!ssKey(ss)||locks?.[ss]&&!mine(locks[ss]))continue;
   // Release the caller's active visit and pending choices for groups that
   // are still available. A superseded request cannot release another group.
   if(mine(r)&&r.status==='accepted'&&p?.stageOwners?.[ss]===gid||
      r.status==='pending'&&free(ss)&&p?.groups?.[gid]?.status==='CHOOSING'&&
      !p.groups[gid].currentStage&&!p.groups[gid].completedStages?.[ss])stages.add(ss);
  }
  // Preserve official group ownership and order. Only the phone's claim
  // is released. An assigned group can resume at its saved SS without a redraw.
  for(const [ss,gid] of entries(p?.stageOwners)){
   const g=p.groups?.[gid],i=Number(ss.slice(2))-1;
   if(!ssKey(ss)||locks?.[ss]||!g||g.currentStage!==ss||g.type==='CATCHUP'||
      g.completedStages?.[ss]||g.firstStartByStage?.[ss]||g.status!=='READY'||
      !p.stages?.[ss]?.included||!p.stages[ss].open||p.stages[ss].cancelled)continue;
   const order=Object.values(p.orders?.[gid]?.[ss]?.order||{});
   if(order.length&&order.every(d=>!e.results?.[d]?.[i]&&!e.penalties?.[d]?.[i]))stages.add(ss);
  }
  if(ssKey(current)&&!locks?.[current]&&e.cutoffs[Number(current.slice(2))-1]){
   const owner=requests?.[p?.stageOwners?.[current]];
   if(!owner||mine(owner))stages.add(current);
  }
 }
 const put=(key,value)=>{patch[key]=value};
 const path=k=>k+'/'+id;
 if(phone&&mode?.mode==='B')put(path('pinAssignments')+'/'+uid,{state:'open',source:stage,id:nonce});
 for(const ss of stages){
  const gid=p?.stageOwners?.[ss],lock=locks?.[ss],prior=marks?.[ss];
  put(path('ssResets')+'/'+ss,{id:nonce,uid,at,previous:prior?.id||'',run:lock?.runId||'',
   group:gid||'',request:requests?.[gid]?.requestId||'',epoch:String(e.raceResetId||''),
   mode:mode?.mode||'A',session,action:switchToken?'switch':all?'all':'single'});
  if(/^run-[0-9]{13}-[a-z0-9]{1,16}$/.test(lock?.runId||''))
   put(path('ssRetiredRuns')+'/'+ss+'/'+lock.runId,nonce);
  if(lock)put(path('stageLocks')+'/'+ss,null);
  // When a phone cannot read other sessions, the live run still identifies
  // the old owner. Rules admit only an exact matching active marker deletion.
  if(phone&&lock?.authUid)put(path('marshalSessions')+'/'+lock.authUid+'/activeLock',null);
 }
 for(const [gid,r] of entries(requests)){
  if(all||stages.has(r.destination))put(path('rotationRequests')+'/'+gid,null);
 }
 if(switchToken){
  put(path('marshalSessions'),null);
  put(path('marshalAccessControl'),{token:switchToken,enabled:true,updatedAt:at});
  put(path('raceModes'),{mode:'B',version:Number(mode?.version||0)+1,at});
 }else if(!phone){
  for(const [u,m] of entries(sessions)){
   for(const [key,ss] of [['activeLock',m.activeLock?.stageName],['planBHandover',m.planBHandover?.stage],['releaseRequest',m.releaseRequest?.ss]]){
    if(m[key]&&(all||ss===stage))put(path('marshalSessions')+'/'+u+'/'+key,null);
   }
  }
 }
 if(!phone){
  for(const [prefix,reg] of [[path('marshalStageReservations'),s.marshalStageReservations],[path('raceDesk')+'/registry',s.raceDesk?.registry]]){
   for(const k of Object.keys(reg||{}))if(ssKey(k)&&(all||k===stage))put(prefix+'/'+k,null);
   for(const key of ['_users','_drivers'])for(const [k,ss] of entries(reg?.[key]))
    if(all||ss===stage)put(prefix+'/'+key+'/'+k,null);
  }
  if(takeover)put(path('controlSessions'),{activeSessionId:session,activeSince:at,runActive:false,emergencyResetAt:at,emergencyResetBy:uid});
 }
 return {patch,stages:[...stages]};
}
async function reset(opts){
 const {db,id,phone,valid,stage,uid,session,digest,defaultHash,switchToken}=opts;
 const read=async k=>(await db.ref(k+'/'+id).get()).val();
 const names=['events','raceModes','stageLocks','rotationRequests','ssResets'];
 if(!phone)names.push('controlSessions','marshalSessions','marshalStageReservations','raceDesk','marshalSyncStatus','marshalRecoveryInbox');
 const load=async()=>Object.fromEntries(await Promise.all(names.map(async k=>[k,await read(k)])));
 const nonce=crypto.randomUUID(),at={'.sv':'timestamp'},args={...opts,nonce,at};
 check(valid(),'Reconnect to the event.');
 const s=await load(),{patch,stages}=prepare(s,args);
 const runs=stages.filter(ss=>s.stageLocks?.[ss]).map(ss=>ss+' '+(s.stageLocks[ss].driverName||s.stageLocks[ss].driverId||''));
 const flagged=Object.values(s.marshalSyncStatus||{}).some(x=>x.pending||x.conflicts)||
  Object.values(s.marshalRecoveryInbox||{}).some(b=>Object.values(b).some(t=>t.status==='pending'));
 const released=entries(s.rotationRequests).filter(([,r])=>stages.includes(r.destination)).map(([gid])=>gid);
 const label=switchToken?'PERMANENT SWITCH TO PLAN B':stage?'RESET '+stages.join(', '):'EMERGENCY RESET ALL SS';
 check(valid(),'Event changed.');
 if(!confirm(label+' · '+id+'\n'+(released.length?'Group requests: '+released.join(', ')+'\n':'')+(runs.length?'Locked runs: '+runs.join(', ')+'\n':'')+
  (flagged?'Pending records or conflicts reported.\n':'')+
  'Stop driving and check offline phones. Unsynced attempts require review. Release Marshal assignments and keep saved scores, groups and draw order?'+
  (switchToken?'\nAll previous links expire. Share the new Marshal link.':'\nCurrent links stay valid.')))return;
 if((!stage||runs.length)&&!confirm('FINAL CHECK · '+label+'\nI have stopped racing on the affected SS and checked unsaved times. Continue?'))return;
 if(phone){
  const proofs={};
  check(valid(),'Reconnect first.');
  for(const ss of stages){
   const path='stageResetAuthorizations/'+id+'/'+ss;
   proofs[path]={authUid:uid,session,runId:s.stageLocks?.[ss]?.runId||'__LEGACY__',pinHash:digest,...(defaultHash?{defaultHash}:{}),issuedAt:at,nonce};
   patch[path]=null;
  }
  try{await db.ref().update(proofs)}
  catch(e){throw Error('PIN or assignment not verified. Check the event PIN in Main Control and retry. No SS released.')}
 }
 const fresh=prepare(await load(),args);
 for(const [k,v] of entries(fresh.patch))check(JSON.stringify(patch[k])===JSON.stringify(v),'Assignment changed. Inspect again.');
 check(Object.keys(fresh.patch).length+(phone?stages.length:0)===Object.keys(patch).length&&valid(),'Event changed. Check again.');
 await db.ref().update(patch);
 const after=await load();
 check(stages.every(ss=>after.ssResets?.[ss]?.id===nonce&&!after.stageLocks?.[ss])&&
  !entries(after.rotationRequests).some(([,r])=>stages.includes(r.destination))&&
  (!switchToken||after.raceModes?.mode==='B'),'Reset written. A stage changed during verification. Inspect before restarting.');
 return after;
}
root.SSReset={prepare,reset,pinDigest};
})(globalThis);
