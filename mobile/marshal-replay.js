// One immutable outbox envelope per run. Retrying never allocates a new run ID.
(function(root){
'use strict';
function conflict(message){const e=Error(message);e.review=true;throw e}
function assignment(v,s){
 const p=v.groupRotationV28,stage='SS'+(s+1),groupId=p?.enabled?p.stageOwners?.[stage]||'':'';
 const draw=p?.orders?.[groupId]?.[stage];
 return {groupId:String(groupId),drawId:String(draw?.drawId||''),epoch:String(v.raceResetId||''),
 order:Object.values(p?.enabled?draw?.order||{}:v.drawOrders?.[s]||{}).map(String)}
}
function sameVisit(r,v){
 const a=assignment(v,r.stageIndex);
 return r.epoch===a.epoch&&r.groupId===a.groupId&&r.drawId===a.drawId&&
   JSON.stringify(r.order)===JSON.stringify(a.order)&&(!r.groupId||a.order.includes(r.driverId))
}
// A Plan B shared-flow visit is authorised by Main's accepted rotation request,
// not by a marshalStageReservations record. It remains tied to the official
// Group Rotation draw, race epoch, and the requesting anonymous session.
function sharedVisit(plan,eventId,stageIndex,request,uid,sessionId,epoch){
 const si=Number(stageIndex),stage='SS'+(si+1),groupId=String(request?.groupId||''),requestId=String(request?.requestId||'');
 const group=plan?.groups?.[groupId],receipt=plan?.processedRequests?.[requestId],draw=plan?.orders?.[groupId]?.[stage];
 const v={groupRotationV28:plan,raceResetId:String(epoch||'')},a=assignment(v,si);
 const order=a.order.map(String),members=Array.isArray(group?.members)?group.members.map(String):
  Object.entries(group?.members||{}).filter(([,value])=>value!==false&&value!=null).map(([id])=>String(id));
 const drivers=draw?.drivers||{};
 if(!Number.isInteger(si)||si<0||si>19||!eventId||!uid||!sessionId||!requestId||
    request?.status!=='accepted'||String(request.authUid||'')!==String(uid)||
    String(request.sessionId||'')!==String(sessionId)||String(request.epoch||'')!==String(epoch||'')||
    String(request.destination||'')!==stage||Number(request.visitIndex)!==Number(group?.visitIndex)||
    !plan?.enabled||plan.phase!=='RACING'||!group||group.currentStage!==stage||
    !['READY','RACING'].includes(group.status)||plan.stageOwners?.[stage]!==groupId||
    !plan.stages?.[stage]?.included||!plan.stages[stage].open||plan.stages[stage].cancelled||
    a.groupId!==groupId||!a.drawId||!order.length||new Set(order).size!==order.length||
    order.length!==members.length||members.some(id=>!order.includes(id))||
    order.some(id=>drivers[id]!==true)||Object.keys(drivers).filter(id=>drivers[id]===true).length!==order.length||
    receipt?.status!=='accepted'||receipt.groupId!==groupId||receipt.stage!==stage)return null;
 return {...a,eventId:String(eventId),stageIndex:si,authUid:String(uid),sessionId:String(sessionId),
  requestId,visitIndex:Number(request.visitIndex),reservationId:'',drivers:Object.fromEntries(order.map(id=>[id,true]))};
}
// A verified Main recovery may have different timestamps and penalty row IDs.
// Only an identical scored attempt can be acknowledged without another write.
function matchesRecovery(row,event){
 const i=row.stageIndex,d=row.driverId,a=event?.results?.[d]?.[i],b=row.result;
 if(!a||!b||a.source!=='marshal-recovery'||!row.runId||a.runId!==row.runId||b.runId!==a.runId||
    a.recoverySS!=='SS'+(Number(i)+1)||String(event.raceResetId||'')!==row.epoch||
    !['finish','dnf','dns'].includes(a.status)||!Number.isFinite(a.ms))return false;
 if(['status','ms','gatesCleared','totalGates','pointOut','pointOutPenaltyPoints'].some(k=>(a[k]??null)!==(b[k]??null)))return false;
 function totals(items){
  const sum=new Map();
  for(const p of Object.values(items||{})){
   if(!p?.ruleId||!Number.isInteger(p.count??1)||(p.count??1)<1||!Number.isFinite(p.points))return null;
   const key=JSON.stringify([p.ruleId,p.points,p.unit||'']);
   sum.set(key,(sum.get(key)||0)+(p.count??1));
  }
  return JSON.stringify([...sum].sort());
 }
 const saved=totals(event.penalties?.[d]?.[i]);
 return saved!==null&&Array.isArray(row.penalties)&&saved===totals(row.penalties);
}
async function replay(r,c){
 const {eventId,stageIndex:s,driverId:d,runId}=r;
 const path='results/'+d+'/'+s,pen='penalties/'+d+'/'+s;
 const check=()=>{if(!c.ready())throw Error('Waiting for the original idle Marshal session.')};
 check();
 if(r.schema!==3||!runId||r.result.runId!==runId||!Array.isArray(r.penalties))conflict('Incomplete legacy run. Export for review.');
 if(eventId!==c.event||r.authUid!==c.uid||r.sessionId!==c.session)throw Error('Restore original device identity or request organiser review.');
 const expected=r.penalties.length?r.penalties:null;
 async function inspect(){
  check();const v=await c.read();check();
  if(!v||!v.drivers?.[d]||r.epoch!==String(v.raceResetId||''))conflict('Event reset or registration changed.');
  const result=v.results?.[d]?.[s],items=c.normalize(v.penalties?.[d]?.[s]);
  if(result!=null){
    if(!c.equal(result,r.result)||!c.equal(items,expected))conflict('Official result or penalties differ.');
    return {done:true}
  }
  if(r.groupId){
   const plan=v.groupRotationV28,stage='SS'+(s+1),group=plan?.groups?.[r.groupId],info=plan?.stages?.[stage];
   if(!plan?.enabled||plan.phase!=='RACING'||!info?.included||!info.open||info.cancelled||group?.currentStage!==stage||!['READY','RACING'].includes(group.status)||!root.BS28.memberIds(group.members).includes(d))conflict('Stage closed or roster changed.');
  }
  if(!sameVisit(r,v))conflict('Draw or group assignment changed.');
  if(items!==null&&!c.equal(items,expected))conflict('Existing penalties differ.');
  return {done:false,missing:items===null&&expected!==null}
 }
 let state=await inspect();
 if(!state.done){
  check();await c.claim(r);check();
  state=await inspect();
  if(!state.done&&c.createPair){
   check();
   const patch={[path]:r.result};
   if(state.missing)patch[pen]=expected;
   try{await c.createPair(patch)}catch(error){
    if(!(await inspect()).done)throw error;
   }
   state=await inspect();
   if(!state.done)throw Error('Batch not verified.');
  }
  if(!state.done&&state.missing){
   await c.create(pen,expected);state=await inspect();
  }
  if(!state.done){
   if(state.missing)throw Error('Penalty write not verified.');
   check();await c.create(path,r.result);
   if(!(await inspect()).done)throw Error('Result not verified.');
  }
 }
 check();await c.release(r);check();
 if(!(await inspect()).done)throw Error('Verification interrupted.');
 await c.ack(r,'events/'+eventId+'/'+path);
}
root.BSARA_REPLAY=Object.freeze({matchesRecovery,assignment,sameVisit,sharedVisit,replay});
})(globalThis);
