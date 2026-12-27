/* Plan C/D station JSON -> a public score projection. Never import into the race. */
(function(root){
'use strict';
const S=root.BS28_SCORING, check=(ok,msg)=>{if(!ok)throw Error(msg)};
const epoch=x=>String(x?.raceResetId||''),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const includes=(e,s)=>{const p=e.groupRotationV28,t=p?.stages?.['SS'+(s+1)];return !p?.enabled||!!(t?.included&&!t.cancelled)};
const validKey=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(k)&&!(k in Object.prototype);
// 4.3 projects an isolated scoreboard. The underlying Main race is read-only.
function setup43(e,live){
 const m=e.planC43;
 check(m&&Number.isSafeInteger(m.revision)&&m.revision>0&&validKey(m.source)&&typeof m.native==='boolean','Invalid station revision.');
 check(Array.isArray(e.cutoffs)&&e.cutoffs.length>0&&e.cutoffs.length<=100&&Array.isArray(e.gateTotals)&&e.gateTotals.length===e.cutoffs.length&&e.cutoffs.some((_,s)=>includes(e,s)),'Check stage list.');
 check(typeof m.eventName==='string'&&m.eventName.trim()&&m.eventName.length<=120&&typeof m.eventDate==='string'&&m.eventDate.length<=32&&typeof m.venue==='string'&&m.venue.length<=160,'Check event details.');
 check(Array.isArray(m.withdrawn)&&m.withdrawn.length<=1000&&m.withdrawn.every(d=>validKey(d)&&!Object.hasOwn(e.drivers,d)),'Invalid withdrawals.');
 const ids=Object.keys(e.drivers),nums=new Set();
 check(ids.length&&ids.length<=1000,'Invalid roster.');
 for(const d of ids){
  const a=e.drivers[d];
  check(validKey(d)&&typeof a.name==='string'&&a.name.trim()&&a.name.length<=120&&typeof a.num==='string'&&a.num.trim()&&a.num.length<=32&&!nums.has(a.num.toLowerCase()),'Invalid driver or repeated number.');
  nums.add(a.num.toLowerCase());
 }
 const old=live.offlinePublication,prior=old&&JSON.parse(old.payload),previous=prior?.planC43;
 check(!previous||previous.source===m.source&&previous.revision<=m.revision,'Older revision or different station. Check your backup.');
 check(!m.native||(!Object.keys(live.drivers||{}).length&&!Object.keys(live.results||{}).length&&(!old||previous?.native)),'Use an empty Main event reserved for this Plan C race.');
 for(const base of [live,prior].filter(Boolean)){
  check(base.cutoffs.length<=e.cutoffs.length&&Object.keys(base.drivers||{}).every(d=>ids.includes(d)||m.withdrawn.includes(d)),'Missing SS or driver. Use Cancel or Withdraw in Plan C.');
 }
 check(e.registration?.mode!=='team'||Number.isInteger(e.registration.size)&&e.registration.size>=2&&e.registration.size<=99,'Invalid team size.');
 return {revision:m.revision,source:m.source,native:m.native,eventName:m.eventName,eventDate:m.eventDate,venue:m.venue,withdrawn:m.withdrawn};
}
function review43(v,live){
 if(!v.planC43)return '';
 const m=v.planC43,old=live.offlinePublication,base=old?JSON.parse(old.payload):live;
 const changes=[m.eventName+' · '+m.eventDate+' · '+m.venue,'Plan C revision '+m.revision+' · Public Results only'];
 for(const [d,a] of Object.entries(v.drivers)){
  const b=base.drivers?.[d];
  if(!b||String(b.num)!==a.num||b.name!==a.name||!same(base.registration?.members?.[d]||{},v.registration.members[d]||{}))
   changes.push((b?'Edit #'+b.num+' '+b.name+' → ':'Add ')+'#'+a.num+' '+a.name+' '+Object.values(v.registration.members[d]||{}).join(', '));
 }
 for(const d of m.withdrawn){const a=base.drivers?.[d]||live.drivers?.[d];if(a)changes.push('Withdraw #'+a.num+' '+a.name)}
 v.cutoffs.forEach((ms,s)=>{
  if(!includes(v,s)||!includes(base,s)||base.cutoffs[s]!==ms||base.gateTotals?.[s]!==v.gateTotals[s])
   changes.push('SS'+(s+1)+(!includes(v,s)?' · excluded':' · '+v.gateTotals[s]+' gates · '+ms/60000+' min'));
 });
 return changes.join('\n');
}
function checkRuns43(v,live){
 if(!v.planC43)return;
 for(const [d,ss] of Object.entries(live.results||{}))for(const [s,r] of Object.entries(ss||{})){
  if(!r||!includes(v,+s)||v.planC43.withdrawn.includes(d))continue;
  const row=v.results[d]?.[s];
  check(row&&r.status===row.status&&Number(r.ms??0)===row.ms,'Missing or different A/B result. Review takeover.');
 }
}
function project(file,id,live){
 const e=file?.event;
 check(e?.eventId===id&&Array.isArray(file.runs)&&file.id&&e.recovery,'Use Save Results from Plan C/D for '+id+'.');
 check(epoch(e)===epoch(live),'Different race reset. Check the backup.');
 const original=live,meta=e.planC43?setup43(e,live):null;
 if(meta)live={...live,cutoffs:e.cutoffs,gateTotals:e.gateTotals,drivers:e.drivers,registration:{...live.registration,members:e.registration.members}};
 const format=S.normalizeFormat(e.scoringFormat);
 check(format&&format===S.normalizeFormat(live.scoringFormat)&&same(e.cutoffs,live.cutoffs)&&same(e.gateTotals,live.cutoffs.map((_,s)=>Number(live.gateTotals?.[s])||10)),'Stage configuration or scoring format differs from Main.');
 const ids=Object.keys(e.drivers||{}).sort();
 check(ids.length&&same(ids,Object.keys(live.drivers||{}).sort()),'Driver roster differs from Main.');
 const team=e.registration?.mode==='team';
 check(team===(live.registration?.mode==='team')&&(!team||e.registration.size===Number(live.registration.size)),'Registration format differs.');
 const v={drivers:{},registration:{mode:team?'team':'solo',size:team?e.registration.size:1,members:{}},results:{},penalties:{},cutoffs:e.cutoffs,gateTotals:e.gateTotals,scoringFormat:format,penaltyTimeUnit:S.isPureTimeAttack(format)?'minutes':'seconds',dnfUnclearedGateMinutes:Number(e.dnfUnclearedGateMinutes??8),sorrCaBonusPoints:Number(e.sorrCaBonusPoints??-5),penaltyRules:[],groupRotationV28:{enabled:true,stages:{}}};
 for(const d of ids){
  const a=e.drivers[d],b=live.drivers[d];
  check(validKey(d)&&a.name===String(b.name)&&String(a.num)===String(b.num),'Driver identity mismatch.');
  v.drivers[d]={name:String(b.name),num:String(b.num)};
  if(team){const members=v.registration.members[d]={};for(let i=1;i<=v.registration.size;i++){
   const k='m'+i,m=String(live.registration.members?.[d]?.[k]||'').trim();
   check(m===String(e.registration.members?.[d]?.[k]||'').trim(),'Team members differ.');members[k]=m;
  }}
 }
 check(Array.isArray(e.penaltyRules)&&e.penaltyRules.length<=200,'Check penalty setup.');
 for(const p of e.penaltyRules){
  check(typeof p.id==='string'&&typeof p.name==='string'&&Number.isFinite(p.points),'Invalid penalty setup.');
  v.penaltyRules.push({id:p.id,name:p.name,points:p.points});
 }
 check(Number.isFinite(v.dnfUnclearedGateMinutes)&&v.dnfUnclearedGateMinutes>=0&&v.dnfUnclearedGateMinutes<=999&&Number.isInteger(v.sorrCaBonusPoints)&&v.sorrCaBonusPoints<=0&&v.sorrCaBonusPoints>=-9999,'Invalid scoring options.');
 const preset=S.isSorrca(format)&&v.penaltyRules.some(p=>p.id==='sorrcca-progress');
 check(preset===(S.isSorrca(format)&&Object.values(live.penaltyRules||{}).some(p=>p.id==='sorrcca-progress')),'SORRCA preset mismatch.');
 e.cutoffs.forEach((n,s)=>{
  check(Number.isSafeInteger(n)&&n>0&&Number.isInteger(e.gateTotals[s])&&e.gateTotals[s]>0,'Invalid stage.');
  v.groupRotationV28.stages['SS'+(s+1)]={included:includes(e,s)};
 });
 const keys=new Set(),runs=new Set();
 for(const row of file.runs){
  const {s,d,status,ms,gates}=row,k=d+'/'+s;
  check(Object.hasOwn(v.drivers,d)&&Number.isInteger(s)&&s>=0&&s<e.cutoffs.length&&row.runId&&!runs.has(row.runId)&&!keys.has(k),'Unknown or duplicate run '+k);
  keys.add(k);runs.add(row.runId);
  check(!row.conflict&&(!row.eventId||row.eventId===file.id),'Different station or conflicting run '+k);
  if(!includes(e,s))continue;
  const old=row.savedResult,total=old?.totalGates??e.gateTotals[s];
  check(!old||(old.status===status&&old.ms===ms&&(old.gatesCleared??gates)===gates&&Array.isArray(row.savedItems)),'Stored result mismatch '+k);
  check(Number.isInteger(total)&&total>0&&Number.isInteger(gates)&&gates>=0&&gates<=total&&Number.isSafeInteger(ms)&&
   (status==='finish'&&ms>0&&ms<e.cutoffs[s]&&gates===total||status==='dnf'&&ms===e.cutoffs[s]||status==='dns'&&!ms&&!gates),'Invalid time, gates or status '+k);
  const r={status,ms,gatesCleared:gates,totalGates:total};
  if(old&&status==='dnf'&&old.gatesCleared==null)delete r.gatesCleared;
  if(!old)check(Array.isArray(row.counts)&&row.counts.length===v.penaltyRules.length&&row.counts.every(n=>Number.isInteger(n)&&n>=0&&n<=999),'Invalid counts '+k);
  const raw=old?row.savedItems:v.penaltyRules.map((p,i)=>({...p,ruleId:p.id,count:row.counts[i],unit:v.penaltyTimeUnit})).filter(p=>p.count);
  const items=raw.map(p=>{
   const unit=String(p.unit||p.timeUnit||'').toLowerCase(),points=Number(p.points??p.seconds),count=p.count??1;
   check(Number.isFinite(points)&&Number.isInteger(count)&&count>0&&count<=999,'Invalid penalty '+k);
   const item={name:String(p.name||''),ruleId:String(p.ruleId||''),points,count};
   if(S.isPureTimeAttack(format)){
    check(['min','minute','minutes','second','seconds','sec',''].includes(unit),'Invalid time unit '+k);
    if(unit||p.seconds!=null)item.unit=unit||'seconds';
   }
   return item;
  });
  const issue=S.manualResultError(format,status,ms,e.cutoffs[s],items);check(!issue,k+' '+issue);
  if(S.isSorrca(format)&&S.pointOutReached(S.pointsAgainst(items)))r.pointOut=true;
  (v.results[d]??={})[s]=r;(v.penalties[d]??={})[s]=items;
 }
 if(meta){v.planC43=meta;checkRuns43(v,original)}
 return v;
}
function install(h){
 const $=id=>document.getElementById('pub'+id),note=msg=>$('Note').textContent=msg;
 let preview=null,busy=false,latest=null;
 function reset(){preview=null;$('View').replaceChildren();$('Provisional').disabled=$('Final').disabled=true;}
 function context(){
  const c=h.context();check(c.ready,'Connect as active Main organiser. Finish timing and sync pending changes first.');return c;
 }
 const active=(x,event,id)=>x?.schema===1&&x.id===id&&x.epoch===epoch(event);
 const label=x=>x.kind==='final'?'FINAL':'PROVISIONAL · DAY '+x.day;
 function status(c,live){
  const x=live.offlinePublication;
  $('Current').textContent=active(x,live,c.id)?label(x)+' · '+new Date(x.at).toLocaleString()+' · '+c.id:'Live A/B · '+c.id;
  $('Link').href='results.html?event='+encodeURIComponent(c.id);
  $('Restore').disabled=busy||!active(x,live,c.id)||!x.previous;
  $('Live').disabled=busy||!active(x,live,c.id);
 }
 async function read(c){
  const snap=await c.ref.get(),live=snap.val(),now=context();
  check(live&&now.ref===c.ref&&now.id===c.id&&epoch(live)===epoch(now.data),'Event changed. Refresh Main.');
  latest={ref:c.ref,id:c.id,live};return live;
 }
 function draw(v,r,id){
  const title=document.createElement('p');title.textContent=id+' · '+S.formatLabel(v.scoringFormat)+' · '+r.recorded+'/'+r.slots+' recorded'+(r.checkUnits?' · Verify missing time units before Final.':'');
  const table=document.createElement('table');
  function line(values){const tr=table.insertRow();for(const x of values)tr.insertCell().textContent=x;}
  line(['Rank','Driver',...r.stages.map(s=>'SS'+(s+1)),r.pure?'Time':'Points']);
  for(const row of r.rows)line([row.place??'—','#'+row.number+' '+row.d.name,...row.cells,row.combined[2]]);
  $('View').replaceChildren(title,table);
 }
 // Only an explicit, loopback-initiated Plan C window can request publication.
 const request=/^#hybrid=([0-9a-f]{32})$/.exec(location.hash);
 if(request&&window.opener)pair(request[1],window.opener);
 function pair(nonce,source){
  const origin='http://127.0.0.1:8765';
  let approved43,blocked43,bound=null,last=null,high=0,working=false,stopped=false,revision,attempt;
  const panel=document.createElement('div');
  panel.style.cssText='position:fixed;right:12px;bottom:84px;z-index:2147483600;background:#101c2e;color:#edf5ff;border:1px solid #57728f;border-radius:14px;box-shadow:0 8px 24px #0005;width:min(365px,92vw);padding:14px;font:15px/1.45 system-ui';
  panel.innerHTML='<b>Plan C Hybrid · Provisional only</b><p role="status">Waiting for local station…</p><button type="button" disabled>Enable publishing</button> <button type="button">Disconnect</button>';
  const msg=panel.querySelector('p'),[accept,cancel]=panel.querySelectorAll('button');
  const send=o=>{if(!source.closed)source.postMessage({...o,nonce},origin)};
  function statusOf(m,message,ok=false,count=0){
   msg.textContent=message;
   send({type:'c4-status',seq:m.seq,message,ok,count});
  }
  function stop(){
   send({type:'c4-stop'});
   stopped=true;bound=null;panel.remove();window.removeEventListener('message',receive);
  }
  cancel.onclick=stop;
  accept.onclick=()=>{
   if(!last||working||busy||stopped)return;
   const c=h.context(),m=last;
   if(!c.ready||c.id!==m.id){statusOf(m,'Connect Main as active organiser for '+m.id+' first.');return}
   if(!confirm('Publish provisional Day '+m.day+' results for '+m.id+' from this laptop automatically? Stop all A/B race entries first. This replaces the public view only.'))return;
   bound={id:m.id,ref:c.ref,epoch:epoch(c.data),station:m.station,day:m.day};
   blocked43=null;accept.hidden=true;publish(m);
  };
  function valid(m){
   const c=h.context();
   return !stopped&&bound&&bound.id===m.id&&bound.station===m.station&&bound.day===m.day&&c.ready&&c.ref===bound.ref&&c.id===bound.id&&epoch(c.data)===bound.epoch;
  }
  async function publish(m){
   if(working||busy||!valid(m)){statusOf(m,'Pending cloud · check matching Main session and connection');return}
   if(!m.file){statusOf(m,'Paired · waiting for first result');return}
   working=true;
   try{
    const c=context();
    await h.verify(c.id);
    const live=await read(c),old=live.offlinePublication||null;
    check(valid(m)&&epoch(live)===bound.epoch,'Event or session changed.');
    check(live.publicResultsEnabled!==false,'Public Results is closed. Enable it in Main.');
    check(!old||active(old,live,c.id)&&old.kind==='provisional'&&Number(old.day)<=m.day,'Final, newer day or different publication. Review in Main.');
    if(revision===undefined)revision=old?.revision||null;
    check((old?.revision||null)===revision||!!attempt&&old?.revision===attempt,'Another publisher changed Results. Review in Main.');
    const view=project(m.file,c.id,live),payload=JSON.stringify(view);
    const count=Object.values(view.results).reduce((n,row)=>n+Object.values(row).filter(Boolean).length,0);
    check(count&&new Blob([payload]).size<3500000,'No results or publication too large.');
    if(old){
     const prior=JSON.parse(old.payload);
     for(const [d,ss] of Object.entries(prior.results||{}))for(const s of Object.keys(ss))
      check(view.planC43&&(!includes(view,+s)||view.planC43.withdrawn.includes(d))||view.results[d]?.[s],'Previously published result missing.');
    }
    for(const [d,ss] of Object.entries(live.results||{}))for(const [s,r] of Object.entries(ss||{})){
     if(!r||!includes(view,+s)||view.planC43?.withdrawn.includes(d))continue;
     const row=view.results[d]?.[s];
     check(row&&r.status===row.status&&Number(r.ms)===row.ms,'A/B result missing or different. Review takeover.');
    }
    if(view.planC43){
     const setup=JSON.stringify({...view,results:null,penalties:null});
     if(approved43!==setup){
      if(blocked43===setup||!confirm(review43(view,live)+'\nApprove this setup for automatic public results?')){
       blocked43=setup;accept.hidden=false;accept.textContent='Review setup';throw Error('Review setup in Main before publishing.');
      }
      approved43=setup;
     }
    }
    if(old?.payload===payload&&old.day===m.day){
     revision=old.revision;statusOf(m,'Cloud verified · '+count+' records',true,count);return;
    }
    if(old?.revision===attempt&&old)revision=old.revision;
    await h.verify(c.id);
    check(valid(m)&&!busy&&last===m,'Waiting for latest station results.');
    const next={schema:1,id:c.id,epoch:epoch(live),revision:crypto.randomUUID(),at:firebase.database.ServerValue.TIMESTAMP,kind:'provisional',day:m.day,payload};
    if(old)next.previous={kind:old.kind,day:old.day,payload:old.payload,at:old.at};
    attempt=next.revision;
    const tx=await c.ref.child('offlinePublication').transaction(current=>{
     if(!valid(m)||busy||last!==m||!h.equal(current,old))return;
     return next;
    },undefined,false);
    check(tx.committed,'Publication changed. Check Main.');
    const verified=await read(c);
    check(verified.offlinePublication?.revision===attempt,'Waiting for Firebase confirmation.');
    revision=attempt;statusOf(m,'Cloud verified · '+count+' records',true,count);status(c,verified);
   }catch(err){statusOf(m,'Cloud pending · '+String(err.message).slice(0,150))}
   finally{working=false}
  }
  function receive(ev){
   const m=ev.data;
   if(stopped||ev.origin!==origin||ev.source!==source||m?.nonce!==nonce)return;
   if(m.type==='c4-stop')return stop();
   if(m.type!=='c4-results'||!Number.isSafeInteger(m.seq)||m.seq<=high||!Number.isInteger(m.day)||m.day<1||m.day>99||typeof m.id!=='string'||!/^[a-z0-9-]{1,80}$/i.test(m.id)||!(/^[a-f0-9]{20}$/).test(m.station))return;
   high=m.seq;last=m;
   if(!bound){
    if(!panel.isConnected)document.body.append(panel);
    accept.disabled=false;statusOf(m,'Confirm '+m.id+' · Day '+m.day+' in Main');
   }else if(!working)publish(m);
  }
  window.addEventListener('message',receive);
  window.addEventListener('pagehide',stop,{once:true});
  send({type:'c4-ready'});
 }
 async function act(mode){
  if(busy)return;
  busy=true;$('Panel').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
   const c=context(),live=await read(c),old=live.offlinePublication||null,has=active(old,live,c.id);
   check(!old||old.schema===1,'Unknown publication version. No changes made.');
   if(mode==='Check'){reset();note('Publication status refreshed.');return;}
   if(mode==='Preview'){
    reset();const f=$('File').files[0];check(f&&f.size<=16*1024*1024,'Choose a Plan C/D Save Results JSON file up to 16 MB.');
    const file=JSON.parse(await f.text());check(f===$('File').files[0],'File changed. Preview again.');
    const view=project(file,c.id,live),report=h.report(view);
    check(report.recorded>0,'No included results to publish.');
    const payload=JSON.stringify(view);
    check(new Blob([payload]).size<3500000,'Publication too large. No data sent.');
    preview={id:c.id,ref:c.ref,file,old:old?.revision,payload,final:report.recorded===report.slots&&!report.checkUnits};
    preview.review=review43(view,live);
    draw(view,report,c.id);
    if(preview.review){const box=document.createElement('p');box.style.whiteSpace='pre-wrap';box.textContent=preview.review;$('View').prepend(box)}
    note('Preview only. Check all phones have synced and paper sheets are entered.'+(preview.final?'':' Final requires complete results and verified units.'));return;
   }
   let next=null;
   if(mode==='Live')check(has,'No offline publication.');
   else {
    let item;
    if(mode==='Restore'){
     check(has&&old.previous,'No previous publication.');item=old.previous;
    }else{
     const p=preview,day=Number($('Day').value);
     check(p&&p.id===c.id&&p.ref===c.ref&&p.old===old?.revision&&p.payload===JSON.stringify(project(p.file,c.id,live)),'Event or publication changed. Preview again.');
     check(p.review===review43(JSON.parse(p.payload),live),'Setup changed. Preview again.');
     check(mode==='Provisional'||p.final,'Final requires a complete report.');
     check(Number.isInteger(day)&&day>0&&day<=99,'Enter day 1–99.');
     if(has){
      check(old.kind!=='final'||mode==='Final','Use Restore Previous before reverting a final publication.');
      const before=JSON.parse(old.payload),after=JSON.parse(p.payload);
      for(const [d,stages] of Object.entries(before.results))for(const s of Object.keys(stages))
       check(!includes(after,+s)||after.planC43?.withdrawn.includes(d)||after.results[d]?.[s],'File is missing previously published results. Review the export.');
     }
     item={kind:mode.toLowerCase(),day,payload:p.payload};
    }
    next={schema:1,id:c.id,epoch:epoch(live),revision:crypto.randomUUID(),at:firebase.database.ServerValue.TIMESTAMP,kind:item.kind,day:item.day,payload:item.payload};
    if(has)next.previous={kind:old.kind,day:old.day,payload:old.payload,at:old.at};
   }
   const action=next?(mode==='Restore'?'Restore ':'Publish ')+label(next):'Return to live A/B results and remove the publication and its previous copy';
   if(!confirm((['Final','Provisional'].includes(mode)&&preview?.review?preview.review+'\n':'')+action+' for '+c.id+'? '+(has?'Current public view: '+label(old)+'. ':'')+(live.publicResultsEnabled===false?'Results visibility remains closed. ':'')+'Race records stay unchanged.'))return;
   await h.verify(c.id);
   const child=c.ref.child('offlinePublication');
   const tx=await child.transaction(current=>{
    const now=h.context();
    if(!now.ready||now.ref!==c.ref||now.id!==c.id||epoch(now.data)!==epoch(live)||!h.equal(current,old))return;
    return next;
   },undefined,false);
   check(tx.committed,'Publication changed or connection lost. Refresh status.');
   const verified=await read(c);
   check((verified.offlinePublication?.revision??null)===(next?.revision??null),'Could not confirm publication. Check status before retrying.');
   reset();note((next?label(next)+' published.':'Live A/B restored.')+(verified.publicResultsEnabled===false?' Public Results is closed. Open it in Main to display.':' Verified on Firebase.'));
  }catch(err){reset();note(err.message);}
  finally{busy=false;$('Check').disabled=$('Preview').disabled=false;$('Provisional').disabled=!preview;$('Final').disabled=!preview?.final;const c=h.context();status(c,latest?.ref===c.ref&&latest.id===c.id?latest.live:c.data||{});}
 }
 $('File').onchange=()=>{reset();note('Select Preview Results to check this file.');};
 for(const name of ['Preview','Check','Provisional','Final','Restore','Live'])$(name).onclick=()=>act(name);
 $('Panel').ontoggle=()=>{if($('Panel').open&&!busy){const c=h.context();if(c.ready&&!preview)act('Check');else status(c,c.data||{});}};
}
root.OfflinePublisher={install,project};
})(globalThis);
