// Experimental. Only Main issues a visit. A driver's run lock cannot release it.
(function(root){
 'use strict';
 const pathFor=(event,s)=>'marshalStageReservations/'+event+'/SS'+(Number(s)+1);
 function valid(row,event,s,uid,session,d,v){
  return !!(row&&row.status==='active'&&row.reservationId&&row.eventId===event&&row.stageIndex===s&&row.authUid===uid&&row.sessionId===session&&row.drivers?.[d]===true&&(!!row.groupId||v?.drawLocks?.[s]===true)&&root.BSARA_REPLAY.sameVisit({...row,driverId:d},v));
 }
 async function refresh({db,eventId,stageIndex,authUid,sessionId,driverId}){
  const store=root.BSARA_OFFLINE_STORE,local=await store.getReservation(eventId,stageIndex);
  const remote=(await db.ref(pathFor(eventId,stageIndex)).get()).val();
  if(local&&local.reservationId!==remote?.reservationId)await store.clearReservation(eventId,stageIndex,local.reservationId);
  if(!remote)return null;
  const v=(await db.ref('events/'+eventId).get()).val();
  if(!valid(remote,eventId,stageIndex,authUid,sessionId,driverId,v))throw Error('SS reserved for a different assignment or session.');
  await store.saveReservation(remote);
  return remote;
 }
 function issue(current,candidate){
  if(current||!candidate?.order?.length||!candidate.sessionId||!candidate.authUid||!candidate.reservationId)return;
  if(!Object.keys(candidate.drivers||{}).length||Object.keys(candidate.drivers).some(d=>!candidate.order.includes(d)))return;
  return candidate;
 }
 // The entire event registry is the compare-and-swap boundary. Driver
 // and session indexes are committed with the SS, never on a later request.
 function book(registry,row){
  const key='SS'+(row.stageIndex+1),next={...registry};
  if(!Number.isInteger(row.stageIndex)||row.stageIndex<0||row.stageIndex>=20||!issue(next[key],row))return;
  const ids=Object.keys(row.drivers);
  if(Object.entries(next).some(([k,v])=>k.startsWith('SS')&&
    (v.authUid===row.authUid||v.sessionId===row.sessionId||v.reservationId===row.reservationId||
    (row.groupId&&row.groupId===v.groupId)||ids.some(d=>v.drivers?.[d]))))return;
  next._users={...next._users};next._drivers={...next._drivers};
  if(next._users[row.authUid]||ids.some(d=>next._drivers[d]))return;
  next._users[row.authUid]=key;
  for(const d of ids)next._drivers[d]=key;
  next[key]=row;
  return next;
 }
 function release(registry,row){
  const key='SS'+(row.stageIndex+1),saved=registry?.[key];
  if(!saved||saved.reservationId!==row.reservationId||saved.authUid!==row.authUid||
     saved.sessionId!==row.sessionId||registry._users?.[saved.authUid]!==key)return;
  const users={...(registry._users||{})},drivers={...(registry._drivers||{})},next={...registry};
  for(const d of Object.keys(saved.drivers)){
   if(drivers[d]!==key)return;
   delete drivers[d];
  }
  delete users[saved.authUid]; delete next[key];
  if(Object.keys(users).length)next._users=users;else delete next._users;
  if(Object.keys(drivers).length)next._drivers=drivers;else delete next._drivers;
  return next;
 }
 function firstState(event,row,audit){
  if(!row.groupId)return 'verified';
  const stage='SS'+(row.stageIndex+1),plan=event.groupRotationV28,g=plan?.groups?.[row.groupId];
  const old=g?.firstStartByStage?.[stage],first=old?.driverId||old;
  if(!g||!plan.enabled||plan.phase!=='RACING'||plan.stageOwners?.[stage]!==row.groupId||g.currentStage!==stage||
     !plan.stages?.[stage]?.open||plan.stages[stage].cancelled||!plan.stages[stage].included)return 'conflict';
  if(!audit)return first&&row.order.includes(first)&&!row.drivers[first]?'verified':'waiting';
  const d=audit.driverId;
  if(!row.drivers[d]||!root.BS28.memberIds(g.members).includes(d)||!root.BSARA_REPLAY.sameVisit({...row,driverId:d},event)||
    audit.marshalUid!==row.authUid||audit.reservationId!==row.reservationId||audit.groupId!==row.groupId||
    audit.stage!==stage||audit.queuePosition!==row.order.indexOf(d)+1||!Number.isSafeInteger(audit.at)||audit.at<=0)return 'conflict';
  if(!first)return 'review';
  return first===d&&plan.audit?.['offline-'+row.reservationId]?.driverId===d?'verified':'conflict';
 }
 function approveFirst(event,row,audit){
  if(firstState(event,row,audit)!=='review'||!event.results?.[audit.driverId]?.[row.stageIndex])return;
  const next=JSON.parse(JSON.stringify(event)),p=next.groupRotationV28,g=p.groups[row.groupId];
  if(!Number.isSafeInteger(p.revision)||p.revision<0)return;
  const result=root.BS28.recordFirstStart(g,audit.stage,audit.driverId,row.order,audit.at,'firstDriverHistory');
  if(!result.ok||!result.recorded)return;
  p.revision++;p.audit??={};
  p.audit['offline-'+row.reservationId]={action:'RECONCILE_OFFLINE_FIRST_START',stage:audit.stage,groupId:row.groupId,driverId:audit.driverId,marshalUid:row.authUid,reservationId:row.reservationId,queuePosition:audit.queuePosition,at:audit.at,reconciledAt:Date.now()};
  return next;
 }
 function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
 }
 function proof(result,penalties){
  return JSON.stringify(canonical([result,Object.values(penalties||{}).filter(x=>x!=null)]));
 }
 function complete(v,row,summary){
  return !!(summary&&summary.reservationId===row.reservationId&&summary.sessionId===row.sessionId&&summary.pending===0&&summary.conflicts===0&&Object.keys(row.drivers||{}).length>0&&
   Object.keys(row.drivers).every(d=>{
    const r=v.results?.[d]?.[row.stageIndex];
    return r&&!!r.runId&&r.runId===summary.runs?.[d]&&summary.proofs?.[d]===proof(r,v.penalties?.[d]?.[row.stageIndex])&&['finish','dns','dnf'].includes(r.status)&&root.BSARA_REPLAY.sameVisit({...row,driverId:d},v)
   }));
 }
 // Keep the SDK cache populated through a conditional transaction. A get()
 // alone does not guarantee that the first callback sees existing state.
 async function transact(ref,update){
  const keep=()=>{};
  ref.on('value',keep);
  try{await ref.get();return await ref.transaction(update,undefined,false)}
  finally{ref.off('value',keep)}
 }
 async function releaseRun(ref,row){
  const match=x=>x&&x.runId===row.runId&&x.authUid===row.authUid&&x.marshalSessionId===row.sessionId&&x.driverId===row.driverId;
  if(!match((await ref.get()).val()))return;
  await transact(ref,x=>match(x)?null:undefined);
  if(match((await ref.get()).val()))throw Error('Lock release pending');
 }
 root.BSARA_MARSHAL_RESERVATIONS=Object.freeze({async digest45(event,epoch,d,s,proof){
  const bytes=new TextEncoder().encode(JSON.stringify([event,epoch,d,s,proof]))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
 },valid,refresh,issue,book,release,complete,firstState,approveFirst,proof,pathFor,transact,releaseRun});
})(globalThis);
