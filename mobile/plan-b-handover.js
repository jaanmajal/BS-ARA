// Plan B only. A phone may ask for a visit, but only Main can approve it.
// The session child is untrusted input. Derive the UID from its key and
// rebuild every authorization field from Main's current Firebase snapshots.
(function(root){
'use strict';
const ttl=5*60*1000;
function check(ok,why){if(!ok)throw Error(why)}
function describe(plan,ss){
 const gid=plan?.stageOwners?.[ss],group=plan?.groups?.[gid],stage=plan?.stages?.[ss];
 const row=plan?.orders?.[gid]?.[ss];
 check(/^SS([1-9]|1[0-9]|20)$/.test(ss)&&plan?.enabled===true&&plan.phase==='RACING'&&
  stage?.included===true&&stage.open===true&&!stage.cancelled&&gid&&group?.currentStage===ss&&
  ['READY','RACING'].includes(group.status)&&!group.completedStages?.[ss]&&Number.isInteger(group.visitIndex),
  'Select an open SS with an active group.');
 const order=Object.values(row?.order||{}).map(String),members=root.BS28.memberIds(group.members);
 check(typeof row?.drawId==='string'&&row.drawId&&order.length&&new Set(order).size===order.length&&
  members.length===order.length&&members.every(id=>order.includes(id))&&new Set(members).size===members.length,
  'The official order and the group roster do not match. Check the draw on Main.');
 return {groupId:gid,stage:ss,visitIndex:group.visitIndex,drawId:row.drawId,createdAt:row.createdAt||0,order};
}
function signature(plan,ss){return JSON.stringify(describe(plan,ss))}
const current=(r,now)=>r&&typeof r.id==='string'&&/^[a-zA-Z0-9-]{12,64}$/.test(r.id)&&
 typeof r.at==='number'&&r.at<=now+5000&&now-r.at<ttl;
function sameRecord(a,b){
 return a===b||!!(a&&b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]));
}
function validate(s,uid,ticket,now,controlId){
 const {event:v,controlSessions:ctl,marshalAccessControl:access,marshalSessions:sessions,
  raceModes:mode,stageLocks:locks,marshalRecoveryInbox:inbox,marshalStageReservations:legacy,
  marshalSyncStatus:sync,rotationRequests:requests}=s;
 const ss=ticket.stage,si=Number(ss.slice(2))-1,session=sessions?.[uid],p=v?.groupRotationV28;
 check(controlId&&ctl?.activeSessionId===controlId&&!ctl.runActive&&mode?.mode==='B'&&v&&!v.planCFreeze484&&!v.planCPrimary47?.active,
  'Use the active online Main Control in Plan B with no running timer.');
 check(current(ticket,now)&&sameRecord(session?.planBHandover,ticket)&&
  access?.enabled===true&&access.token&&session?.enabled===true&&session.token===access.token&&
  session.marshalSessionId&&session.marshalSessionId===ticket.sessionId&&
  (!v.marshalFinishedAt||now<v.marshalFinishedAt+86400000),'Request expired or phone changed. Ask for a new request.');
 const visit=describe(p,ss),gid=visit.groupId,order=visit.order,prior=requests?.[gid]||null;
 check(ticket.epoch===String(v.raceResetId||'')&&ticket.assignment===JSON.stringify(visit)&&
  ticket.previousId===(prior?.requestId||'')&&prior?.status!=='pending',
  'Assignment changed. Ask for a new request.');
 check(order.every(id=>v.drivers?.[id])&&order.some(id=>!v.results?.[id]?.[si]),'No remaining driver or roster changed.');
 check(!legacy?.[ss]&&!legacy?._users?.[uid]&&!order.some(id=>legacy?._drivers?.[id]),'Resolve the old manual reservation first.');
 check(!locks?.[ss]&&!Object.values(locks||{}).some(l=>l&&(l.authUid===uid||order.includes(String(l.driverId))))&&
  !Object.entries(sessions).some(([id,m])=>m.activeLock&&(id===uid||m.activeLock.stageName===ss||order.includes(String(m.activeLock.driverId)))),
  'Run or session locked. Finish and sync before handover.');
 check(!Object.entries(requests||{}).some(([g,r])=>g!==gid&&r?.authUid===uid&&
  (r.status==='pending'||(r.status==='accepted'&&p.groups?.[g]?.currentStage===r.destination))),
  'This phone already has another assignment.');
 check(![uid,prior?.authUid].some(id=>id&&(sync?.[id]?.pending||sync?.[id]?.conflicts))&&
  !Object.values(inbox||{}).some(box=>Object.values(box||{}).some(t=>t.status==='pending'&&Number(t.stageIndex)===si)),
  'Resolve pending results or conflicts before handover.');
 return {visit,prior};
}
function addReceipt(plan,ticket,request){
 const ss=ticket.stage,gid=request.groupId;
 if(!plan||plan.processedRequests?.[request.requestId])return;
 try{if(signature(plan,ss)!==ticket.assignment)return}catch{return}
 const next=structuredClone(plan),row=next.orders[gid][ss];
 // Older Main draws have an order but no v30 allowlist. Never redraw.
 row.drivers=Object.fromEntries(Object.values(row.order).map(id=>[String(id),true]));
 const receipt={status:'accepted',groupId:gid,stage:ss,at:request.decidedAt};
 (next.processedRequests??={})[request.requestId]=receipt;
 (next.audit??={})['handover-'+request.requestId]={action:'MARSHAL_HANDOVER',stage:ss,groupId:gid,
  previousRequestId:ticket.previousId,requestId:request.requestId,at:request.decidedAt};
 next.revision=Number(next.revision||0)+1;
 return root.BSARA_REPLAY.sharedVisit(next,request.eventId,Number(ss.slice(2))-1,request,
  request.authUid,request.sessionId,request.epoch)?next:undefined;
}
async function approve({db,eid,uid,ticket,controlId,valid}){
 const ref=name=>db.ref(name+'/'+eid);
 const read=async name=>(await ref(name).get()).val();
 const names=['controlSessions','marshalAccessControl','marshalSessions','raceModes','stageLocks',
  'marshalRecoveryInbox','marshalStageReservations','marshalSyncStatus','rotationRequests','events'];
 const load=async()=>Object.fromEntries(await Promise.all(names.map(async k=>[k==='events'?'event':k,await read(k)])));
 const offset=(await db.ref('.info/serverTimeOffset').once('value')).val()||0,now=()=>Date.now()+offset;
 const guard=()=>check(valid(),'Main session changed or disconnected. Refresh before retrying.');
 guard();
 const {visit,prior}=validate(await load(),uid,ticket,now(),controlId);
 guard();
 const gid=visit.groupId,requestId='handover-'+crypto.randomUUID();
 const request={eventId:eid,status:'accepted',groupId:gid,destination:visit.stage,visitIndex:visit.visitIndex,
  authUid:uid,sessionId:ticket.sessionId,epoch:ticket.epoch,requestId,handoverId:ticket.id,decidedAt:now()};
 const gate=ref('rotationRequests').child(gid),plan=ref('events').child('groupRotationV28');
 const transact=root.BSARA_MARSHAL_RESERVATIONS.transact;
 // Retire the old approval first. Under v30 neither phone can start between
 // this CAS and the matching receipt. Check again for a racing START.
 const claim=await transact(gate,old=>valid()&&sameRecord(old,prior)?request:undefined);
 check(claim.committed,'Another approval changed the assignment. Refresh.');
 let publishing=false;
 try{
  const fresh=await load();
  check(fresh.rotationRequests?.[gid]?.requestId===requestId,'Request superseded.');
  fresh.rotationRequests[gid]=prior;
  validate(fresh,uid,ticket,now(),controlId);
  guard();
  publishing=true;
  const result=await transact(plan,p=>valid()&&current(ticket,now())?addReceipt(p,ticket,request):undefined);
  publishing=false;
  check(result.committed,'The official order changed. Ask for a new request.');
 }catch(error){
  // Never restore an old owner after an ambiguous receipt acknowledgement.
  // A fresh handover can recover an interrupted request with no receipt.
  if(!publishing&&valid())await transact(gate,r=>r?.requestId===requestId?prior:undefined);
  throw error;
 }
 return request;
}
root.BSARA_HANDOVER=Object.freeze({describe,signature,current,validate,addReceipt,approve});
})(globalThis);
