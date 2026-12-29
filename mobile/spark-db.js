/* RTDB Spark. No service credentials, HTTP functions, or database-root reads. */
(function(root){
'use strict';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const copy=x=>JSON.parse(JSON.stringify(x));
const fail=s=>{throw Error(s)};
const diff=(patch,prefix,before={},after={})=>{
 for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
  if(!same(before[k],after[k]))patch[prefix+'/'+k]=after[k]??null;
 }
};
async function spark(db,actor,p,valid){
 const {event:id,action,stage:ss}=p,{uid,admin}=actor;
 if(!/^[A-Za-z0-9-]{1,80}$/.test(id))fail('Check event ID.');
 const desk='raceDesk/'+id,event='events/'+id;
 const get=async path=>(await db.ref(path).get()).val();
 if(p.row){
  const bytes=new TextEncoder().encode(JSON.stringify([p.reservationId,p.row.driverId,p.row.runId,BSARA_MARSHAL_RESERVATIONS.proof(p.row.result,p.row.penalties)]));
  p.conflictKey=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 }
 for(let retry=0;retry<5;retry++){
  if(!valid())fail('Reconnect before verifying changes.');
  const seq=await get(desk+'/seq')||0;
  const [mode,e,locks,session,ctl,access,registry,history,review,retired,inbox,sync,legacy,residual]=await Promise.all([
   get('raceModes/'+id),get(event),get('stageLocks/'+id),get('marshalSessions/'+id+(admin?'':'/'+uid)),
   admin?get('controlSessions/'+id):null,admin?get('marshalAccessControl/'+id):null,
   get(desk+'/registry'),get(desk+'/history'),get(desk+'/review'),get(desk+'/retired'),
   action==='mode'?get('marshalRecoveryInbox/'+id):null,
   action==='mode'?get('marshalSyncStatus/'+id):null,
   action==='mode'?get('marshalStageReservations/'+id):null,
   action==='mode'?get('raceOperations/'+id+'/review'):null]);
  if(!valid())fail('Connection changed.');
  if(!e||!session&&!admin)fail('Check event and session.');
  if(action==='mode'&&(Object.keys(legacy||{}).some(k=>/^SS\d+$/.test(k))||
    Object.values(residual||{}).some(x=>x?.status==='open')))fail('Resolve outstanding reservations and conflicts first.');
  const op={history:history||{},review:review||{},retired:retired||{}};
  const state={marshalSyncStatus:{[id]:sync},events:{[id]:e},raceModes:{[id]:mode||{mode:'A',version:0}},controlSessions:{[id]:ctl},
   marshalSessions:{[id]:admin?session||{}:{[uid]:session}},marshalAccessControl:{[id]:admin?access:{enabled:true,token:session?.token}},
   marshalStageReservations:{[id]:registry||{}},raceOperations:{[id]:op},stageLocks:{[id]:locks||{}},marshalRecoveryInbox:{[id]:inbox}};
  const before=copy(state);
  if((await get(desk+'/seq')||0)!==seq)continue;
  const out=BSARA_SPARK_APPLY(state,actor,p);
  if(action==='status'||out.needsCheck||out.unchanged)return out;
  if(action==='releaseMarshal'&&out.unlock){
   // Plan A uses a per-run lock outside the Plan B registry. Never delete a newer run.
   const ref=db.ref('stageLocks/'+id+'/'+ss);
   const tx=await ref.transaction(l=>valid()&&same(l,out.unlock)?null:undefined,undefined,false);
   if(!tx.committed)fail('Run changed. Refresh before retrying.');
   await db.ref('marshalSessions/'+id+'/'+p.owner+'/activeLock').transaction(l=>
    l?.runId===p.assignment&&l.stageName===ss&&l.marshalSessionId===p.ownerSession?null:undefined,undefined,false);
   return {released:true};
  }
  const patch={},reg=state.marshalStageReservations[id],old=before.marshalStageReservations[id],prior=before.raceOperations[id];
  if(out.conflict&&!prior.review[p.conflictKey])patch[desk+'/alerts/'+ss+'/'+p.conflictKey]=true;
  if(action==='resolve')patch[desk+'/alerts/'+prior.review[p.key].stage+'/'+p.key]=null;
  if(action==='mode')patch['raceModes/'+id]=out.state;
  if(action==='recoverLock'){
   patch['stageLocks/'+id+'/'+ss]=null;
   patch['marshalSessions/'+id+'/'+p.owner+'/activeLock']=null;
   patch[desk+'/recover/'+ss]={runId:p.runId,owner:p.owner,session:p.ownerSession,reason:p.reason,at:Date.now()};
  }
  for(const name of ['history','review','retired','log'])diff(patch,desk+'/'+name,prior[name],op[name]);
  for(const k of ['_users','_drivers'])diff(patch,desk+'/registry/'+k,old[k],reg[k]);
  const prefix=desk+'/registry/'+ss;
  if(ss&&!same(old[ss],reg[ss])){
   const prev=old[ss],v=reg[ss];
   if(prev&&v&&prev.reservationId===v.reservationId){
    diff(patch,prefix+'/receipts',prev.receipts,v.receipts);
    patch[prefix+'/lastSync']=v.lastSync;
   }else{
    patch[prefix]=v?{...v,roster:v.order.map((driver,index)=>({driver,index})),stageKey:String(v.stageIndex),ss,positions:Object.fromEntries(v.order.map((d,index)=>[d,String(index)]))}:null;
    if(prev&&!v&&action!=='releaseMarshal'){
     patch[desk+'/completed/'+prev.reservationId]={ss,proof:prev.order.map((driver,index)=>({index,driver,run:e.results[driver][prev.stageIndex].runId}))};
    }
   }
  }
  if(!same(e.groupRotationV28,before.events[id].groupRotationV28)){
   const plan=e.groupRotationV28;
   plan.revision=(before.events[id].groupRotationV28.revision||0)+1;
   patch[event+'/groupRotationV28']=plan;
  }
  if(p.row&&!out.conflict){
   const {driverId:d,stageIndex:i,runId}=p.row;
   if(!before.events[id].results?.[d]?.[i]&&e.results?.[d]?.[i]){
    patch[event+'/results/'+d+'/'+i]=e.results[d][i];
    const pen=e.penalties?.[d]?.[i];
    if(pen?.length)patch[event+'/penalties/'+d+'/'+i]=pen;
    patch[desk+'/runs/'+runId]={ss,driver:d,stageKey:String(i),reservationId:p.reservationId,penalties:!!pen?.length};
   }
  }
  if(!Object.keys(patch).length)return out;
  patch[desk+'/seq']=seq+1;
  if(admin)patch[desk+'/control']={session:p.session,seq:seq+1};
  if(!valid())fail('Connection changed. Saved runs remain on the phone.');
  try{await db.ref().update(copy(patch));return out}
  catch(err){
   if(!valid())throw err;
   if((await get(desk+'/seq')||0)===seq)throw err;
  }
 }
 fail('Another marshal updated this event. Refresh and retry.');
}
root.BSARA_SPARK=spark;
})(globalThis);
