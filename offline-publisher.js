/* Plan C/D station JSON -> a public score projection. Never import into the race. */
(function(root){
'use strict';
const S=root.BS28_SCORING, check=(ok,msg)=>{if(!ok)throw Error(msg)};
const epoch=x=>String(x?.raceResetId||''),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const includes=(e,s)=>{const p=e.groupRotationV28,t=p?.stages?.['SS'+(s+1)];return !p?.enabled||!!(t?.included&&!t.cancelled)};
const validKey=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(k)&&!(k in Object.prototype);
function project(file,id,live){
 const e=file?.event;
 check(e?.eventId===id&&Array.isArray(file.runs)&&file.id&&e.recovery,'Use Save Results from Plan C/D for '+id+'.');
 check(epoch(e)===epoch(live),'Different race reset. Check the backup.');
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
    draw(view,report,c.id);note('Preview only. Check all phones have synced and paper sheets are entered.'+(preview.final?'':' Final requires complete results and verified units.'));return;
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
     check(mode==='Provisional'||p.final,'Final requires a complete report.');
     check(Number.isInteger(day)&&day>0&&day<=99,'Enter day 1–99.');
     if(has){
      check(old.kind!=='final'||mode==='Final','Use Restore Previous before reverting a final publication.');
      const before=JSON.parse(old.payload),after=JSON.parse(p.payload);
      for(const [d,stages] of Object.entries(before.results))for(const s of Object.keys(stages))
       check(!includes(after,+s)||after.results[d]?.[s],'File is missing previously published results. Review the export.');
     }
     item={kind:mode.toLowerCase(),day,payload:p.payload};
    }
    next={schema:1,id:c.id,epoch:epoch(live),revision:crypto.randomUUID(),at:firebase.database.ServerValue.TIMESTAMP,kind:item.kind,day:item.day,payload:item.payload};
    if(has)next.previous={kind:old.kind,day:old.day,payload:old.payload,at:old.at};
   }
   const action=next?(mode==='Restore'?'Restore ':'Publish ')+label(next):'Return to live A/B results and remove the publication and its previous copy';
   if(!confirm(action+' for '+c.id+'? '+(has?'Current public view: '+label(old)+'. ':'')+(live.publicResultsEnabled===false?'Results visibility remains closed. ':'')+'Race records stay unchanged.'))return;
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
