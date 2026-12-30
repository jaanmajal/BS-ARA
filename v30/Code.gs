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
      check(!p.key && ['events','list','receipt','approve','reject','cash','sync'].includes(p.op),'Invalid review request');
      reviewer=reviewIdentity_(p.idToken,props);
      p.initial=false;
      if(p.op==='events'){
        const ids=reviewEvents_(props);
        if(p.watch===true&&ids.includes(p.event)){
          const version=props.getProperty('deskVersion:'+p.event)||'';
          if(p.since===version)return out({result:{ids,version}});
          p.bundle=true;
        }
        if(!p.bundle||!ids.length)return out({result:ids});
        p.event=p.event||ids[0];p.op='list';p.initial=true;
      }
    }
    check(typeof p.event==='string'&&/^[A-Za-z0-9-]{1,80}$/.test(p.event),'Invalid event');
    const secret=props.getProperty('ADMIN_KEY'),admin=!!secret&&secret.length>=10&&p.key===secret;
    check(lock.tryLock(12000),'Busy. Retry shortly.');
    if(review)check(reviewEvents_(props).includes(p.event),'Event access denied');
    const key='event:'+p.event,id=props.getProperty(key);
    if(['emergencyTakeover','emergencyRetry'].includes(p.action)){
      check(admin,'Organiser key required.');
      const uid=reviewIdentity_(p.idToken,props,true);
      const file=id&&DriveApp.getFileById(id);
      return out({result:emergency484_(p,props,uid,file)});
    }
    check(id||admin&&p.action==='publish','Event not published');
    if(p.action==='pullRegistration485'){
      verifyPull485_(p,props);
      const source=DriveApp.getFileById(id);
      const stored=JSON.parse(source.getBlob().getDataAsString());
      if(stored.release485)recoverRelease485_(stored,source,p.event);
      return out({result:pullRegistration485_(p,props,stored)});
    }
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
    const version=review&&(p.op==='list')?props.getProperty('deskVersion:'+p.event)||'':'';
    const raw=file&&file.getBlob().getDataAsString();
    const state=file?JSON.parse(raw):{entries:[]};
    if(state.release485){
      const done=recoverRelease485_(state,file,p.event);
      if(!done){
        check(['view','desk','track','handover'].includes(p.action)||review&&['list','receipt'].includes(p.op),
              'Release pending. Retry release from Main before making changes.');
        if(p.action==='view'){state.config.open=false;state.config.gate=false;}
      }
    }
    if(['view','desk','track'].includes(p.action)||review&&['list','receipt'].includes(p.op))lock.releaseLock();
    if(p.action==='access485'){
      check(admin&&typeof p.enable==='boolean'&&!state.config.handoverClosed&&!state.emergencyIntent484,'Organiser access required.');
      owner485_(p,props);
      state.paired485=p.enable?grant485_(props,p.event):null;
      file.setContent(JSON.stringify(state));
      return out({result:{enabled:p.enable}});
    }
    if(p.action==='handover'&&(p.pairedFinal||state.paired485)){
      check(admin,'Organiser only.');
      const uid=owner485_(p,props);
      policy484_(uid);
      if(p.pairedFinal)check(state.paired485===grant485_(props,p.event),'Enable laptop sync for this event first.');
    }
    if(state.finalRegistration485){
      check(review?['list','receipt'].includes(p.op):['view','desk','track','handoverExport','reconcile'].includes(p.action),
        'Main is read-only. The paired laptop has the final registration roster.');
    }
    if(state.emergencyIntent484||state.emergencyCommitted484){
      check(review?['list','receipt'].includes(p.op):['view','desk','track','reconcile'].includes(p.action),
        'Plan C handover. Registration changes are locked. Retry with the original READY file.');
      if(p.action==='view'){state.config.open=false;state.config.gate=false;}
    }
    if(file&&!review&&(p.action==='view'||p.action==='desk'&&admin))readMedia_(state,p);
    if(review){
      if(p.op==='sync')return out({result:completeReview_(state,file,p,reviewer,lock)});
      const result=reviewEntry_(state,p,Date.now(),reviewer);
      if(p.op==='list')result.deskVersion=version;
      if(p.op==='list'&&p.initial){
        const ids=reviewEvents_(props);
        check(ids.includes(p.event),'Event access denied');
        return out({result:{ids,event:p.event,list:result}});
      }
      if(result.saved){
        if(!state.mediaFiles&&(state.config.banner||state.config.qrPhoto)){
          try{splitMedia_(state,folder)}catch(_){console.warn('Media separation deferred')}
        }
        if(p.op==='approve')enqueueReview_(state,p.id,'Roster sync');
        file.setContent(JSON.stringify(state));
        signalDesk_(props,p.event);
        if(p.op==='approve'){
          try{return out({result:completeReview_(state,file,p,reviewer,lock)})}
          catch(e){
            if(e.userMessage==='Event access denied')throw e;
            check(false,'Review saved. '+(e.userMessage||'Check Sync and retry if needed.'));
          }
        }
        if(p.bundle)result.list=reviewEntry_(state,{op:'list'},Date.now(),reviewer);
      }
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
    const result=p.action==='reverifyQR485'?reverifyQR485_(state,p,admin,props):route(state,p,admin,Date.now(),upload,release=>{
      // Checkpoint under the same script lock before the conditional Firebase write.
      file.setContent(release?JSON.stringify({...JSON.parse(raw),release485:release}):raw);
    });
    if(admin && ((p.action==='publish' && 'eventPdf' in p.config) ||
       (p.action==='editSettings' && 'eventPdf' in p.changes)))saveEventPdf_(state,folder);
    if(p.action==='view'&&p.part==='payment31'){
      const {qr,qrPhoto}=result.c;
      return out({result:{qr,qrPhoto,revision:state.settingsRevision||0}});
    }
    if(p.action==='view'&&p.part==='summary31'||p.action==='track'&&p.part==='pass31'){
      const view=p.action==='view'?result:route(state,{action:'view'},false,Date.now(),upload);
      const {banner,qrPhoto,...fields}=view.c,refs=state.mediaFiles||{};
      if(p.action==='view'&&p.includePoster===true&&banner)fields.banner=banner;
      view.c=fields;
      view.media31={poster:!!(banner||refs.banner),payment:!!(qrPhoto||refs.qrPhoto),revision:state.settingsRevision||0};
      return out({result:p.action==='view'?view:{entry31:result,view31:view}});
    }
    // Optional compact responses for newer clients. Keep the stored settings intact.
    if(p.action==='view' && p.part==='poster'){
      const {name,date,venue,banner}=result.c;
      return out({result:{c:{name,date,venue,banner},version:state.version,posterRevision:result.c.posterRevision||0}});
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
      if(p.action==='publish'||p.action==='editSettings')splitMedia_(state,folder,p.action==='editSettings'?p.changes:null);
      if(notify)enqueueReview_(state,result.id,before==='held'?'New registration':'Resubmission');
      const json=JSON.stringify(state);
      if(file) file.setContent(json);
      else props.setProperty(key,folder().createFile('private.json',json,MimeType.PLAIN_TEXT).getId());
      if(p.action==='submit')lock.releaseLock();
      if(!['reserve','checkin'].includes(p.action))signalDesk_(props,p.event);
    }
    if(admin&&p.returnDesk&&['editSettings','finish','paid','reverifyQR485','decline','revise','toggle','walkFinish','absentFinish','handover','reconcile'].includes(p.action)){
      const desk=route(state,{action:'desk',part:'list'},true,Date.now());
      const {banner,qrPhoto,manual,...summary}=desk.c;
      desk.c=summary;desk.summaryOnly=true;desk.reviewEnabled=reviewEvents_(props).includes(p.event);
      return out({result,desk});
    }
    return out({result});
  }catch(err){return out({error:err.userMessage||'Request failed. Check setup or retry.'})}
  finally{if(lock.hasLock())lock.releaseLock()}
}
function check(ok,msg){if(!ok){const e=new Error(msg);e.userMessage=msg;throw e}}
function fullFeeCents_(config){
  const fee=Number(config&&config.fee);
  const cents=Math.round(fee*100);
  check(Number.isFinite(fee)&&fee>=0&&Number.isSafeInteger(cents),'Invalid configured entry fee.');
  if(config&&config.pay==='Free')check(cents===0,'Free entries must have a zero entry fee.');
  else check(cents>0,'Paid entries require a positive full entry fee.');
  return cents;
}
function appendPaymentRecord_(entry,record){
  entry.paymentHistory=Array.isArray(entry.paymentHistory)?entry.paymentHistory:[];
  check(!entry.paymentHistory.some(x=>x&&x.paymentId===record.paymentId),'Duplicate payment record.');
  entry.paymentHistory.push(record);
}
function mergePaymentHistory_(entry,records){
  entry.paymentHistory=Array.isArray(entry.paymentHistory)?entry.paymentHistory:[];
  const known=new Set(entry.paymentHistory.map(x=>x&&x.paymentId).filter(Boolean));
  for(const record of (Array.isArray(records)?records:[])){
    check(record&&typeof record.paymentId==='string'&&record.paymentId.length>0,'Invalid payment history record.');
    if(!known.has(record.paymentId)){entry.paymentHistory.push(record);known.add(record.paymentId);}
  }
}

function canonicalPlanC47_(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonicalPlanC47_).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonicalPlanC47_(value[k])).join(',')+'}';
}
function planC47Sha256_(value){
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,canonicalPlanC47_(value),Utilities.Charset.UTF_8)
    .map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function route(s,p,admin,now,upload,checkpoint){
  const a=p.action, list=s.entries;
  let c=s.config;
  const clean=(v,n)=>{check(typeof v==='string'&&v.trim()&&v.length<=n&&!/[<>]/.test(v),'Check names and length');return v.trim()};
  if(a==='publish'){
    check(admin,'Organiser key required');
    const x=p.config;
    check(!c,'Registration settings are locked after first publication.');
    check(['Free','QR','Cash','Both'].includes(x.pay)&&Number.isInteger(x.size)&&x.size>=1&&x.size<=99&&Number.isInteger(x.max)&&x.max>=0&&x.minutes>=1&&x.minutes<=1440,'Check event settings');
    if(x.pay==='Free')check(Number(x.fee)===0,'Free events must have a zero configured entry fee.');
    else check(Number.isFinite(x.fee)&&x.fee>0,'Enter a fee');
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
    check(!c.handoverClosed,'Main settings are read-only after final laptop handover.');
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
    const rows=list.filter(live).map(r=>({...own(r),receipt:r.receipt,
      ...(legacyQR485_(r,c)?{needsQRReview:true}:{})}));
    return {c,rows,paired485:!!s.paired485,walkInEnabled:!c.handoverClosed,manualAtPublish:(c.manual||[]).length,noShows:s.noShows||[]};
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
    check(!c.handoverClosed,'Online walk-ins are closed after final laptop handover. Use the laptop Event Day Centre.');
    const name=clean(p.name,80),phone=clean(p.phone,20),method=p.method;
    check(/^\+?[\d -]+$/.test(phone)&&/^\d{8,15}$/.test(phone.replace(/\D/g,'')),'Check WhatsApp number');
    check((c.pay==='Both'?['Cash','QR']:[c.pay]).includes(method),'Check the payment method');
    const feeCents=fullFeeCents_(c);
    if(method==='Free'){
      check(c.pay==='Free'&&feeCents===0&&!p.received,
        'Free entries must have zero fee and zero amount received.');
    }else{
      check(feeCents>0&&p.received===true,
        'Confirm the full entry fee was received. For QR, check the incoming bank payment first.');
    }
    check(Array.isArray(p.members)&&p.members.length===(c.size===1?0:c.size),'Complete the team');
    const members=p.members.map(m=>clean(m,80));
    const active=list.filter(live);
    const same=d=>String(d.name||'').trim().toUpperCase()===name.toUpperCase();
    check(!active.some(d=>same(d)&&String(d.phone||'').replace(/\D/g,'')===phone.replace(/\D/g,'')),'Entry already exists. Refresh before retrying.');
    check(!(c.manual||[]).some(same),'Name already in the manual roster. Check Main Control.');
    const count=active.length+Math.max((c.manual||[]).length,Number(p.manualCount)||0);
    check(count<1000&&(!c.max||count<c.max),'All places are taken or held.');
    const entry={id:'R'+(s.serial=(s.serial||0)+1),token:Utilities.getUuid(),name,phone,method,members,
      walkIn:true,status:'walkSync',rev:1,until:0,version:s.version,started:now,
      paymentAmountCents:method==='Free'?0:feeCents,paid:false};
    if(method==='Cash'){
      entry.cashReceivedAt=now;entry.cashReceivedBy='organiser';
      appendPaymentRecord_(entry,{paymentId:'CASH-'+entry.id+'-'+now,amountCents:feeCents,method:'Cash',
        status:'received',recordedAt:now,recordedBy:'organiser',note:'Full cash payment confirmed.'});
    }else if(method==='QR'){
      entry.paymentVerifiedAt=now;entry.paymentVerifiedBy='organiser';
      appendPaymentRecord_(entry,{paymentId:'QR-'+entry.id+'-'+now,amountCents:feeCents,method:'QR',
        status:'verified',recordedAt:now,recordedBy:'organiser',
        note:'Full QR transfer independently verified in bank.'});
    }
    active.push(entry);
    s.entries=active;
    return own(entry);
  }
  if(a==='walkFinish'||a==='walkCancel'){
    check(admin,'Organiser only');
    const entry=list.find(x=>x.id===p.id);
    check(entry&&entry.walkIn&&entry.status==='walkSync','Refresh dashboard before retrying.');
    if(a==='walkCancel'){
      check(!(entry.paymentHistory||[]).some(x=>x&&['received','verified'].includes(x.status)),
        'Payment already recorded. Keep this entry and resolve roster sync; do not delete its payment history.');
      s.entries=list.filter(x=>x.id!==entry.id);
      return true;
    }
    check(typeof p.num==='string'&&/^\d+$/.test(p.num),'Check race number');
    const feeCents=fullFeeCents_(c);
    if(entry.method==='Free'){
      check(c.pay==='Free'&&feeCents===0&&Number(entry.paymentAmountCents||0)===0&&
        !(entry.paymentHistory||[]).length,'Free entry payment validation failed.');
    }else{
      const expectedStatus=entry.method==='QR'?'verified':'received';
      const record=(entry.paymentHistory||[]).find(x=>x&&x.method===entry.method&&
        x.status===expectedStatus&&x.amountCents===feeCents);
      check(feeCents>0&&Number(entry.paymentAmountCents)===feeCents&&record,
        'Full payment record is missing. Do not confirm this walk-in.');
      if(entry.method==='QR')check(entry.paymentVerifiedAt&&entry.paymentVerifiedBy,
        'QR payment confirmation audit is missing.');
      if(entry.method==='Cash')check(entry.cashReceivedAt&&entry.cashReceivedBy,
        'Cash receipt audit is missing.');
    }
    Object.assign(entry,{status:'approved',num:p.num,paid:entry.method!=='Free',arrived:entry.started,rev:(entry.rev||0)+1});
    return own(entry);
  }
  const used=list.filter(live).length+(c.manual||[]).length;
  const open=c.open&&(!c.deadline||now<c.deadline);

  if(a==='handoverExport'){
    check(admin&&c.handoverClosed&&s.handoverSnapshot,'No completed final handover snapshot is available.');
    return {closed:true,snapshot:s.handoverSnapshot,c};
  }
  if(a==='handover'){
    check(admin,'Organiser only');
    check(!c.handoverClosed,'Final laptop handover has already closed online registration.');
    // Verify the actual Main race record, not the separate registration-service config.
    const liveRoster=rosterRead_(p.event),race=liveRoster.race,plan=race.groupRotationV28||{};
    check(!race.planCFreeze484&&!race.planCPrimary47?.takeoverId,'Use emergency recovery for this event.');
    const recorded=tree=>Object.values(tree||{}).some(stages=>Object.values(stages||{}).some(x=>
      x!=null&&x!==''&&(typeof x!=='object'||Object.values(x).some(y=>y!=null))));
    check(!plan.enabled&&!race.marshalFinishedAt&&!plan.finishedAt&&!plan.scoringFormatLockedAt&&
      (!plan.phase||plan.phase==='SETUP')&&!Object.values(race.drawLocks||{}).some(Boolean)&&
      !recorded(race.results)&&!recorded(race.penalties),
      'Main group draw or race activity has started. Use the Plan C emergency takeover workflow instead.');
    const unresolved=list.filter(live).filter(r=>r.status!=='approved'&&r.status!=='held');
    check(!unresolved.length,'Resolve all pending, syncing and correction records before final handover ('+unresolved.length+' unresolved).');
    const holds=list.filter(live).filter(r=>r.status==='held');
    check(!holds.length,'Wait for or release '+holds.length+' unfinished online reservations before final handover.');
    if(s.paired485){
      check(s.paired485===grant485_(PropertiesService.getScriptProperties(),p.event),'Pairing changed. Re-enable laptop sync first.');
      check(!race.planCPrimary47?.active,'Verify the original Main release first.');
      const snapshot=registration485_(s,race,p.event,now,true);
      const release={event:p.event,at:now,tag:liveRoster.tag,id:Utilities.getUuid().replace(/-/g,''),snapshot};
      if(checkpoint)checkpoint(release);
      s.release485=release;
    }
    c.open=false;c.gate=false;c.handoverClosed=true;c.handoverAt=now;
    // Persist a read-only handover marker on the live Firebase race record.
    // If the response was lost after Firebase committed, retrying is safe.
    if(race.planCPrimary47?.active){
      check(race.planCPrimary47.eventId===p.event,'A different Plan C handover marker already exists.');
    }else{
      race.planCPrimary47={active:true,eventId:p.event,at:now,source:'BS-ARA Plan C 4.7'};
      if(s.release485)Object.assign(race.planCPrimary47,{source:'BS-ARA Plan C 4.8.5',releaseId485:s.release485.id});
      race.revision43=Number(race.revision43||0)+1;
      const locked=rosterRequest_(p.event,{method:'put',contentType:'application/json',
        headers:{'If-Match':liveRoster.tag},payload:JSON.stringify(race)});
      if(locked.getResponseCode()===412&&checkpoint&&s.release485)checkpoint(null);
      check(locked.getResponseCode()===200,'Main lock unconfirmed. Refresh and verify before retrying the release.');
    }
    if(s.paired485){
      const saved=readRace484_(p.event).race;
      finishRelease485_(s,saved,p.event);
      return {closed:true,at:now,approved:list.filter(r=>r.status==='approved').length,raceRevision:c.handoverRaceRevision};
    }
    s.handoverSnapshot=JSON.parse(JSON.stringify(race));
    c.handoverRaceRevision=Number(race.revision43||0);
    c.handoverSnapshotTag=String(liveRoster.tag||'');
    c.handoverSnapshotId=Utilities.getUuid().replace(/-/g,'');
    c.handoverExportedAt=now;
    s.version=(s.version||0)+1;
    return {closed:true,at:now,approved:list.filter(r=>r.status==='approved').length,raceRevision:c.handoverRaceRevision};
  }

  const approved=list.filter(r=>r.status==='approved');
  if(a==='view')return {c:{...c,manual:[]},open,used,version:s.version,roster:c.show?[...(c.manual||[]),...approved.map(({name,num})=>({name,num}))]:[]};
  if(a==='desk'){
    check(admin,'Check organiser key');
    return {c,rows:list.filter(live).map(r=>({...own(r),receipt:r.receipt}))};
  }
  s.entries=list.filter(live);

  if(a==='reconcile'){
    check(admin,'Organiser only');
    check(c.handoverClosed===true&&c.open===false,'Complete final laptop handover before importing reconciliation.');
    const pkg=p.package;
    check(pkg&&pkg.format==='BSARA-PLAN-C-RECONCILIATION'&&pkg.schema===1&&pkg.eventId===p.event,'Invalid or different-event reconciliation package.');
    check(typeof pkg.reconciliationId==='string'&&/^REC-[A-Za-z0-9_-]{16,80}$/.test(pkg.reconciliationId),'Invalid reconciliation ID.');
    check(typeof pkg.contentHash==='string'&&/^[a-f0-9]{64}$/i.test(pkg.contentHash),'Invalid reconciliation checksum.');
    const hashInput=Object.assign({},pkg);delete hashInput.contentHash;
    check(planC47Sha256_(hashInput)===pkg.contentHash,'Reconciliation file was changed after export. Export a fresh package from the laptop.');
    s.reconciliations=s.reconciliations||{};
    if(s.reconciliations[pkg.reconciliationId]){check(s.reconciliations[pkg.reconciliationId].contentHash===pkg.contentHash,'Reconciliation ID was reused with different content.');return {alreadyImported:true,summary:s.reconciliations[pkg.reconciliationId]};}
    const roster=pkg.roster||{},registrations=pkg.registrations||[],payments=pkg.payments||[],attendance=pkg.attendance||[];
    check(Array.isArray(registrations)&&Array.isArray(payments)&&Array.isArray(attendance)&&Array.isArray(pkg.localWalkins||[]),'Incomplete reconciliation data.');
    const info=pkg.registrationInfo||{},feeCents=fullFeeCents_(c);
    check(info.pay===c.pay&&Number(info.fee)===Number(c.fee)&&Number(info.size)===Number(c.size),
      'Laptop payment settings do not match the final Main registration settings.');
    check(fullFeeCents_({pay:info.pay,fee:info.fee})===feeCents,'Laptop entry fee does not match Main.');
    const byDriver=Object.fromEntries(registrations.map(r=>[r.driverId,r]));
    check(Object.keys(byDriver).length===registrations.length,'Duplicate registration driver IDs.');
    const paymentByDriver={},paymentIndex=new Map();
    const samePayment=(a,b)=>a.paymentId===b.paymentId&&a.amountCents===b.amountCents&&a.method===b.method&&
      a.status===b.status&&String(a.reference||'')===String(b.reference||'')&&
      Number(a.recordedAt||0)===Number(b.recordedAt||0)&&String(a.recordedBy||'')===String(b.recordedBy||'');
    const registerPayment=(driverId,pay)=>{
      check(pay&&typeof pay.paymentId==='string'&&pay.paymentId.length>0&&
        Number.isSafeInteger(pay.amountCents)&&pay.amountCents===feeCents&&
        ['Cash','QR'].includes(pay.method)&&['pending','received','verified','superseded'].includes(pay.status),
        'Payment must equal the full configured entry fee. Partial, excess or invalid payments are rejected.');
      check(byDriver[driverId],'Payment refers to an unknown participant.');
      const allowed=info.pay==='Both'?['Cash','QR']:[info.pay];
      check(allowed.includes(pay.method),'Payment method is not enabled for this event.');
      if(pay.method==='Cash')check(pay.status==='received'||pay.status==='superseded','Cash ledger entries must represent full cash received.');
      if(pay.method==='QR'){
        check(pay.status!=='received','A QR screenshot or receipt is not bank verification.');
        if(pay.status==='verified')check(Number(pay.recordedAt)>0&&
          typeof pay.recordedBy==='string'&&pay.recordedBy.trim(),
          'Confirmed QR payment requires a confirmation time and actor.');
      }
      if(pay.status==='received')check(Number(pay.recordedAt)>0&&typeof pay.recordedBy==='string'&&pay.recordedBy.trim(),
        'Cash payment requires a recorded time and audit actor.');
      const previous=paymentIndex.get(pay.paymentId);
      if(previous){
        check(previous.driverId===driverId&&samePayment(previous.record,pay),'Duplicate or conflicting payment ID.');
        return;
      }
      paymentIndex.set(pay.paymentId,{driverId,record:pay});
      (paymentByDriver[driverId]||(paymentByDriver[driverId]=[])).push(pay);
    };
    for(const r of registrations){
      check(r&&typeof r.driverId==='string'&&r.driverId,'Invalid registration participant.');
      for(const record of (Array.isArray(r.paymentHistory)?r.paymentHistory:[]))registerPayment(r.driverId,record);
    }
    for(const pay of payments)registerPayment(pay&&pay.driverId,pay);
    for(const r of registrations){
      if(!r.registrationId)continue;
      const method=String(r.method||''),status=String(r.paymentStatus||''),amount=Number(r.amountCents||0);
      const allowed=info.pay==='Both'?['Cash','QR']:[info.pay];
      const records=paymentByDriver[r.driverId]||[];
      const active=records.filter(x=>x.status!=='superseded');
      const confirmed=active.filter(x=>x.status==='received'||x.status==='verified');
      if(method==='Free'){
        check(info.allowFree===true&&status==='free'&&amount===0&&Number(r.entryFeeCents)===0&&records.length===0,
          'Free entry is not explicitly enabled or contains a fee or payment amount.');
      }else{
        check(Number(r.entryFeeCents)===feeCents,'Participant entry fee does not match the configured full fee.');
        check(allowed.includes(method),'Participant payment method is not enabled for this event.');
        if(method==='Cash'){
          check(status==='paid'||status==='due','Cash payment status is invalid.');
          check(status==='paid'?amount===feeCents:amount===0,'Cash payment must be exactly the full entry fee.');
        }else if(method==='QR'){
          check(status==='paid'||status==='pending','QR payment status is invalid.');
          check(status==='paid'?amount===feeCents:amount===0,'QR payment must be exactly the full entry fee.');
        }else check(false,'Unknown paid-entry method.');
        check(active.length<=1,'Multiple active payment records exist for one entry.');
        if(status==='paid'){
          const expected=method==='Cash'?'received':'verified';
          check(confirmed.length===1&&confirmed[0].method===method&&confirmed[0].status===expected&&
            confirmed[0].amountCents===feeCents,'Paid entry is missing one verified full-fee payment record.');
          if(method==='QR'){
            check(Number(r.paymentVerifiedAt||confirmed[0].recordedAt)>0&&
              String(r.paymentVerifiedBy||confirmed[0].recordedBy||'').trim(),
              'QR payment is missing its confirmation audit.');
          }else{
            check(Number(r.cashReceivedAt||confirmed[0].recordedAt)>0&&
              String(r.cashReceivedBy||confirmed[0].recordedBy||'').trim(),
              'Cash payment is missing its receipt audit.');
          }
        }else{
          check(confirmed.length===0,'Unpaid entry contains a confirmed payment.');
          check(method==='Cash'?status==='due':status==='pending','Unpaid payment status does not match its method.');
        }
      }
    }
    const localIds=new Set();
    for(const r of (pkg.localWalkins||[])){
      check(r&&String(r.registrationId||'').startsWith('LOCAL-')&&r.source==='Local'&&
        byDriver[r.driverId]&&byDriver[r.driverId].registrationId===r.registrationId&&
        !localIds.has(r.registrationId),'Invalid or duplicate local walk-in record.');
      localIds.add(r.registrationId);
      check(['paid','free'].includes(byDriver[r.driverId].paymentStatus),
        'A local walk-in must have full payment verified or be an authorised Free entry.');
    }
    const byRegistration=new Map(s.entries.map(r=>[r.id,r]));
    const added=[],updated=[];
    for(const r of (pkg.localWalkins||[])){
      check(r&&String(r.registrationId||'').startsWith('LOCAL-')&&r.source==='Local','Invalid local walk-in record.');
      if(byRegistration.has(r.registrationId))continue;
      const d=roster[r.driverId],reg=byDriver[r.driverId];
      check(d&&String(d.num||'')&&String(d.name||'')&&/^\d+$/.test(String(d.num)),'Local walk-in is missing valid roster details.');
      check(!s.entries.some(x=>String(x.num)===String(d.num)),'Race number conflict for local walk-in #'+d.num+'. Resolve manually.');
      const memberMap=d.members||{},members=Object.keys(memberMap).sort((a,b)=>Number(a.slice(1))-Number(b.slice(1))).map(k=>memberMap[k]).filter(Boolean);
      const memberAttendance=attendance.filter(a=>a.driverId===r.driverId).map(a=>({memberIndex:a.memberIndex,checkedInAt:a.checkedInAt}));
      const late=(pkg.lateEntries||{})[r.driverId],exhibition=(pkg.exhibition||{})[r.driverId];
      const entry={id:r.registrationId,token:Utilities.getUuid(),name:String(d.name),phone:String(r.phone||reg.phone||''),members,
        method:String(reg.method||r.method||'Cash'),status:'approved',rev:1,num:String(d.num),paid:reg.paymentStatus==='paid',
        paymentPending:reg.paymentStatus==='pending',paymentDue:reg.paymentStatus==='due',
        paymentAmountCents:Number(reg.amountCents||0),paymentHistory:(paymentByDriver[r.driverId]||[]).slice(),
        paymentReference:String(reg.paymentReference||''),paymentVerifiedAt:Number(reg.paymentVerifiedAt||0),
        paymentVerifiedBy:String(reg.paymentVerifiedBy||''),cashReceivedAt:Number(reg.cashReceivedAt||0),
        cashReceivedBy:String(reg.cashReceivedBy||''),
        arrived:memberAttendance.length>0,memberAttendance,walkIn:true,localPlanC:true,
        lateEntryMode:late?'catchup':exhibition?'exhibition':'standard',exhibition:!!exhibition};
      s.entries.push(entry);byRegistration.set(entry.id,entry);added.push(entry.id);
    }
    for(const r of registrations){
      const entry=r.registrationId?byRegistration.get(r.registrationId):null;
      if(!entry)continue;
      if(r.source==='LocalOverride'&&r.phone)entry.phone=String(r.phone);
      mergePaymentHistory_(entry,paymentByDriver[r.driverId]);
      entry.method=String(r.method||entry.method||'Unknown');
      entry.paymentAmountCents=Number(r.amountCents||0);
      entry.paymentReference=String(r.paymentReference||entry.paymentReference||'');
      entry.paymentVerifiedAt=Number(r.paymentVerifiedAt||entry.paymentVerifiedAt||0);
      entry.paymentVerifiedBy=String(r.paymentVerifiedBy||entry.paymentVerifiedBy||'');
      entry.cashReceivedAt=Number(r.cashReceivedAt||entry.cashReceivedAt||0);
      entry.cashReceivedBy=String(r.cashReceivedBy||entry.cashReceivedBy||'');
      entry.paymentPending=r.paymentStatus==='pending';
      entry.paymentDue=r.paymentStatus==='due';
      if(r.paymentStatus==='paid'){entry.paid=true;entry.paymentDue=false;entry.paymentPending=false;}
      else if(r.paymentStatus==='free'){entry.paid=false;entry.paymentDue=false;entry.paymentPending=false;}
      const marks=attendance.filter(a=>a.driverId===r.driverId);
      if(marks.length){entry.arrived=true;entry.memberAttendance=marks.map(a=>({memberIndex:a.memberIndex,checkedInAt:a.checkedInAt}));}
      const late=(pkg.lateEntries||{})[r.driverId],exhibition=(pkg.exhibition||{})[r.driverId];
      if(late){entry.lateEntryMode='catchup';entry.catchupRequiredStages=late.requiredStages||[];entry.catchupMissedStages=late.missedStages||[];entry.catchupOverallEligible=!!late.overallEligible;}
      if(exhibition){entry.lateEntryMode='exhibition';entry.exhibition=true;}
      updated.push(entry.id);
    }
    const paymentIds=new Set(),seenPayments=new Set();
    for(const pay of payments){
      if(!pay||pay.recordedBy==='Main Registration')continue;
      check(typeof pay.paymentId==='string'&&pay.paymentId.length>0&&!seenPayments.has(pay.paymentId),'Duplicate or invalid payment ID.');
      seenPayments.add(pay.paymentId);
      check(byDriver[pay.driverId]&&Number.isSafeInteger(pay.amountCents)&&pay.amountCents>0&&['Cash','QR'].includes(pay.method)&&['pending','received','verified','superseded'].includes(pay.status),'Invalid payment record.');
      if(pay.method==='Cash')check(pay.status==='received'||pay.status==='superseded','Cash ledger entries must represent received cash.');
      if(pay.method==='QR'&&pay.status==='received')check(false,'QR transfers must be independently verified.');
      if(pay.method==='QR'&&pay.status==='verified')check(Number(pay.recordedAt)>0&&typeof pay.recordedBy==='string'&&pay.recordedBy.trim(),
        'Confirmed QR payment requires a confirmation time and actor.');
      const r=byDriver[pay.driverId],entry=r.registrationId?byRegistration.get(r.registrationId):null;
      if(!entry)continue;
      entry.offlinePayments=entry.offlinePayments||[];
      if(entry.offlinePayments.some(x=>x.paymentId===pay.paymentId))continue;
      entry.offlinePayments.push({paymentId:pay.paymentId,amountCents:pay.amountCents,method:pay.method,status:pay.status,reference:pay.reference,recordedAt:pay.recordedAt,recordedBy:pay.recordedBy});
      mergePaymentHistory_(entry,[pay]);
      if(['received','verified'].includes(pay.status)){entry.paid=true;entry.method=pay.method;entry.paymentPending=false;entry.paymentDue=false;paymentIds.add(pay.paymentId);}
      else if(pay.status==='pending')entry.paymentPending=true;
    }
    const attendanceTickets=new Set();
    for(const mark of attendance){
      check(mark&&byDriver[mark.driverId]&&typeof mark.ticket==='string'&&!attendanceTickets.has(mark.ticket),'Invalid or duplicate attendance record.');
      attendanceTickets.add(mark.ticket);
      const row=byDriver[mark.driverId],memberMap=roster[mark.driverId]?.members||{},memberCount=Array.isArray(memberMap)?memberMap.length:Object.keys(memberMap).length,team=memberCount>0;
      check(team?Number.isInteger(mark.memberIndex)&&mark.memberIndex>=0&&mark.memberIndex<memberCount:mark.memberIndex===-1,'Attendance member does not match registration.');
    }
    const summary={added:added.length,updated:updated.length,payments:paymentIds.size,attendance:attendance.length,importedAt:now};
    s.reconciliations[pkg.reconciliationId]={...summary,contentHash:pkg.contentHash};
    s.planCReconciliationHistory=s.planCReconciliationHistory||{};
    s.planCReconciliationHistory[pkg.reconciliationId]={importedAt:now,sourceSnapshot:pkg.sourceSnapshot||'',summary,
      winners:(pkg.winners||[]).map(w=>({slot:w.slot,name:w.name,prize:w.prize,drawId:w.drawId||'',eligibleCount:w.eligibleCount||0,drawAt:w.drawAt||0})),
      luckyDrawSession:pkg.luckyDrawSession?{sessionId:pkg.luckyDrawSession.sessionId,eligibleCount:pkg.luckyDrawSession.eligibleCount,startedAt:pkg.luckyDrawSession.startedAt,endedAt:pkg.luckyDrawSession.endedAt}:null};
    s.version=(s.version||0)+1;
    return {alreadyImported:false,summary};
  }
  if(a==='toggle'){check(admin,'Organiser only');if(c.handoverClosed&&p.value===true)check(false,'Main registration and check-in are closed after final laptop handover.');c[p.field==='gate'?'gate':'open']=!!p.value;return true}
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
    check(r.status==='syncing'&&!r.accountantApproved,'Refresh dashboard');
    r.status='pending';return true;
  }
  if(a==='paid'){
    check(r.status==='approved'&&r.method==='Cash'&&!r.paid&&r.rev===p.rev,'Refresh payment status.');
    check(p.cashReceived===true,'Confirm the full cash entry fee was physically received.');
    check(c.pay==='Cash'||c.pay==='Both','Cash payment is not enabled for this event.');
    const amountCents=fullFeeCents_(c);
    r.paid=true;r.cashReceivedAt=now;r.cashReceivedBy='organiser';r.paymentAmountCents=amountCents;
    appendPaymentRecord_(r,{paymentId:'CASH-'+r.id+'-'+now,amountCents,method:'Cash',status:'received',
      recordedAt:now,recordedBy:'organiser',note:'Full cash payment confirmed.'});
    r.rev=(r.rev||0)+1;
    return true;
  }
  if(a==='revise'||a==='decline'||a==='lock'){
    check(r.status==='pending'&&r.rev===p.rev,'Entry changed. Refresh and review again.');
    if(a==='decline'){r.until=now;r.status='expired';return true}
    if(a==='revise'){r.status='revise';r.until=now+c.minutes*60000;return true}
    r.status='syncing';r.until=0;return own(r);
  }
  if(a==='finish'){
    check(r.status==='syncing'&&/^\d+$/.test(p.num),'Refresh the dashboard');
    if(r.method==='QR')check(r.paymentVerifiedAt&&r.paymentVerifiedBy,'QR payment confirmation audit is missing. Do not mark this entry paid.');
    Object.assign(r,{status:'approved',num:p.num,paid:r.method==='QR',until:0,rev:(r.rev||0)+1});return true;
  }
  check(false,'Unknown request');
}


// The notification queue is committed in the same private JSON write as the entry.
// No mail or Firebase calls here. Supersede earlier reviews of the same entry.
function enqueueReview_(state,id,kind){
  state.alerts=state.alerts||{};
  state.alertSequence=(state.alertSequence||0)+1;
  state.alerts[id]={kind,seq:state.alertSequence,at:Date.now()};
}
function signalDesk_(props,event){
  try{props.setProperty('deskVersion:'+event,Utilities.getUuid())}
  catch(_){console.warn('Dashboard refresh deferred')}
}
function reviewRecipient_(props){
  const address=(props.getProperty('ORGANISER_ALERT_EMAIL')||'').trim();
  return /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(address)&&address.toLowerCase()!=='bsreg@gmail.com'?address:'';
}
function accountantRecipient_(props){
  const address=(props.getProperty('ACCOUNTANT_ALERT_EMAIL')||'').trim();
  return /^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(address)&&address.toLowerCase()!=='bsreg@gmail.com'?address:'';
}
function checkReviewEmail(){
  const props=PropertiesService.getScriptProperties();
  check(reviewRecipient_(props),'Configure ORGANISER_ALERT_EMAIL.');
  console.log('Organiser alert recipient configured. Accountant alert recipient '+(accountantRecipient_(props)?'configured':'not configured')+
    '. Remaining daily mail quota '+MailApp.getRemainingDailyQuota());
}
function installRegistrationNotificationTrigger(){
  const existing=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='registrationNotifications');
  if(!existing.length)ScriptApp.newTrigger('registrationNotifications').timeBased().everyMinutes(1).create();
  console.log('Registration notification trigger '+(existing.length?'already installed':'installed')+'.');
}
function moneyAlert_(sen){return 'RM '+(sen/100).toFixed(2)}
function digest_(rows,fee){
  const unit=Math.round(Number(fee||0)*100);
  let qr=0,cash=0,due=0,confirmed=0,pending=0,sync=0;
  for(const r of rows){
    if(r.status==='pending')pending++;
    if(['syncing','walkSync'].includes(r.status))sync++;
    if(r.status!=='approved')continue;
    confirmed++;
    if(r.method==='QR'&&r.paid)qr+=unit;
    if(r.method==='Cash'){if(r.paid)cash+=unit;else due+=unit}
  }
  return ['Current registrations · '+rows.length,'Confirmed · '+confirmed,'Pending review · '+pending,
    'Awaiting roster sync · '+sync,'','QR received · '+moneyAlert_(qr),'Cash collected · '+moneyAlert_(cash),
    'Cash due · '+moneyAlert_(due),'Total received · '+moneyAlert_(qr+cash)].join('\n');
}
// Install one minute timer in the Apps Script Triggers panel. Owner-only background job.
function registrationNotifications(){
  const mutex=LockService.getUserLock();
  if(!mutex.tryLock(1))return;
  try{
    const props=PropertiesService.getScriptProperties(),to=reviewRecipient_(props),accountantTo=accountantRecipient_(props);
    if(!to&&!accountantTo)return;
    const all=props.getProperties(),now=Date.now(),stamp=Utilities.formatDate(new Date(now),'Asia/Kuching','yyyy-MM-dd HH:mm');
    const day=stamp.slice(0,10),night=stamp.slice(11)>='21:00';
    const enabled=reviewEvents_(props);
    const ids=new Set([...enabled,...(all.NOTIFY_EVENTS||'').split(','),...Object.keys(all).filter(k=>k.startsWith('deskVersion:')).map(k=>k.slice(12))]);
    for(const event of ids){
      if(!/^[A-Za-z0-9-]{1,80}$/.test(event)||!all['event:'+event])continue;
      try{
        const key='sentAlerts:'+event,version=all['deskVersion:'+event]||'';
        const memo=JSON.parse(all[key]||'{}');
        const daily=night&&memo.day!==day&&(enabled.includes(event)||(all.NOTIFY_EVENTS||'').split(',').includes(event));
        if(!daily&&memo.version===version&&now-memo.checked<900000)continue;
        const state=JSON.parse(DriveApp.getFileById(all['event:'+event]).getBlob().getDataAsString());
        const list=reviewEntry_(state,{op:'list'},now);
        const link='https://jaanmajal.github.io/BS-ARA/registration.html?event='+event;
        const send=(subject,body,includeAccountant=false)=>{
          const recipients=[to,includeAccountant&&enabled.includes(event)?accountantTo:''].filter(Boolean);
          const unique=[...new Set(recipients)];
          if(!unique.length)return;
          if(MailApp.getRemainingDailyQuota()<unique.length)throw Error('Mail quota');
          MailApp.sendEmail({to:unique.join(','),name:'BS-ARA Registration',subject:'[BS-ARA] '+event+' | '+subject,
            body:'BS-ARA REGISTRATION\n'+list.name+'\n'+stamp+' MYT\n\n'+body+'\n\n'+
              (enabled.includes(event)?'Open registration\n'+link:'Registration portal access is closed.')});
        };
        if(daily&&to){
          send('Daily summary · '+day,digest_(list.rows,list.fee));
          memo.day=day;props.setProperty(key,JSON.stringify(memo));
        }
        const lines=[];let waiting=false;
        for(const r of list.rows){
          const item=(state.alerts||{})[r.id];
          if(!item||item.seq<=(memo.seq||0))continue;
          if(r.status==='syncing'&&r.reviewed&&item.kind==='Roster sync'){
            if(now-item.at<90000){waiting=true;continue}
            lines.push(r.id+' · Roster sync incomplete. Check Sync before retrying.');
          }else if(r.status==='pending'&&item.kind!=='Roster sync'){
            lines.push(r.id+' · '+item.kind+' · '+r.method+' · '+moneyAlert_(Math.round(Number(list.fee||0)*100))+(r.hasReceipt?' · Receipt uploaded':''));
          }
        }
        if(waiting)continue;
        if(lines.length)send('Registration needs attention ('+lines.length+')',lines.join('\n')+'\n\nVerify QR payments against the bank record before approval.',true);
        props.setProperty(key,JSON.stringify({seq:state.alertSequence||0,version,checked:now,day:memo.day}));
      }catch(_){console.warn('Notification retry scheduled for '+event)}
    }
  }finally{mutex.releaseLock()}
}

// Registration-only API. No browser-provided role, Drive ID or organiser key.
function reviewIdentity_(token,props,organiser=false){
  const denied=organiser?'Organiser authentication required.':'Accountant access denied. Sign in again.';
  const uid=organiser?organiser484_(props):props.getProperty('ACCOUNTANT_UID');
  check(uid && typeof token==='string' && token.length<8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token),denied);
  const project=props.getProperty('FIREBASE_PROJECT_ID')||'bs-ara-v28';
  const response=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(props.getProperty('FIREBASE_API_KEY')||'AIzaSyBb9ied2R61qBxqA1tvkf7AMDREsGcCeXQ'),{
    method:'post',contentType:'application/json',payload:JSON.stringify({idToken:token}),
    followRedirects:false,muteHttpExceptions:true
  });
  check(response.getResponseCode()===200,denied);
  const user=JSON.parse(response.getContentText()).users[0];
  // Check project and sign-in context only after Firebase validates the exact token.
  const claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(token.split('.')[1])).getDataAsString());
  check(user && !user.disabled && user.localId===uid && (organiser?uid!==props.getProperty('ACCOUNTANT_UID')&&user.email!=='bsreg@gmail.com':user.email==='bsreg@gmail.com') &&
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
  if(!['list','receipt'].includes(p.op))check(!s.config.handoverClosed,'Main is read-only after final laptop handover. Use the laptop Event Day Centre.');
  if(p.op==='list')return {autoNumber:true,name:s.config.name,fee:s.config.fee,rows:rows.map(r=>({
    id:r.id,rev:r.rev,name:r.name,members:r.members,phone:r.phone,num:r.num,status:r.status,
    method:r.method,paid:!!r.paid,hasReceipt:!!r.receipt,reviewed:!!r.accountantApproved,paymentReference:String(r.paymentReference||''),paymentVerifiedAt:Number(r.paymentVerifiedAt||0),paymentVerifiedBy:String(r.paymentVerifiedBy||''),cashReceivedAt:Number(r.cashReceivedAt||0),cashReceivedBy:String(r.cashReceivedBy||''),paymentAmountCents:Number(r.paymentAmountCents||0),paymentHistory:Array.isArray(r.paymentHistory)?r.paymentHistory:[],paymentAmountCents:Number(r.paymentAmountCents||0),paymentHistory:Array.isArray(r.paymentHistory)?r.paymentHistory:[]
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
    check(p.cashReceived===true,'Confirm that the full cash entry fee was physically received.');
    check((s.config.pay==='Cash'||s.config.pay==='Both')&&r.method==='Cash'&&r.status==='approved'&&!r.paid,
      'Refresh payment status or check that cash is enabled.');
    const amountCents=fullFeeCents_(s.config);
    r.paid=true;r.cashReceivedAt=now;r.cashReceivedBy=uid;r.paymentAmountCents=amountCents;
    appendPaymentRecord_(r,{paymentId:'CASH-'+r.id+'-'+now,amountCents,method:'Cash',status:'received',
      recordedAt:now,recordedBy:uid,note:'Full cash payment confirmed.'});
    r.rev=(r.rev||0)+1;
  }else{
    check(r.status==='pending','Already reviewed. Refresh the list.');
    if(p.op==='reject'){
      r.status='expired';r.until=now;
    }else{
      check(p.op==='approve' && (r.method!=='QR'||(s.config.pay==='QR'||s.config.pay==='Both')&&r.receipt&&p.verified===true),
        'For QR, open the uploaded receipt, verify that the full payment reached the bank, then confirm payment.');
      if(r.method==='QR'){
        const amountCents=fullFeeCents_(s.config);
        r.paymentReference='';
        r.paymentVerifiedAt=now;r.paymentVerifiedBy=uid;r.paymentAmountCents=amountCents;
        appendPaymentRecord_(r,{paymentId:'QR-'+r.id+'-'+now,amountCents,method:'QR',status:'verified',
          recordedAt:now,recordedBy:uid,note:'Uploaded receipt reviewed and full bank payment confirmed by organiser.'});
      }
      // Reuse the existing durable lock. Persist before the conditional roster write.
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

// Phase 1. The owner token never crosses the web app boundary.
function rosterRequest_(event,options){
  check(typeof event==='string'&&/^[A-Za-z0-9-]{1,80}$/.test(event),'Invalid event');
  const url=database484_()+'/events/'+event+'.json';
  options.headers.Authorization='Bearer '+ScriptApp.getOAuthToken();
  options.followRedirects=false;
  options.muteHttpExceptions=true;
  return UrlFetchApp.fetch(url,options);
}
function rosterRead_(event){
  const res=rosterRequest_(event,{headers:{'X-Firebase-ETag':'true'}});
  const headers=res.getHeaders();
  const tag=headers[Object.keys(headers).find(k=>k.toLowerCase()==='etag')];
  check(res.getResponseCode()===200&&tag,'Roster connection unavailable. Retry sync.');
  const race=JSON.parse(res.getContentText());
  check(race&&!Array.isArray(race.drivers)&&['Online','Hybrid'].includes(race.entryChannel),'Check the online event and entry channel.');
  return {race,tag};
}
// Editor-only, read-only connection check. Never print event contents or tokens.
function checkRosterConnection(){
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  const event=reviewEvents_(PropertiesService.getScriptProperties())[0];
  check(event,'Enable an event first.');
  rosterRead_(event);
  console.log('Roster connection verified.');
}
function numberEntry_(event,r,c){
  check(/^R\d+$/.test(r.id)&&r.status==='syncing'&&r.accountantApproved===true,'Review required.');
  const id='online-'+r.id,name=r.name.toUpperCase();
  for(let attempt=0;attempt<3;attempt++){
    const {race:v,tag}=rosterRead_(event);
    check(!v.planCPrimary47?.active&&!v.planCFreeze484,'Plan C handover. Roster locked.');
    check(!v.eventDate||!c.date||v.eventDate===c.date,'Check event date before syncing.');
    const drivers=v.drivers=v.drivers||{};
    const prior=drivers[id];
    if(prior){
      check(prior.name===name&&/^\d+$/.test(prior.num)&&!Object.keys(drivers).some(k=>k!==id&&String(drivers[k].num)===String(prior.num)),'Check the existing roster entry.');
      return String(prior.num);
    }
    const plan=v.groupRotationV28||{};
    const recorded=tree=>Object.values(tree||{}).some(stages=>Object.values(stages||{}).some(x=>
      x!=null&&x!==''&&(typeof x!=='object'||Object.values(x).some(y=>y!=null))));
    check(!v.marshalFinishedAt&&!plan.finishedAt&&!plan.enabled&&!plan.scoringFormatLockedAt&&
      (!plan.phase||plan.phase==='SETUP')&&!Object.values(v.drawLocks||{}).some(Boolean)&&
      !recorded(v.results)&&!recorded(v.penalties),'Roster locked. Use the existing late-entry procedure.');
    const size=v.registration&&v.registration.mode==='team'?Number(v.registration.size):1;
    check(size===Number(c.size)&&(!c.max||Object.keys(drivers).length<c.max)&&Object.keys(drivers).length<1000,'Check roster capacity and format.');
    const highest=Object.values(drivers).reduce((n,d)=>d&&/^\d+$/.test(d.num)?Math.max(n,Number(d.num)):n,100);
    check(Number.isSafeInteger(highest+1),'Check race numbers.');
    const num=String(highest+1);
    drivers[id]={num,name};
    if(size>1){
      check(Array.isArray(r.members)&&r.members.length===size,'Check team members.');
      const members=v.registration.members=v.registration.members||{};
      members[id]=Object.fromEntries(r.members.map((m,i)=>['m'+(i+1),m.toUpperCase()]));
    }
    const reply=rosterRequest_(event,{method:'put',contentType:'application/json',headers:{'If-Match':tag},payload:JSON.stringify(v)});
    const code=reply.getResponseCode();
    if(code===200)return num;
    check(code===412,'Roster write unavailable. Retry sync.');
  }
  check(false,'Roster changed. Retry sync.');
}
function completeReview_(state,file,p,uid,lock){
  check(!state.config.handoverClosed&&!state.emergencyIntent484,'Plan C handover. Review locked.');
  const r=state.entries.find(x=>x.id===p.id);
  check(r&&r.rev===p.rev&&r.status==='syncing'&&r.accountantApproved===true,'Refresh this registration.');
  lock.releaseLock();
  const num=numberEntry_(p.event,r,state.config);
  check(lock.tryLock(12000),'Roster saved. Retry sync to confirm.');
  const fresh=JSON.parse(file.getBlob().getDataAsString());
  check(!fresh.config.handoverClosed&&!fresh.emergencyIntent484,'Plan C handover. Review locked.');
  const row=fresh.entries.find(x=>x.id===p.id);
  check(row&&row.rev===r.rev&&row.accountantApproved&&row.name===r.name,'Refresh the registration.');
  if(row.status!=='approved'){
    route(fresh,{action:'finish',id:r.id,num},true,Date.now());
    file.setContent(JSON.stringify(fresh));
    signalDesk_(PropertiesService.getScriptProperties(),p.event);
  }
  check(String(row.num)===num,'Check race number.');
  check(reviewEvents_(PropertiesService.getScriptProperties()).includes(p.event),'Event access denied');
  return {saved:true,num,list:reviewEntry_(fresh,{op:'list'},Date.now(),uid)};
}
// Media IDs live outside config, so neither the public page nor the desk receives Drive IDs.
function splitMedia_(s,folder,changes){
  const refs=s.mediaFiles=s.mediaFiles||{};
  for(const key of ['banner','qrPhoto']){
    if(changes&&key in changes)delete refs[key];
    const data=s.config[key];
    if(typeof data!=='string'||!data.startsWith('data:image/'))continue;
    refs[key]=folder().createFile(key+'-'+Date.now()+'.txt',data,MimeType.PLAIN_TEXT).getId();
    delete s.config[key];
  }
}
function readMedia_(s,p){
  const refs=s.mediaFiles||{};
  const full=p.action==='desk'&&p.part!=='list'||p.action==='view'&&!['summary31','poster','payment31','eventPdf'].includes(p.part);
  for(const key of ['banner','qrPhoto']){
    if(refs[key]&&(full||p.action==='view'&&p.part===(key==='banner'?'poster':'payment31')))
      s.config[key]=DriveApp.getFileById(refs[key]).getBlob().getDataAsString();
  }
}

// Plan B -> C. All calls run inside doPost's script lock after organiser authentication.
function organiser484_(props){
  return props.getProperty('ORGANISER_UID')||'cs3Papt9wmcoTCD92Vggf0xcvX02';
}
function database484_(){
  const url=PropertiesService.getScriptProperties().getProperty('FIREBASE_DATABASE_URL')||
    'https://bs-ara-v28-default-rtdb.asia-southeast1.firebasedatabase.app';
  check(/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.(?:firebasedatabase\.app|firebaseio\.com)$/.test(url),'Invalid Firebase configuration.');
  return url;
}
function read484_(paths){
  const requests=paths.map(path=>({url:database484_()+'/'+path+'.json',
    headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true}));
  return UrlFetchApp.fetchAll(requests).map(r=>{
    check(r.getResponseCode()===200,'Could not verify online handover state. Retry the same READY file.');
    return JSON.parse(r.getContentText());
  });
}
function policy484_(uid){
  const [policy]=read484_(['.settings/rules']);
  const rules=policy.rules;
  const prefix="!root.child('events').child($eventId).child('planCFreeze484').exists() && (";
  const active="root.child('events').child($eventId).child('planCPrimary47').child('active').val() != true";
  const msg='Handover rules missing or changed. Check staging policy before continuing.';
  check(rules?.events?.$eventId?.planCFreeze484?.['.validate']===false,msg);
  for(const key of ['events','controlSessions','raceModes']){
    const w=rules[key]?.$eventId?.['.write'];
    check(typeof w==='string'&&w.includes("auth.uid == '"+uid+"'"),msg);
  }
  // Plan A may write one narrowly scoped first-start leaf for a verified active
  // Marshal run. Do not treat this as a general Marshal grant: every condition
  // below is required, and all other non-organiser writes remain rejected.
  const firstStartPath=['events','$eventId','groupRotationV28','groups','$groupId','firstStartByStage','$stage'];
  const firstStart=rules?.events?.$eventId?.groupRotationV28?.groups?.$groupId?.firstStartByStage?.$stage;
  const firstStartWrite=firstStart?.['.write'];
  const firstStartValidate=firstStart?.['.validate'];
  const firstStartConditions=[
    "!root.child('events').child($eventId).child('planCFreeze484').exists()",
    "auth != null",
    "auth.token.firebase.sign_in_provider == 'anonymous'",
    "root.child('marshalAccessControl').child($eventId).child('enabled').val() == true",
    "root.child('marshalSessions').child($eventId).child(auth.uid).child('enabled').val() == true",
    "root.child('marshalSessions').child($eventId).child(auth.uid).child('token').val() == root.child('marshalAccessControl').child($eventId).child('token').val()",
    "root.child('events').child($eventId).child('groupRotationV28').child('enabled').val() == true",
    "root.child('events').child($eventId).child('groupRotationV28').child('phase').val() == 'RACING'",
    "root.child('events').child($eventId).child('groupRotationV28').child('stageOwners').child($stage).val() == $groupId",
    "root.child('events').child($eventId).child('groupRotationV28').child('groups').child($groupId).child('currentStage').val() == $stage",
    "root.child('events').child($eventId).child('groupRotationV28').child('stages').child($stage).child('included').val() == true",
    "root.child('events').child($eventId).child('groupRotationV28').child('stages').child($stage).child('open').val() == true",
    "root.child('stageLocks').child($eventId).child($stage).child('status').val() == 'running'",
    "root.child('stageLocks').child($eventId).child($stage).child('authUid').val() == auth.uid",
    "root.child('stageLocks').child($eventId).child($stage).child('marshalSessionId').val() == root.child('marshalSessions').child($eventId).child(auth.uid).child('marshalSessionId').val()",
    "root.child('stageLocks').child($eventId).child($stage).child('driverId').val() == newData.child('driverId').val()",
    "root.child('stageLocks').child($eventId).child($stage).child('runId').val() == newData.child('runId').val()",
    "!data.exists()",
    "newData.child('source').val() == 'MARSHAL_STAGE_LOCK'",
    "newData.child('authUid').val() == auth.uid",
    "newData.child('marshalSessionId').val() == root.child('marshalSessions').child($eventId).child(auth.uid).child('marshalSessionId').val()"
  ];
  const validFirstStart=typeof firstStartWrite==='string'&&firstStartConditions.every(x=>firstStartWrite.includes(x))&&
    typeof firstStartValidate==='string'&&firstStartValidate.includes("newData.hasChildren(['source','driverId','runId','authUid','marshalSessionId','at','queuePosition'])")&&
    firstStartValidate.includes("newData.child('queuePosition').val() <= 999");
  check(validFirstStart,msg);
  // Refuse additional unguarded grants, including permissions inherited from a parent.
  function inspect(node,path=[]){
    for(const [key,value] of Object.entries(node)){
      if(key==='.write'&&value!==false){
        const scopedFirstStart=path.length===firstStartPath.length&&path.every((part,index)=>part===firstStartPath[index]);
        check(scopedFirstStart?validFirstStart:(typeof value==='string'&&value.startsWith(prefix)&&value.includes(active)),msg);
      }
      if(value&&typeof value==='object')inspect(value,[...path,key]);
    }
  }
  inspect(rules);
}
function readRace484_(event){
  const res=rosterRequest_(event,{headers:{'X-Firebase-ETag':'true'}});
  const headers=res.getHeaders(),tag=headers[Object.keys(headers).find(k=>k.toLowerCase()==='etag')];
  check(res.getResponseCode()===200&&tag,'Cannot verify event. Retry the same READY file.');
  const race=JSON.parse(res.getContentText());
  check(race&&race.drivers,'Missing race record.');
  return {race,tag};
}
function putRace484_(event,current){
  const res=rosterRequest_(event,{method:'put',contentType:'application/json',headers:{'If-Match':current.tag},payload:JSON.stringify(current.race)});
  check(res.getResponseCode()===200,'Race changed or connection lost. Check state with the same READY file.');
  return readRace484_(event);
}
function source484_(x){
  const copy={};
  for(const k of ['eventName','eventDate','venue','revision43','scoringFormat','cutoffs','gateTotals','penaltyRules','penaltyTimeUnit','dnfUnclearedGateMinutes','sorrCaBonusPoints','dnfRosterCount','results','penalties','drawOrders','drawLocks','drawFairness','groupRotationV28','raceResetId','lateEntries','firstDriverHistory','firstDriverCounts'])if(x[k]!=null)copy[k]=x[k];
  copy.drivers=Object.fromEntries(Object.entries(x.drivers).map(([id,d])=>[id,{num:d.num,name:d.name}]));
  if(x.registration?.mode==='team'){
    const {size,members}=x.registration;
    copy.registration={mode:'team',size,members:Object.fromEntries(Object.keys(copy.drivers).map(id=>[id,
      Object.fromEntries(Object.entries(members?.[id]||{}).filter(([key,value])=>/^m[1-9]\d?$/.test(key)&&typeof value==='string'))
    ]))};
  }
  return JSON.parse(JSON.stringify(copy));
}
function mac484_(secret,kind,body){
  return Utilities.computeHmacSha256Signature(kind+'\n'+canonicalPlanC47_(body),secret,Utilities.Charset.UTF_8)
    .map(b=>(b&255).toString(16).padStart(2,'0')).join('');
}
function verifyReady484_(p,key){
  const r=p.ready?.body;
  const hex=(value,n)=>typeof value==='string'&&value.length===n&&/^[a-f0-9]+$/.test(value);
  check(hex(key,64),'Pair this laptop first.');
  check(r&&r.format==='BSARA-PLAN-C-TAKEOVER-READY'&&r.schema===1&&r.eventId===p.event&&r.mode==='B'&&
    hex(r.takeoverId,32)&&hex(r.sourceSnapshotHash,64)&&hex(r.payloadHash,64)&&
    [r.mainResultCount,r.importedRunCount,r.phoneBackupCount,r.sourceRevision43,r.modeVersion].every(v=>Number.isSafeInteger(v)&&v>=0)&&
    r.importedRunCount>=r.mainResultCount&&r.conflictCount===0&&r.allMarshalsStopped===true&&
    r.mainBusy===false&&Array.isArray(r.pendingPaths)&&!r.pendingPaths.length&&Array.isArray(r.activeStages)&&!r.activeStages.length&&
    Array.isArray(r.reservations)&&hex(p.ready.mac,64),'Invalid or incomplete laptop READY file.');
  const expected=mac484_(key,'READY',r);
  let difference=0;
  for(let i=0;i<64;i++)difference|=expected.charCodeAt(i)^p.ready.mac.charCodeAt(i);
  check(!difference,'READY file changed or wrong laptop pairing.');
  return r;
}
function verifyRace484_(race,r){
  check(!race.marshalFinishedAt&&!race.groupRotationV28?.finishedAt&&
    String(race.raceResetId||'')===r.raceResetId&&Number(race.revision43||0)===r.sourceRevision43&&
    planC47Sha256_(source484_(race))===r.sourceSnapshotHash,'Snapshot is stale. Export a fresh Main backup and review all phones again.');
  const n=Object.values(race.results||{}).reduce((a,x)=>a+Object.values(x||{}).filter(Boolean).length,0);
  check(n===r.mainResultCount,'Main result count changed.');
}
function verifyDesk484_(r,sessionHash){
  const [mode,ctl,locks,sessions,inbox,sync,ops,registry,desk,rotation]=read484_(
    ['raceModes','controlSessions','stageLocks','marshalSessions','marshalRecoveryInbox','marshalSyncStatus',
     'raceOperations','marshalStageReservations','raceDesk','rotationRequests'].map(k=>k+'/'+r.eventId));
  const values=x=>Object.values(x||{});
  check(mode?.mode==='B'&&mode.version===r.modeVersion,'Verify Plan B and export a fresh backup.');
  check(ctl?.activeSessionId&&planC47Sha256_(ctl.activeSessionId)===sessionHash&&!ctl.runActive&&!ctl.takeoverRequest,
        'Active Main session changed or busy.');
  check(!values(locks).length&&!values(sessions).some(x=>x?.activeLock),'Stop all timers and resolve stage locks first.');
  check(!values(rotation).some(x=>x&&!['completed','approved','rejected','cancelled','resolved'].includes(x.status))&&
    !values(inbox).some(box=>values(box).some(x=>['pending','open','conflict'].includes(x?.status)))&&
    ![...values(ops?.review),...values(desk?.review)].some(x=>['pending','open','conflict'].includes(x?.status)),
    'Resolve rotation requests and recovery conflicts in Main first.');
  const covered=id=>r.reservations.find(x=>x.id===id);
  for(const reg of [registry,desk?.registry])for(const [stage,v] of Object.entries(reg||{})){
    if(!/^SS\d+$/.test(stage))continue;
    const item=covered(v.reservationId);
    check(item&&item.stage===stage&&String(v.epoch||'')===r.raceResetId,'Missing matching phone reservation for '+stage+'.');
  }
  for(const report of values(sync)){
    check(!report.conflicts&&!values(report.review).length,'Resolve reported phone conflicts.');
    if(report.pending)check(Number.isSafeInteger(report.pending)&&report.pending>0&&
      covered(report.reservationId)?.pending>=report.pending,'Missing reported pending runs. Collect the latest phone files.');
  }
}
function emergency484_(p,props,uid,file){
  const secret=props.getProperty('PLAN_C_PAIRING_484'),r=verifyReady484_(p,secret);
  const id=r.eventId,digest=planC47Sha256_(r),retry=p.action==='emergencyRetry';
  const state=file?JSON.parse(file.getBlob().getDataAsString()):null;
  const save=()=>{if(file)file.setContent(JSON.stringify(state))};
  const matching=m=>m?.eventId===id&&m.takeoverId===r.takeoverId&&m.readyHash===digest;
  const failed='Different or incomplete handover. Keep the original READY file and verify the event.';
  policy484_(uid);
  let current=readRace484_(id);
  check(file||!['Online','Hybrid'].includes(current.race.entryChannel),'Registration records unavailable.');
  check(!state?.release485,'Complete the pending pre-race release first.');
  if(state)check(!state.emergencyIntent484||state.emergencyIntent484===digest,failed);
  if(!current.race.planCPrimary47?.active){
    let freeze=current.race.planCFreeze484;
    if(!freeze){
      // A retry can recover a lost response, never initiate a new transfer without the Main session.
      if(state?.emergencyIntent484){delete state.emergencyIntent484;save()}
      check(!retry,'No transfer in progress. Reconnect Main and confirm this READY file there.');
      check(!state?.config?.handoverClosed&&typeof p.session==='string'&&p.session&&p.confirmed===true,'Confirm in the active Main session.');
      check(!(state?.entries||[]).some(x=>(!x.until||x.until>Date.now())&&x.status!=='approved'),'Resolve pending entries and holds before takeover.');
      freeze={eventId:id,takeoverId:r.takeoverId,readyHash:digest,sessionHash:planC47Sha256_(p.session)};
      verifyRace484_(current.race,r);
      verifyDesk484_(r,freeze.sessionHash);
      if(state){state.emergencyIntent484=digest;save()}
      current.race.planCFreeze484=freeze;
      current=putRace484_(id,current);
    }
    check(matching(current.race.planCFreeze484)&&!current.race.planCPrimary47?.active,failed);
    // Recheck sibling paths only after the event barrier has frozen every client grant.
    try{
      verifyRace484_(current.race,r);
      verifyDesk484_(r,freeze.sessionHash);
    }catch(err){
      // Only roll back our own uncommitted barrier, using the same ETag. Never clear a primary lock.
      delete current.race.planCFreeze484;
      const released=putRace484_(id,current);
      check(!released.race.planCPrimary47?.active&&!released.race.planCFreeze484,failed);
      if(state){delete state.emergencyIntent484;save()}
      throw err;
    }
    delete current.race.planCFreeze484;
    current.race.planCPrimary47={active:true,eventId:id,source:'Plan B emergency 4.8.4',takeoverId:r.takeoverId,
      readyHash:digest,payloadHash:r.payloadHash,sourceSnapshotHash:r.sourceSnapshotHash,at:Date.now()};
    current=putRace484_(id,current);
  }
  const m=current.race.planCPrimary47;
  check(matching(m)&&m.active===true&&!current.race.planCFreeze484&&m.payloadHash===r.payloadHash&&
    m.sourceSnapshotHash===r.sourceSnapshotHash&&Number.isSafeInteger(m.at),failed);
  verifyRace484_(current.race,r);
  if(state&&!state.emergencyCommitted484){
    check(state.emergencyIntent484===digest,failed);
    Object.assign(state.config,{open:false,gate:false,handoverClosed:true,handoverAt:m.at});
    state.emergencyCommitted484={digest,uid,at:m.at};
    delete state.emergencyIntent484;save();signalDesk_(props,id);
  }
  if(state)check(state.emergencyCommitted484.digest===digest,failed);
  const body={format:'BSARA-PLAN-C-TAKEOVER-COMMITTED',schema:1,eventId:id,takeoverId:r.takeoverId,
    readyHash:digest,payloadHash:r.payloadHash,committedAt:m.at};
  return {body,mac:mac484_(secret,'COMMITTED',body)};
}

// 4.8.5. The paired laptop has read-only access to explicitly enabled events.
// Main's organiser alone grants access or closes registration.
// Retry can reconcile an existing release only. A laptop read can never create a Firebase lock.
function finishRelease485_(s,race,event){
  const r=s.release485,m=race.planCPrimary47;
  check(r?.event===event&&m?.active===true&&m.eventId===event&&m.releaseId485===r.id&&m.at===r.at&&
        !m.takeoverId&&!race.planCFreeze484,'Release identity mismatch. Verify Main before continuing.');
  Object.assign(s.config,{open:false,gate:false,handoverClosed:true,handoverAt:r.at,
    handoverRaceRevision:Number(race.revision43||0),handoverSnapshotTag:r.tag,
    handoverSnapshotId:r.id,handoverExportedAt:r.at});
  s.handoverSnapshot=race;s.finalRegistration485=r.snapshot;s.version=(s.version||0)+1;
  delete s.release485;
}
function recoverRelease485_(s,file,event){
  const race=readRace484_(event).race;
  if(!race.planCPrimary47?.active)return false;
  finishRelease485_(s,race,event);
  file.setContent(JSON.stringify(s));
  return true;
}
function owner485_(p,props){
  const uid=reviewIdentity_(p.idToken,props,true);
  const [session,locks]=read484_(['controlSessions/'+p.event,'stageLocks/'+p.event]);
  check(session?.activeSessionId&&session.activeSessionId===p.session&&!session.runActive&&
    !session.takeoverRequest&&!Object.keys(locks||{}).length,'Connect the idle active Main organiser first.');
  return uid;
}
function pairing485_(props){
  const key=props.getProperty('PLAN_C_PAIRING_484');
  check(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key),'Configure the existing Plan C laptop pairing first.');
  return key;
}
function grant485_(props,event){
  return mac484_(pairing485_(props),'REGISTRATION-GRANT-485',{event});
}
function verifyPull485_(p,props){
  const q=p.request,denied='Cannot verify paired laptop. Check the pairing key, connection and laptop clock.';
  check(q&&q.event===p.event&&q.schema===1&&typeof q.nonce==='string'&&/^[a-f0-9]{32}$/.test(q.nonce)&&
    Number.isSafeInteger(q.at)&&Math.abs(Date.now()-q.at)<=300000&&
    typeof p.mac==='string'&&/^[a-f0-9]{64}$/.test(p.mac),denied);
  const expected=mac484_(pairing485_(props),'REGISTRATION-REQUEST-485',q);
  let diff=0;
  for(let i=0;i<64;i++)diff|=expected.charCodeAt(i)^p.mac.charCodeAt(i);
  check(!diff,denied);
  const cache=CacheService.getScriptCache(),tag='pull485:'+q.nonce;
  check(!cache.get(tag),'Request already used. Press Sync again.');
  cache.put(tag,'1',610);
}
function pullRegistration485_(p,props,s){
  const event=p.event,c=s.config;
  check(s.paired485===grant485_(props,event),'Enable laptop sync for this event in Main Registration Centre.');
  check(!s.release485,'Main has not confirmed the release. Recheck the organiser desk and retry.');
  check(!s.emergencyCommitted484&&!s.emergencyIntent484,'Emergency takeover active. Registration sync is closed.');
  const {race}=rosterRead_(event),marker=race.planCPrimary47;
  check(!race.planCFreeze484&&!marker?.takeoverId,'Emergency takeover in progress. Registration sync is closed.');
  const final=c.handoverClosed===true;
  if(final)check(marker?.active===true&&marker.eventId===event&&marker.releaseId485===c.handoverSnapshotId&&c.open===false&&s.finalRegistration485,
                 'Final Main release is incomplete. Check the organiser desk.');
  else check(!marker?.active,'Main is locked. Verify the final handover first.');
  const data=final?s.finalRegistration485:registration485_(s,race,event,Date.now(),false);
  const payload=JSON.stringify(data);
  const header={schema:1,event,nonce:p.request.nonce,sha256:planC47Sha256_(payload)};
  return {payload,header,mac:mac484_(pairing485_(props),'REGISTRATION-RESPONSE-485',header)};
}
function legacyQR485_(r,c){
  const empty=v=>v==null||(Array.isArray(v)&&v.length===0);
  return !c.handoverClosed&&['QR','Both'].includes(c.pay)&&r.status==='approved'&&!r.walkIn&&
    r.method==='QR'&&r.paid===true&&!!r.receipt&&!!r.num&&Number.isSafeInteger(r.rev)&&
    r.paymentAmountCents==null&&r.paymentVerifiedAt==null&&r.paymentVerifiedBy==null&&
    !r.cashReceivedAt&&!r.cashReceivedBy&&empty(r.paymentHistory)&&empty(r.offlinePayments);
}
// Save a present-day check of an existing bank credit under the registration lock.
function reverifyQR485_(s,p,admin,props){
  check(admin,'Organiser only');
  const uid=owner485_(p,props),c=s.config;
  const matches=s.entries.filter(r=>r.id===p.id),r=matches[0];
  check(matches.length===1&&legacyQR485_(r,c)&&r.rev===p.rev&&String(r.num)===p.num&&
    (!r.until||r.until>Date.now()),'Entry changed or already verified. Refresh the registration centre.');
  const amountCents=fullFeeCents_(c);
  check(p.receiptReviewed===true&&p.bankVerified===true&&p.amountCents===amountCents,
    'Review the original receipt and confirm the full amount credited in your bank.');
  const {race}=rosterRead_(p.event);
  check(!race.planCFreeze484&&!race.planCPrimary47?.active&&!race.planCPrimary47?.takeoverId,
    'Main is locked for handover.');
  beforeRace485_(race);
  const active=Object.entries(race.drivers||{}).filter(([id,d])=>!race.withdrawn43?.[id]&&String(d.num)===p.num);
  const norm=v=>String(v||'').trim().toUpperCase(),expected='online-'+r.id;
  check(active.length===1&&norm(active[0][1].name)===norm(r.name)&&
    (active[0][0]===expected||(!race.drivers[expected]&&!active[0][0].startsWith('online-'))),
    'Refresh Main. Check the registered name and race number before verifying.');
  const now=Date.now();
  appendPaymentRecord_(r,{paymentId:'QR-REVIEW-'+r.id+'-'+now,method:'QR',status:'verified',
    amountCents,recordedAt:now,recordedBy:'organiser',note:'Original receipt matched to an existing bank credit. No new collection.'});
  r.paymentAmountCents=amountCents;r.paymentVerifiedAt=now;r.paymentVerifiedBy='organiser';
  r.rev++;
  s.reviewLog=s.reviewLog||[];
  s.reviewLog.push({uid,at:now,id:r.id,rev:r.rev,op:'reverifyQR',amountCents});
  return {saved:true};
}
function beforeRace485_(race){
  const plan=race.groupRotationV28||{};
  const recorded=tree=>Object.values(tree||{}).some(stages=>Object.values(stages||{}).some(Boolean));
  check(!race.raceStarted46&&!race.marshalFinishedAt&&!plan.enabled&&!plan.finishedAt&&!plan.scoringFormatLockedAt&&
    plan.drawStatus!=='OFFICIAL'&&(!plan.phase||plan.phase==='SETUP')&&!Object.values(race.drawLocks||{}).some(Boolean)&&
    !recorded(race.results)&&!recorded(race.penalties),'Main has started a draw or race. Use emergency recovery for a running event.');
}
function registration485_(s,race,event,now,final){
  const c=s.config,fee=fullFeeCents_(c),size=Number(c.size||1);
  beforeRace485_(race);
  check(['Free','QR','Cash','Both'].includes(c.pay)&&Number.isInteger(size)&&size>=1&&size<=99&&
    size===(race.registration?.mode==='team'?Number(race.registration.size):1),'Check the Main fee and solo/team settings.');
  check(Array.isArray(race.cutoffs)&&race.cutoffs.length&&race.cutoffs.every(x=>Number.isSafeInteger(x)&&x>0)&&
        Array.isArray(race.gateTotals)&&race.gateTotals.length===race.cutoffs.length&&race.gateTotals.every(x=>Number.isInteger(x)&&x>0&&x<=999)&&
        race.scoringFormat,'Check stage cutoffs, gate totals and scoring settings before syncing.');
  const info={fee:fee/100,feeCents:fee,paymentMethods:c.pay,pay:c.pay,currency:'MYR',size,allowFree:c.pay==='Free'};
  const source={eventId:event,eventName:String(race.eventName||c.name||event),eventDate:String(race.eventDate||c.date||''),
    venue:String(race.venue||c.venue||''),drivers:{},registration:{mode:size===1?'solo':'team',size,members:{}},
    raceResetId:String(race.raceResetId||''),scoringFormat:race.scoringFormat,cutoffs:race.cutoffs,gateTotals:race.gateTotals,registrationInfo47:info,registrationInfo:info,
    penaltyRules:Object.values(race.penaltyRules||{}).filter(Boolean).map(x=>({id:x.id,name:x.name,points:x.points,seconds:x.seconds})),
    penaltyTimeUnit:race.penaltyTimeUnit,dnfUnclearedGateMinutes:race.dnfUnclearedGateMinutes,sorrCaBonusPoints:race.sorrCaBonusPoints,
    results:{},penalties:{},groupRotationV28:{enabled:false},drawOrders:{},drawLocks:{}};
  const active=Object.entries(race.drivers||{}).filter(([id])=>!race.withdrawn43?.[id]).sort(([a],[b])=>a.localeCompare(b));
  const rows=(s.entries||[]).filter(r=>!r.until||r.until>now);
  const unknown=rows.filter(r=>!['approved','expired','declined','rejected','cancelled'].includes(r.status));
  const unresolved=unknown.map(()=>({status:'unresolved'})); // counts only, never share pending applicant details
  const byId=new Map(),numbers=new Set(),registrations=[];
  const norm=v=>String(v||'').trim().toUpperCase();
  for(const row of rows.filter(r=>r.status==='approved')){
    const id='online-'+row.id;
    const matched=active.filter(([d,v])=>(d===id||(!race.drivers?.[id]&&!d.startsWith('online-')))&&
      String(v.num)===String(row.num)&&norm(v.name)===norm(row.name));
    check(matched.length===1&&!byId.has(matched[0][0]),'Refresh Main. An approval does not match exactly one race number.');
    byId.set(matched[0][0],row);
  }
  for(const [d,driver] of active){
    const row=byId.get(d);
    // Hybrid events may also include explicitly entered Main roster drivers.
    if(!row){
      if(d.startsWith('online-')){
        check(!final,'Resolve unmatched Main roster entries before final release.');
        continue;
      }
      if(race.entryChannel!=='Hybrid'||rows.some(x=>String(x.num||'')===String(driver.num))){
        check(!final,'Resolve unmatched Main roster entries before final release.');
        continue;
      }
    }
    const number=String(driver.num||'').trim(),name=String(driver.name||'').trim();
    check(/^[A-Za-z0-9_-]{1,120}$/.test(d)&&!(d in Object.prototype)&&number&&name&&!numbers.has(norm(number)),
      'Duplicate race number or invalid roster entry. Review Main first.');
    numbers.add(norm(number));
    const members={};
    if(size>1)for(let i=1;i<=size;i++){
      const value=String(race.registration.members?.[d]?.['m'+i]||row?.members?.[i-1]||'').trim();
      check(value,'Missing team member for #'+number+'.');members['m'+i]=value;
    }
    source.drivers[d]={num:number,name};
    source.registration.members[d]=members;
    const method=row?row.method:(c.pay==='Free'?'Free':'Unknown'),paid=row?.paid===true;
    const verifiedAt=Number(method==='QR'?row?.paymentVerifiedAt:row?.cashReceivedAt)||0;
    const verifiedBy=String((method==='QR'?row?.paymentVerifiedBy:row?.cashReceivedBy)||'');
    if(row)check((c.pay==='Both'?['Cash','QR']:[c.pay]).includes(method),'Invalid payment method for #'+number+'.');
    if(paid&&legacyQR485_(row,c))check(false,'In Main, open Registration Centre and choose Re-verify QR payment for #'+number+'. Check your bank first.');
    if(paid)check(['QR','Cash'].includes(method)&&Number(row.paymentAmountCents)===fee&&verifiedAt>0&&verifiedBy,
      'Verify full payment and audit for #'+number+' in Main before syncing.');
    registrations.push({driverId:d,registrationId:row?.id||null,raceNumber:number,name,phone:String(row?.phone||''),
      members:Object.values(members),status:'approved',method,paid,entryFeeCents:fee,amountCents:paid?fee:0,
      paymentVerifiedAt:paid?verifiedAt:0,paymentVerifiedBy:paid?verifiedBy:'',receiptStatus:row?.receipt?'uploaded':'none',
      paymentHistory:(row?.paymentHistory||[]).map(x=>({paymentId:x.paymentId,method:x.method,status:x.status,
        recordedAt:x.recordedAt,recordedBy:x.recordedBy,amountCents:x.amountCents})),
      revision:Number(row?.rev||0),source:row?'Registration Centre':'Main roster'});
  }
  check(registrations.length&&registrations.length<=1000,'Add an approved participant to the Main roster before syncing.');
  check(!final||!unresolved.length,'Resolve outstanding registrations first.');
  const pkg=JSON.parse(JSON.stringify({format:'BSARA-PLAN-C-REGISTRATION',schema:1,eventId:event,finalHandover:final,
    onlineRegistrationOpen:!final&&!!c.open&&(!c.deadline||c.deadline>now),handoverClosed:final,
    registrationInfo:info,event:source,registrations,unresolved}));
  // Stable ID for identical source content. Transport time is deliberately excluded.
  pkg.snapshotId='online485-'+planC47Sha256_(pkg);
  pkg.exportedAt=now;
  return pkg;
}
