'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('marshal.html','utf8'),store=fs.readFileSync('mobile/marshal-offline-store.js','utf8');
const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)};
require('../bs28-scoring.js');require('../mobile/spark-engine.js');
const row=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])).runs.find(x=>x.status==='conflict'):
 {eventId:'DEMO',id:'saved',driverId:'D',stageIndex:1,epoch:'',status:'conflict',authUid:'phone',sessionId:'s',runId:'attempt',result:{status:'finish',runId:'attempt',at:42,ms:3010,marshalName:'M',source:'timer'},penalties:[]};
const ev={scoringFormat:'pure_time_attack',cutoffs:[300000,300000],gateTotals:[1,1],drivers:{[row.driverId]:{name:'Test'}},results:{[row.driverId]:{1:{...row.result,ms:2450}}}};
let disk=structuredClone(row),clears=0;
const ctx=vm.createContext({normalizePenaltyList:v=>v||[],sameValue:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
 RESULT_STORE:'runs',open:async()=>({transaction:()=>({objectStore:()=>({get:()=>structuredClone(disk),put:v=>disk=structuredClone(v)})})}),
 transactionDone:async()=>{},requestResult:async v=>v,clone:structuredClone});
vm.runInContext(slice(html,'function conflictPair','function showConflictButton')+slice(store,'async function keepFirebase','async function markConflict'),ctx);
(async()=>{
 const original=JSON.stringify(ev),shown=ctx.conflictPair(row,ev),review=ctx.reviewFile(row);
 assert.equal(review.runs.length,1);assert.equal(review.event,row.eventId);
 const r=review.runs[0];assert(!r.sessionId&&!r.authUid);assert.equal(r.result.ms,3010);
 BSARA_VALIDATE45(ev,r.stageIndex,r.result,r.penalties);
 assert.throws(()=>ctx.conflictPair(row,{...ev,raceResetId:'new'}));
 const opts={ready:()=>true,read:async()=>ev,find:async()=>disk,archive:o=>ctx.keepFirebase(row,o),clear:()=>clears++};
 await assert.rejects(ctx.keepOfficial(row,shown,{...opts,ready:()=>false}),/online/);
 await assert.rejects(ctx.keepOfficial(row,{...shown,penalties:[{}]},opts),/changed/);
 await assert.rejects(ctx.keepOfficial(row,shown,{...opts,find:async()=>null}),/changed/);
 assert.equal(clears,0);assert.equal(disk.status,'conflict');
 await ctx.keepOfficial(row,shown,opts);
 assert.equal(clears,1);assert.equal(disk.result.ms,3010);assert.equal(disk.resolution.official.result.ms,2450);
 assert(disk.receipt.keptOfficial);assert.equal(disk.status,'synced');assert.equal(JSON.stringify(ev),original);
 await assert.rejects(ctx.keepOfficial(row,shown,opts),/changed/);
 console.log('PASS one-run review export, Main validation, stale comparison, offline guard, local archive and unchanged official score');
})().catch(e=>{console.error(e);process.exitCode=1});
