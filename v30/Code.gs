// BS-ARA. Deploy only in the organiser's private Apps Script project.
function doPost(e){
  const out=x=>ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
  const lock=LockService.getScriptLock();
  try{
    check(e.postData.length<4500000,'Upload too large');
    const p=JSON.parse(e.postData.contents),props=PropertiesService.getScriptProperties();
    const review=p.action==='accountant';
    let reviewer;
    if(review){
      check(!p.key && ['events','list','receipt','approve','reject','cash'].includes(p.op),'Invalid review request');
      reviewer=reviewIdentity_(p.idToken,props);
      if(p.op==='events')return out({result:reviewEvents_(props)});
    }
    check(typeof p.event==='string'&&/^[A-Za-z0-9-]{1,80}$/.test(p.event),'Invalid event');
    const secret=props.getProperty('ADMIN_KEY'),admin=!!secret&&secret.length>=10&&p.key===secret;
    check(lock.tryLock(12000),'Busy. Retry shortly.');
    if(review)check(reviewEvents_(props).includes(p.event),'Event access denied');
    const key='event:'+p.event,id=props.getProperty(key);
    check(id||admin&&p.action==='publish','Event not published');
    if(p.action==='reviewAccess'){
      check(admin,'Organiser only');
      check(typeof p.enabled==='boolean' && typeof p.previous==='boolean','Invalid access request');
      check(!p.enabled || props.getProperty('ACCOUNTANT_UID'),'Accountant setup required');
      const events=reviewEvents_(props);
      check(events.includes(p.event)===p.previous,'Access changed. Refresh the registration centre.');
      const next=events.filter(x=>x!==p.event);
      if(p.enabled)next.push(p.event);
      check(next.join(',').length<=9000,'Event access list is full.');
      props.setProperty('ACCOUNTANT_EVENTS',next.join(','));
      return out({result:{reviewEnabled:p.enabled}});
    }
    const file=id&&DriveApp.getFileById(id);
    const state=file?JSON.parse(file.getBlob().getDataAsString()):{entries:[]};
    if(review){
      const result=reviewEntry_(state,p,Date.now(),reviewer);
      if(result.saved)file.setContent(JSON.stringify(state));
      return out({result});
    }
    if(p.action==='view' && p.part==='eventPdf')return out({result:readEventPdf_(state)});
    function folder(){
      const root=DriveApp.getFolderById(props.getProperty('FOLDER_ID'));
      check(root.getSharingAccess()===DriveApp.Access.PRIVATE,'Use a restricted folder');
      const found=root.getFoldersByName(p.event);
      return found.hasNext()?found.next():root.createFolder(p.event);
    }
    function upload(raw,name){
      const m=/^data:(image\/png|image\/jpeg|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(raw);
      check(m,'Use JPG, PNG or PDF');
      const bytes=Utilities.base64Decode(m[2]);
      const sig={'image/png':[137,80,78,71,13,10,26,10],'image/jpeg':[255,216,255],'application/pdf':[37,80,68,70,45]};
      check(bytes.length<=3145728&&sig[m[1]].every((n,i)=>(bytes[i]&255)===n),'Invalid receipt or over 3 MB');
      return folder().createFile(Utilities.newBlob(bytes,m[1],name+'-'+Date.now()+'.'+m[1].split('/')[1])).getUrl();
    }
    const previous=p.action==='submit'&&state.entries.find(r=>r.id===p.id);
    const before=previous&&previous.status;
    const result=route(state,p,admin,Date.now(),upload);
    if(admin && ((p.action==='publish' && 'eventPdf' in p.config) ||
       (p.action==='editSettings' && 'eventPdf' in p.changes)))saveEventPdf_(state,folder);
    // Optional compact responses for newer clients. Keep the stored settings intact.
    if(p.action==='view' && p.part==='poster'){
      const {name,date,venue,banner}=result.c;
      return out({result:{c:{name,date,venue,banner},version:state.version}});
    }
    if(p.action==='desk' && p.part==='list'){
      const {banner,qrPhoto,manual,...summary}=result.c;
      result.c=summary;
      result.summaryOnly=true;
      if(admin)result.reviewEnabled=reviewEvents_(props).includes(p.event);
    }
    if(p.action==='view' && p.bannerVersion && p.bannerVersion===state.version){
      delete result.c.banner;
      result.reuseBanner=true;
    }
    const notify=p.action==='submit'&&result.status==='pending'&&
      (before==='held'||before==='revise'||(p.method==='QR'&&!!p.file));
    if(!['view','desk','track'].includes(p.action)){
      const json=JSON.stringify(state);
      if(file) file.setContent(json);
      else props.setProperty(key,folder().createFile('private.json',json,MimeType.PLAIN_TEXT).getId());
    }
    // Only notify after Drive confirms the write. No mail operation holds the event lock.
    if(notify){
      lock.releaseLock();
      try{sendReviewNotice_(props)}
      catch(_){console.warn('Review email failed for '+p.event+' / '+result.id+'. Check mail authorization and quota.')}
    }
    return out({result});
  }catch(err){return out({error:err.userMessage||'Request failed. Check setup or retry.'})}
  finally{if(lock.hasLock())lock.releaseLock()}
}
function check(ok,msg){if(!ok){const e=new Error(msg);e.userMessage=msg;throw e}}
function route(s,p,admin,now,upload){
  const a=p.action, list=s.entries;
  let c=s.config;
  const clean=(v,n)=>{check(typeof v==='string'&&v.trim()&&v.length<=n&&!/[<>]/.test(v),'Check names and length');return v.trim()};
  if(a==='publish'){
    check(admin,'Organiser key required');
    const x=p.config;
    check(!c,'Registration settings are locked after first publication.');
    check(['Free','QR','Cash','Both'].includes(x.pay)&&Number.isInteger(x.size)&&x.size>=1&&x.size<=99&&Number.isInteger(x.max)&&x.max>=0&&x.minutes>=1&&x.minutes<=1440,'Check event settings');
    check(x.pay==='Free'||Number.isFinite(x.fee)&&x.fee>0,'Enter a fee');
    check(!['Both','QR'].includes(x.pay)||/^https:\/\//.test(x.qr),'Add a public payment QR image URL');
    if(c&&list.filter(r=>!r.until||r.until>now).some(r=>!['held','expired'].includes(r.status)))check(['size','pay','fee'].every(k=>x[k]===c[k]),'Payment and format locked after submission');
    s.version=(s.version||0)+1;s.config=x;return true;
  }
  check(c,'Event unavailable');
  const own=r=>{const {token,receipt,...safe}=r;return {...safe,hasReceipt:!!receipt}};
  const live=r=>!r.until||r.until>now;
  // Registration settings v312. Called under the existing script lock.
  if(a==='editSettings'||(a==='desk'&&p.part==='settings')){
    check(admin,'Organiser only');
    const active=list.filter(live),revision=s.settingsRevision||0;
    const manual=(c.manual||[]).length;
    const paymentLocked=active.some(r=>r.status!=='approved');
    if(a==='desk')return {c,revision,used:active.length+manual,manual,paymentLocked};
    check(p.revision===revision,'Settings changed. Reopen Edit settings.');
    const x=p.changes,allowed=['max','minutes','deadline','venue','show','banner','qr','qrPhoto','instructions','rules','eventPdf'];
    check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length>0&&Object.keys(x).every(k=>allowed.includes(k)),'Invalid or locked setting');
    check(Number.isInteger(p.manualCount)&&p.manualCount>=0,'Refresh the race list');
    const count=active.length+Math.max(manual,p.manualCount);
    if('max' in x){
      check(Number.isInteger(x.max)&&x.max>=0&&x.max<=1000,'Capacity must be 0 to 1000');
      check(!x.max||x.max>=count,'At least '+count+' places are already taken or held.');
    }
    if('minutes' in x)check(Number.isInteger(x.minutes)&&x.minutes>=1&&x.minutes<=1440,'Use 1 to 1440 minutes');
    if('deadline' in x){
      check(Number.isSafeInteger(x.deadline)&&x.deadline>=0&&x.deadline<8640000000000000,'Invalid deadline');
      check(!x.deadline||x.deadline>now,'Choose a future time or pause registration instead.');
      check(!x.deadline||!active.some(r=>['held','revise'].includes(r.status)&&r.until>x.deadline),'A reservation or correction runs past that deadline. Choose a later time.');
    }
    if('show' in x)check(typeof x.show==='boolean','Invalid visibility');
    if('rules' in x)check(typeof x.rules==='string'&&x.rules.length<=4000,'Additional rules too long');
    if('venue' in x)check(typeof x.venue==='string'&&x.venue.length<=300,'Venue too long');
    const photo=v=>typeof v==='string'&&v.length<=280000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v);
    const url=v=>typeof v==='string'&&v.length<=2048&&/^https:\/\/[^\s<>]+$/.test(v);
    if('banner' in x)check(x.banner===''||photo(x.banner)||url(x.banner),'Check banner');
    if('instructions' in x||'qr' in x||'qrPhoto' in x){
      check(!paymentLocked,'Payment changes locked during reservations, review or sync.');
      if('instructions' in x)check(typeof x.instructions==='string'&&x.instructions.length<=4000,'Instructions too long');
      if('qr' in x||'qrPhoto' in x)check(['QR','Both'].includes(c.pay)&&url(x.qr)&&(x.qrPhoto===''||photo(x.qrPhoto)),'Check payment QR');
    }
    Object.assign(c,x);
    if('instructions' in x)c.autoInstructions=false;
    s.settingsRevision=revision+1;
    if('banner' in x)c.posterRevision=s.settingsRevision;
    return {saved:true,revision:s.settingsRevision};
  }
  if(a==='view'&&c.posterRevision&&p.posterRevision!==c.posterRevision)p.bannerVersion=null;
  // End registration settings v312.
  if(a==='desk' && admin && p.part==='list'){
    const rows=list.filter(live).map(r=>({...own(r),receipt:r.receipt}));
    return {c,rows,walkInEnabled:true,manualAtPublish:(c.manual||[]).length,noShows:s.noShows||[]};
  }
  if(['absentStart','absentCancel','absentFinish'].includes(a)){
    check(admin,'Organiser only');
    const d=list.find(x=>x.id===p.id);
    check(d && d.method==='Cash' && !d.paid && !d.arrived &&
      d.num===p.num && d.rev===p.rev,'Refresh and verify attendance and payment.');
    if(a==='absentStart'){
      check(d.status==='approved','Refresh dashboard');
      d.status='removing';
      d.removal=now;
      return own(d);
    }
    check(d.status==='removing' && p.removal===d.removal,'Refresh dashboard');
    if(a==='absentCancel'){
      d.status='approved';
      delete d.removal;
    }else{
      s.noShows=s.noShows||[];
      s.noShows.push({id:d.id,num:d.num,name:d.name,at:now});
      s.entries=list.filter(x=>x.id!==d.id);
    }
    return true;
  }
  // On-site entries use the same serial, capacity and roster sync as online entries.
  if(a==='walkStart'){
    check(admin,'Organiser only');
    const name=clean(p.name,80),phone=clean(p.phone,20),method=p.method;
    check(/^\+?[\d -]+$/.test(phone)&&/^\d{8,15}$/.test(phone.replace(/\D/g,'')),'Check WhatsApp number');
    check((c.pay==='Both'?['Cash','QR']:[c.pay]).includes(method),'Check the payment method');
    check(p.present===true&&(method==='Free'||p.received===true),'Confirm attendance and payment');
    check(Array.isArray(p.members)&&p.members.length===(c.size===1?0:c.size),'Complete the team');
    const members=p.members.map(m=>clean(m,80));
    const active=list.filter(live);
    const same=d=>String(d.name||'').trim().toUpperCase()===name.toUpperCase();
    check(!active.some(d=>same(d)&&String(d.phone||'').replace(/\D/g,'')===phone.replace(/\D/g,'')),'Entry already exists. Refresh before retrying.');
    check(!(c.manual||[]).some(same),'Name already in the manual roster. Check Main Control.');
    const count=active.length+Math.max((c.manual||[]).length,Number(p.manualCount)||0);
    check(count<1000&&(!c.max||count<c.max),'All places are taken or held.');
    const entry={id:'R'+(s.serial=(s.serial||0)+1),token:Utilities.getUuid(),name,phone,method,members,
      walkIn:true,status:'walkSync',rev:1,until:0,version:s.version,started:now};
    active.push(entry);
    s.entries=active;
    return own(entry);
  }
  if(a==='walkFinish'||a==='walkCancel'){
    check(admin,'Organiser only');
    const entry=list.find(x=>x.id===p.id);
    check(entry&&entry.walkIn&&entry.status==='walkSync','Refresh dashboard before retrying.');
    if(a==='walkCancel'){
      s.entries=list.filter(x=>x.id!==entry.id);
      return true;
    }
    check(typeof p.num==='string'&&/^\d+$/.test(p.num),'Check race number');
    Object.assign(entry,{status:'approved',num:p.num,paid:entry.method!=='Free',arrived:entry.started});
    return own(entry);
  }
  const used=list.filter(live).length+(c.manual||[]).length;
  const open=c.open&&(!c.deadline||now<c.deadline);
  const approved=list.filter(r=>r.status==='approved');
  if(a==='view')return {c:{...c,manual:[]},open,used,version:s.version,roster:c.show?[...(c.manual||[]),...approved.map(({name,num})=>({name,num}))]:[]};
  if(a==='desk'){
    check(admin,'Check organiser key');
    return {c,rows:list.filter(live).map(r=>({...own(r),receipt:r.receipt}))};
  }
  s.entries=list.filter(live);
  if(a==='toggle'){check(admin,'Organiser only');c[p.field==='gate'?'gate':'open']=!!p.value;return true}
  if(a==='reserve'){
    check(open&&p.version===s.version,'Reload event details');
    check(used<1000,'Online entry limit reached');
    check(!c.max||used<c.max,'All slots are taken or on hold');
    check(typeof p.token==='string'&&/^[a-f0-9]{32}$/.test(p.token)&&!list.some(r=>r.token===p.token),'Invalid pass');
    const r={id:'R'+(s.serial=(s.serial||0)+1),token:p.token,status:'held',until:now+c.minutes*60000,version:s.version};
    s.entries.push(r);return own(r);
  }
  const r=s.entries.find(x=>x.id===p.id);
  check(r&&(admin||r.token===p.token),'Pass missing or expired');
  if(a==='track')return own(r);
  if(a==='submit'){
    check(open&&p.version===s.version&&['held','pending','revise'].includes(r.status),'Entry locked or registration closed');
    check(p.accepted===true,'Accept event rules');
    const name=clean(p.name,80),phone=clean(p.phone,20);
    check(/^\+?[\d -]+$/.test(phone)&&/^\d{8,15}$/.test(phone.replace(/\D/g,'')),'Check WhatsApp number');
    check(Array.isArray(p.members)&&p.members.length===(c.size===1?0:c.size),'Complete the team');
    const members=p.members.map(v=>clean(v,80));
    check((c.pay==='Both'?['Cash','QR']:[c.pay]).includes(p.method),'Payment unavailable');
    let receipt='';
    if(p.method==='QR'){
      if(p.file){
        // Bound anonymous storage per event even if the public link is forwarded.
        check((s.files||0)<Math.min(500,Math.max(20,(c.max||125)*4)),'Upload quota reached. Contact organiser');
        s.files=(s.files||0)+1;
        check((r.uploads||0)<4,'Receipt limit reached. Contact organiser');r.uploads=(r.uploads||0)+1}
      check(p.file||r.receipt&&r.status==='pending','Attach a receipt');
      receipt=p.file?upload(p.file,r.id):r.receipt;
    }
    Object.assign(r,{name,phone,members,method:p.method,receipt,status:'pending',rev:(r.rev||0)+1,until:p.method==='Cash'?c.cashUntil||0:0});
    check(live(r),'Cash deadline passed');return own(r);
  }
  if(a==='checkin'){
    check(c.gate&&r.status==='approved','Check-in unavailable');
    r.arrived=r.arrived||now;return own(r);
  }
  check(admin,'Organiser only');
  if(a==='unlock'){
    check(r.status==='syncing','Refresh dashboard');
    r.status='pending';return true;
  }
  if(a==='paid'){check(r.status==='approved'&&r.method==='Cash','Invalid payment');r.paid=true;return true}
  if(a==='revise'||a==='decline'||a==='lock'){
    check(r.status==='pending'&&r.rev===p.rev,'Entry changed. Refresh and review again.');
    if(a==='decline'){r.until=now;r.status='expired';return true}
    if(a==='revise'){r.status='revise';r.until=now+c.minutes*60000;return true}
    r.status='syncing';r.until=0;return own(r);
  }
  if(a==='finish'){
    check(r.status==='syncing'&&/^\d+$/.test(p.num),'Refresh the dashboard');
    Object.assign(r,{status:'approved',num:p.num,paid:r.method==='QR',until:0});return true;
  }
  check(false,'Unknown request');
}


// Run once from the private Apps Script editor to authorize MailApp without sending mail.
function checkReviewEmail(){
  const address=reviewRecipient_(PropertiesService.getScriptProperties());
  if(!address)throw Error('Set REVIEW_EMAIL to one organiser email address in Script Properties.');
  console.log('Review email configured. Remaining recipients today: '+MailApp.getRemainingDailyQuota());
}
function reviewRecipient_(props){
  const address=(props.getProperty('REVIEW_EMAIL')||'').trim();
  return /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(address)?address:'';
}
function sendReviewNotice_(props){
  const to=reviewRecipient_(props);
  if(!to)return;
  MailApp.sendEmail({
    to,
    subject:'[BS-ARA] Registration needs review',
    body:'A registration is ready for review. Open Main Control, select your event and go to Driver Registration > Registration Centre > Load dashboard.\n\nhttps://jaanmajal.github.io/BS-ARA/'
  });
}

// Registration-only API. No browser-provided role, Drive ID or organiser key.
function reviewIdentity_(token,props){
  const denied='Accountant access denied. Sign in again.';
  const uid=props.getProperty('ACCOUNTANT_UID');
  check(uid && typeof token==='string' && token.length<8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token),denied);
  const project='bs-ara-v28';
  const response=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyBb9ied2R61qBxqA1tvkf7AMDREsGcCeXQ',{
    method:'post',contentType:'application/json',payload:JSON.stringify({idToken:token}),
    followRedirects:false,muteHttpExceptions:true
  });
  check(response.getResponseCode()===200,denied);
  const user=JSON.parse(response.getContentText()).users[0];
  // Check project and sign-in context only after Firebase validates the exact token.
  const claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  check(user && !user.disabled && user.localId===uid && user.email==='bsreg@gmail.com' &&
    claims.aud===project && claims.iss==='https://securetoken.google.com/'+project &&
    claims.sub===uid && claims.email===user.email && claims.exp>Date.now()/1000 &&
    claims.auth_time>=Number(user.validSince||0) && claims.firebase &&
    claims.firebase.sign_in_provider==='password' && !claims.firebase.tenant,denied);
  return uid;
}
function reviewEvents_(props){
  return (props.getProperty('ACCOUNTANT_EVENTS')||'').split(',').map(x=>x.trim())
    .filter(x=>/^[A-Za-z0-9-]{1,80}$/.test(x)&&props.getProperty('event:'+x));
}
function reviewEntry_(s,p,now,uid){
  const rows=s.entries.filter(r=>r.status!=='held' && r.status!=='expired' && (!r.until||r.until>now));
  if(p.op==='list')return {name:s.config.name,fee:s.config.fee,rows:rows.map(r=>({
    id:r.id,rev:r.rev,name:r.name,members:r.members,phone:r.phone,num:r.num,status:r.status,
    method:r.method,paid:!!r.paid,hasReceipt:!!r.receipt,reviewed:!!r.accountantApproved
  }))};
  const r=rows.find(x=>x.id===p.id);
  check(r && r.rev===p.rev,'Entry changed or expired. Refresh before reviewing.');
  if(p.op==='receipt'){
    const match=/^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\//.exec(r.receipt||'');
    check(match,'Receipt unavailable. Contact organiser.');
    const f=DriveApp.getFileById(match[1]),type=f.getMimeType();
    check(['image/png','image/jpeg','application/pdf'].includes(type)&&f.getSize()<=3145728,'Unsupported receipt');
    return {type,data:Utilities.base64Encode(f.getBlob().getBytes())};
  }
  if(p.op==='cash'){
    check(r.method==='Cash' && r.status==='approved' && !r.paid,'Refresh payment status.');
    r.paid=true;
  }else{
    check(r.status==='pending','Already reviewed. Refresh the list.');
    if(p.op==='reject'){
      r.status='expired';r.until=now;
    }else{
      check(p.op==='approve' && (r.method!=='QR'||(r.receipt&&p.verified===true)),'Verify the payment first.');
      // Reuse the existing durable lock. Only Main can write the race number and finish.
      r.accountantApproved=true;r.status='syncing';r.until=0;
    }
  }
  if(!s.reviewLog)s.reviewLog=[];
  s.reviewLog.push({uid,at:now,id:r.id,rev:r.rev,op:p.op});
  return {saved:true};
}

// Only the organiser's validated publish/edit path can attach a public document.
// Keep the Drive ID outside config. Never resolve a client-supplied file ID.
function saveEventPdf_(state,folder){
  const doc=state.config.eventPdf;
  if(doc===null){
    delete state.eventPdfId;
    delete state.config.eventPdf;
    return;
  }
  check(doc && typeof doc.name==='string' && /\.pdf$/i.test(doc.name) && doc.name.length<=160 &&
    !/[<>\/\\\x00-\x1f]/.test(doc.name),'Choose a PDF with a simple file name');
  check(typeof doc.data==='string' && doc.data.length<=2796204 && /^[A-Za-z0-9+/]+={0,2}$/.test(doc.data),'Invalid PDF or over 2 MB');
  const bytes=Utilities.base64Decode(doc.data);
  check(bytes.length<=2097152 && [37,80,68,70,45].every((n,i)=>bytes[i]===n),'Invalid PDF or over 2 MB');
  const file=folder().createFile(Utilities.newBlob(bytes,'application/pdf','event-'+Date.now()+'.pdf'));
  state.eventPdfId=file.getId();
  state.config.eventPdf={name:doc.name,size:bytes.length};
}
function readEventPdf_(state){
  const meta=state.config&&state.config.eventPdf;
  check(meta && state.eventPdfId,'No event PDF is available. Refresh registration.');
  const f=DriveApp.getFileById(state.eventPdfId);
  check(f.getMimeType()==='application/pdf' && f.getSize()===meta.size && meta.size<=2097152,'Event PDF unavailable');
  return {name:meta.name,data:Utilities.base64Encode(f.getBlob().getBytes())};
}
