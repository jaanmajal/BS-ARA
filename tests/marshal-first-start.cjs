'use strict';
// Exercise the shipped online START gate with synthetic snapshots. No network.
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('marshal.html','utf8');
const src=html.slice(html.indexOf("let bs28FirstStartError="),html.indexOf('async function bs28ReleaseUnstartedStageLock'));
assert.ok(src.includes('async function bs28RecordFirstStart'));
const core=require('../bs28-core.js');
const eventId='TEST12',stage='SS1',driverId='105';
const first={source:'MARSHAL_STAGE_LOCK',driverId:'104',runId:'previous',authUid:'phone',marshalSessionId:'session',queuePosition:1,at:123};
async function run(entry,extra={},opts={}){
 const group={members:{104:true,105:true},currentStage:stage,status:'RACING',firstStartByStage:{SS1:entry},...extra};
 const plan={enabled:true,phase:'RACING',stageOwners:{SS1:'G1'},groups:{G1:group},
  stages:{SS1:{included:true,open:true}},orders:{G1:{SS1:{drawId:'G1:SS1:0',order:opts.order||['104','105']}}}};
 const before=structuredClone(plan);
 const owned={eventId,stage,driverId,runId:'new',authUid:'phone',marshalSessionId:'session'};
 const path='events/'+eventId+'/groupRotationV28';
 let writes=0,reads=0;
 const db={ref(key){
  if(key==='stageLocks/TEST12/SS1')return {get:async()=>({val:()=>({status:'running',...owned,...opts.lock})})};
  assert.equal(key,path);
  return {get:async()=>{reads++;return {val:()=>structuredClone(plan)}},
   child(k){assert.equal(k,'groups/G1/firstStartByStage/SS1');return {transaction:async fn=>{
    writes++;
    if(opts.concurrent){group.firstStartByStage.SS1=first;return {committed:false}}
    group.firstStartByStage.SS1=fn(entry);return {committed:true};
   }}}};
 }};
 const ctx=vm.createContext({bs28Core:core,activeEventId:()=>eventId,localStageLock:owned,marshalLinkMode:true,
  marshalAccessRevoked:false,online:true,connectedToServer:true,navigator:{onLine:true},app:{database:()=>db},
  data:{},persist(){},setMsg(){}});
 vm.runInContext(src,ctx);
 const ok=await ctx.bs28RecordFirstStart(driverId,0);
 const error=vm.runInContext('bs28FirstStartError',ctx);
 assert.equal(ok,!opts.reject,error||'Unexpected START decision');
 if(opts.reject)assert.match(error,opts.reject);
 if(entry!==undefined){
   assert.equal(writes,0);assert.deepEqual(plan,before);
   if(ok)assert.deepEqual(ctx.data.groupRotationV28,before);
 }else{
   assert.equal(writes,1);assert.equal(reads,2);
   assert.equal(group.firstStartByStage.SS1.driverId,opts.concurrent?'104':'105');
 }
 if(!ok)assert.equal(ctx.data.groupRotationV28,undefined);
}
(async()=>{
 await run('104');
 await run('105');
 await run('104',{firstDriverHistory:{1:{stage:'SS2',driverId:'105'}}},{order:{0:'105',1:'104'}});
 await run('104',{firstDriverCounts:{104:1}});
 await run('104',{firstDriverHistory:[{stage:'SS1',driverId:'104'}]});
 await run(first);
 await run(undefined);
 await run(undefined,{},{concurrent:true});
 await run('104',{},{lock:{runId:'other'},reject:/START lock/});
 await run('104',{},{order:['105'],reject:/draw/});
 await run('104',{members:['105']},{reject:/draw/});
 await run('104',{firstDriverHistory:[{stage:'SS1',driverId:'105'}]},{reject:/conflict/i});
 await run({source:'MARSHAL_STAGE_LOCK',driverId:'104'},{},{reject:/invalid|no matching/});
 await run('104',{firstDriverCounts:{104:-1}},{reject:/invalid|no matching/});
 assert.throws(()=>vm.runInNewContext(src+";bs28ConfirmedFirstStarter({firstStartByStage:{SS1:'104'}},'SS1')",{bs28Core:core}),/no matching/);
 console.log('PASS Marshal first-start compatibility, unchanged history, lock, draw, conflicts, first write and concurrent START');
})().catch(e=>{console.error(e);process.exitCode=1});
