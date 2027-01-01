// Shared race decisions. RTDB rules independently authorise every write.
(function(global){
'use strict';
const randomUUID=()=>global.crypto.randomUUID();
const C=global.BS28,R=global.BSARA_MARSHAL_RESERVATIONS,Q=global.BSARA_REPLAY;
function check(ok,message){if(!ok)throw new Error(message)}
function key(v){
 check(typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,160}$/.test(v)&&!(v in Object.prototype),'Invalid identifier');
 return v;
}
function validResult(e,i,r,pen,official=false){
 const legacyMain=official&&!r.runId&&(r.source==='manual-main'||(!r.marshalName&&['timer','manual','point-out'].includes(r.source)));
 if(!legacyMain)key(r.runId);
 check(Object.keys(r).every(k=>['runId','ms','status','at','source','marshalName','totalGates','gatesCleared','pointOut','pointOutPenaltyPoints'].includes(k)||(official&&k==='corrected'&&r.corrected===true)),'Unexpected result field');
 if(r.pointOut!=null||r.pointOutPenaltyPoints!=null)check(r.pointOut===true&&r.status==='dnf'&&Number.isFinite(r.pointOutPenaltyPoints)&&r.pointOutPenaltyPoints>=0,'Invalid point out');
 check(['finish','dnf','dns'].includes(r.status)&&Number.isSafeInteger(r.ms)&&r.ms>=0&&r.ms<=e.cutoffs[i]&&
 (r.status!=='dns'||r.ms===0)&&(r.status!=='dnf'||r.ms===e.cutoffs[i])&&Number.isSafeInteger(r.at)&&r.at>0,'Invalid time or status');
 check((legacyMain&&!r.marshalName||typeof r.marshalName==='string'&&r.marshalName.length<=100)&&(['timer','manual','point-out','dns'].includes(r.source)||(official&&r.source==='manual-main')),'Invalid source');
 if(r.gatesCleared!=null||r.totalGates!=null)check(r.totalGates===e.gateTotals[i]&&Number.isInteger(r.gatesCleared)&&r.gatesCleared>=0&&r.gatesCleared<=r.totalGates,'Check gate count');
 check(Array.isArray(pen)&&pen.length<=200,'Invalid penalties');
 const rules=Object.values(e.penaltyRules||{});
 const scoring=global.BS28_SCORING;
 for(const p of pen){
  check(Object.keys(p).every(k=>['ruleId','name','points','count','at','unit','id'].includes(k))&&Number.isSafeInteger(p.at)&&(!p.unit||p.unit==='minutes'||official&&p.unit==='seconds'),'Invalid penalty');
  if(official){check(typeof p.name==='string'&&Number.isFinite(p.points)&&Number.isSafeInteger(p.count)&&p.count>0&&p.count<=999,'Invalid recorded penalty');continue;}
  let rule=rules.find(x=>x?.id===p.ruleId);
  // Marshal adds this button separately from the event penalty list.
  if(p.ruleId==='sorrcca-bonus-gate'){
   check(scoring?.isSorrca(e.scoringFormat),'Invalid penalty format');
   const preset=rules.some(x=>x?.id==='sorrcca-progress');
   rule=preset?{name:'Bonuses',points:Number(e.sorrCaBonusPoints??-5)}:{name:'Bonus Gate',points:10};
   check(Number.isFinite(rule.points)&&(!preset||rule.points<=0)&&!p.unit,'Invalid penalty value');
  }else if(rule&&p.unit==='minutes'&&scoring?.isPureTimeAttack(e.scoringFormat)&&String(e.penaltyTimeUnit||'').toLowerCase()!=='minutes'){
   rule={...rule,points:Math.max(0,Number(rule.points))/60};
  }
  check(rule&&rule.name===p.name&&Number(rule.points)===p.points&&Number.isSafeInteger(p.count)&&p.count>0&&p.count<=999,'Unknown penalty or count');
 }
 if(!official){
  check(r.status!=='finish'||(r.ms>0&&r.ms<e.cutoffs[i]),'Finish time must be above zero and below cutoff');
  check(r.status!=='dns'||pen.length===0,'DNS cannot have penalties');
  if(scoring?.manualResultError){const issue=scoring.manualResultError(e.scoringFormat,r.status,r.ms,e.cutoffs[i],pen);check(!issue,issue);}
 }
}
function apply(root,auth,p,now=Date.now()){
 const id=key(p.event),uid=key(auth.uid),admin=auth.admin===true,e=root.events?.[id];
 check(e&&e.cutoffs,'Event unavailable');
 check(!e.planCFreeze484&&!e.planCPrimary47?.active,'Plan C handover. Online scoring is locked. Keep local backups.');
 const epoch=String(e.raceResetId||''),ctl=root.controlSessions?.[id],sessions=root.marshalSessions?.[id]||{},access=root.marshalAccessControl?.[id];
 const ops=(root.raceOperations??={})[id]??={};
 const state=(root.raceModes??={})[id]??={mode:'A',version:0};
 const reg=(root.marshalStageReservations??={})[id]??={},locks=root.stageLocks?.[id]||{};
 const plan=e.groupRotationV28,queue=ops.review??={},retired=ops.retired??={},archive=ops.history??={};
 const list=()=>Object.entries(root.marshalStageReservations[id]).filter(([k])=>/^SS\d+$/.test(k));
 const remaining=v=>Object.keys(v.drivers).filter(d=>!e.results?.[d]?.[v.stageIndex]);
 const blocked=stage=>Object.values(queue).some(x=>x.status==='open'&&(!stage||x.stage===stage));
 const valid=(u,s)=>s&&access?.enabled&&access.token&&sessions[u]?.enabled&&sessions[u].token===access.token&&sessions[u].marshalSessionId===s&&!retired[u]&&(!e.marshalFinishedAt||now<e.marshalFinishedAt+86400000);
 const note=(action,info={})=>{(ops.log??={})[randomUUID()]={action,uid,at:now,epoch,...info}};
 // Plan A writes the stage lock first. Its session pointer can survive
 // a stage reset or a disconnect between the two cleanup transactions.
 const sessionBusy=u=>!!sessions[u]?.activeLock &&
  (state.mode!=='B'||Object.values(locks).some(l=>l?.authUid===u));
 const held=reg[reg._users?.[uid]];
 if(admin){
  check(ctl?.activeSessionId&&ctl.activeSessionId===p.session,'Active Main session required');
 }else{
  check(auth.anonymous&&p.session,'Marshal login required');
  if(!valid(uid,p.session))check(p.action==='sync'&&retired[uid]?.session===p.session,'Session no longer authorised');
 }
 if(p.action==='status'){
  if(!admin)return {state,held:held?.sessionId===p.session?held:null,retired:!!retired[uid],closed:Object.values(archive).filter(v=>v.authUid===uid&&v.sessionId===p.session).map(v=>v.reservationId)};
  return {state,locks,visits:list().map(([ss,v])=>({ss,...v,remaining:remaining(v),name:sessions[v.authUid]?.marshalName||v.authUid})),
   devices:Object.entries(sessions).filter(([u,s])=>valid(u,s.marshalSessionId)&&!reg._users?.[u]&&!sessionBusy(u)).map(([uid,s])=>({uid,name:s.marshalName||uid,session:s.marshalSessionId})),
   review:Object.entries(queue).filter(([,x])=>x.status==='open').map(([key,x])=>({key,...x}))};
 }
 if(state.mode==='B'&&p.action!=='mode')check(false,'Limited Spark Plan B uses Main-assigned reservations and direct rules-checked result replay. Autonomous operations are disabled.');
 if(p.action==='mode'){
  check(admin&&['A','B'].includes(p.mode)&&p.version===state.version,'Refresh Main before changing mode');
  check(!(state.mode==='B'&&p.mode==='A'),'Plan B is permanent for this event. Create a new event to use Plan A.');
  if(p.mode===state.mode)return {state,unchanged:true};
  check(state.mode==='A'&&p.mode==='B','Only the one-way Plan A to Plan B transition is allowed.');
  check(!plan?.enabled,'This Spark Plan B release supports locked manual SS draws only. Group Rotation is not available yet; keep this event on Plan A.');
  check(Array.isArray(e.drawLocks)&&e.drawLocks.some((locked,index)=>locked===true&&Array.isArray(e.drawOrders?.[index])&&e.drawOrders[index].length>0),'Lock at least one manual SS driver draw before switching to Plan B.');
  check(!ctl.runActive,'Main timer is active. Finish and save the run first.');
  check(!Object.keys(locks).length,'Stage locked: '+Object.keys(locks).join(', ')+'. Check Emergency Marshal Recovery.');
  check(!list().length,'SS reserved: '+list().map(([ss])=>ss).join(', ')+'. Sync all assigned drivers first.');
  check(!blocked(),'Open conflict. Review it in Emergency Marshal Recovery.');
  check(!Object.values(root.marshalSyncStatus?.[id]||{}).some(s=>s.pending||s.conflicts)&&
   !Object.values(root.marshalRecoveryInbox?.[id]||{}).some(box=>Object.values(box).some(x=>x.status==='pending')),'Pending results or unresolved review');
  const markers=[];
  for(const [u,s] of Object.entries(sessions)){
   const l=s?.activeLock;
   if(!l)continue;
   const i=Number(l.stageKey),ss=l.stageName,d=l.driverId;
   check(l.authUid===u&&l.runId&&d&&Number.isInteger(i)&&i>=0&&i<20&&ss===C.ss(i),'Unrecognised marshal lock. Check the phone before changing plans.');
   const result=e.results?.[d]?.[i];
   check(result||!e.penalties?.[d]?.[i],ss+' has penalties without a result. Review before switching.');
   markers.push({u,ss,d,run:l.runId,session:l.marshalSessionId,at:l.updatedAt,official:result?.runId||null});
  }
  if(markers.length){
   const token=JSON.stringify([id,state.version,p.mode,epoch,markers]);
   if(p.checkedMarkers!==token)return {needsCheck:true,token,stages:[...new Set(markers.map(m=>m.ss))]};
   note('session markers checked',{markers});
  }
  state.mode=p.mode;state.version++;state.at=now;note('mode',{mode:p.mode});return {state};
 }
 if(p.action==='resolve'){
  const x=queue[key(p.key)];
  check(admin&&x?.status==='open'&&p.reason?.trim(),'Review and enter a reason');
  x.status='archived';x.reason=p.reason.slice(0,300);x.reviewedAt=now;x.by=uid;
  note('retain official',{key:p.key});return {archived:true};
 }
 const ss=key(p.stage),i=C.stageIndex(ss);
 check(Number.isInteger(i)&&i>=0&&i<20&&ss===C.ss(i)&&e.cutoffs[i]>0,'Invalid stage');
 let v=reg[ss];
 const result=d=>e.results?.[d]?.[i],penalties=d=>e.penalties?.[d]?.[i];
 function issue(user,session,assignment,drivers){
  check(valid(user,session)&&!sessionBusy(user)&&!locks[ss]&&!ctl?.runActive,'Device or stage unavailable');
  const row={...assignment,authUid:user,sessionId:session,status:'active',eventId:id,stageIndex:i,reservationId:randomUUID(),issuedAt:now,drivers:Object.fromEntries(drivers.map(d=>[d,true]))};
  const next=R.book(root.marshalStageReservations[id],row);
  check(next,'SS, group, driver or phone already reserved');
  root.marshalStageReservations[id]=next;
  return row;
 }
 function close(reason){
  const next=R.release(reg,v);check(next,'Reservation changed');
  root.marshalStageReservations[id]=next;archive[v.reservationId]={...v,closedAt:now,reason};
 }
 if(p.action==='releaseMarshal'){
  const owner=key(p.owner),ack=sessions[owner]?.releaseRequest;
  check(admin&&!ctl.runActive&&!blocked(ss)&&valid(owner,p.ownerSession)&&ack?.nonce===key(p.nonce)&&
    ack.status==='ready'&&ack.ss===ss&&ack.session===p.ownerSession&&ack.assignment===p.assignment&&
    ack.mode===state.mode&&ack.epoch===epoch,'Phone unavailable or assignment changed');
  if(state.mode==='A'){
   const l=locks[ss],marker=sessions[owner].activeLock;
   check(!v&&l?.eventId===id&&l.stage===ss&&l.authUid===owner&&l.marshalSessionId===p.ownerSession&&l.runId===key(p.assignment)&&
    (!marker||marker.runId===l.runId)&&(!result(l.driverId)||result(l.driverId).runId===l.runId)&&
    (result(l.driverId)||!penalties(l.driverId)),'Check run and penalties before release');
   return {unlock:l};
  }
  check(state.mode==='B'&&v?.authUid===owner&&v.sessionId===p.ownerSession&&v.reservationId===p.assignment&&
   v.epoch===epoch&&!locks[ss]&&!sessionBusy(owner)&&remaining(v).length,'Refresh assignment');
  close('marshal released');
  note('release marshal',{ss,owner,reservationId:v.reservationId});
  return {released:true};
 }
 if(p.action==='recoverLock'){
  const l=locks[ss],session=sessions[l?.authUid],active=session?.activeLock;
  check(admin&&state.mode==='A'&&!ctl.runActive&&!v&&l?.eventId===id&&l.stage===ss&&l.runId===key(p.runId)&&l.authUid===p.owner&&l.marshalSessionId===p.ownerSession&&p.reason?.trim(),'Refresh the run lock');
  check(!active||(active.stageKey===String(i)&&active.stageName===ss&&active.runId===l.runId&&active.driverId===l.driverId&&active.authUid===l.authUid&&active.marshalSessionId===l.marshalSessionId),'Different active run');
  check(!result(l.driverId)||result(l.driverId).runId===l.runId,'Review different official result');
  check(result(l.driverId)||!penalties(l.driverId),'Review partial penalties before recovery');
  retired[key(l.authUid)]={session:l.marshalSessionId,at:now};
  note('recover lock',{ss,lock:l,reason:p.reason.slice(0,300)});
  if(active)delete session.activeLock;
  delete locks[ss];
  return {recovered:true};
 }
 if(p.action==='finish'){
  check(admin&&v&&state.mode==='B'&&v.reservationId===p.reservationId&&v.epoch===epoch&&!ctl.runActive&&!blocked(ss)&&!remaining(v).length,'Review all results and conflicts first');
  for(const d of Object.keys(v.drivers)){
   check(Q.sameVisit({...v,driverId:d},e)&&result(d),'Check the official results');
   validResult(e,i,result(d),Object.values(penalties(d)||{}),true);
   (v.receipts??={})[d]=R.proof(result(d),penalties(d));
  }
  check(finish(),'Stage still locked');
  note('admin confirmed results',{ss,reservationId:p.reservationId});return {closed:true};
 }
 if(p.action==='reserve'){
  check(!admin&&state.mode==='B'&&p.version===state.version&&epoch===p.epoch&&!blocked(ss),'Refresh mode or resolve review');
  if(held&&held.sessionId===p.session&&held.stageIndex===i&&held.drawId===p.drawId&&held.epoch===epoch)return {visit:held};
  const a=Q.assignment(e,i),g=plan?.groups?.[a.groupId];
  check(a.order.length&&a.drawId===p.drawId&&a.groupId===p.groupId&&JSON.stringify(a.order)===JSON.stringify(p.order),'Draw changed');
  if(plan?.enabled){
   check(plan.phase==='RACING'&&plan.stages[ss]?.open&&plan.stages[ss].included&&!plan.stages[ss].cancelled&&g?.currentStage===ss&&['READY','RACING'].includes(g.status),'Stage closed');
   check(JSON.stringify(C.memberIds(g.members).sort())===JSON.stringify([...a.order].sort()),'Roster changed');
  }else check(e.drawLocks?.[i],'Lock the order first');
  const drivers=a.order.filter(d=>!result(d));
  check(drivers.length&&drivers.every(d=>e.drivers[key(d)]&&!Object.values(locks).some(l=>l.driverId===d)),'No eligible roster');
  const visit=issue(uid,p.session,a,drivers);note('reserve',{ss,reservationId:visit.reservationId});return {visit};
 }
 if(p.action==='replace'){
  check(admin&&v&&v.reservationId===p.reservationId&&v.epoch===epoch&&!ctl.runActive&&!locks[ss],'Refresh the reservation');
  const target=key(p.target),ids=remaining(v);
  check(!blocked(ss),'Review conflict before replacing device');
  check(target!==v.authUid&&ids.length&&ids.every(d=>Q.sameVisit({...v,driverId:d},e)),'Roster changed or already complete');
  close('device replaced');
  retired[v.authUid]={session:v.sessionId,at:now};
  const visit=issue(target,p.targetSession,Q.assignment(e,i),ids);
  note('replace',{ss,from:v.authUid,to:target});return {visit};
 }
 if(p.action==='rotate'){
  check(!admin&&state.mode==='B'&&p.version===state.version&&epoch===p.epoch&&!held&&!v&&!blocked(ss)&&!locks[ss]&&plan?.phase==='RACING','Stage unavailable');
  const gid=key(p.groupId),g=plan.groups?.[gid];
  check(!blocked(g?.lastStage||ss)&&g?.status==='CHOOSING'&&!g.currentStage&&g.visitIndex===p.visitIndex&&C.canChoose(plan,gid,ss,locks),'Group not ready');
  const draw=C.nextStartingOrder(plan,gid,e,global.BS28_SCORING);
  const next=C.reserveForRequest(plan,{requestId:key(p.requestId),groupId:gid,destination:ss,visitIndex:g.visitIndex},draw.order,locks,now);
  check(next&&!C.validatePlan(next).length&&next.stageOwners?.[ss]===gid,'Draw rejected');
  Object.assign(next.orders[gid][ss],JSON.parse(JSON.stringify({...draw,queueFirstDriverId:draw.firstDriverId})));
  e.groupRotationV28=next;
  const a=Q.assignment(e,i),drivers=a.order.filter(d=>!result(d));
  check(drivers.length&&drivers.every(d=>e.drivers[key(d)]&&!Object.values(locks).some(l=>l.driverId===d)),'No eligible roster');
  issue(uid,p.session,a,drivers);note('rotate',{ss,gid});
  return {plan:next};
 }
 check(['sync','import','manual'].includes(p.action)&&admin===(p.action!=='sync'),'Invalid action');
 const rid=key(p.reservationId),current=v?.reservationId===rid,source=current?v:archive[rid];
 check(source&&source.stageIndex===i&&(admin||source.authUid===uid&&source.sessionId===p.session),'Unknown assignment');
 const conflict=(row,reason)=>{
  const k=key(p.conflictKey);
  if(!queue[k])queue[k]={row,reason,at:now,status:'open',stage:ss,by:uid};
  return {conflict:reason};
 };
 const row=p.row,d=key(row.driverId),r=row.result,pen=row.penalties;
 check(source.drivers[d]&&row.eventId===id&&row.reservationId===rid&&row.stageIndex===i&&row.runId===r.runId&&row.epoch===source.epoch&&row.authUid===source.authUid&&row.sessionId===source.sessionId,'Wrong event or driver');
 validResult(e,i,r,pen);
 const identical=result(d)?.runId===r.runId&&R.proof(result(d),penalties(d))===R.proof(r,pen);
 if(identical&&!current&&source.epoch===epoch)return {verified:true,closed:true,at:now};
 if(!current||state.mode!=='B'||epoch!==source.epoch||!Q.sameVisit({...source,driverId:d},e)||!Q.sameVisit(row,e))return conflict(row,'Replaced device or changed visit');
 if(v.groupId){
  const g=plan.groups?.[v.groupId],stage=plan.stages?.[ss];
  if(plan.phase!=='RACING'||!stage?.included||!stage.open||stage.cancelled||g?.currentStage!==ss||!C.memberIds(g.members).includes(d))return conflict(row,'Stage or roster changed');
 }
 if(!e.drivers?.[d])return conflict(row,'Driver removed');
 if(!identical&&(result(d)||penalties(d)||locks[ss]||Object.values(e.results||{}).some(a=>Object.values(a||{}).some(x=>x?.runId===r.runId))))return conflict(row,'Existing result, penalty, lock or duplicate run');
 if(v.groupId){
  const g=plan.groups[v.groupId],who=g.firstStartByStage?.[ss];
  if(!who&&(p.audit||r.status!=='dns')){
   const a=p.audit;
   check(a&&a.reservationId===rid&&a.groupId===v.groupId&&a.stage===ss&&a.marshalUid===v.authUid&&v.drivers[a.driverId]&&v.order.indexOf(a.driverId)+1===a.queuePosition&&Number.isSafeInteger(a.at),'Confirm actual first starter');
   check(C.recordFirstStart(g,ss,a.driverId,v.order,a.at,'firstDriverHistory').recorded,'First starter not recorded');
   plan.revision=(plan.revision||0)+1;
  }else if(who&&p.audit&&p.audit.driverId!==(who.driverId||who))return conflict(row,'Different first starter');
 }
 if(!identical){
  ((e.results??={})[d]??={})[i]=r;
  if(pen.length)((e.penalties??={})[d]??={})[i]=pen;
  note(p.action,{ss,driver:d,runId:r.runId});
 }
 v.lastSync=now;
 (v.receipts??={})[d]=R.proof(r,pen);
 const done=finish();
 return {verified:true,closed:done,at:now};
 function finish(){
 const done=!remaining(v).length&&!blocked(ss)&&!locks[ss]&&Object.keys(v.drivers).every(x=>v.receipts?.[x]===R.proof(result(x),penalties(x)));
 if(done){
  if(v.groupId){
   const g=plan.groups[v.groupId];check(C.allResultsConfirmed(g,e,ss),'Incomplete group');
   delete plan.stageOwners[ss];delete g.currentStage;g.lastStage=ss;
   (g.completedStages??={})[ss]=true;g.visitIndex=(g.visitIndex||0)+1;
   if(g.type==='CATCHUP'){
    const t=plan.lateCatchup?.[C.memberIds(g.members)[0]]?.[ss];if(t)t.status='DONE';
    g.status='FINISHED';
   }else g.status=C.includedStages(plan).every(s=>g.completedStages[s])?'FINISHED':'CHOOSING';
   plan.revision=(plan.revision||0)+1;
  }
  close('verified');note('release',{ss,reservationId:v.reservationId});
 }
 return done;
 }
}
global.BSARA_VALIDATE45=validResult;global.BSARA_SPARK_APPLY=apply;
})(globalThis);
