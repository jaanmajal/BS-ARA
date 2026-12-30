'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const uid='cs3Papt9wmcoTCD92Vggf0xcvX02';
const policy=require('../firebase_rules_v28.json');
const script=fs.readFileSync(__dirname+'/../v30/Code.gs','utf8');
function fixture(){
 const key=crypto.randomBytes(32).toString('hex'),props={getProperty:k=>({PLAN_C_PAIRING_484:key,ACCOUNTANT_UID:'accountant'})[k]};
 const ctx={Utilities:{Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'sha256'},
  computeDigest:(al,b)=>[...crypto.createHash(al).update(b).digest()],
  computeHmacSha256Signature:(s,k)=>[...crypto.createHmac('sha256',k).update(s).digest()]}};
 vm.createContext(ctx);vm.runInContext(script,ctx);
 const race={eventName:'Demo',drivers:{d:{num:'101',name:'Driver'}},results:{d:[{runId:'r1',ms:1234,status:'finish'}]},entryChannel:'Hybrid',revision43:1};
 const desk=[{mode:'B',version:1},{activeSessionId:'main'},null,null,null,null,null,null,null,null];
 const body={format:'BSARA-PLAN-C-TAKEOVER-READY',schema:1,mode:'B',eventId:'Demo',modeVersion:1,mainBusy:false,pendingPaths:[],activeStages:[],sourceRevision43:1,
  reservations:[],takeoverId:'1'.repeat(32),raceResetId:'',sourceSnapshotHash:ctx.planC47Sha256_(ctx.source484_(race)),payloadHash:'a'.repeat(64),
  mainResultCount:1,importedRunCount:2,phoneBackupCount:1,conflictCount:0,allMarshalsStopped:true};
 const p={action:'emergencyTakeover',event:'Demo',ready:{body,mac:ctx.mac484_(key,'READY',body)},session:'main',confirmed:true};
 const state={entries:[],config:{open:true,gate:true}};
 const t={race,desk,state,p,ctx,policy:structuredClone(policy),writes:0};
 const f={getBlob:()=>({getDataAsString:()=>JSON.stringify(state)}),setContent:s=>{
  if(t.failSave&&t.race.planCPrimary47)throw Error('Drive unavailable');
  for(const k in state)delete state[k];Object.assign(state,JSON.parse(s));
 }};
 ctx.signalDesk_=()=>{};
 ctx.read484_=paths=>paths[0]==='.settings/rules'?[t.policy]:desk;
 ctx.readRace484_=()=>({tag:t.writes,race:structuredClone(t.race)});
 ctx.putRace484_=(id,current)=>{
  assert.equal(current.tag,t.writes);
  if(t.failWrite===t.writes+1)throw Error('Write failed');
  t.race=structuredClone(current.race);t.writes++;
  if(t.writes===1&&t.during)t.during(t);
  if(t.drop===t.writes)throw Error('Lost reply');
  return ctx.readRace484_();
 };
 t.run=()=>ctx.emergency484_(p,props,uid,f);
 t.retry=()=>{p.action='emergencyRetry';delete p.session;return t.run()};
 return t;
}
for(const mutate of [
 t=>t.desk[0].mode='A',t=>t.desk[0].version++,t=>t.desk[1].activeSessionId='different',
 t=>t.desk[1].runActive=true,t=>t.desk[2]={SS1:{active:true}},t=>t.desk[3]={phone:{activeLock:{}}},
 t=>t.desk[4]={a:{r:{status:'pending'}}},t=>t.desk[5]={a:{pending:1}},t=>t.desk[5]={a:{conflicts:2}},
 t=>t.desk[6]={review:{r:{status:'open'}}},t=>t.desk[7]={SS1:{reservationId:'missing'}},
 t=>t.desk[8]={registry:{SS2:{reservationId:'missing'}}},t=>t.desk[9]={a:{status:'pending'}},
 t=>t.state.entries.push({status:'held'}),t=>t.race.results.d[0].ms++,t=>t.race.raceResetId='other',
 t=>t.race.revision43++,t=>t.p.ready.body.importedRunCount++,t=>t.p.event='Other',
 t=>t.p.confirmed=false,t=>t.policy.rules.stageLocks.$eventId['.write']='auth != null',t=>t.policy.rules.events.$eventId.groupRotationV28.groups.$groupId.firstStartByStage.$stage['.write']='auth != null'
]){
 const t=fixture();mutate(t);assert.throws(t.run);assert.equal(t.writes,0);assert.equal(t.state.config.open,true);
}
for(const drop of [1,2]){
 const t=fixture();t.drop=drop;assert.throws(t.run,/Lost reply/);assert.ok(t.state.emergencyIntent484);
 const receipt=t.retry();assert.equal(t.writes,2);assert.equal(t.race.planCPrimary47.active,true);
 assert.equal(t.state.config.open,false);assert.equal(t.state.config.gate,false);
 assert.deepEqual(receipt,t.retry());assert.equal(t.writes,2);
}
{
 const t=fixture();t.during=v=>v.desk[1].runActive=true;
 assert.throws(t.run,/session/);assert.equal(t.writes,2);
 assert.equal(t.race.planCFreeze484,undefined);assert.equal(t.race.planCPrimary47,undefined);
 assert.equal(t.state.emergencyIntent484,undefined);
}
{
 const t=fixture();t.failSave=true;assert.throws(t.run,/Drive unavailable/);
 assert.equal(t.race.planCPrimary47.active,true);t.failSave=false;assert.ok(t.retry().mac);
}
{
 const t=fixture();t.failWrite=1;assert.throws(t.run);assert.throws(t.retry,/No transfer/);
 assert.equal(t.writes,0);assert.equal(t.state.emergencyIntent484,undefined);
}
{
 const t=fixture();assert.throws(t.retry,/No transfer/);assert.equal(t.writes,0);
 t.race.planCPrimary47={active:true,eventId:'Demo'};assert.throws(t.retry);assert.equal(t.writes,0);
}
console.log('PASS emergency handover preflight, race during freeze, failed writes, lost responses, Drive interruption, idempotent recovery');
