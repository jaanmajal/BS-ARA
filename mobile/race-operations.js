/* Shared Main / Marshal mode and recovery controls. No administrator secret in this client. */
window.installRaceOps=host=>{
'use strict';
const $=id=>document.getElementById(id),clone=structuredClone,phone=host.phone,store=window.BSARA_OFFLINE_STORE;
const cache=id=>'bsara-mode:'+id;
const ready=()=>window.BSARA_OPERATIONS_READY===true||!!(event&&localStorage.getItem('spark-ready:'+event)==='1');
const pilot=()=>false;
let event='',sub,watch,primaryRef,primaryListener,state={mode:'A',version:0},loaded=false;
const el=(tag,text,parent)=>{const n=document.createElement(tag);n.textContent=text;parent?.append(n);return n};
const panel=el('section','');panel.id='raceOperations';panel.className='card';
panel.setAttribute('aria-label','Race operation mode');
const title=el('strong','RACE OPERATION MODE',panel),msg=el('p','Connect to Firebase to verify mode.',panel);
const controls=el('div','',panel),info=el('p','',panel),details=el('div','',panel);
info.setAttribute('role','status');
let busy=false,releases;
function button(parent,label,fn){
 const b=el('button',label,parent);b.type='button';
 b.onclick=async()=>{
  if(busy)return;
  busy=true;b.disabled=true;info.textContent='';
  try{await fn()}catch(e){info.textContent=e.message}finally{busy=false;b.disabled=false}
 };return b;
}
async function request(action,body={}){
 const id=host.activeEventId(),user=host.auth?.currentUser;
 if(!host.online||!navigator.onLine||!host.connectedToServer||!user||host.dbRef?.key!==id||(!phone&&!host.controlSessionOwner))throw Error('Connect the correct event first.');
 if(blocked())throw Error('Plan C lock. Keep local backups.');
 const valid=()=>!blocked()&&host.connectedToServer&&host.activeEventId()===id&&host.auth?.currentUser===user&&host.dbRef?.key===id;
 const out=await BSARA_SPARK(host.app.database(),{uid:user.uid,anonymous:user.isAnonymous,admin:!phone&&!user.isAnonymous},
  {...body,action,event:id,session:phone?host.marshalSessionId:host.controlSessionId,version:state.version},valid);
 if(!valid())throw Error('Session changed. Refresh and verify the assignment.');
 return out;
}
const blocked=()=>!!(host.data?.planCPrimary47?.active||host.data?.planCFreeze484||localStorage.getItem('planC-primary:'+host.activeEventId()));
const modeB=()=>ready()&&event===host.activeEventId()&&state.mode==='B';
function paint(){
 if(blocked()){
  panel.hidden=false;title.textContent='PLAN C  /  ONLINE SCORING PAUSED';
  msg.textContent='Keep every backup. Export phone data before switching to the laptop.';
  for(const b of controls.querySelectorAll('button'))b.disabled=true;
  return;
 }
 if($('pilotControls'))$('pilotControls').hidden=true;
 if($('pilotVerify'))$('pilotVerify').hidden=!pilot();
 if(!ready()){
  panel.hidden=phone;
  title.textContent=state.mode==='B'?'PLAN B  /  STARLINK SYNC':pilot()?'PLAN B  /  PHONE TRIAL':'PLAN A  /  ONLINE';
  msg.textContent=event+' · '+(host.connectedToServer?'Connected':'Offline');
  info.textContent=pilot()?'Plan B test mode. Use the standard SS selection and Main Control rotation workflow.':'Plan B uses the same SS selection, driver order and Group Rotation workflow as Plan A. Main Control stays online through Starlink; Marshal results sync over Wi-Fi or 4G when available. If all devices lose internet, use Plan C.';
  for(const b of controls.querySelectorAll('button')){
   b.disabled=!pilot()||b.dataset.mode!=='B';
   b.setAttribute('aria-pressed',String(b.dataset.mode===(pilot()?'B':'A')));
  }
  return;
 }
 title.textContent=modeB()?'PLAN B  /  STARLINK SYNC':'PLAN A  /  ONLINE';
 msg.textContent=event+' · '+(loaded&&host.connectedToServer?'Connected':'Offline / unverified');
 for(const b of controls.querySelectorAll('[data-mode]')){
  const mode=b.dataset.mode,active=mode===state.mode,locked=state.mode==='B'&&mode==='A';
  b.disabled=busy||locked||active;
  b.textContent=locked?'Plan A · Locked':active?'Plan '+mode+' · Active':mode==='A'?'Plan A · Online':'Plan B · Starlink / Auto Sync';
  b.title=locked?'Plan B is permanent for this event. Create a new event to use Plan A.':mode==='B'&&!active?'Switching to Plan B is permanent for this event.':'';
  b.setAttribute('aria-pressed',String(active));
 }
 if(phone)controls.hidden=!modeB();
 for(const b of controls.querySelectorAll('[data-plan-a-only]'))b.hidden=false;
}
function observe(){
 const id=host.activeEventId();
 if(event!==id||watch&&(!host.app||!host.auth?.currentUser||watch.root.toString()!==host.app.database().ref().toString())){
  if(watch)watch.off('value',sub);
  if(primaryRef)primaryRef.off('value',primaryListener);
  event=id;watch=null;loaded=false;details.replaceChildren();info.textContent='';
  if(!phone)releases.replaceChildren();
  state=JSON.parse(localStorage.getItem(cache(id))||'null')||{mode:'A',version:0};
 }
 if(host.app&&host.online&&host.auth?.currentUser&&host.dbRef?.key===id&&!watch){
  primaryRef=host.dbRef.child('planCPrimary47');
  primaryListener=primaryRef.on('value',snapshot=>{
   const marker=snapshot.val();
   if(marker?.active===true&&marker.eventId===id){
    localStorage.setItem('planC-primary:'+id,'1');
    if(id===host.activeEventId())paint();
   }
  });
  watch=host.app.database().ref('raceModes/'+id);
  sub=watch.on('value',s=>{
   if(id!==host.activeEventId())return;
   localStorage.setItem('spark-ready:'+id,'1');
   if(!loaded)info.textContent='';
   panel.hidden=false;
   for(const b of controls.querySelectorAll('button'))b.disabled=false;
   state=s.val()||{mode:'A',version:0};loaded=true;localStorage.setItem(cache(id),JSON.stringify(state));paint();
   if(phone)host.outboxStatus().catch(console.warn);
  },()=>{loaded=false;info.textContent='Cannot verify mode. Check access.'});
 }
 paint();
}
async function auditFor(v){
 return store.getMeta('first-start:'+v.eventId+':SS'+(v.stageIndex+1)+':'+v.reservationId);
}
async function reconcileClosed(id){
 for(const v of await store.listReservations(id)){
  let live=null;
  try{live=(await host.app.database().ref(BSARA_MARSHAL_RESERVATIONS.pathFor(id,v.stageIndex)).get()).val();}
  catch(e){if(e?.code!=='PERMISSION_DENIED')throw e;}
  if(live?.reservationId!==v.reservationId)await store.clearReservation(id,v.stageIndex,v.reservationId,true);
 }
}
async function downloadVisit(current=()=>true){
 const id=host.activeEventId(),s=Number(host.stage),d=String(host.selected());
 if(!modeB()||!loaded||!d||host.running||host.savingResult||host.pendingRun||!await host.verifyMarshalSessionOnline())throw Error('Select the SS and driver assigned by Main while connected.');
 const rows=await store.listAll(id);
 if(rows.some(x=>x.status==='conflict'||x.status==='pending'&&x.stageIndex!==s))throw Error('Finish syncing or review conflicts first.');
 for(const old of await store.listReservations(id)){
  let live=null;
  try{live=(await host.app.database().ref(BSARA_MARSHAL_RESERVATIONS.pathFor(id,old.stageIndex)).get()).val();}
  catch(e){if(e?.code!=='PERMISSION_DENIED')throw e;}
  if(live?.reservationId!==old.reservationId)await store.clearReservation(id,old.stageIndex,old.reservationId,true);
 }
 const a=BSARA_REPLAY.assignment({...host.data,groupRotationV28:host.bs28Plan()},s);
 if(!current()||!modeB()||host.running||host.pendingRun||host.savingResult||String(host.selected())!==d||!a.order.includes(d))throw Error('Selection changed. Select SS again.');
 let visit=null;
 try{visit=await BSARA_MARSHAL_RESERVATIONS.refresh({db:host.app.database(),eventId:id,stageIndex:s,authUid:host.auth.currentUser.uid,sessionId:host.marshalSessionId,driverId:d});}
 catch(e){if(e?.code==='PERMISSION_DENIED')throw Error('Main has not assigned this SS to your current Marshal session. Ask Main to assign it, then retry.');throw e;}
 if(!visit||!current()||!modeB()||id!==host.activeEventId()||s!==Number(host.stage)||!BSARA_MARSHAL_RESERVATIONS.valid(visit,id,s,host.auth.currentUser.uid,host.marshalSessionId,d,{...host.data,groupRotationV28:host.bs28Plan()}))throw Error('Main has not assigned this SS to your current Marshal session. Ask Main to assign it, then retry.');
 await store.saveReservation(visit);
 host.persist();
 if(!(await store.getReservation(id,s))||!localStorage.getItem(host.storageKey))throw Error('Phone storage unavailable.');
 info.textContent='ASSIGNMENT CONFIRMED · SS'+(s+1)+' · '+Object.keys(visit.drivers).length+' drivers · Offline recording ready';
 await host.outboxStatus();host.render();
}
async function send(row){
 const out=await request('sync',{stage:'SS'+(row.stageIndex+1),reservationId:row.reservationId,row,audit:await auditFor(row)});
 if(out.conflict){await store.markConflict(row.id,out.conflict);throw Error('Admin review • '+out.conflict)}
 if(!out.verified)throw Error('Waiting for verification');
 const path='results/'+row.driverId+'/'+row.stageIndex;
 const remote=(await host.dbRef.get()).val();
 if(!remote||String(remote.raceResetId||'')!==row.epoch||BSARA_MARSHAL_RESERVATIONS.proof(remote.results?.[row.driverId]?.[row.stageIndex],remote.penalties?.[row.driverId]?.[row.stageIndex])!==BSARA_MARSHAL_RESERVATIONS.proof(row.result,row.penalties))throw Error('Waiting for confirmed result and penalties');
 await store.markAcknowledged(row.id,{verified:true,serverPath:path,serverAt:out.at});
 host.removePendingIfMatches(path,row.result,row.eventId);
 const pp=path.replace('results/','penalties/');
 const prev=host.pending.find(x=>host.queueEventId(x)===row.eventId&&x.path===pp);
 if(prev&&host.sameValue(host.normalizePenaltyList(prev.value),host.normalizePenaltyList(row.penalties)))host.removePendingIfMatches(pp,prev.value,row.eventId);
 if(out.closed){
  await store.clearReservation(row.eventId,row.stageIndex,row.reservationId,true);
  info.textContent='All results verified • choose the next available SS.';
 }
}
async function rotate(gid,dest){
 const id=host.activeEventId(),uid=String(host.auth?.currentUser?.uid||''),session=String(host.marshalSessionId||''),
       epoch=host.data?.raceResetId===undefined?'':host.data.raceResetId,now=Date.now(),requestId=crypto.randomUUID();
 if(!modeB()||!loaded||!uid||!session||!host.online||!host.connectedToServer||!navigator.onLine)
  throw Error('Reconnect this Marshal to Firebase before requesting the next SS.');
 if(host.running||host.pendingRun||host.savingResult||host.bs28Submitting)
  throw Error('Finish and save the current run before selecting the next SS.');
 if(!confirm('Move '+gid+' to '+dest+'? Main Control will generate and publish the official driver order.'))return;
 host.bs28Submitting=true;
 try{
 if(!await host.verifyMarshalSessionOnline())throw Error('Marshal session is no longer authorised.');
 const db=host.app?.database();if(!db)throw Error('Firebase is not ready.');
 // Marshal sessions may read their own session record, but not Main's private
 // marshalAccessControl node. Firebase Rules validate that private token at write time.
 const [eventSnap,locksSnap,sessionSnap]=await Promise.all([
  db.ref('events/'+id).get(),db.ref('stageLocks/'+id).get(),
  db.ref('marshalSessions/'+id+'/'+uid).get()
 ]);
 if(id!==host.activeEventId()||!host.connectedToServer)throw Error('Event or connection changed. Refresh before retrying.');
 const event=eventSnap.val(),plan=event?.groupRotationV28,g=plan?.groups?.[gid],stage=plan?.stages?.[dest],
       locks=locksSnap.val()||{},marshal=sessionSnap.val();
 if(!plan?.enabled||plan.phase!=='RACING'||!g||g.status!=='CHOOSING'||g.currentStage||
    Number(g.visitIndex||0)!==Number(host.bs28Plan()?.groups?.[gid]?.visitIndex||0))
  throw Error('This group is no longer ready. Refresh the group list.');
 if(!stage?.included||!stage.open||stage.cancelled||plan.stageOwners?.[dest]||
    g.completedStages?.[dest]||locks[dest])
  throw Error(dest+' is no longer available. Choose another open SS.');
 if(!marshal?.enabled||marshal.marshalSessionId!==session||
    String(event.raceResetId??'')!==String(epoch??''))
  throw Error('Marshal session or event changed. Reconnect and refresh.');
 const request={status:'pending',authUid:uid,sessionId:session,epoch,groupId:gid,
  destination:dest,visitIndex:Number(g.visitIndex||0),requestId,at:now};
 const ref=db.ref('rotationRequests/'+id+'/'+gid);
 const tx=await ref.transaction(old=>{
  if(old?.status==='pending')return;
  return request;
 },undefined,false);
 if(!tx.committed)throw Error('A request for this group is already pending. Refresh before selecting again.');
 host.bs28LivePlan=plan;host.bs28LivePlanEvent=id;host.bs28LivePlanReady=true;
 localStorage.setItem(host.bs28RequestKey(),JSON.stringify({
  groupId:gid,destination:dest,requestId,savedAt:now,sessionId:session,epoch
 }));
 host.bs28NextGroupChoice='';host.bs28NextSSChoice='';host.bs28GroupUserChosen=false;
 host.bs28RenderMarshal();host.render();
 }finally{host.bs28Submitting=false;host.bs28RenderMarshal()}
}
async function backup(){
 const id=host.activeEventId(),runs=await store.listAll(id),audits={};
 for(const v of runs)if(v.reservationId)audits[v.reservationId]=await auditFor(v);
 const reservations=(await store.listReservations(id)).filter(v=>v.status==='active').map(v=>({reservationId:v.reservationId,stageIndex:v.stageIndex,epoch:v.epoch||''}));
 const busy=!!(host.running||host.pendingRun||host.savingResult);
 const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify({event:id,runs,audits,reservations,busy})],{type:'application/json'}));
 a.download=id+'-marshal-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function releaseMarshal(id,ss,item,mode,check,notice){
 const owner=item.authUid,ownerSession=item.sessionId||item.marshalSessionId;
 const assignment=item.reservationId||item.runId;
 check();
 if(!owner||!ownerSession||!assignment||!host.controlSessionOwner)throw Error('Refresh Main first.');
 if(!confirm('Release '+(item.name||item.marshalName||'marshal')+' from '+ss+'? Keep the original order, results and links. Keep the phone online and idle.'))return false;
 const nonce=crypto.randomUUID(),db=host.app.database();
 const ref=db.ref('marshalSessions/'+id+'/'+owner+'/releaseRequest');
 const epoch=String(host.data.raceResetId||'');
 const started=Date.now();
 notice.textContent='Checking '+ss+' with the original phone…';
 try{
  check();await ref.set({ss,nonce,assignment,reservationId:item.reservationId||'',session:ownerSession,mode,epoch,status:'waiting',at:{'.sv':'timestamp'}});
  const status=await new Promise((resolve,reject)=>{
   const stop=()=>{clearTimeout(timer);ref.off('value',read)};
   const read=s=>{const q=s.val();if(q?.nonce!==nonce||q.status!=='waiting'){stop();resolve(q?.nonce===nonce?q.status:'changed')}};
   const timer=setTimeout(()=>{stop();resolve('timeout')},20000);
   ref.on('value',read,e=>{stop();reject(e)});
  });
  check();
  if(status!=='ready'||Date.now()-started>22000)throw Error(status==='busy'?'Finish timing and sync on the original phone first.':'No confirmation. Open the updated Marshal app online and retry.');
  await request('releaseMarshal',{stage:ss,owner,ownerSession,assignment,nonce});
  notice.textContent=ss+' released. Links, results and draw kept.';return true;
 }finally{
  ref.transaction(q=>q?.nonce===nonce?null:undefined,undefined,false).catch(console.warn);
 }
}
async function listReleases(box){
 const id=host.activeEventId(),out=await request('status');
 if(id!==host.activeEventId())return;
 box.replaceChildren();
 const mode=out.state.mode,items=mode==='B'?[...out.visits.map(v=>[v.ss,v]),...Object.entries(out.locks).filter(([ss])=>!out.visits.some(v=>v.ss===ss))]:Object.entries(out.locks);
 if(!items.length)el('p',mode==='A'?'Plan A · No run locked. Marshals can switch freely.':'Plan B · No active Marshal runs.',box);
 for(const [ss,v] of items){
  const card=el('div','',box),notice=el('p','',card);
  const check=()=>{if(id!==host.activeEventId()||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave||!host.connectedToServer)throw Error('Check event and connection first.')};
  notice.textContent=[ss,v.groupId,v.name||v.marshalName].filter(Boolean).join(' · ');
  if(mode==='B'&&v.reservationId&&!v.remaining.length){el('p','Verify completed results in Recovery.',card);continue}
  const btn=button(card,'Release Marshal · '+ss,async()=>{
   try{if(await releaseMarshal(id,ss,v,mode,check,notice))btn.hidden=true}
   catch(e){notice.textContent=ss+' · '+e.message}
  });
 }
}
async function inspect(){
 const id=host.activeEventId(),out=await request('status');
 if(id!==host.activeEventId())return;
 details.replaceChildren();state=out.state;paint();
 const check=()=>{if(host.activeEventId()!==id||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave)throw Error('Refresh the event and finish the active run first.')};
 el('h3','Emergency Marshal Recovery',details);
 el('p',out.visits.length+' reserved · '+Object.keys(out.locks).length+' run locks · '+out.review.length+' for review',details);
 if(state.mode==='A'||state.mode==='B')for(const [stage,l] of Object.entries(out.locks)){
  if(state.mode==='B'&&out.visits.some(v=>v.ss===stage))continue;
  const card=el('article','',details);
  el('strong',stage+' · '+l.marshalName+' · '+l.driverName,card);
  button(card,'Recover failed phone',async()=>{
   check();
   const reason=prompt('Stop the original phone and check the paper record. This retires its access for this event. Enter the reason.');
   if(!reason?.trim()||!confirm('Release only '+stage+' for '+l.driverName+'? Any unsynced time must be checked manually.'))return;
   await request('recoverLock',{stage,reason,owner:l.authUid,ownerSession:l.marshalSessionId,runId:l.runId});await inspect();
  });
 }
 for(const v of out.visits){
  const card=el('article','',details),names=v.remaining.map(d=>host.data.drivers[d]?.name||d);
  el('strong',v.ss+' · '+v.groupId+' · '+v.name,card);
  el('p',names.length+' unverified · '+names.join(', '),card);
  el('small',v.lastSync?'Last sync '+new Date(v.lastSync).toLocaleString():'No verified upload yet',card);
  if(!v.remaining.length){
   const results=v.order.map(d=>[d,host.data.results?.[d]?.[v.stageIndex],host.data.penalties?.[d]?.[v.stageIndex]||[]]);
   el('pre',JSON.stringify(results,null,2),card);
   button(card,'Verify official results & release SS',async()=>{
    check();if(!confirm('Confirm official times and penalties for '+v.ss+' and release this assignment?'))return;
    await request('finish',{stage:v.ss,reservationId:v.reservationId});await inspect();
   });
   continue;
  }
  const select=el('select','',card);select.setAttribute('aria-label','Replacement device for '+v.ss);
  select.add(new Option('Select replacement phone',''));
  for(const device of out.devices)select.add(new Option(device.name+' · '+device.uid.slice(-6),device.uid));
  button(card,'Replace device & resume remaining drivers',async()=>{
   check();const target=out.devices.find(x=>x.uid===select.value);
   if(!target)throw Error('Connect the replacement phone first.');
   if(!confirm('Revoke '+v.name+' for this event and transfer '+v.ss+' to '+target.name+'? Check any unsynced paper results first.'))return;
   await request('replace',{stage:v.ss,reservationId:v.reservationId,target:target.uid,targetSession:target.session});await inspect();
  });
  if(v.remaining.length)manual(card,v,check);
 }
 for(const x of out.review){
  const card=el('article','',details);
  el('strong',x.stage+' • '+x.row.driverId+' • '+x.reason,card);
  el('pre',JSON.stringify({incoming:x.row.result,penalties:x.row.penalties,official:host.data.results?.[x.row.driverId]?.[x.row.stageIndex]||null},null,2),card);
  if(window.review45)window.review45(x.row,card,async()=>{
   check();await request('resolve',{key:x.key,reason:'Main reviewed both submissions and verified the official decision'});await inspect()
  })
  button(card,'Archive alert only · no result change',async()=>{
   check();const reason=prompt('Reason for retaining the official record or rejecting this submission');
   if(reason?.trim()){await request('resolve',{key:x.key,reason});await inspect()}
  });
 }
 const file=el('input','',details);file.type='file';file.accept='.json';file.setAttribute('aria-label','Marshal backup');
 button(details,'Import reviewed phone backup',async()=>{
  check();const f=file.files[0];if(!f||f.size>5000000)throw Error('Choose a backup under 5 MB.');
  const b=JSON.parse(await f.text());
  if(b.event!==id||!Array.isArray(b.runs))throw Error('Different event or unsupported backup.');
  const rows=b.runs.filter(r=>r.status!=='synced'&&r.reservationId);
  if(!rows.length||!confirm('Review '+rows.length+' unsynced runs for '+id+'? Each run requires confirmation.'))return;
  let done=0;
  for(const row of rows){
   check();if(!confirm('SS'+(row.stageIndex+1)+' · '+row.driverId+'\n'+JSON.stringify([row.result,row.penalties])))continue;
   const res=await request('import',{row,stage:'SS'+(row.stageIndex+1),reservationId:row.reservationId,audit:b.audits?.[row.reservationId]});
   if(res.verified)done++;
  }
  info.textContent=done+' verified. Check the review list.';await inspect();
 });
}
function manual(card,v,check){
 const box=el('details','',card);el('summary','Manual result from score sheet',box);
 const choose=el('select','',box);
 for(const d of v.remaining)choose.add(new Option(host.data.drivers[d]?.name||d,d));
 const status=el('select','',box);
 for(const s of ['finish','dnf','dns'])status.add(new Option(s.toUpperCase(),s));
 function number(label){const l=el('label',label,box),n=el('input','',l);n.type='number';n.min=0;n.value=0;return n}
 const time=number('Time in seconds'),gates=number('Gates cleared for DNF');
 time.step='0.01';
 const counts=Object.values(host.data.penaltyRules||{}).map(r=>[r,number(r.name+' ×')]);
 button(box,'Verify and record missing result',async()=>{
  check();const d=choose.value,at=Date.now(),runId=crypto.randomUUID(),s=v.stageIndex;
  const result={status:status.value,at,runId,source:'manual',marshalName:'Main recovery',ms:status.value==='dnf'?host.data.cutoffs[s]:status.value==='dns'?0:Math.round(100*Number(time.value))*10};
  if(status.value==='finish'&&!(result.ms>0))throw Error('Enter the recorded time.');
  if(status.value==='dnf')Object.assign(result,{gatesCleared:Number(gates.value),totalGates:host.data.gateTotals[s]});
  const penalties=counts.filter(([,n])=>+n.value).map(([r,n])=>({ruleId:r.id,name:r.name,points:Number(r.points),count:Number(n.value),at,...(BS28_SCORING.isPureTimeAttack(host.data.scoringFormat)?{unit:'minutes'}:{})}));
  const row={...v,driverId:d,result,penalties,runId};
  let audit;
  if(status.value!=='dns'&&v.groupId&&!host.bs28Plan().groups[v.groupId]?.firstStartByStage?.[v.ss]){
   const first=prompt('Actual first starter ID • '+v.order.map(k=>k+' '+host.data.drivers[k]?.name).join(', '),d);
   if(!v.order.includes(first))return;
   audit={driverId:first,stage:v.ss,queuePosition:v.order.indexOf(first)+1,at,groupId:v.groupId,marshalUid:v.authUid,reservationId:v.reservationId};
  }
  if(!confirm('Check paper record for '+d+' • '+v.ss+'\n'+JSON.stringify([result,penalties])))return;
  const res=await request('manual',{stage:v.ss,reservationId:v.reservationId,row,audit});
  info.textContent=res.verified?'Recorded and verified':res.conflict;await inspect();
 });
}
window.RaceOps={pilot,ready,modeB,blocked,modeVersion:()=>state.version,modeLoaded:()=>loaded&&event===host.activeEventId(),reconcileClosed,send,rotate,backup,observe,downloadVisit,request};
if(phone){
 Object.defineProperty(window,'BSARA_MARSHAL_RESERVATIONS_ENABLED',{get:()=>false,configurable:true});

 button(panel,'Export emergency backup',backup);
 if(navigator.getBattery)navigator.getBattery().then(b=>{
  const warn=el('p','',panel),update=()=>warn.textContent=!b.charging&&b.level<=.2?'Low battery • export your backup before continuing.':'';
  b.addEventListener('levelchange',update);b.addEventListener('chargingchange',update);update();
 }).catch(()=>{});
}else{
 const loadBackup=()=>import('./main-emergency.js?v=handover4').then(m=>m.installBackup(host)).catch(e=>console.warn('Main backup unavailable',e));
 if(document.readyState==='complete')loadBackup();
 else window.addEventListener('load',loadBackup,{once:true});
 for(const mode of ['A','B']){
  button(controls,mode==='A'?'Plan A · Online':'Plan B · Starlink / Auto Sync',async()=>{
   if(!loaded||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave||host.hasPendingForEvent(event)||host.flushing)throw Error('Finish all timers, saves and sync first.');
   if(state.mode==='B'&&mode==='A')throw Error('Plan B is permanent for this event. Create a new event to use Plan A.');
   if(state.mode===mode)return;
   if(!confirm('Switch '+event+' to Plan '+mode+' for all marshals?'+(mode==='B'?' This change is permanent for this event and cannot be reversed.':'')))return;
   const id=event,version=state.version;
   let out=await request('mode',{mode});
   if(out.needsCheck){
    if(id!==host.activeEventId()||version!==state.version)throw Error('Event changed. Refresh Main.');
    if(!confirm(out.stages.join(', ')+' · Old marshal session marker, no server stage lock. Check the phone first. Is the timer stopped with NO unsynced results? OK switches to Plan '+mode+' and keeps existing records. Cancel if unsure.'))return;
    if(id!==host.activeEventId()||version!==state.version||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave||host.hasPendingForEvent(id)||host.flushing)throw Error('Race state changed. Check Main before retrying.');
    out=await request('mode',{mode,checkedMarkers:out.token});
    if(out.needsCheck)throw Error('Marshal session changed. Check the phone again.');
   }
   state=out.state;paint();await inspect();
  }).dataset.mode=mode;
 }
 releases=el('div','',panel);
 const releaseButton=button(controls,'Release Marshal',async()=>{
  releases.replaceChildren();await listReleases(releases);
 });releaseButton.dataset.planAOnly='1';
 const recoveryButton=button(controls,'Emergency Marshal Recovery',inspect);recoveryButton.dataset.planAOnly='1';
}
window.addEventListener('load',()=>{
 if(phone){
  const slot=$('phoneBackupArea');
  if(slot)slot.append(panel);else $('retrySync').before(panel);
  const verify=button(null,'Confirm Main assignment',()=>host.verifySelectedVisit());
  verify.id='verifyVisit';verify.hidden=true;$('visitState').after(verify);
  $('stageSelect').addEventListener('change',()=>{
   if(modeB())host.verifySelectedVisit();
  });

 }
 else {
  if($('planArea'))$('planArea').append(panel);
  else $('mainScoringFormatBanner').before(panel);
 }
 const badge=$('araPlanBadge');
 const displayMode=()=>{
  const label=blocked()?'PLAN C · SCORING PAUSED':pilot()?'PLAN B · TRIAL':!event?'SELECT EVENT':
   modeB()?'PLAN B · STARLINK SYNC':ready()&&!loaded?'CHECKING PLAN':host.connectedToServer&&navigator.onLine?'PLAN A · ONLINE':'PLAN A · OFFLINE';
  if(badge&&badge.textContent!==label)badge.textContent=label;
  if(document.body.dataset.plan!==label)document.body.dataset.plan=label;
 };
 observe();displayMode();setInterval(()=>{observe();displayMode()},1000);
});
};
