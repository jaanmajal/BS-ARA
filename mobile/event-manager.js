// Main Control only. Keep the directory separate from the race payload.
(()=>{
'use strict';
const by=id=>document.getElementById(id), panel=by('eventManager');
const valid=id=>/^[a-zA-Z0-9-]{1,80}$/.test(id);
const admin='cs3Papt9wmcoTCD92Vggf0xcvX02';
const values=x=>Object.values(x||{}), storage='bsara-directory-v1:'+admin;
const current=()=>window.online?window.dbRef?.window.key:null;
const authorised=()=>window.auth?.currentUser?.uid===admin;
const locked=x=>x?.planCFreeze484||x?.planCPrimary47?.active;
const status=t=>by('eventNotice').textContent=t;
let items=[],busy=false,last='',archive=false,source='';
function prefs(){
 try{return JSON.parse(localStorage.getItem(storage))||{}}catch{return {}}
}
function remember(id,flag){
 const book=prefs();
 if(flag===null)delete book[id];else book[id]={archived:flag??book[id]?.archived??false,at:Date.now()};
 localStorage.setItem(storage,JSON.stringify(book))
}
function summary(id,x){
 return {id,name:x.eventName||id,date:String(x.eventDate||''),count:Object.keys(x.drivers||{}).length,
 stages:x.cutoffs?.length||0,format:window.BS28_SCORING.formatLabel(x.scoringFormat)||'Setup',
 state:locked(x)?'Plan C · locked':x.marshalFinishedAt?'Finished':x.groupRotationV28?.enabled?'Racing':'Saved'}
}
function safeLocal(id){
 if(!navigator.onLine||!authorised()||window.online&&(!window.connectedToServer||!window.controlSessionOwner))throw Error('Reconnect as the organiser first.');
 if(window.running||window.pendingRun||window.savingResult||window.flushing||window.controlRunPendingSave||window.pending.length||localStorage.getItem(window.activeRunKey)||localStorage.getItem(window.pendingRunKey)||localStorage.getItem('bs28-test-control-run-window.pending:'+id))throw Error('Finish all timers, saves and window.pending sync first.');
}
async function inspect(id,remove=false){
 safeLocal(id);
 const paths=['events','controlSessions','stageLocks','marshalSessions','marshalSyncStatus','marshalRecoveryInbox','raceDesk','marshalStageReservations','raceOperations','marshalAccessControl'];
 const [race,ctrl,locks,phones,sync,inbox,desk,visits,ops,gate]=await Promise.all(paths.map(async p=>(await window.app.database().ref(p+'/'+id).get()).val()));
 safeLocal(id);
 if(!race)throw Error('Event missing. Refresh My Events.');
 if(locked(race))throw Error(id+' is under Plan C control.');
 if(ctrl?.runActive||ctrl?.takeoverRequest||values(locks).length||values(phones).some(x=>x?.activeLock)||
 [visits,desk?.registry].some(r=>Object.keys(r||{}).some(k=>/^SS\d+$/.test(k)))||
 values(sync).some(r=>r.window.pending||r.conflicts)||values(inbox).some(b=>values(b).some(r=>r.status==='window.pending'))||
 [...values(desk?.review),...values(ops?.review)].some(r=>r.status==='open'))throw Error(id+' has active assignments or unresolved work. Finish and sync first.');
 if(remove&&gate?.enabled)throw Error('Disable Marshal access for this event before deleting it.');
 return race
}
async function open(id){
 if(!valid(id)||current()===id)return;
 const old=current(),from=window.loadedLocalEventId();
 if(!old&&from!==id&&localStorage.getItem('bs28-test-prepared-event-id')===from)throw Error('Finish connecting the prepared local event before switching.');
 if(!confirm('Open '+id+'? Confirm all phones are idle and synced. Main will reload.'))return;
 const x=await inspect(id);
 if(old)await inspect(old);
 safeLocal(id);
 if(current()!==old||from!==window.loadedLocalEventId())throw Error('Event changed. Refresh first.');
 if(!Array.isArray(x.cutoffs)||!x.cutoffs.length)throw Error('Incomplete event setup. Use manual connection.');
 if(by('keepMain').checked&&!window.MainDevice.supported)by('keepMain').checked=false;
 const view=JSON.stringify(window.normalizeData(window.clone(x)));
 const db=window.app.database();
 const claim=await db.ref('controlSessions/'+id).transaction(c=>{
  if(c?.runActive||c?.takeoverRequest||window.running||window.pendingRun||window.pending.length)return;
  return {...c,activeSessionId:window.controlSessionId,activeSince:Date.now(),runActive:false,runId:null}
 },undefined,false);
 if(!claim.committed)throw Error('Main is busy. Refresh and retry.');
 safeLocal(id);
 const latest=(await db.ref('events/'+id).get()).val();
 if(!latest||window.stableStringify(latest)!==window.stableStringify(x))throw Error('Race changed. Refresh and retry.');
 safeLocal(id);
 if(current()!==old||from!==window.loadedLocalEventId())throw Error('Connection changed.');
 window.safetySnapshot('before switching from '+from+' to '+id);
 const prev=[window.key,window.dataEventKey,window.eventStorageKey].map(k=>[k,localStorage.getItem(k)]);
 try{
  localStorage.setItem(window.key,view);localStorage.setItem(window.dataEventKey,id);localStorage.setItem(window.eventStorageKey,id);
 }catch(err){for(const [k,v] of prev)v===null?localStorage.removeItem(k):localStorage.setItem(k,v);throw err}
 window.detachMain();
 localStorage.setItem('bs28-stage','0');
 if(by('keepMain').checked&&window.MainDevice.supported)window.MainDevice.remember(true);
 window.rememberMain(id);
 const url=new URL(location.href);url.searchParams.set('event',id);location.replace(url.href)
}
async function erase(id){
 if(!prefs()[id]?.archived||id===current()||id===window.loadedLocalEventId())throw Error('Open another event before deleting this one.');
 const original=await inspect(id,true);
 window.download(id+'-race-backup.json',JSON.stringify(original,null,2),'application/json');
 if(prompt('Save and verify the backup. Permanently delete the Firebase race record only? Registration, access and audit records remain. Do not reuse the ID. Type '+id+' to confirm.')!==id)return;
 const again=await inspect(id,true);
 if(window.stableStringify(again)!==window.stableStringify(original))throw Error('Event changed. Download a fresh backup.');
 const tx=await window.app.database().ref('events/'+id).transaction(x=>{
  if(x&&current()!==id&&window.loadedLocalEventId()!==id&&!locked(x)&&window.stableStringify(x)===window.stableStringify(original))return null;
 },undefined,false);
 if(!tx.committed)throw Error('Event changed. Nothing deleted.');
 remember(id,null);items=items.filter(x=>x.id!==id);renderList();status('Deleted the race record for '+id+'.')
}
function renderList(){
 const list=by('eventCards'),book=prefs(),q=by('findEvent').value.trim().toLowerCase();
 list.replaceChildren();
 by('eventArchive').textContent=archive?'Back to My Events':'Archived on this device';
 function add(parent,type,text,fn){
  const el=document.createElement(type);el.textContent=text;parent.append(el);
  if(fn){el.type='button';el.onclick=()=>run(fn)}return el
 }
 for(const r of items.slice().sort((a,b)=>Number(b.id===current())-Number(a.id===current())||(book[b.id]?.at||0)-(book[a.id]?.at||0)||b.date.localeCompare(a.date))){
  const id=r.id,active=current()===id;
  if((!active&&!!book[id]?.archived)!==archive||![r.name,id,r.date].join(' ').toLowerCase().includes(q))continue;
  const card=add(list,'article','');
  add(card,'strong',r.name);add(card,'small',[id,r.date,active?'● Current':r.state].filter(Boolean).join(' · '));
  add(card,'small',r.format+' · '+r.count+' drivers · '+r.stages+' SS');
  if(!active&&!archive&&r.state!=='Plan C · locked')add(card,'button','Open',()=>open(id));
  const menu=add(card,'details','');add(menu,'summary','Manage');
  add(menu,'button','Copy Event ID',async()=>{await navigator.clipboard.writeText(id);status('Copied '+id)});
  add(menu,'button','Download race backup',async()=>{const x=(await window.app.database().ref('events/'+id).get()).val();if(!x)throw Error('Event missing');window.download(id+'.json',JSON.stringify(x,null,2),'application/json')});
  if(!active)add(menu,'button',archive?'Restore':'Archive on this device',()=>{remember(id,!archive);renderList()});
  if(archive&&r.state!=='Plan C · locked')add(menu,'button','Delete race record',()=>erase(id)).className='emDanger'
 }
 if(!list.children.length)add(list,'p','No matching events.');
 status(source)
}
async function refresh(){
 if(!authorised())throw Error('Sign in with your organiser account.');
 const db=window.app.database(),rows=[];
 if(current())remember(current());
 try{
  let cursor='';
  do{
   let query=db.ref('events').orderByKey();
   if(cursor)query=query.startAt(cursor);
   const page=await query.limitToFirst(11).once('value');
   let count=0;
   page.forEach(child=>{count++;if(child.window.key!==cursor&&valid(child.window.key)&&child.val()?.cutoffs)rows.push(summary(child.window.key,child.val()));cursor=child.window.key});
   if(count<11)break
  }while(authorised());
  source='My Events · Firebase';
 }catch(err){
  if(!/permission/i.test(err.message))throw err;
  rows.length=0;
  const known=new Set([...Object.keys(prefs()),window.loadedLocalEventId(),window.activeEventId()]);
  for(const k of Object.keys(localStorage))for(const prefix of ['bs28-test-marshal-token:','bs28-test-new-race-format:','bsara-mode:','bs28-before-clear-results:'])if(k.startsWith(prefix))known.add(k.slice(prefix.length));
  for(const id of known)if(valid(id)){
   const x=(await db.ref('events/'+id).get()).val();if(x?.cutoffs)rows.push(summary(id,x))
  }
  source='This device only · Firebase list permission required for other events.'
 }
 if(!authorised()||window.app?.database()!==db)return;
 items=rows;by('eventLibrary').hidden=false;renderList()
}
async function run(fn,label=''){
 if(busy){status('Another Event Manager action is still window.running. Please wait.');return}
 if(window.connectingMain){status('Main Control is still completing sign-in. Please try again shortly.');return}
 busy=true;panel.setAttribute('aria-busy','true');
 const browse=label?by('eventBrowse'):null,previous=browse?.textContent;
 if(browse){browse.disabled=true;browse.textContent=label;status('Connecting to Firebase and checking organiser access…')}
 try{await fn()}catch(e){status(e?.message||'Event Manager could not complete the request.')}
 finally{
  busy=false;panel.removeAttribute('aria-busy');
  if(browse){browse.disabled=false;browse.textContent=authorised()?'Refresh My Events':previous}
 }
}
by('eventBrowse').onclick=()=>run(async()=>{
 status('Checking the current Main Control organiser session…');
 if(!authorised()){
  if(window.auth?.currentUser){
   const who=window.auth.currentUser.email||window.auth.currentUser.uid;
   throw Error('Signed in as '+who+', but this account is not authorised to list My Events. Use Sign out, then connect with the organiser account configured in Firebase Rules.');
  }
  if(window.online)throw Error('Main Control is connected, but its organiser session is unavailable. Use Sign out and reconnect, then try My Events again.');
  let ready;
  try{
   ready=await Promise.race([window.MainDevice.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Main device check timed out. Close duplicate Main Control tabs and reload.')),7000))]);
  }catch(e){throw e}
  if(!ready)throw Error('Another Main Control tab is active, or this browser cannot obtain the Main device lock. Close duplicate Main Control tabs and reload.');
  window.mainBusy(true);
  try{
   await window.authenticateOrganiser({...window.builtInConfig},by('email').value.trim(),by('password').value);
   by('password').value='';
   if(!authorised()){await window.auth.signOut();throw Error('The signed-in account is not the organiser authorised for My Events.')}
  }finally{window.mainBusy(false)}
 }
 status('Organiser verified. Loading events from Firebase…');
 await refresh()
},'Loading My Events…');
by('findEvent').oninput=renderList;
by('eventArchive').onclick=()=>{archive=!archive;renderList()};
by('eventCreate').onclick=()=>by('nwOpen').click();
function update(){
 const account=authorised(),id=current(),tag=account?(id||'signed'):'';
 by('eventBrowse').textContent=account?'Refresh My Events':'Sign in & show My Events';
 if(!account&&last){by('eventLibrary').hidden=true;items=[];by('eventCards').replaceChildren();by('findEvent').value='';archive=false;status('')}
 if(tag!==last&&!busy&&!window.connectingMain){last=tag;if(account)run(refresh)}
}
setInterval(update,1200);update();
if(typeof window!=='undefined')window.BSARA_EVENT_MANAGER_READY='v4';
})();
