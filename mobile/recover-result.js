(function(root){
'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const stageKey=i=>'SS'+(i+1);
function combine(saved,draft){
 const merged=[...saved],byId=new Map(draft.map(x=>[x.ruleId,{...x}]));
 for(const p of saved){
  const d=byId.get(p.ruleId);
  check(d&&Number(p.points)===Number(d.points)&&(p.unit||'')===(d.unit||''),'Keep all saved penalties. Check penalty rules, units and counts.');
  d.count-=Number(p.count)||1;
  check(d.count>=0,'Penalty total is below the saved count. Review the marshal record.');
 }
 for(const p of byId.values())if(p.count)merged.push(p);
 return merged;
}
function assignment(e,i,d){
 const p=e.groupRotationV28,ss=stageKey(i);
 if(!p?.enabled)return null;
 const g=p.stageOwners?.[ss],group=p.groups?.[g],row=p.orders?.[g]?.[ss],stage=p.stages?.[ss];
 check(p.phase==='RACING'&&stage?.included&&stage.open&&!stage.cancelled&&group?.currentStage===ss&&
  ['READY','RACING'].includes(group.status)&&root.BS28.memberIds(group.members).includes(d)&&
  Object.values(row?.order||{}).includes(d),'Verify the current open stage and driver assignment.');
 return [g,row.drawId,row.order,group.visitIndex];
}
async function recover({db,id,session,uid,i,d,record,items,valid,equal,approve,retry=false,reviewed}){
 check(valid()&&Number.isInteger(i)&&i>=0&&i<20,'Reconnect active Main Control.');
 const ss=stageKey(i),eventRef=db.ref('events/'+id),read=async path=>(await db.ref(path).get()).val();
 const lockPath='stageLocks/'+id+'/'+ss,markPath='ssResets/'+id+'/'+ss;
 const [event,lock,mode,ctl]=await Promise.all([read('events/'+id),read(lockPath),read('raceModes/'+id),read('controlSessions/'+id)]);
 check(valid()&&ctl?.activeSessionId===session&&event?.cutoffs?.[i]&&!event.planCFreeze484&&!event.planCPrimary47?.active,'Event or Main session changed.');
 if(retry){check(lock?.driverId,'No lock to release on '+ss);d=lock.driverId}
 check(event.drivers?.[d]&&(!lock||lock.status==='running'&&lock.driverId===d&&lock.runId&&lock.authUid&&lock.marshalSessionId),'Different driver or incomplete lock. Verify this SS.');
 const existing=event.results?.[d]?.[i],saved=Object.values(event.penalties?.[d]?.[i]||{}).filter(Boolean);
 const active=retry?null:assignment(event,i,d);
 let official,merged;
 if(retry){
  check(existing?.source==='marshal-recovery'&&existing.runId===lock.runId&&existing.recoverySS===ss,'No matching confirmed recovery. No lock changed.');
  official=existing;merged=saved;
 }else{
  check(!existing,'Official result already exists. Use Verify & Release for an interrupted recovery.');
  check(reviewed(event,saved),'Event or penalties changed. Refresh and review.');
  merged=combine(saved,items);
  official={...record,source:'marshal-recovery',runId:lock?.runId||record.runId,marshalName:lock?.marshalName||'Main recovery',
   recoverySS:ss,recoverySession:session,recoveryLocked:!!lock,recoveryMode:mode?.mode||'A',recoveryKey:String(i)};
 }
 const details=[id,ss,event.drivers[d].name||d,d,official.runId,official.status,official.ms+' ms',
  merged.map(x=>x.name+' × '+(x.count||1)).join(', ')||'No penalties'].join(' · ');
 if(!approve(details,!!lock,retry))return false;
 const sameLock=l=>equal(l,lock);
 check(valid()&&sameLock(await read(lockPath)),'Lock changed. Review again.');
 if(!retry){
  const tx=await eventRef.transaction(e=>{
   if(!e||!valid()||!e.drivers?.[d]||e.results?.[d]?.[i]||!equal(e.penalties?.[d]?.[i]??null,event.penalties?.[d]?.[i]??null)||
      !equal(assignment(e,i,d),active)||!reviewed(e,saved))return;
   const next=structuredClone(e);
   ((next.results??={})[d]??={})[i]=official;
   if(merged.length>saved.length)((next.penalties??={})[d]??={})[i]=merged;
   return next;
  },undefined,false);
  check(tx.committed,'Save not confirmed. Check Firebase before retrying.');
 }
 const confirmed=(await eventRef.get()).val();
 check(valid()&&equal(confirmed?.results?.[d]?.[i],official)&&equal(Object.values(confirmed?.penalties?.[d]?.[i]||{}).filter(Boolean),merged),
  'Result or penalties unverified. Keep lock and check Firebase.');
 if(!lock)return true;
 const pointer='marshalSessions/'+id+'/'+lock.authUid+'/activeLock',gid=confirmed.groupRotationV28?.stageOwners?.[ss];
 const [live,m,ptr,request]=await Promise.all([read(lockPath),read(markPath),read(pointer),gid?read('rotationRequests/'+id+'/'+gid):null]);
 if(!live&&!ptr)return true;
 check(valid()&&sameLock(live)&&(!ptr||ptr.runId===lock.runId&&ptr.stageName===ss&&ptr.marshalSessionId===lock.marshalSessionId),
  'Saved. Lock or phone changed. Inspect before releasing.');
 const nonce=crypto.randomUUID(),patch={[lockPath]:null,[markPath]:{action:'recovered',id:nonce,uid,session,driverId:d,stageKey:String(i),
  run:lock.runId,previous:m?.id||'',at:{'.sv':'timestamp'},epoch:String(confirmed.raceResetId||''),mode:mode?.mode||'A',group:gid||'',request:request?.requestId||''}};
 if(ptr)patch[pointer]=null;
 if(/^run-[0-9]{13}-[a-z0-9]{1,16}$/.test(lock.runId))patch['ssRetiredRuns/'+id+'/'+ss+'/'+lock.runId]=nonce;
 try{await db.ref().update(patch)}catch{throw Error('Result saved. Release unconfirmed. Reconnect and use Verify & Release.')}
 check((await read(markPath))?.id===nonce&&!(await read(lockPath)),'Saved. Recheck SS status before starting.');
 return true;
}
root.MarshalRecovery={recover,combine};
})(globalThis);
