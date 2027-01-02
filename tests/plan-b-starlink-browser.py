"""Plan B Starlink browser integration: Main-coordinated SS requests and automatic result sync."""
import os,subprocess,json,urllib.request as http,atexit,select
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

sdk=Path(os.environ['NODE_PATH'].split(':')[0])/'firebase'
rules=subprocess.check_output(['node','tests/plan-b-starlink-fixture.cjs'])
def seed(path,body):
 url='http://127.0.0.1:9000/'+path+'.json?ns=demo-bsara'
 http.urlopen(http.Request(url,method='PUT',data=body,headers={'Authorization':'Bearer owner','Content-Type':'application/json'}),timeout=15).read()
def read_event():
 # Read the committed state independently of all three browser caches.
 return json.load(http.urlopen('http://127.0.0.1:9000/events/CAMP-77.json?ns=demo-bsara',timeout=5))
if json.load(http.urlopen('http://127.0.0.1:9000/.json?ns=demo-bsara',timeout=15)) is not None:
 raise RuntimeError('Use a fresh disposable emulator only')
seed('.settings/rules',rules)
event=dict(eventName='Starlink test',scoringFormat='modified_bs',raceResetId='demo',
 cutoffs=[600000,600000],gateTotals=[10,10],
 penaltyRules=[dict(id='p',points=15,name='Pole')],
 drivers={d:dict(name='Driver '+d,num=str(101+i)) for i,d in enumerate('ab')})
plan=dict(enabled=True,phase='RACING',version=28,revision=1,assignmentMode='manual',
 startOrderMode='random',groupCount=1,
 groups={'G1':dict(type='GROUP',members={'a':True,'b':True},status='CHOOSING',currentStage=None,visitIndex=0,completedStages={})},
 orders={},stageOwners={},stages={'SS1':dict(open=True,included=True),'SS2':dict(open=True,included=True)})
plan_a=os.getenv('PLAN_A')=='1'
if plan_a:
 plan['groups']['G1'].update(status='READY',currentStage='SS1',members={'a':True,'b':True})
 plan['stageOwners']={'SS1':'G1'}
 plan['orders']={'G1':{'SS1':dict(drawId='G1:SS1:0',order=['a','b'],createdAt=12345)}}
event['groupRotationV28']=plan
seed('',json.dumps(dict(
 events={'CAMP-77':event},
 controlSessions={'CAMP-77':dict(activeSessionId='control')},
 marshalAccessControl={'CAMP-77':dict(enabled=True,token='training')}
)).encode())

bridge_env={**os.environ,'FIREBASE_DATABASE_EMULATOR_PORT':'9000'}
bridge=subprocess.Popen(['node','tests/operations-bridge.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=bridge_env)
atexit.register(lambda: bridge.terminate() if bridge.poll() is None else None)
setup="""window.connectFixture=async(uid,si)=>{
 $('eventId').value='CAMP-77';localStorage.setItem('bs28-test-event-id','CAMP-77');
 app=firebase.initializeApp({databaseURL:'http://127.0.0.1:9000?ns=demo-bsara',projectId:'demo-bsara',apiKey:'demo'});
 const db=app.database();window.db=db;
 db.useEmulator('127.0.0.1',9000,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:si<0?'password':'anonymous'}}});
 const bounded=(promise,label)=>Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error(label+' timed out')),10000))]);
 auth={currentUser:{uid,getIdToken:async()=>uid,isAnonymous:si>=0}};dbRef=db.ref('events/CAMP-77');
 const connection=new Promise(resolve=>db.ref('.info/connected').on('value',s=>{connectedToServer=s.val()===true;online=connectedToServer;if(connectedToServer)resolve(true);}));
 await bounded(connection,'Firebase emulator connection');
 data=normalizeData((await bounded(dbRef.get(),'event read')).val());
 window.snapshot=async(path='events/CAMP-77')=>Promise.race([db.ref(path).get().then(s=>s.val()),new Promise((_,reject)=>setTimeout(()=>reject(new Error('snapshot timed out: '+path)),5000))]);
 window.connected=()=>connectedToServer;
 """
main=setup+"""
 controlSessionOwner=true; // controlSessionId is already set by the mocked MainDevice.id.
 window.pulse=bs28Pulse;
 window.diag=()=>({controlSessionId,controlSessionOwner,bs28PulseBusy,online,connectedToServer,canWrite:bs28CanWrite(),pending:hasPendingForEvent(),status:$('handoverStatus').textContent});
 dbRef.on('value',s=>{data=normalizeData(s.val());bs28WatchInbox();bs28RenderMain()});
 bs28WatchInbox();bs28RenderMain();
}"""
phone=setup+"""
 stage=0;marshalName=uid;localStorage.setItem(marshalNameKey,uid);$('marshalNameInput').value=uid;
 // Exercise the same explicit identity-save action required on a real Marshal phone.
 $('saveMarshalName').click();
 marshalGateRef=db.ref('marshalSessions/CAMP-77/'+uid);
 await marshalGateRef.set({marshalName:uid,token:new URLSearchParams(location.search).get('token'),enabled:true,marshalSessionId});
 if(!await bounded(verifyMarshalSessionOnline(),'Marshal session verification'))throw new Error('Marshal session verification failed');
 bs28StartListeners();render();bs28RenderMarshal();
 marshalGateRef.on('value',snap=>{startSession=snap.val();updateMarshalStart()});
 await bounded(outboxStatus(),'Marshal outbox readiness');
 window.phone=()=>({stage,driver:selected(),ready:!$('start').disabled,running:!!running,
  pending:!!pendingRun,saving:savingResult,order:bs28Plan()?.orders?.G1?.[bs28Core.ss(stage)]?.order||[],
  group:bs28Plan()?.groups?.G1?.status,currentStage:bs28Plan()?.groups?.G1?.currentStage,live:bs28IsFirebaseLive(),
  visitIndex:bs28Plan()?.groups?.G1?.visitIndex,msg:$('bs28SwitchStatus').textContent,
  startSession:!!startSession,outboxEvent:startOutboxEvent,locksReady:bs28LiveLocksReady,planReady:bs28LivePlanReady,resultsEvent:bs28ResultsEvent,gate:marshalStartState(selected(),stage),
   liveLocks:bs28Locks,localStageLock,activeLock:startSession?.activeLock||null,
   starting:bs28Starting,flushing,replaying,marshalName,storedMarshalName:localStorage.getItem(marshalNameKey),startHandler:typeof $('start').onclick,pilot:window.RaceOps?.pilot?.(),modeB:window.RaceOps?.modeB?.(),reservationsEnabled:window.BSARA_MARSHAL_RESERVATIONS_ENABLED,
   localResult:data.results?.[selected()]?.[stage]||null,liveResult:bs28LiveResults?.[selected()]?.[stage]||null,
  drivers:Object.keys(data.drivers||{}),draw:drawOrderState(stage),marshalReady:window.BS28_MARSHAL_READY,
  selected:$('driver').value,options:Array.from($('driver').options).map(o=>({value:o.value,text:o.text})),
  marshalName,marshalLinkMode,marshalSessionVerified,bs28Starting,flushing,replaying,releasing,
  localStageLock,activeLock:startSession?.activeLock||null,stageLockStored:localStorage.getItem(stageLockLocalKey('CAMP-77')),
  sync:$('syncMsg').textContent,blocked:window.RaceOps?.blocked?.(),groupRotationActive:bs28IsActive(),
  scoringFormat:data.scoringFormat,formatValid:!!BS28_SCORING.normalizeFormat(data.scoringFormat),
  planCFreeze:data.planCFreeze484||null,planCPrimary:data.planCPrimary47||null,
  localPlanC:localStorage.getItem('planC-primary:CAMP-77'),
  checkedVisit,sharedVisit:bs28ReadSharedVisit(),visitTarget:visitTarget?{key:visitTarget.key,order:visitTarget.order,error:visitTarget.error}:null});
 window.flush=flushPending;window.store=()=>Promise.race([BSARA_OFFLINE_STORE.listAll('CAMP-77'),new Promise((_,reject)=>setTimeout(()=>reject(new Error('offline store timed out')),5000))]);
}"""
errors=[]
def tab(uid,i):
 t=browser.new_page(viewport={'width':1300 if i<0 else 390,'height':850},service_workers='block')
 t.set_default_timeout(12000)
 t.on('requestfailed',lambda q:print('REQUEST FAILED',uid,q.url,q.failure,flush=True) if '127.0.0.1' in q.url or 'firebaseio' in q.url else None)
 t.on('pageerror',lambda e:errors.append((uid,e.stack[:400])))
 t.on('console',lambda msg:print(uid,msg.text[:180]) if msg.type in ('warning','error') else None)
 def dialog(d):
  print(uid,d.type,d.message[:100])
  if d.type=='prompt':d.accept('1')
  else:d.accept()
 t.on('dialog',dialog)
 file='index.html' if i<0 else 'marshal.html'
 html=Path(file).read_text().replace('<script src="mobile/race-operations.js">','<script>window.BSARA_OPERATIONS_READY=true</script><script src="mobile/race-operations.js">')
 mark='async function bs28Pulse()' if i<0 else 'async function bs28SelectSS()'
 html=html.replace(mark,(main if i<0 else phone)+';\n'+mark)
 def route(r):
  parsed=urlparse(r.request.url)
  if parsed.hostname in ('127.0.0.1','localhost') and parsed.port==9000:
   print('EMULATOR REQUEST',uid,r.request.method,parsed.geturl(),flush=True)
   return r.continue_()
  path=parsed.path.lstrip('/')
  if path=='raceOperations':
   if r.request.method=='OPTIONS':return r.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST','access-control-allow-headers':'authorization,content-type'})
   bridge.stdin.write(json.dumps([uid,r.request.post_data_json])+'\n');bridge.stdin.flush()
   ready,_,_=select.select([bridge.stdout],[],[],15)
   if not ready:return r.fulfill(status=504,json={'error':'Local operations bridge timed out'},headers={'access-control-allow-origin':'*'})
   line=bridge.stdout.readline()
   if not line:return r.fulfill(status=502,json={'error':'Local operations bridge exited'},headers={'access-control-allow-origin':'*'})
   out=json.loads(line)
   print('service',uid,r.request.post_data_json.get('action'),out.get('error','ok'))
   return r.fulfill(status=409 if 'error' in out else 200,json=out,headers={'access-control-allow-origin':'*'})
  f=Path(path)
  if path==file:r.fulfill(body=html,content_type='text/html')
  elif f.name in ('firebase-app-compat.js','firebase-auth-compat.js','firebase-database-compat.js'):r.fulfill(path=sdk/f.name)
  elif f.name=='device.js':r.fulfill(body='window.MainDevice={id:"control",ready:Promise.resolve(false)}',content_type='application/javascript')
  elif path in ('bs28-core.js','bs28-sync.js','bs28-scoring.js') or (path.startswith('mobile/') and f.is_file()):r.fulfill(path=f)
  else:r.fulfill(body='',content_type='application/javascript')
 t.route('**/*',route)
 token=json.load(http.urlopen(http.Request('http://127.0.0.1:9000/marshalAccessControl/CAMP-77/token.json?ns=demo-bsara',headers={'Authorization':'Bearer owner'})))
 t.goto('http://127.0.0.1/'+file+('' if i<0 else '?event=CAMP-77&marshal=1&token='+token))
 t.evaluate('a=>connectFixture(...a)',[uid,i])
 t.evaluate('RaceOps.observe()')
 t.wait_for_function('connected()===true',timeout=15000)
 if i>=0:t.wait_for_function('phone().live===true',timeout=15000) if 'live' in t.evaluate('Object.keys(phone())') else None
 return t

with sync_playwright() as w:
 # CI-only: Chrome 161 blocks the test page's loopback Firebase emulator under Local Network Access checks.
 browser=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox','--disable-features=LocalNetworkAccessChecks'])
 m=tab('cs3Papt9wmcoTCD92Vggf0xcvX02',-1)
 p=tab('marshal-1' if plan_a else 'old-phone',0)
 def until(check,label='condition'):
  for _ in range(100):
   try:
    if check():return
   except Exception:pass
   m.wait_for_timeout(125)
  print('TIMEOUT',label,p.evaluate('phone()'),errors)
  raise AssertionError('Timeout: '+label)
 def press(t,selector):
  t.wait_for_function('s=>document.querySelector(s)&&!document.querySelector(s).disabled',arg=selector)
  t.eval_on_selector(selector,'e=>e.click()')
 def link(t,on):
  t.evaluate('v=>v?db.goOnline():db.goOffline()',on)
  t.wait_for_function('v=>connected()===v',arg=on)
 def start(driver):
  p.eval_on_selector('#driver',"(el,d)=>{el.value=d;el.dispatchEvent(new Event('change',{bubbles:true}))}",driver)
  try:
   p.wait_for_function('d=>phone().driver===d&&phone().ready',arg=driver)
  except Exception:
   print('START DEBUG',p.evaluate('phone()'))
   raise
  press(p,'#start')
  try:
   p.wait_for_function('phone().running',timeout=5000)
  except Exception:
   print('START AFTER CLICK DEBUG',p.evaluate('phone()'),flush=True)
   print('START BUTTON',p.locator('#start').evaluate('(e)=>({disabled:e.disabled,text:e.textContent,gate:e.dataset.gate})'),flush=True)
   print('START STATUS',p.locator('#syncMsg').inner_text() if p.locator('#syncMsg').count() else '',flush=True)
   print('RUN INFO',p.locator('#runInfo').inner_text() if p.locator('#runInfo').count() else '',flush=True)
   print('REMOTE LOCKS',p.evaluate("Promise.all([snapshot('stageLocks/CAMP-77'),snapshot('marshalSessions/CAMP-77/marshal-1')])"),flush=True)
   print('PLAN B AUTH DATA',p.evaluate("Promise.all(['rotationRequests/CAMP-77','events/CAMP-77/groupRotationV28','marshalStageReservations/CAMP-77','marshalAccessControl/CAMP-77','raceModes/CAMP-77'].map(x=>snapshot(x)))"),flush=True)
   print('PAGE TEXT',p.locator('body').inner_text()[-2500:],flush=True)
   raise
 def save(driver,offline=False):
  si=p.evaluate('phone().stage')
  press(p,'#stop');press(p,'#confirmStop');press(p,'#saveResult')
  press(p,'.race-modal-confirm');press(p,'.race-modal-ok')
  p.wait_for_function('!phone().saving')
  p.wait_for_function('d=>store().then(rows=>rows.some(r=>r.driverId===d&&r.stageIndex===phone().stage))',arg=driver)
  if not offline:
   p.wait_for_function("async()=>{const locks=await snapshot('stageLocks/CAMP-77');const session=await snapshot('marshalSessions/CAMP-77/marshal-1');return !locks?.['SS'+(phone().stage+1)]&&!session?.activeLock}",timeout=10000)
  if offline:
   row=p.evaluate('d=>store().then(rows=>rows.find(r=>r.driverId===d&&r.stageIndex===phone().stage))',driver)
   assert row['status']!='synced',row
   assert not p.evaluate('phone().ready'),'No remaining driver is eligible after saving the final SS1 run'
  else:
   p.wait_for_function('d=>store().then(rows=>rows.some(r=>r.driverId===d&&r.stageIndex===phone().stage&&r.status==="synced"))',arg=driver)
   until(lambda:len(read_event().get("results",{}).get(driver,[]))>si and read_event()["results"][driver][si],"server result "+driver)
 def move(group,stage):
  p.wait_for_function('g=>Array.from(document.querySelector("#bs28NextGroup").options).some(o=>o.value===g)',arg=group)
  p.eval_on_selector('#bs28NextGroup',"(el,g)=>{el.value=g;el.dispatchEvent(new Event('change'))}",group)
  press(p,'[data-bs28-pick-stage="'+stage+'"]')
  press(p,'#bs28SwitchButton')
  owner_check="snapshot('events/CAMP-77/groupRotationV28').then(x=>x.stageOwners?.[%s]===%s)"%(json.dumps(stage),json.dumps(group))
  until(lambda:m.evaluate(owner_check), 'Main accepted '+group+' '+stage)
  until(lambda:p.evaluate("phone().currentStage===%s&&phone().order.length===2"%json.dumps(stage)), 'Marshal received official order')
  order=m.evaluate("snapshot('events/CAMP-77/groupRotationV28').then(x=>x.orders.G1[%s].order)"%json.dumps(stage))
  assert set(order)=={'a','b'},order
  return order
 def handover(uid,old_uid):
  p.eval_on_selector('#stageSelect',"(el)=>{el.value='0';el.dispatchEvent(new Event('change',{bubbles:true}))}")
  until(lambda:p.evaluate("!document.getElementById('requestHandover').hidden"),'handover available on assigned SS')
  assert not p.evaluate("phone().ready")
  assert m.evaluate("snapshot('rotationRequests/CAMP-77/G1').then(x=>x?.authUid||null)")==old_uid
  # The current version uses the PIN takeover dialog instead of a Main transfer inbox.
  p.click('[data-tab="Groups"]')
  p.click('#requestHandover')
  p.locator('#stageLockAdminPin').fill(os.environ['BSARA_EMULATOR_PIN'])
  p.click('.stage-lock-admin-button')
  until(lambda:m.evaluate("snapshot('rotationRequests/CAMP-77/G1').then(x=>x?.authUid||null)")==uid,'takeover saved')
  until(lambda:p.evaluate("phone().ready"),'replacement is ready')
  p.click('[data-tab="Timer"]')
 if plan_a:
  link(m,False)
  for driver in ['a','b']:
   start(driver)
   if driver=='a':press(p,'[data-add-penalty]')
   p.wait_for_timeout(300)
   save(driver)
   assert read_event()['results'][driver][0]['status']=='finish'
  before=read_event()
  assert before['penalties']['a'][0][0]['count']==1
  until(lambda:read_event()['groupRotationV28']['groups']['G1']['status']=='CHOOSING','release')
  p.eval_on_selector('#bs28NextGroup',"(el)=>{el.value='G1';el.dispatchEvent(new Event('change'))}")
  press(p,'[data-bs28-pick-stage="SS2"]')
  press(p,'#bs28SwitchButton')
  until(lambda:read_event()['groupRotationV28'].get('stageOwners',{}).get('SS2')=='G1','draw')
  until(lambda:p.evaluate('phone().stage===1&&phone().ready'),'SS2 ready')
  order=read_event()['groupRotationV28']['orders']['G1']['SS2']['order']
  for driver in order:
   start(driver);p.wait_for_timeout(300);save(driver)
  until(lambda:read_event()['groupRotationV28']['groups']['G1']['status']=='FINISHED','finished')
  final=read_event()
  assert final['groupRotationV28']['orders']['G1']['SS2']['order']==order
  assert set(final['groupRotationV28']['groups']['G1']['firstStartByStage'])=={'SS1','SS2'}
  assert final['penalties']==before['penalties'] and not m.evaluate('connected()')
  assert len({r['runId'] for row in final['results'].values() for r in row})==4
  assert final['groupRotationV28']['groups']['G1']['visitIndex']==2
  assert not errors,errors
  print('PASS Plan A Main offline, four timed saves, penalty, official next SS and completion')
  browser.close()
  raise SystemExit(0)
 m.wait_for_selector('#raceOperations',state='attached')
 m.wait_for_function('RaceOps.modeLoaded()',timeout=15000)
 m.click('[data-tab="Control"]')
 m.click('[data-panel="planArea"]')
 assert m.locator('#raceOperations [data-mode="B"]').is_disabled()
 m.locator('#raceOperations button:text-is("Pause Event")').click()
 until(lambda:m.evaluate('RaceOps.paused()'),'paused')
 original=read_event()
 m.click('#raceOperations [data-mode="B"]')
 until(lambda:m.evaluate('RaceOps.modeB()'),'Main switched to Plan B')
 assert m.evaluate('RaceOps.paused()')
 assert original==read_event()
 assert m.evaluate("snapshot('marshalAccessControl/CAMP-77/token').then(x=>!!x&&x!=='training')")

 assert m.locator('#raceOperations [data-mode="A"]').is_disabled()
 p.close()
 p=tab('marshal-1',0)
 until(lambda:p.evaluate('RaceOps.modeB()'),'new link received Plan B')
 assert p.evaluate('RaceOps.paused()&&!phone().ready')
 m.locator('#raceOperations button:text-is("Resume Event")').click()
 until(lambda:p.evaluate('!RaceOps.paused()'),'resumed')
 print('PASS pause, switch to B, new link and resume')
 order1=move('G1','SS1')
 print('Plan B first official order',order1)
 start(order1[0]);save(order1[0])
 # Replacement Marshal joins mid-stage. No redraw, no first-starter reset.
 prior=p
 until(lambda:bool(read_event().get('results',{}).get(order1[0])),'first result committed')
 before=read_event()
 p=tab('marshal-2',0)
 p.wait_for_function("RaceOps.modeB()&&phone().currentStage==='SS1'&&phone().order.length===2")
 handover('marshal-2','marshal-1')
 until(lambda:prior.evaluate("!phone().ready&&!phone().sharedVisit"),'old session revoked')
 after=read_event()
 assert before['results']==after['results'] and before.get('penalties')==after.get('penalties')
 assert before['groupRotationV28']['orders']==after['groupRotationV28']['orders']
 assert before['groupRotationV28']['groups']==after['groupRotationV28']['groups']
 assert before['groupRotationV28']['stageOwners']==after['groupRotationV28']['stageOwners']
 assert p.evaluate("phone().driver")==order1[1],'next unsaved driver must be selected'
 assert p.evaluate("!phone().running"),'handover must not start a timer'
 print('PASS replacement phone can resume SS1 with the original order, first start and results',flush=True)
 start(order1[1]);link(p,False);save(order1[1],offline=True)
 assert not read_event()['results'].get(order1[1]),'offline result reached Firebase before reconnection'
 link(p,True)
 try:p.evaluate("Promise.race([flush(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('flush timed out after 20s')),20000))])")
 except Exception as e:
  print('FLUSH FAILED',str(e),p.evaluate('phone()'),p.evaluate('store()'),errors);raise
 until(lambda:p.evaluate("store().then(rows=>rows.some(r=>r.driverId===%s&&r.stageIndex===0&&r.status==='synced'))"%json.dumps(order1[1])),'offline result automatically synced')
 until(lambda:m.evaluate("snapshot('events/CAMP-77/results').then(x=>!!x?.a?.[0]&&!!x?.b?.[0])"),'both official results')
 m.evaluate("Promise.race([pulse(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Main pulse timed out after 15s')),15000))])")
 until(lambda:m.evaluate("snapshot('events/CAMP-77/groupRotationV28').then(x=>!x.stageOwners?.SS1&&x.groups.G1.status==='CHOOSING'&&x.groups.G1.visitIndex===1)"),'Main auto-advanced completed group')
 order2=move('G1','SS2')
 print('Plan B next official order',order2)
 assert m.evaluate("snapshot('marshalStageReservations/CAMP-77')") is None
 assert m.evaluate("snapshot('raceModes/CAMP-77').then(x=>x.mode==='B')") is True
 # Reproduce a legacy, partially timed Pure Time Attack draw. Emulator only.
 prior.close();p.close()
 ids='abcdefghi'
 first=before['groupRotationV28']['groups']['G1']['firstStartByStage']['SS1'].copy()
 first.update(driverId='a',runId='past-a')
 plan.update(groups={'G1':dict(type='GROUP',members={d:True for d in ids},status='READY',currentStage='SS1',
  visitIndex=0,firstStartByStage={'SS1':first})},stageOwners={'SS1':'G1'},
  orders={'G1':{'SS1':dict(drawId='G1:SS1:0',order=list(ids),createdAt=123456)}},
  stages={'SS1':dict(open=True,included=True),'SS2':dict(open=False,included=True),
          'SS3':dict(open=False,included=False,cancelled=True)})
 event.update(scoringFormat='pure_time_attack',raceResetId='legacy',cutoffs=[600000]*3,gateTotals=[10]*3,
  drivers={d:dict(name='Driver '+d,num=str(101+i)) for i,d in enumerate(ids)},
  results={d:[dict(status='finish',ms=30000,at=234567,runId='past-'+d)] for d in ids[:3]})
 seed('rotationRequests/CAMP-77',b'null')
 seed('events/CAMP-77',json.dumps(event).encode())
 p=tab('marshal-3',0)
 p.wait_for_function("RaceOps.modeB()&&phone().order.length===9&&phone().currentStage==='SS1'")
 handover('marshal-3',None)
 assert p.evaluate("phone().driver==='d'&&phone().options.length===6&&!phone().running"),p.evaluate('phone()')
 start('d')
 assert m.evaluate("snapshot('stageLocks/CAMP-77/SS1').then(x=>x.driverId==='d'&&x.authUid==='marshal-3'&&x.status==='running')")
 after=read_event()
 assert after['results']==event['results']
 assert after['groupRotationV28']['orders']['G1']['SS1']['order']==list(ids)
 assert after['groupRotationV28']['groups']['G1']['firstStartByStage']['SS1']==first
 print('PASS legacy Pure Time Attack SS1, 9 drivers, 3 results, 6 remaining, #104 starts on replacement phone',flush=True)
 assert not errors,errors
 print('PASS Plan B: Marshal selects SS, Main generates driver order, results queue offline and sync on reconnect, Main releases the group, next SS is selectable.')
 browser.close()
