(()=>{
'use strict';
const $=id=>document.getElementById(id);
const login=$('login'),desk=$('desk'),events=$('events'),notice=$('notice');
let token='',timer,accessCheck,rows=[],busy=false,generation=0;
const previews=new Set();
function clearRows(){
  for(const url of previews)URL.revokeObjectURL(url);
  previews.clear();
  $('rows').replaceChildren();
}
function logout(){
  generation++;clearTimeout(timer);clearInterval(accessCheck);clearRows();rows=[];token='';
  document.onvisibilitychange=null;login.reset();events.replaceChildren();$('search').value=$('filter').value='';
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
async function request(op,r){
  const session=token;
  const data=await post(window.BSARA_ENDPOINT,{action:'accountant',event:events.value,op,idToken:token,
    id:r?.id,rev:r?.rev,verified:op==='approve'&&r?.method==='QR'});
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
  busy=true;desk.inert=login.inert=true;notice.textContent='Working…';
  try{
    const message=await fn(()=>current===generation);
    if(current===generation)notice.textContent=message||'';
  }catch(err){
    if(current===generation)notice.textContent=(err instanceof SyntaxError||err instanceof TypeError||err.name==='AbortError')?
      'Connection interrupted. Refresh and check the entry before repeating any action.':err.message;
  }finally{busy=false;desk.inert=login.inert=false}
}
function add(parent,tag,value){
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
}
function render(){
  clearRows();
  const query=$('search').value.toLowerCase().trim(),filter=$('filter').value;
  const matches=rows.filter(r=>(!filter||filter===r.status||(filter==='due'&&r.status==='approved'&&r.method==='Cash'&&!r.paid))&&
    [r.id,r.name,r.num,r.phone,...(r.members||[])].join(' ').toLowerCase().includes(query));
  $('count').textContent=matches.length+' of '+rows.length+' entries · '+rows.filter(r=>r.status==='pending').length+' pending review';
  for(const r of matches){
    const card=add($('rows'),'article','');
    const status={approved:'Confirmed #'+r.num,pending:'Pending review',syncing:r.reviewed?'Accountant approved · Waiting for Main roster sync':'Roster sync pending',revise:'Correction requested',walkSync:'Walk-in sync pending',removing:'Removal pending'};
    add(card,'b',r.id+' · '+(status[r.status]||r.status));
    add(card,'h2',r.name);
    add(card,'p',[r.phone,...(r.members||[])].filter(Boolean).join(' · '));
    add(card,'p',r.method==='Free'?'Free entry':r.method+' · '+(r.paid?'Paid':r.method==='QR'?(r.reviewed?'Verified':'Check payment'):'Cash due'));
    const actions=add(card,'section',''),preview=add(card,'div','');
    function action(label,op,question,style){
      const btn=add(actions,'button',label);btn.className=style;
      btn.onclick=()=>{if(confirm(question+'\n'+r.id+' · '+r.name))run(async active=>{
        await request(op,r);
        if(!active())return;
        await refresh(active);
        return op==='approve'?'Approved for roster sync. Main must assign the race number.':op==='cash'?'Cash recorded.':'Rejected. Place released.';
      })};
      return btn;
    }
    let verify;
    if(r.hasReceipt){
      const btn=add(actions,'button','View receipt');
      btn.onclick=()=>run(async active=>{
        const file=await request('receipt',r);
        if(!active())return;
        if(!['image/jpeg','image/png','application/pdf'].includes(file.type))throw Error('Invalid receipt type');
        const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0))],{type:file.type}));
        previews.add(url);
        const media=add(preview,file.type==='application/pdf'?'iframe':'img','');
        media.title=media.alt='Payment receipt';media.src=url;
        const link=add(preview,'a','Open full receipt');link.href=url;link.target='_blank';link.rel='noopener noreferrer';
        btn.hidden=true;if(verify)verify.disabled=false;
      });
    }
    if(r.status==='pending'){
      if(r.method==='QR'){
        verify=action('Verify payment & approve','approve','Have you matched the receipt to the payment received?','primary');
        verify.disabled=true;
      }else action('Approve','approve','Approve for Main roster sync?','primary');
      action('Reject','reject','Reject this registration and release the place?','danger');
    }
    if(r.status==='approved'&&r.method==='Cash'&&!r.paid)action('Record cash received','cash','Confirm cash was received in full?','primary');
  }
}
async function refresh(active){
  clearRows();rows=[];$('title').textContent=$('count').textContent='';
  const result=await request('list');
  if(!active())return;
  rows=result.rows;
  $('title').textContent=result.name+' · RM '+Number(result.fee||0).toFixed(2)+' per entry';
  render();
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
    const ids=await request('events');
    if(!active())return;
    const target=new URLSearchParams(location.search).get('event');
    if(target&&!ids.includes(target))throw Error('Access closed for this event. Contact the organiser.');
    if(!ids.length)throw Error('No events enabled. Contact the organiser.');
    events.replaceChildren(...ids.map(id=>new Option(id,id)));
    if(target)events.value=target;
    const session=generation;
    async function recheck(){
      if(busy||document.hidden||session!==generation||desk.hidden)return;
      const event=events.value;
      try{
        const allowed=await request('events');
        if(session===generation&&event===events.value&&!allowed.includes(event)){
          logout();notice.textContent='Access closed for this event. Contact the organiser.';
        }
      }catch{ /* Each server action independently checks access. */ }
    }
    accessCheck=setInterval(recheck,60000);
    document.onvisibilitychange=recheck;
    login.hidden=true;desk.hidden=$('logout').hidden=false;
    await refresh(active);
  });
};
$('logout').onclick=logout;
events.onchange=$('refresh').onclick=()=>run(refresh);
$('search').oninput=$('filter').onchange=render;
window.addEventListener('pagehide',logout);
login.querySelector('button').disabled=false;
})();
