// node v30/group-draw.test.cjs — pure draw lifecycle checks; no Firebase or live event data.
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const main=fs.readFileSync('index.html','utf8');
const core=require('../bs28-core.js');
function section(start,end){
  const a=main.indexOf(start),b=main.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'Missing source section: '+start);
  return main.slice(a,b);
}
const helperSource=section('function bs28PreparationGroupRecords(', 'function bs28Show(');
const helperContext=vm.createContext({
  bs28ToArray:value=>Array.isArray(value)?value.map(String):
    value&&typeof value==='object'?Object.entries(value).sort((a,b)=>Number(a[0])-Number(b[0])).map(([,v])=>String(v)):[]
});
vm.runInContext(helperSource,helperContext);
const prepared={G1:['d1','d2','d3'],G2:['d4','d5']};
const leaders={G1:'d1',G2:'d4'};
const plan={
  phase:'SETUP',enabled:false,groupCount:0,revision:1,
  stages:{SS1:{included:true,open:true,cancelled:false},SS2:{included:true,open:true,cancelled:false},SS3:{included:true,open:true,cancelled:false}},
  groups:{},stageOwners:{},orders:{},audit:{}
};
helperContext.bs28CommitOfficialDraw_(plan,prepared,leaders,'manual',1000,'DRAW-TEST-1');
assert.equal(plan.drawStatus,'OFFICIAL');
assert.equal(plan.officialDrawId,'DRAW-TEST-1');
assert.equal(plan.phase,'SETUP');
assert.equal(plan.enabled,false);
assert.equal(plan.assignmentMode,'manual');
assert.deepEqual(JSON.parse(JSON.stringify(plan.preparedGroups)),prepared);
assert.equal(plan.groupCount,2);
assert.deepEqual(Object.keys(plan.groups).sort(),['G1','G2']);
assert.equal(plan.groups.G1.leaderId,'d1');
assert.equal(plan.groups.G2.leaderId,'d4');
assert.deepEqual(Object.keys(plan.groups.G1.members).sort(),['d1','d2','d3']);
assert.equal(plan.groups.G1.status,'PREPARATION');
assert.equal(plan.groups.G1.currentStage,null);
assert.equal(Object.keys(plan.stageOwners).length,0);
assert.equal(Object.keys(plan.orders).length,0);
assert.deepEqual(Object.values(plan.stages).map(x=>x.open),[false,false,false]);
assert.deepEqual(JSON.parse(JSON.stringify(plan.preStartStages)),{G1:'SS1',G2:'SS2'});
assert.equal(plan.audit['official-draw-1000'].action,'CONFIRM_AND_SAVE_OFFICIAL_DRAW');
assert.equal(core.planStatus(plan),'PREPARATION');
assert.deepEqual(core.initialStartingOrder('manual',prepared.G1,{}).order,prepared.G1);
assert.equal(core.initialStartingOrder('manual',prepared.G1,{}).drawMethod,'MANUAL_EXTERNAL_ORDER');
const random=core.initialStartingOrder('random',prepared.G2,{});
assert.equal(random.drawMethod,'FAIR_RANDOM_WEIGHTED');
assert.deepEqual([...random.order].sort(),[...prepared.G2].sort());
const start=section('async function bs28StartRace(){','async function bs28RegisterLate(){');
assert.match(start,/drawStatus!=='OFFICIAL'/);
assert.match(start,/new Set\(selections\.map\(x=>x\.stage\)\)\.size!==selections\.length/);
assert.match(start,/current\.stages\[config\.stage\]\.open=true/);
assert.match(start,/if\(!owners\[stage\]\)current\.stages\[stage\]\.open=false/);
assert.match(start,/current\.enabled=true;current\.phase='RACING'/);
assert.match(start,/current\.scoringFormatLockedAt=now/);
assert.doesNotMatch(start,/setInterval\(|startTimer\(/);
const toggle=section('async function bs28Toggle(stage){','async function bs28CancelStage(stage){');
assert.match(toggle,/!plan\?\.enabled\|\|plan\.phase!=='RACING'/);
assert.match(main,/CLOSED UNTIL START RACE/);
assert.match(main,/CONFIRM &amp; SAVE OFFICIAL DRAW/);
assert.match(main,/id="bs28StartRaceButton" class="start"[^>]*>START RACE/);
const results=fs.readFileSync('results.html','utf8');
assert.match(results,/OFFICIAL GROUP OVERVIEW/);
assert.match(results,/PREPARATION/);
assert.match(results,/STARTING SS/);
const publicGroupRenderer=results.slice(results.indexOf('function bs28RenderPublic'),results.indexOf('function ',results.indexOf('function bs28RenderPublic')+12));
assert.ok(publicGroupRenderer.length>0);
assert.doesNotMatch(publicGroupRenderer,/\.phone|telephone|phoneNumber/i);
console.log('Official draw preparation, leader membership, closed SS, manual/random order, separate Start Race, stage gating and TV overview passed.');
