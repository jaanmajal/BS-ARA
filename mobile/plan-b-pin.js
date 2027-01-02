// One PIN reset permits one assignment. Firebase atomically consumes the
// session grant with the receipt, request and (only for a new SS) draw.
(function(root){
'use strict';
const check=(ok,reason)=>{if(!ok)throw Error(reason)};
function build({event,locks,previous,grant,groupId,ss,resume,now,scoring}){
 const {eventId,uid,sessionId,epoch,id:requestId}=grant;
 const p=event?.groupRotationV28,g=p?.groups?.[groupId],si=root.BS28.stageIndex(ss);
 check(p?.enabled&&p.phase==='RACING'&&!event.planCFreeze484&&!event.planCPrimary47?.active&&
  String(event.raceResetId||'')===epoch&&g&&g.type!=='CATCHUP'&&si>=0&&si<20&&
  !g.completedStages?.[ss]&&!p.processedRequests?.[requestId],'Race or assignment changed. Select again.');
 const members=root.BS28.memberIds(g.members);
 check(members.length&&members.every(d=>event.drivers?.[d])&&members.some(d=>!event.results?.[d]?.[si]),'Check the roster and remaining drivers.');
 check(!locks?.[ss]&&!Object.values(locks||{}).some(l=>l&&(l.authUid===uid||members.includes(String(l.driverId)))),'An active timer must be saved first.');
 check(!previous||previous.status==='rejected'||(!resume&&previous.status==='accepted'&&
  (previous.epoch!==epoch||previous.visitIndex<g.visitIndex)),'Another phone has this assignment. Select again.');
 const request={requestId,eventId,groupId,destination:ss,visitIndex:g.visitIndex,authUid:uid,sessionId,
  epoch,status:'accepted',requestedAt:now,decidedAt:now,pinAssignment:true,resume:!!resume};
 const path='events/'+eventId+'/groupRotationV28/',row=path+'orders/'+groupId+'/'+ss;
 const patch={['rotationRequests/'+eventId+'/'+groupId]:request,
  ['pinAssignments/'+eventId+'/'+uid]:{id:requestId,state:'claimed',groupId,ss},
  [path+'processedRequests/'+requestId]:{status:'accepted',groupId,stage:ss,at:now}};
 let next;
 if(resume){
  const signature=root.BSARA_HANDOVER.signature(p,ss);
  check(p.stageOwners[ss]===groupId&&signature===resume,'The saved order changed. Select the SS again.');
  next=root.BSARA_HANDOVER.addReceipt(p,{stage:ss,assignment:signature},request);
  check(next,'Cannot verify the saved driver order.');
  // First-stage draws can predate the per-driver allowlist.
  for(const d of members)if(!p.orders[groupId][ss].drivers?.[d])patch[row+'/drivers/'+d]=true;
 }else{
  check(!g.currentStage&&root.BS28.canChoose(p,groupId,ss,locks),'SS or group is no longer available.');
  const draw=root.BS28.nextStartingOrder(p,groupId,event,scoring);
  next=root.BS28.reserveForRequest(p,request,draw.order,locks,now);
  check(next,'Another group has this SS.');
  const saved=next.orders[groupId][ss];
  saved.drivers=Object.fromEntries(members.map(d=>[d,true]));
  saved.drawMethod=draw.drawMethod;saved.queueFirstDriverId=draw.firstDriverId;
  for(const key of ['firstDriverWeight','fairnessCountsAtDraw','sourceStage','sourceMetric'])
   if(draw[key]!=null)saved[key]=draw[key];
  patch[row]=saved;
  patch[path+'stageOwners/'+ss]=groupId;
  patch[path+'groups/'+groupId+'/currentStage']=ss;
  patch[path+'groups/'+groupId+'/status']='READY';
 }
 check(root.BSARA_REPLAY.sharedVisit(next,eventId,si,request,uid,sessionId,epoch),'Invalid assignment or draw.');
 return patch;
}
async function claim({db,grant,groupId,ss,resume=false,valid,scoring}){
 const {eventId,uid,sessionId,epoch}=grant;
 const read=async path=>(await db.ref(path).get()).val();
 const eventPath='events/'+eventId,reqPath='rotationRequests/'+eventId+'/'+groupId;
 const [event,locks,previous]=await Promise.all([read(eventPath),read('stageLocks/'+eventId),read(reqPath)]);
 const patch=build({event,locks,previous,grant,groupId,ss,resume,now:Date.now(),scoring});
 check(valid(),'Selection changed. Try again.');
 await db.ref().update(patch);
 const [saved,request]=await Promise.all([read(eventPath),read(reqPath)]);
 const plan=saved?.groupRotationV28;
 const visit=root.BSARA_REPLAY.sharedVisit(plan,eventId,root.BS28.stageIndex(ss),request,uid,sessionId,epoch);
 check(visit&&visit.requestId===grant.id&&String(saved.raceResetId||'')===epoch,'Assignment changed. Refresh before START.');
 return {plan,request,visit};
}
// A takeover replaces only this SS. No intermediate release is visible to
// another marshal, even when the old phone still has an active run.
async function takeOver({db,grant,groupId,ss,resume,expectedRun,expectedRequest,defaultHash,valid,mode="B"}){
 const {eventId,uid,id,sessionId,epoch}=grant;
 const read=async path=>(await db.ref(path).get()).val();
 const eventPath='events/'+eventId,reqPath='rotationRequests/'+eventId+'/'+groupId;
 const markPath='ssResets/'+eventId+'/'+ss,lockPath='stageLocks/'+eventId;
 const [event,locks,previous,mark]=await Promise.all([read(eventPath),read(lockPath),read(reqPath),read(markPath)]);
 const lock=locks?.[ss],run=lock?.runId||'',request=previous?.requestId||'';
 check(resume&&expectedRun===run&&expectedRequest===request&&valid(),'SS changed. Close and select it again.');
 if(mode==='A'){
  check(!lock||lock.authUid!==uid||lock.marshalSessionId!==sessionId,'This phone already holds the timer.');
  check(!lock||/^run-[0-9]{13}-[a-z0-9]{1,16}$/.test(run),'Use organiser reset for a legacy timer.');
  check(!previous||previous.destination===ss||previous.visitIndex<event.groupRotationV28.groups[groupId].visitIndex,'Check the current group request.');
 }
 const others={...locks};delete others[ss];
 const patch=build({event,locks:others,previous:null,grant,groupId,ss,resume,now:Date.now()});
 const at={'.sv':'timestamp'},observed={run,request,previous:mark?.id||''};
 const proof={state:'open',takeover:true,id,ss,groupId,session:sessionId,at,defaultHash,
  drawId:event.groupRotationV28.orders[groupId][ss].drawId,...observed};
 patch[markPath]={id,uid,session:sessionId,at,mode,action:'takeover',group:groupId,epoch,...observed};
 if(lock){
  patch[lockPath+'/'+ss]=null;
  if(lock.authUid)patch['marshalSessions/'+eventId+'/'+lock.authUid+'/activeLock']=null;
  if(/^run-[0-9]{13}-[a-z0-9]{1,16}$/.test(run))patch['ssRetiredRuns/'+eventId+'/'+ss+'/'+run]=id;
 }
 try{await db.ref('pinAssignments/'+eventId+'/'+uid).set(proof)}
 catch{throw Error('PIN not verified. Check the admin PIN and phone connection.')}
 check(valid(),'Selection changed. Close and select again.');
 await db.ref().update(patch);
 const [saved,accepted,marker]=await Promise.all([read(eventPath),read(reqPath),read(markPath)]);
 const plan=saved?.groupRotationV28,si=root.BS28.stageIndex(ss);
 const visit=root.BSARA_REPLAY.sharedVisit(plan,eventId,si,accepted,uid,sessionId,epoch);
 check(visit&&visit.requestId===id&&marker?.id===id&&String(saved.raceResetId||'')===epoch,
  'Could not confirm takeover. Refresh before START.');
 const unfinished=visit.order.filter(d=>!saved.results?.[d]?.[si]);
 return {plan,visit,accepted,driver:unfinished.includes(lock?.driverId)?lock.driverId:unfinished[0]};
}
root.PlanBPin={build,claim,takeOver};
})(globalThis);
