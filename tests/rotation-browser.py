"""Isolated Main and Marshal browser integration. Use a fresh localhost emulator only."""
import os,subprocess,json,urllib.request as http
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sdk=Path(os.environ['NODE_PATH'])/'firebase'
rules=subprocess.check_output(['node','-p',"JSON.stringify(require('./tests/ownership-model.cjs')(require('./firebase_rules_v28.json')))"])
def seed(path,body):
 url='http://127.0.0.1:9902/'+path+'.json?ns=demo-bsara'
 http.urlopen(http.Request(url,method='PUT',data=body,headers={'Authorization':'Bearer owner'})).read()
if json.load(http.urlopen('http://127.0.0.1:9902/.json?ns=demo-bsara')) is not None:
 raise RuntimeError('Use a fresh disposable emulator only')
seed('.settings/rules',rules)
event=dict(eventName='Circuit',scoringFormat='classic_bs',raceResetId='demo',cutoffs=[600000]*2,gateTotals=[10]*2,penaltyRules=[dict(id='p',points=15,name='Pole')],drivers={d:dict(name='Driver '+d,num=str(101+i)) for i,d in enumerate('abcd')})
plan=dict(enabled=True,phase='RACING',version=28,revision=1,assignmentMode='manual',startOrderMode='random',groupCount=2,groups={},orders={},stageOwners={},stages={})
for i,drivers in enumerate(['ab','cd'],1):
 g,ss='G'+str(i),'SS'+str(i)
 plan['groups'][g]=dict(members=list(drivers),status='READY',currentStage=ss,visitIndex=0)
 plan['orders'][g]={ss:dict(order=list(drivers),drawId='seed'+g,drawMethod='MANUAL_EXTERNAL_ORDER')}
 plan['stageOwners'][ss]=g
 plan['stages'][ss]=dict(open=True,included=True)
contest=os.getenv('CONTEST')=='1'
if contest:
 plan['stages']['SS3']=dict(open=True,included=True)
 event['cutoffs'].append(600000)
 event['gateTotals'].append(10)
event['groupRotationV28']=plan
seed('',json.dumps(dict(events={'E':event},controlSessions={'E':dict(activeSessionId='control')},marshalAccessControl={'E':dict(enabled=True,token='training')})).encode())
# All hooks are injected in memory into pages served only by Playwright.
setup="""window.connectFixture=async(uid,si)=>{
 $('eventId').value='E';localStorage.setItem('bs28-test-event-id','E');
 app=firebase.initializeApp({databaseURL:'http://127.0.0.1:9902?ns=demo-bsara',projectId:'demo-bsara',apiKey:'demo'});
 const db=app.database();window.db=db;
 db.useEmulator('127.0.0.1',9902,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:si<0?'password':'anonymous'}}});
 auth={currentUser:{uid,isAnonymous:si>=0}};dbRef=db.ref('events/E');
 data=normalizeData((await dbRef.get()).val());online=true;connectedToServer=true;
 window.snapshot=async(path='events/E')=>(await db.ref(path).get()).val();
 db.ref('.info/connected').on('value',s=>{connectedToServer=s.val()===true});
 window.connected=()=>connectedToServer;
 """
main=setup+"""
 controlSessionOwner=true;
 window.pulse=bs28Pulse;
 window.diag=()=>({bs28CoordinatorWarning,controlSessionId,controlSessionOwner,bs28PulseBusy,online,connectedToServer,planBPilot});
 dbRef.on('value',s=>{data=normalizeData(s.val());bs28WatchInbox();bs28RenderMain()});
 bs28WatchInbox();bs28RenderMain();
}"""
phone=setup+"""
 stage=si;marshalName=uid;localStorage.setItem(marshalNameKey,uid);$('marshalNameInput').value=uid;
 marshalGateRef=db.ref('marshalSessions/E/'+uid);
 await marshalGateRef.set({marshalName:uid,token:'training',enabled:true,marshalSessionId});
 await verifyMarshalSessionOnline();
 bs28StartListeners();render();bs28RenderMarshal();
 window.phone=()=>({live:bs28IsFirebaseLive(),stage,driver:selected(),ready:!$('start').disabled,running:!!running,pending:!!pendingRun,saving:savingResult,info:$('runInfo').textContent,group:$('bs28NextGroup').value});
 window.flush=flushPending;
 window.store=()=>BSARA_OFFLINE_STORE.listAll('E');
}"""
errors=[]
def tab(uid,i):
 t=browser.new_page(viewport={'width':1300 if i<0 else 390,'height':850},service_workers='block')
 t.set_default_timeout(10000)
 t.on('pageerror',lambda e:errors.append((uid,e.stack[:320])))
 t.on('console',lambda msg:print(uid,msg.text[:150]) if 'permission_denied' in msg.text.lower() else None)
 def dialog(d):
  print(uid,d.type,d.message[:105])
  if d.type=='prompt':d.accept(str(prompt[0]))
  else:d.accept()
 t.on('dialog',dialog)
 file='index.html' if i<0 else 'marshal.html'
 html=Path(file).read_text().replace('const planBPilot=false','const planBPilot=true').replace('window.BSARA_MARSHAL_RESERVATIONS_ENABLED=false','window.BSARA_MARSHAL_RESERVATIONS_ENABLED=true')
 mark='async function bs28Pulse()' if i<0 else 'async function bs28SelectSS()'
 html=html.replace(mark,(main if i<0 else phone)+';\n'+mark)
 def route(r):
  path=urlparse(r.request.url).path.lstrip('/')
  f=Path(path)
  if path==file:r.fulfill(body=html,content_type='text/html')
  elif f.name in ('firebase-app-compat.js','firebase-database-compat.js'):r.fulfill(path=sdk/f.name)
  elif f.name=='device.js':r.fulfill(body='window.MainDevice={id:"control",ready:Promise.resolve(false)}',content_type='application/javascript')
  elif path in ('bs28-core.js','bs28-sync.js','bs28-scoring.js') or (path.startswith('mobile/') and f.is_file()):r.fulfill(path=f)
  else:r.fulfill(body='',content_type='application/javascript')
 t.route('**/*',route)
 t.goto('http://localhost/'+file+('' if i<0 else '?event=E&marshal=1&token=training'))
 t.evaluate('a=>connectFixture(...a)',[uid,i])
 if i>=0:t.wait_for_function('phone().live');print(t.evaluate('phone()'))
 return t
prompt=[1]
with sync_playwright() as w:
 browser=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 m=tab('REPLACE_WITH_ORGANIZER_UID',-1);a=tab('alpha',0);b=tab('beta',1)
 def until(check):
  for _ in range(180):
   if check():return
   m.wait_for_timeout(125)
  print(m.evaluate("diag()"),official().get("stageOwners"),m.evaluate("snapshot('marshalStageReservations/E')") and "reserved")
  raise AssertionError("Timeout")
 def admin(name,n=1):
  prompt[0]=n
  m.evaluate("""()=>{const p=[...document.querySelectorAll('summary')].find(e=>e.textContent.includes('Smart Sync')).parentNode;p.open=false;p.open=true;p.dispatchEvent(new Event('toggle'))}""")
  m.wait_for_function("n=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes(n)&&!b.disabled)",arg=name)
  m.evaluate("n=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes(n)&&!b.disabled).click()",name)
  m.wait_for_timeout(250)
 def press(t,selector):
  t.wait_for_function("s=>document.querySelector(s)&&!document.querySelector(s).disabled",arg=selector)
  t.eval_on_selector(selector,'e=>e.click()')
 def link(t,on):
  t.evaluate('v=>v?db.goOnline():db.goOffline()',on)
  t.wait_for_function('v=>connected()===v',arg=on)
 def reserve(t,name,n):
  admin('Approve Plan B for '+name,n)
  t.evaluate("()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('verify SS before')).click()")
  t.wait_for_function("n=>BSARA_OFFLINE_STORE.getReservation('E',n-1).then(v=>!!v)",arg=n)
 def start(t,d):
  t.wait_for_function('d=>phone().driver===d',arg=d)
  press(t,'#start');t.wait_for_function('phone().running')
 def save(t,d):
  press(t,'#stop');press(t,'#confirmStop');press(t,'#saveResult');press(t,'.race-modal-confirm')
  press(t,'.race-modal-ok');t.wait_for_function('!phone().saving')
  print('saved',d,t.evaluate('phone()'))
 reserve(a,'alpha',1);reserve(b,'beta',2)
 start(a,'a');link(a,False);link(b,False);start(b,'c')
 press(a,'[data-add-penalty]');save(a,'a');save(b,'c')
 start(a,'b');start(b,'d');save(a,'b');save(b,'d')
 assert not m.evaluate("snapshot('events/E/results')")
 print('PASS two concurrent groups, disconnect before and during timing')
 link(a,True);link(b,True)
 for t in (a,b):
  until(lambda:t.evaluate("store().then(l=>l.length===2&&l.every(r=>r.status==='synced'))"))
 def official():return m.evaluate("snapshot('events/E/groupRotationV28')")
 def release(n):
  admin('Review first starter • SS'+str(n));admin('Verify and release SS'+str(n))
  until(lambda:not official().get("stageOwners",{}).get("SS"+str(n)))
 def move(t,g,dest):
  t.wait_for_function("g=>Array.from(document.querySelector('#bs28NextGroup').options).some(x=>x.value===g)",arg=g)
  t.eval_on_selector('#bs28NextGroup',"(el,g)=>{el.value=g;el.dispatchEvent(new Event('change'))}",g)
  press(t,'[data-bs28-pick-stage="'+dest+'"]');print('choice',t.evaluate("[phone(),document.querySelector('#bs28SwitchStatus').textContent]"));press(t,'#bs28SwitchButton')
 m.evaluate('pulse()')
 assert official()['stageOwners']=={'SS1':'G1','SS2':'G2'}
 assert m.evaluate("snapshot('events/E/penalties/a/0')")[0]['count']==1
 release(1)
 assert official().get('stageOwners')=={'SS2':'G2'}
 release(2)
 print('PASS admin controls release')
 link(m,False)
 for t in (a,b):t.wait_for_function("document.querySelector('#bs28NextGroup').options.length>=3")
 move(a,'G1','SS3' if contest else 'SS2');move(b,'G2','SS3' if contest else 'SS1')
 until(lambda:len(b.evaluate("snapshot('rotationRequests/E')") or {})==2)
 link(a,False)
 assert not b.evaluate("snapshot('events/E/groupRotationV28/stageOwners')")
 assert a.evaluate('phone().stage')==0 and b.evaluate('phone().stage')==1
 link(m,True)
 if contest:
  link(a,True)
  def requests():return m.evaluate("snapshot('rotationRequests/E')")
  until(lambda:sorted(r['status'] for r in requests().values())==['accepted','rejected'])
  winner=official()['stageOwners']['SS3']
  loser='G1' if winner=='G2' else 'G2'
  assert requests()[winner]['status']=='accepted' and official()['groups'][loser]['status']=='CHOOSING'
  assert 'SS3' not in official()['orders'][loser]
  alt='SS2' if loser=='G1' else 'SS1'
  move(a if loser=='G1' else b,loser,alt)
  until(lambda:official().get('stageOwners')=={'SS3':winner,alt:loser})
  assert not errors,errors
  print('PASS competition for SS3, one accepted, other reassigned safely')
  browser.close()
  raise SystemExit(0)
 until(lambda:official().get("stageOwners")=={"SS1":"G2","SS2":"G1"})
 link(a,True)
 for t,i in [(a,1),(b,0)]:
  t.wait_for_function('i=>phone().stage===i&&phone().live',arg=i)
 print('PASS SS swap',a.evaluate('phone()'),b.evaluate('phone()'))
 reserve(a,'alpha',2);reserve(b,'beta',1)
 orders=official()['orders']
 aa=orders['G1']['SS2']['order'];bb=orders['G2']['SS1']['order']
 print(aa,bb)
 link(a,False);link(b,False)
 start(a,aa[0]);start(b,bb[0]);save(a,aa[0]);save(b,bb[0])
 start(a,aa[1]);start(b,bb[1])
 link(a,True);link(b,True)
 for t in (a,b):assert t.evaluate("phone().running")
 save(a,aa[1]);save(b,bb[1])
 for t in (a,b):
  t.evaluate('flush()')
  until(lambda:t.evaluate("store().then(l=>l.length===4&&l.every(r=>r.status==='synced'))"))
  t.evaluate('flush()')
 print('PASS second round and retry')
 results=m.evaluate("snapshot('events/E/results')")
 records=a.evaluate('store()')+b.evaluate('store()')
 assert len({r['runId'] for r in records})==8
 assert set(results)==set('abcd') and all(len(v)==2 for v in results.values())
 for r in records:
  saved=results[r['driverId']][r['stageIndex']]
  assert saved['runId']==r['runId'] and saved==r['result'],(saved,r['result'])
 assert m.evaluate("snapshot('events/E/penalties/a/0')")[0]['count']==1
 release(1);release(2)
 final=official()
 assert not final.get('stageOwners')
 for group in final['groups'].values():
  assert group['status']=='FINISHED' and group['visitIndex']==2
  assert group['completedStages']=={'SS1':True,'SS2':True}
  assert sum(group['firstDriverCounts'].values())==2 and len(group['firstDriverHistory'])==2
 assert not m.evaluate("snapshot('stageLocks/E')")
 assert not m.evaluate("snapshot('marshalStageReservations/E')")
 assert not errors,errors
 print('PASS 8 distinct matching results, both groups finished, no residual owners, reservations or run locks')
