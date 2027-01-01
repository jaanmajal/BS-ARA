'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {apply:serverApply}=require('../operations/engine.cjs');
require('../mobile/spark-engine.js');
const clientApply=globalThis.BSARA_SPARK_APPLY;
assert.equal(typeof clientApply,'function','Main/Marshal shared client engine loaded');
const event='ONEWAY-TEST',session='organiser-session';
const organiser={uid:'test-organiser',admin:true};
function fixture(){return {
 events:{[event]:{cutoffs:[60000],drivers:{d1:{name:'Test driver'}},drawLocks:[true],drawOrders:[['d1']]}},
 controlSessions:{[event]:{activeSessionId:session}},
 marshalSessions:{[event]:{}},
 marshalAccessControl:{[event]:{enabled:true,token:'test-token'}},
 stageLocks:{[event]:{}},
 marshalStageReservations:{[event]:{}}
}}
function exercise(label,apply){
 const root=fixture();
 const call=(mode,version=0)=>apply(root,organiser,{action:'mode',event,session,mode,version});
 const first=call('B',0);
 assert.equal(first.state.mode,'B',label+' permits A -> B');
 assert.equal(first.state.version,1,label+' increments version once');
 const repeat=call('B',1);
 assert.equal(repeat.unchanged,true,label+' accepts repeated B idempotently');
 assert.equal(repeat.state.version,1,label+' does not increment on repeated B');
 assert.throws(()=>call('A',1),/Plan B is permanent for this event/,label+' rejects B -> A');
 assert.equal(root.raceModes[event].mode,'B',label+' retains B after rejected rollback');
 assert.equal(root.raceModes[event].version,1,label+' retains original version');
 assert.throws(()=>apply(root,{uid:'marshal-1',anonymous:true},{action:'mode',event,session:'marshal-session',mode:'A',version:1}),/Active Main session required|Plan B is permanent|Session no longer authorised/,label+' rejects non-organiser rollback');
 for(const lock of [{planCPrimary47:{active:true}},{planCFreeze484:{takeoverId:'t'}}]){
   Object.assign(root.events[event],lock);
   const before=JSON.stringify(root);
   assert.throws(()=>call('B',1),/Plan C handover/);
   assert.throws(()=>apply(root,{uid:'phone',anonymous:true},{action:'sync',event,session:'s'}),/Plan C handover/);
   assert.equal(JSON.stringify(root),before);
   delete root.events[event].planCPrimary47;
 }
}
exercise('Trusted server engine',serverApply);
exercise('Main/Marshal shared client engine',clientApply);
for(const [label,apply] of [['Trusted server engine',serverApply],['Main/Marshal shared client engine',clientApply]]){
 const root=fixture();
 root.events[event].drawLocks=[];
 root.events[event].drawOrders=[];
 root.events[event].groupRotationV28={enabled:true};
 const result=apply(root,organiser,{action:'mode',event,session,mode:'B',version:0});
 assert.equal(result.state.mode,'B',label+' allows Plan B with Group Rotation enabled');
 assert.equal(root.raceModes[event].mode,'B',label+' persists Group Rotation Plan B mode');
}
const rules=JSON.parse(fs.readFileSync('firebase_rules_v28.json','utf8')).rules;
const modeRule=rules.raceModes?.$eventId;
assert.ok(modeRule,'Firebase rules define raceModes');
assert.match(modeRule['.read'],/auth\.token\.firebase\.sign_in_provider == 'anonymous'/);
assert.match(modeRule['.write'],/auth\.uid == 'cs3Papt9wmcoTCD92Vggf0xcvX02'/);
assert.match(modeRule['.write'],/data\.child\('mode'\)\.val\(\) != 'B'/);
assert.match(modeRule['.write'],/newData\.child\('mode'\)\.val\(\) == 'B'/);
const ui=fs.readFileSync('mobile/race-operations.js','utf8');
assert.match(ui,/Plan A · Locked/);
assert.match(ui,/Plan B is permanent for this event/);
assert.match(ui,/This change is permanent for this event and cannot be reversed/);
const main=fs.readFileSync('index.html','utf8');
const marshal=fs.readFileSync('marshal.html','utf8');
assert.match(main,/mobile\/spark-engine\.js\?v=planbauto-20270101/);
assert.match(marshal,/mobile\/spark-engine\.js\?v=planbauto-20270101/);
assert.match(main,/mobile\/marshal-reservations\.js\?v=manualb2-20270101/);
assert.match(marshal,/mobile\/marshal-reservations\.js\?v=manualb2-20270101/);
assert.ok(fs.readFileSync('marshal-sw.js','utf8').includes("CACHE_NAME=CACHE_PREFIX+'v23.1'"),'Marshal service worker cache version is refreshed');
assert.ok(marshal.includes('MARSHAL v23.1'),'Marshal shows the refreshed shell version');
require('./marshal-first-start.cjs');
require('./marshal-release.cjs');
// Includes Plan C timer recovery on unsaved stops.
require('./plan-c-marshal-release.cjs');
require('./plan-c-transfer-r5.cjs');
require('./plan-c-marshal-manual-time.cjs');
console.log('PASS: server + client engines enforce one-way Plan B; repeats are idempotent; Firebase rule and Main/Marshal UI/cache are aligned.');
require('./menu-browser.cjs');
require('./event-manager.cjs');
