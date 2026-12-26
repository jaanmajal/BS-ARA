"""Local Playwright test. Run from repo root. No Firebase SDK or credentials."""
import os,re
from pathlib import Path
from playwright.sync_api import sync_playwright
src=Path('marshal.html').read_text()
assert "window.BSARA_MARSHAL_RESERVATIONS_ENABLED=false" in src
names=['localVisit','acquireStageLock','bs28ValidateStart','bs28RecordFirstStart','bs28ConfirmedFirstStarter']
code='\n'.join(re.search(r'^(?:async )?function '+n+r'\(.*?^}',src,re.S|re.M)[0] for n in names)
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 t=b.new_page(viewport={'width':360,'height':800})
 t.route('**/*',lambda r:r.fulfill(body='<div id="host"></div>',content_type='text/html'))
 t.goto('http://localhost/simulation')
 for f in ['bs28-core.js','mobile/marshal-flow.js','mobile/marshal-replay.js','mobile/marshal-reservations.js','mobile/marshal-offline-store.js']:t.add_script_tag(path=f)
 t.evaluate("""()=>{window.BSARA_MARSHAL_RESERVATIONS_ENABLED=true}""")
 result=t.evaluate("""async()=>{
 let localStageLock=null,bs28FirstStartError='',connectedToServer=false,online=false;
 const marshalLinkMode=true,marshalSessionVerified=true,marshalAccessRevoked=false,
 auth={currentUser:{uid:'u'}},marshalSessionId='S',activeEventId=()=> 'E',expiredMarshal=()=>false,
 flushing=true,replaying='previous',result=()=>null,stageLockLocalKey=()=> 'test-lock',
 clone=structuredClone,setMsg=()=>{},alert=()=>{},persist=()=>{},bs28IsActive=()=>true,
 bs28Core=BS28,bs28Plan=()=>data.groupRotationV28,order=['a','b','c'],
 data={groupRotationV28:{enabled:true,phase:'RACING',assignmentMode:'manual',stageOwners:{SS1:'G'},
 groups:{G:{members:order,currentStage:'SS1',status:'READY'}},stages:{SS1:{included:true,open:true}},
 orders:{G:{SS1:{drawId:'draw',order}}}}};
 """+code+"""
 const store=BSARA_OFFLINE_STORE;
 const visit={...BSARA_REPLAY.assignment(data,0),drivers:{a:true,b:true,c:true},authUid:'u',sessionId:'S',eventId:'E',reservationId:'visit',stageIndex:0};
 await store.saveReservation(visit);
 if(await acquireStageLock('other',0)||await acquireStageLock('a',1))throw Error('outside roster');
 for(const [i,d] of order.entries()){
  online=connectedToServer=i>0;
  if(!await bs28ValidateStart(d,0)||!await acquireStageLock(d,0)||!await bs28RecordFirstStart(d,0))throw Error('blocked '+d+bs28FirstStartError);
  const runId=localStageLock.runId;
  await store.putPending({...visit,driverId:d,runId,result:{runId,status:['finish','dnf','dns'][i],at:Date.now()},penalties:i===0?[{count:2}]:[]});
  localStageLock=null;
  if(await acquireStageLock(d,0))throw Error('duplicate');
 }
 const rows=await store.listAll('E'),first=await store.getMeta('first-start:E:SS1:visit');
 if(first.driverId!=='a'||data.groupRotationV28.groups.G.firstDriverHistory.length!==1)throw Error('first starter');
 data.groupRotationV28.orders.G.SS1.drawId='other';
 if(await bs28ValidateStart('a',0))throw Error('stale visit');
 BSARA_FLOW.render(document.querySelector('#host'),{plan:'B',stage:0,group:'G',reserved:true,roster:order,rows});
 return [new Set(rows.map(x=>x.runId)).size,document.body.innerText,document.documentElement.scrollWidth]
 }""")
 assert result[0]==3 and 'Return to base' in result[1] and result[2]<=360,result
 print('PASS',result)
 b.close()
