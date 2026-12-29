/* Shared Main / Marshal mode and recovery controls.
   Real events use the trusted HTTPS operations service. The direct client engine
   is restricted to the explicit PLANB-TEST pilot only. */
window.installRaceOps=host=>{
'use strict';
const $=id=>document.getElementById(id),clone=structuredClone,phone=host.phone,store=window.BSARA_OFFLINE_STORE;
const cache=id=>'bsara-mode:'+id;
const endpoint=()=>{
 try{const u=new URL(String(window.BSARA_OPERATIONS_ENDPOINT||''));return u.protocol==='https:'&&/\/raceOperations\/?$/.test(u.pathname)?u.href:''}
 catch{return ''}
};
const ready=()=>window.BSARA_OPERATIONS_ENABLED===true&&!!endpoint();
const pilot=()=>window.BSARA_OPERATIONS_PILOT===true&&host.activeEventId()==='PLANB-TEST';
let event='',sub=null,watch=null,watchUid='',watchApp=null,state={mode:'A',version:0},loaded=false,retryAt=0,serviceVerified=false,serviceChecking=false,serviceCheckedAt=0;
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
  if(busy||b.disabled)return;
  busy=true;paint();info.textContent='';
  try{await fn()}catch(e){info.textContent=e.message}
  finally{busy=false;paint()}
 };return b;
}
async function request(action,body={}){
 const id=host.activeEventId(),user=host.auth?.currentUser;
 const sessionId=phone?host.marshalSessionId:host.controlSessionId;
 if(!host.online||!navigator.onLine||!host.connectedToServer||!user||host.dbRef?.key!==id||(!phone&&!host.controlSessionOwner))
  throw Error('Connect the correct event first.');
 const isPilot=pilot();
 if(!isPilot&&(!ready()||!serviceVerified||!loaded||event!==id))
  throw Error('Trusted Plan A / Plan B service is not deployed or the event mode is not verified. Do not start Smart Sync.');
 const valid=()=>host.connectedToServer&&host.activeEventId()===id&&host.auth?.currentUser?.uid===user.uid&&
  host.dbRef?.key===id&&(phone?host.marshalSessionId===sessionId:host.controlSessionOwner&&host.controlSessionId===sessionId);
 const payload={...body,action,event:id,session:sessionId,version:state.version};
 let out;
 if(isPilot){
  out=await BSARA_SPARK(host.app.database(),{uid:user.uid,anonymous:user.isAnonymous,admin:!phone&&!user.isAnonymous},payload,valid);
 }else{
  const token=await user.getIdToken();
  const response=await fetch(endpoint(),{
   method:'POST',mode:'cors',cache:'no-store',credentials:'omit',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
   body:JSON.stringify(payload)
  });
  const result=await response.json().catch(()=>({error:'Operations service returned an unreadable response.'}));
  if(!response.ok)throw Error(result.error||('Operations service returned HTTP '+response.status+'.'));
  out=result;
 }
 if(!valid())throw Error('Session changed. Refresh and verify the assignment.');
 return out;
}
async function verifyService(id,user){
 if(pilot())return true;
 if(!ready())return false;
 if(serviceChecking)return serviceVerified;
 if(serviceVerified&&Date.now()-serviceCheckedAt<30000)return true;
 serviceChecking=true;serviceVerified=false;paint();
 try{
  const token=await user.getIdToken();
  const response=await fetch(endpoint(),{
   method:'POST',mode:'cors',cache:'no-store',credentials:'omit',
   headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
   body:JSON.stringify({action:'health',event:id})
  });
  const out=await response.json().catch(()=>null);
  if(!response.ok||!out?.ok||out.service!=='BS-ARA-RACE-OPERATIONS'||out.event!==id||out.eventExists!==true||out.version!==1)
   throw Error(out?.error||'Trusted operations service is not ready for this event.');
  serviceVerified=true;serviceCheckedAt=Date.now();info.textContent='';
  return true;
 }catch(e){
  serviceVerified=false;serviceCheckedAt=0;
  info.textContent='Trusted operations service unavailable: '+e.message;
  return false;
 }finally{serviceChecking=false;paint()}
}
const modeB=()=>event===host.activeEventId()&&loaded&&host.connectedToServer&&state.mode==='B'&&(pilot()||ready()&&serviceVerified);
function paint(){
 if($('pilotControls'))$('pilotControls').hidden=!pilot();
 if($('pilotVerify'))$('pilotVerify').hidden=!pilot();
 const sameEvent=event===host.activeEventId(),modeVerified=!!(loaded&&sameEvent&&host.connectedToServer);
 const serviceReady=pilot()||ready()&&serviceVerified;
 if(!serviceReady){
  panel.hidden=phone&&!pilot();
  title.textContent=state.mode==='B'?'PLAN B / SMART SYNC · UNVERIFIED':'PLAN A / ONLINE';
  msg.textContent=event+' · '+(modeVerified?'Firebase mode verified':host.connectedToServer?'Firebase connected · mode unverified':'Offline / unverified');
  info.textContent=pilot()?'Isolated PLANB-TEST pilot. Do not use this test path for a real event.':
   state.mode==='B'?'A cached Plan B setting was found, but the trusted operations service is not configured. Plan B actions are disabled. Deploy the service and matching Firebase Rules before using Smart Sync.':
   'Plan A remains available. Plan B, Release Marshal and Emergency Recovery require the trusted operations service and matching Firebase Rules.';
  for(const b of controls.querySelectorAll('button')){b.disabled=true;if(b.dataset.mode)b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode))}
  return;
 }
 if(!modeVerified){
  panel.hidden=phone&&!pilot();
  title.textContent=state.mode==='B'?'PLAN B / SMART SYNC · UNVERIFIED':'PLAN A / ONLINE · UNVERIFIED';
  msg.textContent=event+' · '+(host.connectedToServer?'Firebase connected · mode not verified':'Offline / unverified');
  info.textContent='The live race mode could not be verified. Check Firebase raceModes read access and reconnect. All Smart Sync actions remain disabled.';
  for(const b of controls.querySelectorAll('button'))b.disabled=true;
  return;
 }
 panel.hidden=false;
 title.textContent=modeB()?'PLAN B / SMART SYNC':'PLAN A / ONLINE';
 msg.textContent=event+' · Connected · Mode verified';
 for(const b of controls.querySelectorAll('button')){
  if(b.dataset.mode==='A'&&state.mode==='B'){
   b.disabled=true;b.textContent='Plan A · Locked';b.title='Plan B is permanent for this event. Create a new event to use Plan A.';
  }else if(b.dataset.mode==='A'){
   b.disabled=busy;b.textContent='Plan A · Online';b.title='';
  }else if(b.dataset.mode==='B'){
   b.disabled=busy;b.textContent=state.mode==='B'?'Plan B · Active':'Plan B · Smart Sync';b.title='Switching to Plan B is permanent for this event.';
  }else b.disabled=busy;
  if(b.dataset.mode)b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));
 }
 if(phone)controls.hidden=!modeB();
}
function observe(){
 const id=host.activeEventId(),user=host.auth?.currentUser,uid=user?.uid||'';
 if(event!==id||watch&&(watchApp!==host.app||watchUid!==uid)){
  if(watch)watch.off('value',sub);
  event=id;watch=null;sub=null;watchUid='';watchApp=null;loaded=false;retryAt=0;serviceVerified=false;serviceCheckedAt=0;
  details.replaceChildren();info.textContent='';
  if(!phone&&releases)releases.replaceChildren();
  state=JSON.parse(localStorage.getItem(cache(id))||'null')||{mode:'A',version:0};
 }
 if(host.app&&host.online&&user&&host.dbRef?.key===id&&!watch&&Date.now()>=retryAt){
  const ref=host.app.database().ref('raceModes/'+id);
  watch=ref;watchUid=uid;watchApp=host.app;
  sub=ref.on('value',snap=>{
   if(id!==host.activeEventId()||host.auth?.currentUser?.uid!==uid)return;
   state=snap.val()||{mode:'A',version:0};loaded=true;retryAt=0;serviceVerified=pilot();
   localStorage.setItem(cache(id),JSON.stringify(state));paint();
   if(!pilot())verifyService(id,user).then(ok=>{if(!ok)paint()});
   if(phone)host.outboxStatus().catch(console.warn);
  },()=>{
   loaded=false;
   info.textContent=host.connectedToServer?
    'Firebase mode read was denied. Check the published raceModes read rule.':
    'Cannot verify Plan A / Plan B mode while offline.';
   try{ref.off('value',sub)}catch{}
   if(watch===ref){watch=null;sub=null;watchUid='';watchApp=null}
   retryAt=Date.now()+10000;paint();
  });
 }
 paint();
}
async function auditFor(v){
 return store.getMeta('first-start:'+v.eventId+':SS'+(v.stageIndex+1)+':'+v.reservationId);
}
async function reconcileClosed(id){
 const cached=await store.listReservations(id);
 if(cached.length){
  const status=await request('status');
  for(const v of cached)if(status.closed.includes(v.reservationId))await store.clearReservation(id,v.stageIndex,v.reservationId,true);
 }
}
async function downloadVisit(current=()=>true){
 const id=host.activeEventId(),s=Number(host.stage),d=String(host.selected());
 if(!modeB()||!loaded||!d||host.running||host.savingResult||host.pendingRun||!await host.verifyMarshalSessionOnline())throw Error('Select the assigned SS and driver while connected.');
 const rows=await store.listAll(id);
 if(rows.some(x=>x.status==='conflict'||x.status==='pending'&&x.stageIndex!==s))throw Error('Finish syncing or review conflicts first.');
 await reconcileClosed(id);
 const a=BSARA_REPLAY.assignment({...host.data,groupRotationV28:host.bs28Plan()},s);
 if(!current()||!modeB()||host.running||host.pendingRun||host.savingResult||String(host.selected())!==d||!a.order.includes(d))throw Error('Selection changed. Select SS again.');
 const {visit}=await request('reserve',{...a,stage:'SS'+(s+1)});
 if(!current()||!modeB()||id!==host.activeEventId()||s!==Number(host.stage)||!BSARA_MARSHAL_RESERVATIONS.valid(visit,id,s,host.auth.currentUser.uid,host.marshalSessionId,d,{...host.data,groupRotationV28:host.bs28Plan()}))throw Error('Verify the assignment in Main before leaving.');
 await store.saveReservation(visit);
 if(host.bs28IsActive())host.data.groupRotationV28=clone(host.bs28Plan());
 host.persist();
 if(!(await store.getReservation(id,s))||!localStorage.getItem(host.storageKey))throw Error('Phone storage unavailable.');
 info.textContent='READY FOR OFFLINE · SS'+(s+1)+' · '+Object.keys(visit.drivers).length+' drivers';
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
 const p=host.bs28Plan(),id=host.activeEventId(),requestId=crypto.randomUUID();
 if(!confirm('Move '+gid+' to '+dest+' and draw the next order?'))return;
 host.bs28Submitting=true;
 try{
  const out=await request('rotate',{stage:dest,groupId:gid,visitIndex:p.groups[gid].visitIndex,epoch:String(host.data.raceResetId||''),requestId});
  host.bs28LivePlan=out.plan;host.bs28LivePlanEvent=id;host.bs28LivePlanReady=true;
  localStorage.setItem(host.bs28RequestKey(),JSON.stringify({direct:true,sessionId:host.marshalSessionId,epoch:String(host.data.raceResetId||''),groupId:gid,destination:dest,requestId,savedAt:Date.now()}));
  host.bs28NextGroupChoice='';host.bs28NextSSChoice='';host.bs28GroupUserChosen=false;
  host.bs28RenderMarshal();host.render();
  // The confirmed draw handler queues verification once the official order is applied.
 }finally{host.bs28Submitting=false;host.bs28RenderMarshal()}
}
async function backup(){
 const id=host.activeEventId(),runs=await store.listAll(id),audits={};
 for(const v of runs)if(v.reservationId)audits[v.reservationId]=await auditFor(v);
 const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify({event:id,runs,audits})],{type:'application/json'}));
 a.download=id+'-marshal-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function releaseMarshal(id,ss,item,mode,check,notice){
 const owner=item.authUid,ownerSession=item.sessionId||item.marshalSessionId;
 const assignment=mode==='B'?item.reservationId:item.runId;
 check();
 if(!owner||!ownerSession||!assignment||!host.controlSessionOwner)throw Error('Refresh Main first.');
 if(!confirm('Release '+(item.name||item.marshalName||'marshal')+' from '+ss+'? Keep the original order, results and links. Keep the phone online and idle.'))return false;
 const nonce=crypto.randomUUID(),db=host.app.database();
 const ref=db.ref('marshalSessions/'+id+'/'+owner+'/releaseRequest');
 const epoch=String(host.data.raceResetId||'');
 const started=Date.now();
 notice.textContent='Checking '+ss+' with the original phone…';
 try{
  check();await ref.set({ss,nonce,assignment,session:ownerSession,mode,epoch,status:'waiting',at:{'.sv':'timestamp'}});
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
 const mode=out.state.mode,items=mode==='B'?out.visits.map(v=>[v.ss,v]):Object.entries(out.locks);
 if(!items.length)el('p',mode==='A'?'Plan A · No run locked. Marshals can switch freely.':'Plan B · No active reservations.',box);
 for(const [ss,v] of items){
  const card=el('div','',box),notice=el('p','',card);
  const check=()=>{if(id!==host.activeEventId()||host.running||host.pendingRun||host.savingResult||host.controlRunPendingSave||!host.connectedToServer)throw Error('Check event and connection first.')};
  notice.textContent=[ss,v.groupId,v.name||v.marshalName].filter(Boolean).join(' · ');
  if(mode==='B'&&!v.remaining.length){el('p','Verify completed results in Recovery.',card);continue}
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
 if(state.mode==='A')for(const [stage,l] of Object.entries(out.locks)){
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
window.RaceOps={pilot,ready,modeB,modeLoaded:()=>loaded&&event===host.activeEventId(),reconcileClosed,send,rotate,backup,observe,downloadVisit,request};
if(phone){
 Object.defineProperty(window,'BSARA_MARSHAL_RESERVATIONS_ENABLED',{get:()=>pilot()||modeB(),configurable:true});

 button(panel,'Export emergency backup',backup);
 if(navigator.getBattery)navigator.getBattery().then(b=>{
  const warn=el('p','',panel),update=()=>warn.textContent=!b.charging&&b.level<=.2?'Low battery • export your backup before continuing.':'';
  b.addEventListener('levelchange',update);b.addEventListener('chargingchange',update);update();
 }).catch(()=>{});
}else{
 const loadBackup=()=>import('./main-emergency.js?v=300').then(m=>m.installBackup(host)).catch(e=>console.warn('Main backup unavailable',e));
 if(document.readyState==='complete')loadBackup();
 else window.addEventListener('load',loadBackup,{once:true});
 for(const mode of ['A','B']){
  button(controls,mode==='A'?'Plan A · Online':'Plan B · Smart Sync',async()=>{
   if(pilot()&&mode==='B'){
    const pilotPanel=$('pilotControls');
    document.querySelector('[data-tab="Race"]')?.click();
    document.querySelector('[data-panel="marshalStageManagement"]')?.click();
    pilotPanel.parentElement.open=true;pilotPanel.open=true;
    pilotPanel.scrollIntoView({block:'start'});return;
   }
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
 button(controls,'Release Marshal',async()=>{
  releases.replaceChildren();await listReleases(releases);
 });
 button(controls,'Emergency Marshal Recovery',inspect);
}
window.addEventListener('load',()=>{
 if(phone){
  $('retrySync').before(panel);
  const verify=button(null,'Retry SS',()=>host.verifySelectedVisit());
  verify.id='verifyVisit';verify.hidden=true;$('visitState').after(verify);
  $('stageSelect').addEventListener('change',()=>{
   if(modeB())host.verifySelectedVisit();
  });

 }
 else {
  const small=matchMedia('(max-width:800px), (max-width:960px) and (pointer:coarse) and (max-height:540px)');
  const place=()=>{
   const marshal=$('marshalStageManagement');
   if(small.matches&&marshal&&!marshal.classList.contains('araAway')&&document.body.dataset.araTab==='Race')marshal.prepend(panel);
   else if(small.matches&&$('araHome'))$('araHome').prepend(panel);
   else $('mainScoringFormatBanner').before(panel);
  };
  if($('marshalStageManagement'))new MutationObserver(place).observe($('marshalStageManagement'),{attributes:true,attributeFilter:['class']});
  place();small.addEventListener('change',place);
 }
 observe();setInterval(observe,1000);
});
};
