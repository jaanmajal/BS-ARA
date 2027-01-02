// Read-only comparison. Supply a console export of the published Rules and
// the pre-repair file from main. Never reads or writes event records.
const fs=require('node:fs'),assert=require('node:assert/strict');
const [published,base]=process.argv.slice(2);
if(!published||!base)throw Error('Expected published.json and pre-repair.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const old=read(base),live=read(published),next=require('../firebase_rules_v30.json');
assert.deepEqual(next,read('firebase_rules_v30_copy_paste.txt'));
const root='rules/events/$eventId/',plan=root+'groupRotationV28/';
const newPaths=new Set([root+'cutoffs',...['lastMarshalAction','audit','revision','lateCatchup',
 'groups/$groupId/lastStage','groups/$groupId/visitIndex','groups/$groupId/completedStages'].map(x=>plan+x)]);
const extensions=new Set(['groups/$groupId/status/.write','groups/$groupId/currentStage/.write',
 'processedRequests/$request/.write','stageOwners/$stage/.write','orders/$groupId/$stage/.write',
 'orders/$groupId/$stage/order/$slot/.validate'].map(x=>plan+x));
function check(a,b,path=''){
 for(const key of Object.keys(a)){
  const here=path+key;
  assert(Object.hasOwn(b,key),'Removed '+here);
  if(typeof a[key]==='object')check(a[key],b[key],here+'/');
  else if(a[key]!==b[key]){
   assert(extensions.delete(here),'Unexpected edit '+here);
   assert(b[key].includes(a[key]),'Lost existing rule '+here);
  }
 }
 for(const key of Object.keys(b))if(!Object.hasOwn(a,key))assert(newPaths.delete(path+key),'Unexpected addition '+path+key);
}
check(old,next);
assert.equal(extensions.size+newPaths.size,0);
console.log('PASS six scoped extensions, eight additions, no removed branches or other edits');
const same=require('node:util').isDeepStrictEqual;
if(same(live,old)) console.log('Input matches pre-repair Rules. The Plan A update needs the candidate Rules.');
else if(same(live,next)) console.log('Input matches candidate Rules.');
else throw Error('Unreviewed Rules differences. Hold deployment.');
