// Run with node --expose-internals tests/scoring-parity.cjs ../PlanC-Beta3.1.1
// Local-only fixture; extracts the actual UI declarations, never contacts Firebase.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const acorn=require('internal/deps/acorn/acorn/dist/acorn');
const offline=process.argv[2]; if(!offline)throw Error('Supply the extracted Plan C/D directory');
const read=f=>fs.readFileSync(f,'utf8'),engine=read('bs28-scoring.js');
assert.equal(engine,read(path.join(offline,'bs28-scoring.js')));
// Rotation limits are version specific. Compare actual scores and ranking below.
function decls(file){
 const raw=read(file),scripts=file.endsWith('.html')?[...raw.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]):[raw];
 const m={},depths={};for(const code of scripts){if(!code.trim())continue;const tree=acorn.parse(code,{ecmaVersion:'latest',allowAwaitOutsideFunction:true,sourceType:'module'});
 function walk(n,depth){
 if(!n||typeof n!=='object')return;
 function put(name,src){if(depths[name]===undefined||depth<depths[name]){depths[name]=depth;m[name]=src}}
 if(n.type==='FunctionDeclaration')put(n.id.name,code.slice(n.start,n.end));
 if(n.type==='VariableDeclaration')for(const d of n.declarations)if(d.id.type==='Identifier')put(d.id.name,n.kind+' '+code.slice(d.start,d.end)+';');
 for(const k of Object.keys(n)){if(k==='start'||k==='end')continue;const x=n[k];if(Array.isArray(x))for(const y of x)walk(y,depth+1);else if(x&&typeof x==='object')walk(x,depth+1)}
 }walk(tree,0);
}return m;
}
const main=decls('index.html'),marshal=decls('marshal.html'),publicPage=decls('results.html'),c={...decls(path.join(offline,'race.html')),...decls(path.join(offline,'reports.js'))};
function context(d,names,v){
 const ctx=vm.createContext({data:structuredClone(v),input:structuredClone(v),console,memberLines:()=>[],result:(id,s)=>v.results?.[id]?.[s]||null});
 vm.runInContext(engine,ctx);
 vm.runInContext(names.map(n=>{assert(d[n],n);return d[n]}).join('\n'),ctx);
 return ctx;
}
const basic=['legacyPenaltyPoints','SORRCA_PROGRESS_RULE_ID','usesSorrca2024Preset','penaltyItemPoints','sorrCaProgressPoints','sorrCaBonusPenaltyPoints','scoringPenaltyValue','pureTimeAttackItemMinutes','pureTimeAttackPenaltyMinutes','scoringPenaltyValueForFormat','gateTotalForStage'];
const shared=[...basic,'rawElapsedMs','snapshotStagePoints','totalPenaltyTaps','formatRaceDuration','overallReport'];
const live=[...basic,'appliedPenalties','rawElapsedMs','stagePoints','bs28OfficialScoreStage','totalPoints','totalRawTime','totalGatesCleared','gatesClearedForStage','totalPenaltyTaps','totalPenaltyTapCount'];
const pub=[...basic,'result','penaltyItems','sorrCaPointsAgainst','rawTime','stageScoreInputs','stagePoints','bs28ScoreStage','totalPoints','recordedCount','finishStageCount','totalRawTime','gatesClearedForStage','totalGatesCleared','penaltyTapsForStage','totalPenaltyTapCount','overallStatus','driversSorted','allDriverRecords','numericArray','normalizeData'];
const globalCtx=vm.createContext({});vm.runInContext(engine,globalCtx);const S=globalCtx.BS28_SCORING;
let checked=0;
for(const {id:format} of S.formats)for(const preset of S.isSorrca(format)?[false,true]:[false])for(const cancelled of [false,true])for(const unit of S.isPureTimeAttack(format)?['minutes','seconds']:[undefined]){
 const drivers=Object.fromEntries(['a','b','c','d'].map((id,i)=>[id,{num:String(101+i),name:id.toUpperCase()}]));
 const v={drivers,registration:{mode:'solo'},cutoffs:[90000,120000,150000],gateTotals:[10,1,8],scoringFormat:format,penaltyTimeUnit:unit||'seconds',dnfUnclearedGateMinutes:7,sorrCaBonusPoints:-7,penaltyRules:[{id:'p',name:'Pole',points:15},...(preset?[{id:'sorrcca-progress',name:'Progress',points:-2}]:[])],results:{},penalties:{},groupRotationV28:{enabled:true,stages:{SS1:{included:true},SS2:{included:true,cancelled},SS3:{included:true}}}};
 let i=0;for(const id of Object.keys(drivers)){
 const statuses=[['finish','finish','dnf'],['finish','dnf','finish'],['dnf','finish','dns'],['dns','dns','finish']][i];
 v.results[id]={};v.penalties[id]={};
 statuses.forEach((status,s)=>{const ms=status==='finish'?(s===0?31250:47000+i*3000):status==='dnf'?v.cutoffs[s]:0;
 const cleared=status==='finish'?v.gateTotals[s]:status==='dnf'?(s===1?1:4):0;
 v.results[id][s]={status,ms,gatesCleared:cleared,totalGates:v.gateTotals[s]};
 const items=status==='dns'?[]:[{ruleId:'p',name:'Pole',points:15,count:i+1,...(unit?{unit}:{})}];
 if(preset&&status!=='dns')items.push({ruleId:'sorrcca-progress',name:'Progress',points:-2,count:4});
 if(S.isSorrca(format)&&status==='finish')items.push({ruleId:S.bonusGateRuleId,name:preset?'Bonuses':'Bonus Gate',points:preset?-7:10,count:2});
 v.penalties[id][s]=items;
 });i++;
 }
 const a=context(main,[...shared,'appliedPenalties'],v),off=context(c,c.stageIndex487?[...shared,'stageIndex487']:shared,v),m=context(marshal,live,v),p=context(publicPage,pub,v);
 const ar=vm.runInContext('overallReport(input)',a),cr=vm.runInContext('overallReport(input)',off);
 // Plan C 4.8.11 adds a separate empty catch-up table for this fixture.
 if('catchupRows' in cr){assert.equal(JSON.stringify(cr.catchupRows),'[]');delete cr.catchupRows}
 assert.equal(JSON.stringify(ar),JSON.stringify(cr),'PDF '+format);
 const pp=vm.runInContext('allDriverRecords().sort((a,b)=>BS28_SCORING.compareOverall(a,b,data.scoringFormat)).map((r,i,rows)=>({...r,place:BS28_SCORING.overallRank(rows,i,data.scoringFormat)}))',p);
 const keys=['id','total','time','gates','penalties','finishes','dnfs','dns','complete','place'];
 const slim=r=>keys.map(k=>r[k]);
 assert.equal(JSON.stringify(ar.rows.map(slim)),JSON.stringify(pp.map(slim)),'public rank '+format+': '+preset+': '+cancelled);
 for(const row of ar.rows){
  for(let s=0;s<v.cutoffs.length;s++){
   const args=JSON.stringify(row.id)+','+s,ap=vm.runInContext('snapshotStagePoints(data,'+args+')',a);
   assert.equal(vm.runInContext('snapshotStagePoints(data,'+args+')',off),ap);
   assert.equal(vm.runInContext('stagePoints('+args+')',m),ap);
   assert.equal(vm.runInContext('stagePoints('+args+')',p),ap);
   checked++;
  }
  assert.equal(vm.runInContext('totalPoints('+JSON.stringify(row.id)+')',m),row.total);
 }
}
assert.equal(S.parseManualDuration('000137'),97000);assert.equal(S.parseManualDuration('00:01:37.250'),97250);assert.equal(S.formatManualDuration(97250),'00:01:37.250');assert.equal(S.parseManualDuration('00:60:00'),null);
assert(S.manualResultError('classic_bs','finish',0,60000,[]));assert(S.manualResultError('classic_bs','dns',0,60000,[{points:1,count:1}]));assert(!S.manualResultError('classic_bs','finish',1000,60000,[]));
assert(S.manualResultError('sorr_ca_class_1','finish',1000,60000,[{points:15,count:4},{ruleId:S.bonusGateRuleId,points:-10,count:2}]));
assert(!S.manualResultError('sorr_ca_class_1','dnf',60000,60000,[{points:60,count:1}]));
assert(S.singleGateDnf('pure_time_attack',1));assert(!S.singleGateDnf('gate_bs',1));
const legacy={scoringFormat:'classic_bs',penaltyRules:[{id:'old',name:'Touch',seconds:2}],penalties:{a:{0:{ruleId:'old',name:'Touch',seconds:2,count:2}}}};
const normalized=S.normalizeScoringData(legacy);assert.equal(normalized.penalties.a[0][0].points,15);
console.log('PASS '+checked+' stage scores and overall places across Main, Marshal, Public and Plan C/D; seven formats, legacy and SORRCA preset, cancellation, time units, ties, manual validation.');
