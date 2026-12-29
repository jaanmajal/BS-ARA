(()=>{
'use strict';
const $=id=>document.getElementById(id);
const login=$('login'),desk=$('desk'),events=$('events'),notice=$('notice');
let token='',timer,accessCheck,rows=[],busy=false,generation=0;
const previews=new Set();
let version=null,polling=false,audio=null,sound=false;
function updateBell(){
  const pending=totals?.count.pending||0,sync=totals?.count.sync||0;
  $('bell').hidden=!totals;
  $('alertCount').textContent=String(pending+sync);
  $('bell').setAttribute('aria-label',(pending+sync)+' registration alerts');
  $('seeAlerts').textContent=[pending?pending+' to review':'',sync?sync+' awaiting sync':''].filter(Boolean).join(' · ')||'All caught up';
}
$('seeAlerts').onclick=$('bell').onclick=()=>{
  if(!totals||modal.open||report.open)return;
  resetFilters();filter=totals.count.pending?'pending':totals.count.sync?'sync':'all';
  render();$('filters').scrollIntoView?.({block:'start'});
};
function chime(){
  if(!sound||!audio)return;
  try{
    const tone=audio.createOscillator(),volume=audio.createGain(),t=audio.currentTime;
    tone.frequency.value=740;volume.gain.setValueAtTime(.06,t);
    volume.gain.exponentialRampToValueAtTime(.001,t+.25);
    tone.connect(volume);volume.connect(audio.destination);tone.start();tone.stop(t+.26);
  }catch{}
}
$('sound').onclick=async()=>{
  const session=generation;
  try{
    if(!sound){audio=audio||new (window.AudioContext||window.webkitAudioContext)();await audio.resume()}
    if(session!==generation)return;
    sound=!sound;$('sound').textContent=sound?'Sound on':'Sound off';
    $('sound').setAttribute('aria-pressed',String(sound));chime();
  }catch{showNotice('Sound unavailable on this device.')}
};
function clearRows(){
  for(const url of previews)URL.revokeObjectURL(url);
  previews.clear();
  $('rows').replaceChildren();
}
function logout(){
  sound=false;audio?.close();audio=null;$('sound').textContent='Sound off';$('sound').setAttribute('aria-pressed','false');
  generation++;clearTimeout(timer);clearInterval(accessCheck);clearEvent();resetFilters();token='';
  document.onvisibilitychange=null;login.reset();events.replaceChildren();
  $('title').textContent=$('count').textContent=notice.textContent='';
  login.hidden=false;desk.hidden=$('logout').hidden=true;
}
async function post(url,body){
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),45000);
  try{
    const res=await fetch(url,{method:'POST',body:JSON.stringify(body),signal:abort.signal,
      headers:{'Content-Type':url===window.BSARA_ENDPOINT?'text/plain':'application/json'},
      credentials:'omit',cache:'no-store'});
    return await res.json();
  }finally{clearTimeout(timeout)}
}
async function request(op,r,initial=false){
  const session=token;
  const data=await post(window.BSARA_ENDPOINT,{action:'accountant',event:initial?new URLSearchParams(location.search).get('event'):events.value,op,idToken:token,watch:op==='events'&&!initial,since:version,bundle:initial||op!=='events',
    id:r?.id,rev:r?.rev,verified:op==='approve'&&r?.method==='QR',reference:r?.reference||'',cashReceived:op==='cash'});
  if(data.error){
    if(token===session && ['Event access denied','Accountant access denied. Sign in again.'].includes(data.error)){
      logout();notice.textContent=data.error==='Event access denied'?'Access closed for this event. Contact the organiser.':data.error;
    }
    throw Error(data.error);
  }
  return data.result;
}
async function run(fn){
  if(busy)return;
  const current=generation;
  busy=true;login.inert=true;events.disabled=true;desk.setAttribute('aria-busy','true');notice.textContent='Updating…';
  try{
    const message=await fn(()=>current===generation);
    if(current===generation)showNotice(message||'');
  }catch(err){
    if(current===generation)showNotice((err instanceof SyntaxError||err instanceof TypeError||err.name==='AbortError')?
      'Connection interrupted. Refresh and check the entry before repeating any action.':err.message);
  }finally{busy=false;events.disabled=login.inert=false;desk.removeAttribute('aria-busy')}
}
function add(parent,tag,value){
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
}
const P=RegistrationPayments;
let autoNumber=false,filter='all',totals,eventName='',asOf='',pendingAction=null;
const modal=$('confirmDialog'),report=$('summaryDialog');
function clearEvent(){
  clearRows();rows=[];totals=null;version=null;updateBell();eventName=asOf='';
  $('results').hidden=true;
  for(const key of ['title','fee','updated','totalValue','expected','exceptions','eventCode','count','filters'])$(key).replaceChildren();
  for(const key of ['qr','cash','due']){
    $(key).querySelector('strong').textContent=$(key).querySelector('small').textContent='';
  }
  if(modal.open)modal.close();
  if(report.open)report.close();
  pendingAction=null;
  for(const key of ['confirmWho','confirmText'])$(key).textContent='';
  $('report').value='';
}
function resetFilters(){
  filter='all';$('search').value='';$('sort').value='priority';
}
function changeFilter(key){
  filter=filter===key?'all':key;
  render();
}
function paintSummary(){
  const {count,amount,percent}=totals;
  $('totalValue').textContent=P.money(amount.received);
  $('expected').textContent=amount.expected?
    percent+'% of '+P.money(amount.expected)+' in confirmed fees':
    count.approved?'No fees for confirmed entries':'No confirmed fees yet';
  for(const k of ['qr','cash','due']){
    const b=$(k);
    b.querySelector('strong').textContent=P.money(amount[k]);
    b.dataset.long=String(amount[k]>=100000);
    b.querySelector('small').textContent=P.plural(count[k]);
    $('bar'+k[0].toUpperCase()+k.slice(1)).style.width=(amount.expected?amount[k]/amount.expected*100:0)+'%';
  }
  const notes=P.notes(totals);
  $('exceptions').textContent=notes.join(' ');$('exceptions').hidden=!notes.length;
  const nav=$('filters');nav.replaceChildren();
  const keys=['all','pending','approved','sync'];
  for(const k of ['revise','removing','unpaid','free'])if(count[k]||filter===k)keys.push(k);
  for(const k of keys){
    const btn=add(nav,'button',P.labels[k]);
    add(btn,'span',count[k]);
    btn.dataset.key=k;btn.onclick=()=>changeFilter(k);
  }
}
function showNotice(message){
  notice.textContent=message;
  if(message&&notice.getBoundingClientRect().bottom<0)notice.scrollIntoView({block:'nearest'});
}
function ask(r,op,label){
  if(busy)return;
  const sum=P.money(totals.unit);
  const who=r.id+(r.num?' · #'+r.num:'')+' · '+r.name.toUpperCase();
  const numbering=autoNumber?'Approval assigns the race number automatically.':'Main will assign the race number.';
  const message=op==='sync'?'Check the roster and complete the existing approval. No payment will be collected.':op==='cash'?'Confirm you received '+sum+' in cash. This marks the full fee as collected.':
    op==='reject'?'This will release the place. Check any payment received before rejecting.':
    r.method==='QR'?'Confirm the receipt matches '+sum+' received in the bank account. '+numbering:
    (r.method==='Cash'?sum+' will be due after roster sync. ':'')+numbering;
  $('confirmTitle').textContent=label+'?';$('confirmWho').textContent=who;$('confirmText').textContent=message;
  $('commitAction').textContent=op==='sync'?'Retry sync':op==='cash'?'Confirm collection':op==='reject'?'Reject entry':'Confirm approval';
  $('commitAction').className=op==='reject'?'danger':'primary';
  pendingAction={r,op,event:events.value};
  const refWrap=$('bankReferenceWrap'),ref=$('bankReference');
  if(refWrap&&ref){const need=op==='approve'&&r.method==='QR';refWrap.hidden=!need;ref.required=need;ref.value='';}
  modal.showModal();
}
$('cancelAction').onclick=()=>{pendingAction=null;modal.close()};
modal.oncancel=()=>{pendingAction=null};
$('commitAction').onclick=()=>{
  const task=pendingAction;pendingAction=null;modal.close();
  if(!task||busy||task.event!==events.value||!rows.includes(task.r))return;
  const {op,r}=task;
  if(op==='approve'&&r.method==='QR'){const reference=$('bankReference')?.value.trim()||'';if(reference.length<3||reference.length>120){showNotice('Enter the bank transaction reference after independently verifying the full payment.');return;}r.reference=reference;}
  run(async active=>{
    let message=r.id+' · '+(['approve','sync'].includes(op)?'Review saved. Check the Sync tab.':
      op==='cash'?P.money(totals.unit)+' cash recorded.':'Rejected. Place released.');
    let saved=false;
    try{
      const result=await request(op,r);
      if(!active())return;
      if(!result?.saved)throw Error('Save not confirmed.');
      saved=true;
      if(result.num)message=r.id+' · Confirmed #'+result.num;
      await refresh(active,result.list);
      return message;
    }catch(error){
      if(!active())return;
      // A successful write followed by a failed list request must not leave
      // a stale collection button or an obsolete summary available.
      if(saved)clearEvent();
      else{
        try{await refresh(active)}catch{if(active())clearEvent()}
      }
      throw Error(saved?message+' Refresh to reload the totals.':
        r.id+' · '+(error instanceof TypeError||error instanceof SyntaxError||error.name==='AbortError'?'Save not confirmed.':error.message)+' Check the latest status before trying again.');
    }
  });
};
function render(){
  if(!totals)return;
  clearRows();
  for(const el of $('filters').children)el.setAttribute('aria-pressed',String(filter===el.dataset.key));
  for(const k of ['received','qr','cash','due'])$(k).setAttribute('aria-pressed',String(filter===k));
  const query=$('search').value;
  const matches=P.select(rows,filter,query,$('sort').value);
  $('count').textContent=(filter==='all'?'':P.labels[filter]+' · ')+matches.length+' of '+P.plural(rows.length);
  $('clear').hidden=filter==='all'&&!query;
  if(!matches.length)add($('rows'),'p',rows.length?'No matching entries. Try another filter or search.':'No registrations submitted yet.').className='empty';
  for(const r of matches)renderEntry(r);
}
function renderEntry(r){
  const kind=P.category(r);
  const card=add($('rows'),'article','');
  const head=add(card,'div','');head.className='head';
  const identity=add(head,'div','');identity.className='identity';
  const id=add(identity,'div','');id.className='ident';
  if(r.num)add(id,'b','#'+r.num);
  add(id,'span',r.id);
  add(id,'span',({approved:'Confirmed',pending:'Pending review',syncing:'Awaiting sync',revise:'Correction requested',walkSync:'Walk-in sync',removing:'Removal pending'})[r.status]);
  add(identity,'h3',r.name.toUpperCase());
  const amount=add(head,'div','');amount.className='money';
  const badge=kind==='free'?'Free entry':kind==='qr'?'QR received':kind==='cash'?'Cash collected':kind==='due'?'Cash due':
    kind==='unpaid'?'Check QR':r.method==='QR'&&r.status==='syncing'&&r.reviewed?'QR verified':r.method;
  add(amount,'span',badge).className='status '+kind;
  if(r.method!=='Free')add(amount,'strong',P.money(totals.unit));
  if(r.phone)add(card,'p',r.phone);
  if(r.members?.length)add(card,'p',r.members.map(n=>n.toUpperCase()).join(' · '));
  if(kind==='sync')add(card,'p',r.status==='walkSync'?'Walk-in awaiting Main. Check payment before collecting again.':autoNumber&&r.reviewed?'Review saved. Retry sync to check for a number.':'Organiser sync pending.').className='hint';
  if(kind==='pending'&&r.method==='QR')add(card,'p',r.hasReceipt?'Open the receipt and match it to the bank payment.':'Receipt missing. Contact the organiser.').className='hint';
  const actions=add(card,'section','');actions.className='actions';
  const preview=add(card,'div','');preview.className='preview';
  function action(label,op,style){
    const btn=add(actions,'button',label);btn.className=style;
    btn.onclick=()=>ask(r,op,label);return btn;
  }
  let verify,url;
  if(r.hasReceipt){
    const btn=add(actions,'button','View receipt');
    btn.onclick=()=>{
      if(url){
        preview.replaceChildren();URL.revokeObjectURL(url);previews.delete(url);url=null;
        btn.textContent='View receipt';card.classList.remove('expanded');return;
      }
      run(async active=>{
        const file=await request('receipt',r);
        if(!active()||!card.isConnected)return;
        if(!['image/jpeg','image/png','application/pdf'].includes(file.type))throw Error('Invalid receipt type');
        url=URL.createObjectURL(new Blob([Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0))],{type:file.type}));
        previews.add(url);card.classList.add('expanded');
        const media=add(preview,file.type==='application/pdf'?'iframe':'img','');
        media.title=media.alt='Payment receipt for '+r.id;media.src=url;
        const link=add(preview,'a','Open full receipt ↗');link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        btn.textContent='Hide receipt';if(verify)verify.disabled=false;
      });
    };
  }
  if(kind==='pending'){
    if(r.method==='QR'){
      verify=action('Verify & approve','approve','primary');verify.disabled=true;
    }else action('Approve','approve','primary');
    action('Reject','reject','danger');
  }
  if(autoNumber&&r.status==='syncing'&&r.reviewed)action('Retry sync','sync','primary');
  if(kind==='due')action('Record cash received','cash','primary');
}
async function refresh(active,provided){
  const event=events.value;
  if(!totals)$('eventCode').textContent=event;
  const result=provided||await request('list');
  if(!active()||events.value!==event)return;
  const next=P.calculate(result.rows,result.fee);
  version=result.deskVersion??null;
  autoNumber=result.autoNumber===true;rows=result.rows;totals=next;eventName=result.name;
  const now=new Date();
  const stamp=now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kuala_Lumpur'})+' MYT';
  asOf=now.toLocaleDateString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' · '+stamp;
  $('updated').textContent='Updated '+stamp;
  $('title').textContent=eventName;
  $('eventCode').textContent=events.hidden?event:'';
  $('fee').textContent=next.unit?P.money(next.unit)+' per entry':'Free entry';
  paintSummary();updateBell();render();$('results').hidden=false;
}
login.onsubmit=e=>{
  e.preventDefault();
  run(async active=>{
    const password=$('password').value;$('password').value='';
    const auth=await post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+window.RC_FIREBASE_CONFIG.apiKey,
      {email:'bsreg@gmail.com',password,returnSecureToken:true});
    if(!active())return;
    if(!auth.idToken)throw Error('Sign-in failed. Check your password or try again later.');
    token=auth.idToken;
    clearTimeout(timer);
    timer=setTimeout(()=>{logout();notice.textContent='Session ended. Sign in again.'},55*60*1000);
    const first=await request('events',null,true);
    const ids=first.ids||first;
    if(!active())return;
    const target=new URLSearchParams(location.search).get('event');
    if(!ids.length||(target&&!ids.includes(target))){
      logout();notice.textContent=target?'Access closed for this event. Contact the organiser.':'No events enabled. Contact the organiser.';return;
    }
    events.replaceChildren(...ids.map(id=>new Option(id,id)));
    if(target||first.event)events.value=target||first.event;
    events.hidden=ids.length===1;
    const session=generation;
    async function recheck(){
      if(polling||busy||document.hidden||session!==generation||desk.hidden)return;
      polling=true;const previous=rows;
      const event=events.value;
      try{
        const delta=await request('events');
        const allowed=delta.ids||delta;
        if(session===generation&&event===events.value&&!allowed.includes(event)){
          logout();notice.textContent='Access closed for this event. Contact the organiser.';
        }
        if(!delta.list&&session===generation&&!busy)updateBell();
        if(session!==generation||event!==events.value||!delta.list||previous!==rows||busy||document.hidden)return;
        if(modal.open||report.open||previews.size){
          $('seeAlerts').textContent='Entries updated · Refresh after reviewing';return;
        }
        const actionable=r=>r.status==='pending'||r.status==='syncing'&&r.reviewed;
        const seen=new Set(rows.filter(actionable).map(r=>r.id+'-'+r.rev+'-'+r.status));
        const arrived=delta.list.rows.some(r=>actionable(r)&&!seen.has(r.id+'-'+r.rev+'-'+r.status));
        await refresh(()=>generation===session,delta.list);
        if(arrived&&generation===session)chime();
      }catch{if(session===generation&&!desk.hidden)$('seeAlerts').textContent='Check connection · Alerts paused'}
      finally{polling=false}
    }
    accessCheck=setInterval(recheck,60000);
    document.onvisibilitychange=recheck;
    login.hidden=true;desk.hidden=$('logout').hidden=false;
    await refresh(active,first.list);
  });
};
$('logout').onclick=logout;
events.onchange=()=>{if(busy)return;clearEvent();resetFilters();run(refresh)};
$('refresh').onclick=()=>run(refresh);
$('search').oninput=$('sort').onchange=render;
$('clear').onclick=()=>{filter='all';$('search').value='';render()};
for(const key of ['received','qr','cash','due'])$(key).onclick=()=>changeFilter(key);
$('copy').onclick=async()=>{
  if(!totals)return;
  const current=generation;
  const text=P.summary(eventName,events.value,asOf,totals);
  try{
    await navigator.clipboard.writeText(text);
    if(current===generation)showNotice('Event summary copied without driver details.');
  }catch{
    if(current!==generation)return;
    $('report').value=text;report.showModal();$('report').select();
  }
};
$('closeReport').onclick=()=>report.close();
window.addEventListener('pagehide',logout);
login.querySelector('button').disabled=false;
})();
