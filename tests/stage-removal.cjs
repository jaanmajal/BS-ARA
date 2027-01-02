'use strict';
// Exercise the production guards without starting the page or any network.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('index.html','utf8');
const ctx={bs28Core:require('../bs28-core.js')};
for(const [start,end] of [['bs28UsablePlan','function bs28Plan('],['bs28RawArray','async function bs28RemoveLastStage(']]){
 const from=source.indexOf('function '+start+'(');
 vm.runInNewContext(source.slice(from,source.indexOf(end,from)),ctx);
}
const plan={phase:'RACING',enabled:true,revision:1,groups:{A:{members:{d:true},firstDriverCounts:{d:2}}},stages:{SS1:{open:true},SS2:{open:false}}};
const event={cutoffs:[123,456],gateTotals:[8,10],results:{d:[{status:'finish'}]},penalties:{d:[[{count:2}]]},groupRotationV28:plan};
const remove=e=>ctx.bs28BuildLastStageRemoval(e,1,'SS2',99);
for(const change of [
 e=>e.results.d.push({status:'dns'}),e=>e.penalties.d.push([{count:1}]),
 e=>e.drawLocks={1:true},e=>e.drawOrders={1:['d']},e=>e.gateTotals.pop(),
 (e,p)=>p.stages.SS2.open=true,(e,p)=>p.audit={open:{action:'OPEN_SS',stage:'SS2'}},
 (e,p)=>p.stageOwners={SS2:'A'},(e,p)=>p.preStartStages={A:'SS2'},
 (e,p)=>p.orders={A:{SS2:{order:['d']}}},(e,p)=>p.groups.A.lastStage='SS2',
 (e,p)=>p.groups.A.completedStages={SS2:true},(e,p)=>p.groups.A.firstStartByStage={SS2:{driverId:'d'}},
 (e,p)=>p.lateCatchup={d:{SS2:{status:'DONE'}}}
]){
 const e=structuredClone(event);e.groupRotationV28.stages.SS2.cancelled=true;
 change(e,e.groupRotationV28);const before=structuredClone(e);
 assert.equal(remove(e),null);assert.deepEqual(e,before);
}
for(const key of ['groupRotationV28','groupDrawDraftV28']){
 const e=structuredClone(event);delete e.groupRotationV28;e[key]=plan;
 const next=JSON.parse(JSON.stringify(remove(e)));
 assert.deepEqual(next.cutoffs,[123]);assert.deepEqual(next.gateTotals,[8]);
 assert.deepEqual(next[key].groups,plan.groups);
 assert.deepEqual(next.results,event.results);assert.deepEqual(next.penalties,event.penalties);
 assert.deepEqual(next[key].stages,{SS1:plan.stages.SS1});
 assert.equal(remove(next),null);
}
console.log('PASS 14 removal blocks and 2 valid configurations with history preserved');
