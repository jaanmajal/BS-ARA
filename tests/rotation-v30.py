"""Isolated Main and Marshal browser integration. Use a fresh localhost emulator only."""
import os,json,urllib.request as http
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sdk=Path(os.environ['NODE_PATH'].split(':')[0])/'firebase'
rules=Path('firebase_rules_v30.json').read_bytes()
def seed(path,body):
 url='http://127.0.0.1:9902/'+path+'.json?ns=demo-bsara'
 http.urlopen(http.Request(url,method='PUT',data=body,headers={'Authorization':'Bearer owner'})).read()
if json.load(http.urlopen(http.Request('http://127.0.0.1:9902/.json?ns=demo-bsara',headers={'Authorization':'Bearer owner'}))) is not None:
 raise RuntimeError('Use a fresh disposable emulator only')
seed('.settings/rules',rules)
event=dict(eventName='Circuit',scoringFormat='classic_bs',raceResetId='demo',cutoffs=[600000]*2,gateTotals=[10]*2,penaltyRules=[dict(id='p',points=15,name='Pole')],drivers={d:dict(name='Driver '+d,num=str(101+i)) for i,d in enumerate('abcd')})
plan=dict(enabled=True,phase='RACING',version=28,revision=1,assignmentMode='manual',startOrderMode='random',groupCount=2,groups={},orders={},stageOwners={},stages={})
for i,drivers in enumerate(['ab','cd'],1):
 g,ss='G'+str(i),'SS'+str(i)
 plan['groups'][g]=dict(members=dict.fromkeys(drivers,True),status='READY',currentStage=ss,visitIndex=0)
 plan['orders'][g]={ss:dict(order=list(drivers),drawId='seed'+g,drawMethod='MANUAL_EXTERNAL_ORDER')}
 plan['stageOwners'][ss]=g
 plan['stages'][ss]=dict(open=True,included=True)
contest=os.getenv('CONTEST')=='1'
if contest:
 plan['stages']['SS3']=dict(open=True,included=True)
 event['cutoffs'].append(600000)
 event['gateTotals'].append(10)
event['groupRotationV28']=plan
seed('',json.dumps(dict(events={'CAMP-77':event},controlSessions={'CAMP-77':dict(activeSessionId='control')},marshalAccessControl={'CAMP-77':dict(enabled=True,token='training')})).encode())
# All hooks are injected in memory into pages served only by Playwright.
setup="""window.connectFixture=async(uid,si)=>{
 window.BSARA_OPERATIONS_READY=true;
 $('eventId').value='CAMP-77';localStorage.setItem('bs28-test-event-id','CAMP-77');
 app=firebase.initializeApp({databaseURL:'http://127.0.0.1:9902?ns=demo-bsara',projectId:'demo-bsara',apiKey:'demo'});
 const db=app.database();window.db=db;
 db.useEmulator('127.0.0.1',9902,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:si<0?'password':'anonymous'}}});
 auth={currentUser:{uid,getIdToken:async()=>uid,isAnonymous:si>=0}};dbRef=db.ref('events/CAMP-77');
 data=normalizeData((await dbRef.get()).val());online=true;connectedToServer=true;
 window.snapshot=async(path='events/CAMP-77')=>(await db.ref(path).get()).val();
 db.ref('.info/connected').on('value',s=>{connectedToServer=s.val()===true});
 window.connected=()=>connectedToServer;
 """
main=setup+"""
 controlSessionOwner=true;
 window.pulse=bs28Pulse;
 window.diag=()=>({bs28CoordinatorWarning,controlSessionId,controlSessionOwner,bs28PulseBusy,online,connectedToServer});
 dbRef.on('value',s=>{data=normalizeData(s.val());bs28WatchInbox();bs28RenderMain()});
 bs28WatchInbox();bs28RenderMain();
}"""
phone=setup+"""
 stage=si;marshalName=uid;localStorage.setItem(marshalNameKey,uid);$('marshalNameInput').value=uid;
 marshalGateRef=db.ref('marshalSessions/CAMP-77/'+uid);
 await marshalGateRef.set({marshalName:uid,token:'training',enabled:true,marshalSessionId});
 await verifyMarshalSessionOnline();
 bs28StartListeners();render();bs28RenderMarshal();
 window.phone=()=>({busy:bs28Submitting,owners:bs28Plan()?.stageOwners,msg:$('bs28SwitchStatus').textContent,live:bs28IsFirebaseLive(),stage,driver:selected(),ready:!$('start').disabled,running:!!running,pending:!!pendingRun,saving:savingResult,info:$('runInfo').textContent,group:$('bs28NextGroup').value});
 window.flush=flushPending;
 window.store=()=>BSARA_OFFLINE_STORE.listAll('CAMP-77');
}"""
errors=[]
dialogs=[]
def tab(uid,i):
 t=browser.new_page(viewport={'width':1300 if i<0 else 390,'height':850},service_workers='block')
 t.set_default_timeout(10000)
 t.on('pageerror',lambda e:errors.append((uid,e.stack[:320])))
 t.on('console',lambda msg:print(uid,msg.text[:180]) if msg.type in ('warning','error') else None)
 def dialog(d):
  dialogs.append(d.message)
  print(uid,d.type,d.message[:105])
  if d.type=='prompt':d.accept(str(prompt[0]))
  else:d.accept()
 t.on('dialog',dialog)
 file='index.html' if i<0 else 'marshal.html'
 html=Path(file).read_text().replace('<script src="mobile/race-operations.js">','<script>window.BSARA_OPERATIONS_READY=true</script><script src="mobile/race-operations.js">')
 mark='async function bs28Pulse()' if i<0 else 'async function bs28SelectSS()'
 html=html.replace(mark,(main if i<0 else phone)+';\n'+mark)
 def route(r):
  path=urlparse(r.request.url).path.lstrip('/')
  f=Path(path)
  if path==file:r.fulfill(body=html,content_type='text/html')
  elif f.name in ('firebase-app-compat.js','firebase-database-compat.js'):r.fulfill(path=sdk/f.name)
  elif f.name=='device.js':r.fulfill(body='window.MainDevice={id:"control",ready:Promise.resolve(false)}',content_type='application/javascript')
  elif path in ('bs28-core.js','bs28-sync.js','bs28-coordinator.js','bs28-scoring.js') or (path.startswith('mobile/') and f.is_file()):r.fulfill(path=f)
  else:r.fulfill(body='',content_type='application/javascript')
 t.route('**/*',route)
 t.on('pageerror',lambda e:print('pageerror',e))
 t.goto('http://127.0.0.1:9902/'+file+('' if i<0 else '?event=CAMP-77&marshal=1&token=training'))
 t.evaluate('a=>connectFixture(...a)',[uid,i])
 t.evaluate('RaceOps.observe()')
 if i>=0:t.wait_for_function('phone().live');print(t.evaluate('phone()'))
 return t
prompt=[1]
with sync_playwright() as w:
 browser=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox','--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'])
 if os.getenv('MAIN'):
  seed('events/CAMP-77/results/a/0',b'{"status":"finish","ms":1010}')
  seed('events/CAMP-77/penalties/a/0',b'[{"name":"gate","count":2}]')
  m=tab('cs3Papt9wmcoTCD92Vggf0xcvX02',-1)
  def read():
   return json.load(http.urlopen('http://127.0.0.1:9902/events/CAMP-77.json?ns=demo-bsara'))
  def wait_count(n):
   m.wait_for_function("n=>snapshot().then(v=>v.cutoffs.length===n)",arg=n)
   for _ in range(50):
    if len(read()["cutoffs"])==n:break
    m.wait_for_timeout(100)
   assert len(read()['cutoffs'])==n
  for width in (1300,390):
   m.set_viewport_size(dict(width=width,height=840))
   before=read()
   m.eval_on_selector('#addStage','el=>el.click()')
   wait_count(3)
   assert read()['groupRotationV28']['stages']['SS3']['open'] is False
   m.reload()
   m.evaluate("connectFixture('cs3Papt9wmcoTCD92Vggf0xcvX02',-1)")
   m.wait_for_function("!document.querySelector('#removeStage').disabled")
   if width==1300:
    for path,record in [('stageLocks/CAMP-77/SS3',b'{"runId":"active"}'),('events/CAMP-77/planCFreeze484',b'{"active":true}')]:
     seed(path,record)
     dialogs.clear()
     m.eval_on_selector('#removeStage','el=>el.click()')
     for _ in range(60):
      if any('Could not remove' in d for d in dialogs):break
      m.wait_for_timeout(100)
     assert 'Could not remove' in dialogs[-1],dialogs
     assert len(read()['cutoffs'])==3
     seed(path,b'null')
    print('PASS lock and Firebase permission failure')
   m.eval_on_selector('#removeStage','el=>el.click()')
   wait_count(2)
   m.reload()
   m.evaluate("connectFixture('cs3Papt9wmcoTCD92Vggf0xcvX02',-1)")
   after=read()
   for item in (before,after):
    for key in ('audit','revision'):item['groupRotationV28'].pop(key,None)
   assert before==after,(before,after)
   assert m.eval_on_selector('#removeStage','el=>el.disabled')
   print('PASS Add, refresh, remove, refresh, used-stage guard',width)
  seed('events/CAMP-77/groupRotationV28/lateCatchup',b'{"a":{"SS2":{"status":"REQUIRED","groupId":"G1"}}}')
  button='#bs28HomeCatchup button'
  m.wait_for_selector(button,state='attached')
  for width in (390,1300):
   m.set_viewport_size(dict(width=width,height=840))
   assert m.eval_on_selector(button,"el=>el.disabled&&getComputedStyle(el).backgroundColor==='rgb(71, 85, 105)'")
  seed('events/CAMP-77/groupRotationV28/stageOwners/SS2',b'null')
  seed('events/CAMP-77/groupRotationV28/groups/G2/currentStage',b'null')
  m.wait_for_function('s=>!document.querySelector(s).disabled',arg=button)
  for width in (390,1300):
   m.set_viewport_size(dict(width=width,height=840))
   assert m.eval_on_selector(button,"el=>el.textContent==='SCHEDULE'&&getComputedStyle(el).backgroundColor==='rgb(18, 96, 187)'&&getComputedStyle(el).color==='rgb(255, 255, 255)'")
  m.eval_on_selector(button,'el=>el.click()')
  for _ in range(80):
   if read()['groupRotationV28']['stageOwners'].get('SS2')=='Ca':break
   m.wait_for_timeout(100)
  assert read()['groupRotationV28']['stageOwners'].get('SS2')=='Ca'
  assert not errors,errors
  print('PASS schedule and disabled styles, assignment')
  browser.close()
  raise SystemExit(0)
 m=tab('cs3Papt9wmcoTCD92Vggf0xcvX02',-1);a=tab('alpha',0);b=tab('beta',1)
 def until(check):
  for _ in range(180):
   if check():return
   m.wait_for_timeout(125)
  print(m.evaluate("diag()"),a.evaluate("phone()"),b.evaluate("phone()"))
  raise AssertionError("Timeout")
 def press(t,selector):
  t.wait_for_function("s=>document.querySelector(s)&&!document.querySelector(s).disabled",arg=selector)
  t.eval_on_selector(selector,'e=>e.click()')
 def link(t,on):
  t.evaluate('v=>v?db.goOnline():db.goOffline()',on)
  t.wait_for_function('v=>connected()===v',arg=on)
 link(m,False)
 seed('events/CAMP-77/results',json.dumps({d:{str(i//2):dict(status='finish',ms=1200)} for i,d in enumerate('abcd')}).encode())
 def remote():return json.load(http.urlopen('http://127.0.0.1:9902/events/CAMP-77/groupRotationV28.json?ns=demo-bsara'))
 until(lambda:not remote().get('stageOwners'))
 print('PASS release')
 def move(t,g,dest,submit=True):
  t.wait_for_function("g=>Array.from(document.querySelector('#bs28NextGroup').options).some(x=>x.value===g)",arg=g)
  t.eval_on_selector('#bs28NextGroup',"(el,g)=>{el.value=g;el.dispatchEvent(new Event('change'))}",g)
  press(t,'[data-bs28-pick-stage="'+dest+'"]');print('choice',t.evaluate("[phone(),document.querySelector('#bs28SwitchStatus').textContent]"))
  if submit:press(t,'#bs28SwitchButton')

 for t in (a,b):t.wait_for_function("document.querySelector('#bs28NextGroup').options.length>=3")
 if os.getenv('PLANB'):
  seed('raceModes/CAMP-77',b'{"mode":"B","version":1}')
  a.wait_for_function("RaceOps.modeB()")
  move(a,'G1','SS2')
  req="snapshot('rotationRequests/CAMP-77/G1').then(r=>r?.status)"
  until(lambda:a.evaluate(req)=='pending')
  assert not remote().get('stageOwners')
  link(m,True)
  m.wait_for_function('RaceOps.modeB()')
  m.evaluate('pulse()')
  until(lambda:a.evaluate(req)=='accepted')
  assert remote()['stageOwners']=={'SS2':'G1'} and remote()['orders']['G1']['SS2']['order']
  print('PASS Plan B request, Main approval, phone confirmation')
  browser.close()
  raise SystemExit(0)
 move(a,'G1','SS3' if contest else 'SS2',False)
 move(b,'G2','SS3' if contest else 'SS1',False)
 for t in (a,b):t.eval_on_selector('#bs28SwitchButton','el=>el.click()')
 until(lambda:len(remote().get('stageOwners',{}))==(1 if contest else 2))
 for t in (a,b):t.wait_for_function('!phone().busy')
 saved=remote()
 assert not m.evaluate('connected()') and not errors,errors
 assert len(saved['processedRequests'])==(1 if contest else 2)
 for ss,gid in saved['stageOwners'].items():
  g=saved['groups'][gid]
  assert g['currentStage']==ss and g['visitIndex']==1
  assert sorted(saved['orders'][gid][ss]['order'])==sorted(g['members'])
 a.reload()
 a.evaluate("connectFixture('alpha',0)")
 assert a.evaluate("snapshot('events/CAMP-77/groupRotationV28')")==saved
 print('PASS two phones with Main offline and refresh',saved['stageOwners'])
 browser.close()
