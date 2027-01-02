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
// Option C. START is closed first. Active timers keep their original locks
// until the normal save path has confirmed the result and released the lock.
function waiting(s){
 const reasons=[],locks=s.stageLocks||{};
 if(s.controlSessions?.runActive)reasons.push('Main timer');
 for(const [ss,l] of entries(locks))if(l)reasons.push(ss+' '+(l.driverName||l.driverId||''));
 for(const [ss,l] of entries(s.raceModes?.finishing)){
  const result=s.events?.results?.[l.driverId]?.[Number(ss.slice(2))-1];
  const mark=s.ssResets?.[ss];
  const cleared=mark?.action==='review'&&mark.pauseId===s.raceModes.pauseId&&mark.reviewedRun===l.runId;
  if(!locks[ss]&&!cleared&&result?.runId!==l.runId)reasons.push(ss+' result unconfirmed');
 }
 for(const [,m] of entries(s.marshalSessions))if(m.activeLock&&!locks[m.activeLock.stageName])reasons.push('Check '+m.activeLock.stageName+' session');
 if(entries(s.marshalSyncStatus).some(([,x])=>x.pending||x.conflicts))reasons.push('pending marshal sync');
 if(entries(s.marshalRecoveryInbox).some(([,box])=>entries(box).some(([,x])=>x.status==='pending')))reasons.push('pending recovery');
 if(entries(s.marshalStageReservations).some(([ss])=>ssKey(ss)))reasons.push('offline reservation');
 return reasons;
}
async function setPause({db,id,session,expected,paused,valid}){
 check(valid(),'Use the active online Main Control.');
 const ref=db.ref('raceModes/'+id);
 const locks=paused?(await db.ref('stageLocks/'+id).get()).val():null;
 const finishing={};
 for(const [ss,l] of entries(locks)){
  if(ssKey(ss)&&l?.driverId&&l.runId)finishing[ss]={driverId:l.driverId,runId:l.runId};
 }
 const pauseId=paused?crypto.randomUUID():null;
 const tx=await ref.transaction(current=>{
  const m=current||{mode:'A',version:0};
  if(!valid()||m.mode!==expected.mode||m.version!==expected.version||!!m.paused===paused||
    (m.pauseId||'')!==(expected.pauseId||''))return;
  const next={...m,paused,session,at:{'.sv':'timestamp'}};
  if(paused){next.pauseId=pauseId;next.finishing=finishing}
  else{delete next.pauseId;delete next.finishing}
  return next;
 },undefined,false);
 check(tx.committed,'Event changed. Check the current pause status.');
 return tx.snapshot.val();
}
// Inspect exactly one attempt. No expiry-based unlock. A disconnected
// phone can still hold a valid unsynced finish.
function review(s,{id,stage,session,uid,nonce,at}){
 const mode=s.raceModes,lock=s.stageLocks?.[stage],tracked=mode?.finishing?.[stage];
 const pointers=entries(s.marshalSessions).filter(([,m])=>m.activeLock?.stageName===stage);
 const run=lock||tracked||pointers[0]?.[1].activeLock;
 check(ssKey(stage)&&mode?.paused&&mode.pauseId&&s.controlSessions?.activeSessionId===session&&
  !s.events?.planCFreeze484&&!s.events?.planCPrimary47?.active,'Verify Main and the paused event.');
 check(run?.runId&&run.driverId,'No running attempt or stale session to clear.');
 check(!tracked||tracked.runId===run.runId,'Attempt changed. Inspect again.');
 const prior=s.ssResets?.[stage],gid=s.events?.groupRotationV28?.stageOwners?.[stage];
 check(!(!lock&&!pointers.length&&prior?.reviewedRun===run.runId),'Already reviewed.');
 const owner=lock?.authUid||pointers[0]?.[0];
 const sync=s.marshalSyncStatus?.[owner];
 check(!sync?.pending&&!sync?.conflicts&&!entries(s.marshalRecoveryInbox?.[owner]).some(([,x])=>x.status==='pending'),
  'Pending sync or recovery for this marshal. Reconcile before clearing.');
 const index=Number(stage.slice(2))-1,driver=run.driverId;
 const result=s.events.results?.[driver]?.[index];
 check(!result||result.runId===run.runId,'Different saved result. Review before clearing.');
 const patch={['ssResets/'+id+'/'+stage]:{id:nonce,at,uid,session,action:'review',mode:mode.mode,
  pauseId:mode.pauseId,reviewedRun:run.runId,driverId:driver,previous:prior?.id||'',run:lock?.runId||'',
  group:gid||'',request:s.rotationRequests?.[gid]?.requestId||'',epoch:String(s.events.raceResetId||'')}};
 if(lock){
  patch['stageLocks/'+id+'/'+stage]=null;
  if(/^run-[0-9]{13}-[a-z0-9]{1,16}$/.test(run.runId))patch['ssRetiredRuns/'+id+'/'+stage+'/'+run.runId]=nonce;
 }
 for(const [u,m] of pointers){
  check(m.activeLock.runId===run.runId&&m.activeLock.driverId===driver&&u===owner,'Different session lock. Inspect again.');
  patch['marshalSessions/'+id+'/'+u+'/activeLock']=null;
 }
 const name=s.events.drivers?.[driver]?.name||driver;
 return {patch,stages:[stage],details:[stage,name,driver,run.runId,lock?.marshalName||owner||'',result?'Result already saved':'No official finish found'].join(' · ')};
}
function prepare(s,{id,stage,current,uid,session,switchToken,takeover,phone,nonce,at}){
 const {events:e,raceModes:mode,controlSessions:ctl,marshalSessions:sessions,
  stageLocks:locks,rotationRequests:requests,ssResets:marks}=s;
 const p=e?.groupRotationV28,all=!stage,patch={},stages=new Set();
 check(e?.cutoffs&&!e.planCFreeze484&&!e.planCPrimary47?.active,'Check event or Plan C handover.');
 check(!phone||stage&&!switchToken&&!takeover,'Select one SS.');
 check(phone||takeover||session&&ctl?.activeSessionId===session,'Use the active Main Control.');
 if(mode?.paused&&!switchToken){
  if(!phone&&stage)return review(s,{id,stage,session,uid,nonce,at});
  check(!phone&&!entries(locks).length&&!entries(mode.finishing).length,'Paused. Finish and save first. Main can review one SS lock.');
 }
 if(switchToken){
  check(mode?.paused===true&&mode.pauseId,'Press Pause Event first.');
  const wait=waiting(s);
  check(!wait.length,'Keep paused. Waiting for '+wait.join(', ')+'. Finish, save and sync before switching.');
 }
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
  put(path('raceModes'),{mode:'B',version:Number(mode.version||0)+1,paused:true,pauseId:mode.pauseId,session,at});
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
 const s=await load(),{patch,stages,details}=prepare(s,args);
 const runs=stages.filter(ss=>s.stageLocks?.[ss]).map(ss=>ss+' '+(s.stageLocks[ss].driverName||s.stageLocks[ss].driverId||''));
 const flagged=Object.values(s.marshalSyncStatus||{}).some(x=>x.pending||x.conflicts)||
  Object.values(s.marshalRecoveryInbox||{}).some(b=>Object.values(b).some(t=>t.status==='pending'));
 const released=entries(s.rotationRequests).filter(([,r])=>stages.includes(r.destination)).map(([gid])=>gid);
 const label=switchToken?'PERMANENT SWITCH TO PLAN B':stage?'RESET '+stages.join(', '):'EMERGENCY RESET ALL SS';
 check(valid(),'Event changed.');
 if(details){
  if(prompt('MAIN · CHECK '+id+'\n'+details+'\nContact the marshal. Only clear if the course is stopped and no unsaved time or penalty remains. An offline phone may still have a real run. Type '+stage+' to retire only this attempt.')!==stage)return;
 }else if(switchToken){
  if(!confirm(label+' · '+id+'\nConfirm every marshal has saved and synced all results. Old links will expire. START stays blocked until Main resumes.'))return;
 }else if(!confirm(label+' · '+id+'\n'+(released.length?'Group requests: '+released.join(', ')+'\n':'')+(runs.length?'Locked runs: '+runs.join(', ')+'\n':'')+
  (flagged?'Pending records or conflicts reported.\n':'')+
  'Stop driving and check offline phones. Unsynced attempts require review. Release Marshal assignments and keep saved scores, groups and draw order?'+
  (switchToken?'\nAll previous links expire. Share the new Marshal link.':'\nCurrent links stay valid.')))return;
 if(!details&&!switchToken&&(!stage||runs.length)&&!confirm('FINAL CHECK · '+label+'\nI have stopped racing on the affected SS and checked unsaved times. Continue?'))return;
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
 check(details===fresh.details,'Run or result changed. Inspect again.');
 for(const [k,v] of entries(fresh.patch))check(JSON.stringify(patch[k])===JSON.stringify(v),'Assignment changed. Inspect again.');
 check(Object.keys(fresh.patch).length+(phone?stages.length:0)===Object.keys(patch).length&&valid(),'Event changed. Check again.');
 await db.ref().update(patch);
 const after=await load();
 check(stages.every(ss=>after.ssResets?.[ss]?.id===nonce&&!after.stageLocks?.[ss])&&
  (details||!entries(after.rotationRequests).some(([,r])=>stages.includes(r.destination)))&&
  (!switchToken||after.raceModes?.mode==='B'&&after.raceModes.paused===true&&after.raceModes.pauseId===s.raceModes.pauseId),'Reset written. A stage changed during verification. Inspect before restarting.');
 return after;
}
root.SSReset={prepare,reset,pinDigest,setPause,waiting};
})(globalThis);
