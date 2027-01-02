const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('../mobile/marshal-replay.js');require('../mobile/marshal-reservations.js');
const {replay,assignment,sameVisit}=BSARA_REPLAY,R=BSARA_MARSHAL_RESERVATIONS;
async function test(){
 const v={drivers:{d:{}},results:{},penalties:{},raceResetId:'one',drawLocks:[true],drawOrders:[['d']]};
 const r={schema:3,eventId:'E',stageIndex:0,driverId:'d',authUid:'M',sessionId:'S',runId:'original',...assignment(v,0),result:{runId:'original',status:'finish',ms:12},penalties:[{count:1}]};
 const writes=[],claims=[];let ack=0,fail=true;
 const c={event:'E',uid:'M',session:'S',ready:()=>true,read:async()=>v,normalize:x=>x??null,equal:require('node:util').isDeepStrictEqual,
 claim:async x=>claims.push(x.runId),create:async (path,value)=>{let [k,d,s]=path.split('/');v[k][d]??={};assert.equal(v[k][d][s],undefined);v[k][d][s]=value;writes.push(path);if(fail){fail=false;throw Error('offline')}},
 release:async()=>{},ack:async()=>ack++};
 await assert.rejects(replay(r,c),/offline/);assert.equal(ack,0);
 await replay(r,c);await replay(r,c);
 assert.deepEqual(claims,['original','original']);assert.deepEqual(writes,['penalties/d/0','results/d/0']);assert.equal(ack,2);
 await assert.rejects(replay({...r,penalties:[]},c),e=>e.review);
 await assert.rejects(replay({...r,result:{...r.result,ms:1}},c),e=>e.review);
 await assert.rejects(replay(r,{...c,session:'other'}));
 await assert.rejects(replay(r,{...c,ready:()=>false}));
 await assert.rejects(replay({...r,epoch:'old'},c),e=>e.review);
 const visit={...r,status:'active',reservationId:'visit',drivers:{d:true}};
 assert.equal(R.issue(visit,{...visit,authUid:'Z'}),undefined);
 assert.ok(R.valid(visit,'E',0,'M','S','d',v));assert.ok(!R.valid(visit,'E',0,'M','S','x',v));
 const summary={proofs:{d:R.proof(r.result,r.penalties)},pending:0,conflicts:0,reservationId:'visit',sessionId:'S',runs:{d:'original'}};
 assert.ok(!R.complete(v,visit,{...summary,conflicts:1}));assert.ok(R.complete(v,visit,summary));
 v.groupRotationV28={enabled:true,stageOwners:{SS1:'G'},orders:{G:{SS1:{drawId:'a',order:['d']}}}};
 const cached={...r,...assignment(v,0)};v.groupRotationV28.orders.G.SS1.drawId='b';assert.ok(!sameVisit(cached,v));
 const handlers={},base='https://example.test/BS-ARA/';
 vm.runInNewContext(fs.readFileSync(require.resolve('../marshal-sw.js'),'utf8'),{URL,self:{location:{href:base+'marshal-sw.js'},addEventListener:(key,f)=>handlers[key]=f}});
 for(const path of ['index.html','registration.html','results.html','rules.html','mobile/app.js','other/marshal.html'])handlers.fetch({request:{url:base+path,method:'GET',mode:'navigate'},respondWith:()=>assert.fail(path)});
 console.log('PASS: interrupted replay, original lock, duplicate, penalties, conflict, auth, idle, reset, reservation, draw, SW isolation');
}
test().catch(e=>{console.error(e);process.exitCode=1});
