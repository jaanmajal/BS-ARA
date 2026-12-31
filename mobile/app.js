(()=>{
'use strict';
const $=id=>document.getElementById(id), body=document.body, marshal=body.classList.contains('marshal-view');
const phone=matchMedia('(max-width: 800px), (max-width: 960px) and (pointer: coarse) and (max-height: 540px)'), params=new URLSearchParams(location.search);
const paths={
 Home:'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
 Drivers:'M15 20v-2c0-5-12-5-12 0v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M16 4q6 3 0 7 M18 14q4 1 3 6',
 Race:'M5 21V4m0 1c7-5 8 5 15 0v10c-7 5-9-5-15 0',
 Results:'M3 20V10h6v10m0 0V4h6v16m0 0v-7h6v7M2 20h20',
 Control:'M4 6h16M4 12h16M4 18h16',
 Timer:'M10 2h4M12 2v3m6 2 2-2M12 9v5l3 1M12 5a8 8 0 1 0 .01 0',
 Penalties:'M4 4h16v16H4ZM8 12h8m-4-4v8',
 Groups:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
 Event:'M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2M3 9h18M8 2v4m8-4v4M8 14h2m4 0h2',
 Connect:'M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-3 8 0M12 20v-1'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
const add=(tag,id,html)=>{const e=document.createElement(tag);e.id=id;e.innerHTML=html;return e};
const tabs=marshal?['Timer','Penalties','Groups','Event']:['Home','Drivers','Race','Results','Control'];
const nav=add('nav','araDock',tabs.map(k=>'<button type="button" data-tab="'+k+'">'+icon(k)+'<span>'+k+'</span></button>').join(''));
nav.setAttribute('aria-label',marshal?'Marshal navigation':'Main navigation');
const select=k=>nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===k?'page':'false'));
const top=()=>window.scrollTo({top:0,behavior:'instant'});
let go;
if(!marshal){
 // Keep the existing panels mounted. Navigation only changes what is visible.
 const setup=$('nwOpen')?.closest('section');
 if(!setup)return;
 setup.classList.add('araSetup');
 const menu={
  Home:[],
  Drivers:[['mainDriverRegistration','Driver registration','Register drivers and manage the race list'],['lateDriverRegistrationPanel','Late driver registration','Add late arrivals to an existing group']],
  Race:[
   ['bs28Panel','Groups & stages','Group draw, assignments and SS status'],
   ['marshalStageManagement','Marshals','Access, stage locks and approvals'],
   ['manualInputPanel','Manual entry','Record a driver result'],
   ['stageGateSetup','Stage setup','Time limits and gates'],
   ['penaltyPanel','Penalty rules','Points, time and scoring'],
   ['orderCard','Correct draw order','Review and correct a saved order']],
  Results:[
   ['mainLeaderboardPanel','Live standings','Driver and team rankings'],
   ['eventRecoveryPanel','Corrections','Review results and conflicts'],
   ['publishArea','Publish results','Import results from the laptop'],
   ['a4Reports','Reports','Printable lists and results'],
   ],
  Control:[
   ['eventSettingsPanel','Event Manager','Find, switch or archive events'],
   ['planArea','Race plan','Plan A online or Plan B smart sync'],
   ['eventUtilitiesPanel','Backup & recovery','Data, imports, recovery inbox and diagnostics'],
   ['handoverArea','Plan C handover','Transfer registration or race control to the laptop'],
   ['luckyDrawPanel','Lucky draw','Prizes and draw controls']]
 };
 const homeCatchupStyle=add('style','araHomeCatchupStyle','#bs28HomeCatchup{margin:14px 0;padding:14px;border:1px solid #b77928;border-radius:12px;background:#2b2115;color:#f6e7c9}#bs28HomeCatchup h2{margin:0 0 8px;color:#ffd18a;font-size:16px}#bs28HomeCatchup .bs28-stage{margin:8px 0;padding:10px;border:1px solid #765326;border-radius:9px;background:#382b1b}#bs28HomeCatchup button{min-height:40px;margin-top:8px}');
 const entry=(key,title,desc,attr)=>'<button type="button" '+attr+'="'+key+'"><span>'+title+'<small>'+desc+'</small></span><b aria-hidden="true">›</b></button>';
 const dash=add('div','araHome','<div class="araHero"><small>RACE OVERVIEW</small><strong id="araTitle"></strong><span id="araDate"></span><div class="araStats"><button type="button" data-go="Drivers"><b id="araCount"></b><span id="araUnit"></span></button><button type="button" data-go="Race" data-target="stageGateSetup"><b id="araStages"></b>Stages</button></div></div><div id="bs28HomeCatchup" class="araHomeCatchup" hidden></div><h2>Race day</h2><div class="araRows">'+
  [['Race','bs28Panel','Groups & stages','See who is on each SS'],['Results','mainLeaderboardPanel','Live standings','Check scores and positions'],['Drivers','mainDriverRegistration','Drivers','Registration and check-in'],['Control','eventSettingsPanel','Switch event','My Events and organiser sign-in']].map(([tab,id,label,hint])=>entry(tab,label,hint,'data-go').replace('<button ','<button data-target="'+id+'" ')).join('')+'</div>');
 const heading=add('div','araHeading',''),choices=add('nav','araTools','');
 choices.setAttribute('aria-label','Section tools');choices.className='araRows';
 const plan=add('section','planArea',''),publish=add('section','publishArea','');
 const handover=add('section','handoverArea','<details class="stationBox"><summary>Before the race · Registration</summary><p>Open Registration Centre, then choose Laptop handover for sync, exports and reconciliation.</p><button type="button">Open Registration Centre</button><p role="status"></p></details><div id="raceTransfer"></div>');
 handover.querySelector('button').onclick=()=>{
  const b=$('openCentre');
  if(!b||b.hidden||b.disabled){
   handover.querySelector('[role=status]').textContent='Connect as the active organiser to open Registration Centre.';return;
  }
  handover.querySelector('[role=status]').textContent='';b.click();
 };
 if($('pubPanel'))publish.append($('pubPanel'));
 const badge=add('div','araPlanBadge','Checking plan…');
 setup.before(badge);
 $('mainScoringFormatBanner').before(dash,heading,choices,plan,handover,publish);
 if(typeof bs28RenderMain==='function')bs28RenderMain();
 const source=$('mainDriverRegistration');
 function update(){
  const d=source.dataset;
  $('araTitle').textContent=d.raceTitle||$('eventId').value||'Event setup';
  $('araDate').textContent=d.raceDate||'';
  $('araCount').textContent=d.raceDrivers||'0';$('araStages').textContent=d.raceStages||'0';$('araUnit').textContent=d.raceUnit||'Drivers';
 }
 new MutationObserver(update).observe(source,{attributes:true,attributeFilter:['data-race-title','data-race-date','data-race-drivers','data-race-unit']});update();
 const titles={Drivers:'Drivers',Race:'Race control',Results:'Results',Control:'Station control'};
 const all=Object.values(menu).flat();
 const sectionFor=id=>Object.keys(menu).find(k=>menu[k].some(row=>row[0]===id));
 let active='Home',current='';
 function show(tab,target){
  if(!menu[tab])return;
  const rows=menu[tab],picked=rows.find(([key])=>key===target)||(rows.length===1?rows[0]:null);
  const id=picked?.[0]||'';
  active=tab;current=id;body.dataset.araTab=tab;select(tab);
  for(const [key] of all)$(key)?.classList.toggle('araAway',key!==id);
  heading.replaceChildren();choices.replaceChildren();
  if(picked&&rows.length>1){
   const back=add('button','','‹  '+titles[tab]);back.type='button';back.onclick=()=>go(tab);
   heading.append(back,document.createTextNode(picked[1]));
  }else heading.textContent=titles[tab]||'';
  if(!picked)choices.innerHTML=rows.map(([k,label,hint])=>entry(k,label,hint,'data-panel')).join('');
  if(!picked)return;
  const detail=$(id)?.querySelector('details[data-main-section]');
  if(detail)detail.open=true;
  if(id==='publishArea'&&$('pubPanel'))$('pubPanel').open=true;
 }
 go=(tab,target)=>{show(tab,target);top()};
 choices.onclick=e=>{const key=e.target.closest('[data-panel]')?.dataset.panel;if(key)go(active,key)};
 dash.onclick=e=>{const btn=e.target.closest('[data-go]');if(btn)go(btn.dataset.go,btn.dataset.target)};
 document.addEventListener('toggle',e=>{
  if(!e.target.matches?.('details[data-main-section][open]'))return;
  const id=e.target.parentElement.id,tab=sectionFor(id);
  if(tab&&current!==id)show(tab,id);
 },true);
 window.addEventListener('pageshow',e=>{if(e.persisted)show(active,current)});
 show('Home');
 body.classList.add('stationMain');

}else{
 const panel=$('marshalConnectionPanel');if(!panel)return;
 const current=params.get('event');
 const join=add('div','araJoin','<form><small>MARSHAL ACCESS</small><h2>'+(current?'Switch event':'Join your event')+'</h2><label for="araLink">Paste the full Marshal link from Main Control</label><input id="araLink" type="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste Marshal link here" required><button type="submit">Open event →</button><p role="alert"></p></form>');
 join.style.cssText='margin:12px 0;padding:14px;text-align:left';
 const launcher=!params.get('token')&&!current;
 const mount=()=>panel.querySelector('summary').after(join);
 if(launcher)$('marshalScoringFormatBanner').before(join);
 else mount();
 if(/; wv\)/.test(navigator.userAgent)&&current){
   join.innerHTML='<small>SWITCH EVENT</small><p>In the Android APK, use Android Back → Event menu, then paste your new Marshal link.</p>';
 }
 // Only offer links previously verified on this device. Firebase checks the token again on entry.
 const prefix='bs28-test-marshal-session-verified:';
 async function savedEvents(){
   const form=join.querySelector('form');if(!form)return;
   join.querySelector('.savedEvents')?.remove();
   const list=add('div','','<h2>Saved events</h2>');
   list.className='savedEvents';
   const saved=[];
   try{
     for(const key of Object.keys(localStorage)){
       if(!key.startsWith(prefix))continue;
       const id=key.slice(prefix.length);
       if(!/^[a-zA-Z0-9-]{1,80}$/.test(id)||id===current)continue;
       try{const v=JSON.parse(localStorage.getItem(key));if(v?.token)saved.push({id,...v})}catch{}
     }
   }catch{}
   if(!saved.length)return;
   form.before(list);
   let instance;
   try{instance=firebase.app('bs28-test-marshal-auth')}catch{}
   let ready=Promise.resolve(false);
   if(instance&&navigator.onLine){
     const auth=instance.auth();
     ready=auth.currentUser?Promise.resolve(true):params.has('choose')?
       auth.signInAnonymously().then(()=>true,()=>false):ready;
   }
   for(const {id,token} of saved.sort((a,b)=>b.verifiedAt-a.verifiedAt)){
     const button=document.createElement('button');
     button.type='button';button.style.overflowWrap='anywhere';
     button.textContent='Rejoin · '+id;list.append(button);
     button.onclick=()=>{
       const url=new URL(location.pathname,location.origin);
       url.search=new URLSearchParams({event:id,marshal:'1',token});
       $('araLink').value=url.href;
       form.requestSubmit();
       $('araLink').value='';
     };
     ready.then(async ok=>{
       if(!ok)return;
       const db=instance.database();
       const [access,finish,offset]=await Promise.all(['marshalAccessControl/'+id+'/enabled','events/'+id+'/marshalFinishedAt','.info/serverTimeOffset'].map(path=>db.ref(path).once('value')));
       const end=Number(finish.val()),expired=end>0&&Date.now()+Number(offset.val()||0)>=end+86400000;
       button.disabled=expired||access.val()!==true;
       button.textContent=(expired?'Expired':button.disabled?'Closed':'Join')+' · '+id;
       if(button.disabled)button.style.cssText+=';background:#374155;color:white';
     }).catch(()=>{});
   }
   const line=document.createElement('hr');line.style.margin='20px 0';list.append(line);
 }
 savedEvents();
 if(params.has('choose')&&launcher){
   const dialog=document.createElement('dialog');
   dialog.style.cssText='background:#101827;border:0;border-radius:18px;padding:6px;width:min(460px,92vw);max-height:88dvh;overflow:auto';
   body.append(dialog);dialog.append(join);
   dialog.oncancel=e=>e.preventDefault();
   if(dialog.showModal)dialog.showModal();else dialog.open=true;
 }
 function closed(){
   const overlay=$('marshalAccessBlocked');
   if(!overlay)return;
   const box=overlay.querySelector('.marshal-closed-modal');
   if(box){box.style.maxHeight='90dvh';box.style.overflowY='auto';box.querySelector('.race-modal-actions').after(join)}
 }
 window.addEventListener('ara-access-closed',()=>{closed();savedEvents()});
 if($('marshalAccessBlocked'))closed();
 join.onsubmit=e=>{
   e.preventDefault();
   const error=join.querySelector('[role=alert]');
   try{
     const url=new URL($('araLink').value.trim());
     const q=url.searchParams;
     if(url.origin!==location.origin||url.pathname!==location.pathname||url.username||url.password||q.get('marshal')!=='1'||!q.get('token')||!/^[a-zA-Z0-9-]{1,80}$/.test(q.get('event')||''))throw Error();
     if(['event','token','marshal'].some(k=>q.getAll(k).length!==1))throw Error();
     const dest=new URL(location.pathname,location.origin);
     for(const key of ['event','marshal','token'])dest.searchParams.set(key,q.get(key));
     if(window.araSwitchBlocked?.()!==false){
       error.textContent='Finish the current run, save and sync all results, and check the stage lock before switching.';return;
     }
     if(current&&!confirm('Leave '+current+' and open '+q.get('event')+'?'))return;
     location.replace(dest.href);
   }catch{error.textContent='Use the full Marshal link copied by the organiser for this event.'}
 };
 const mini=add('div','araMini','<span>Stage timer</span><strong></strong><button type="button">Timer ↑</button>');
 $('syncHealth').after(mini);
 const clock=$('clock');
 const copy=()=>{if(phone.matches&&body.dataset.araTab!=='Timer')mini.querySelector('strong').textContent=clock.textContent};
 new MutationObserver(copy).observe(clock,{childList:true,subtree:true,characterData:true});
 let active=launcher?'Event':'Timer';
 go=tab=>{
   active=tab;body.dataset.araTab=tab;select(tab);
   if(tab==='Event'&&phone.matches){
     panel.open=true;
     if(!params.has('choose')&&(!join.isConnected||!join.closest('#marshalAccessBlocked')))mount();
     savedEvents();
   }
   if(tab==='Groups')$('bs28RotationDetails').open=true;
   copy();top();
 };
 window.addEventListener('ara-show-timer',()=>{if(phone.matches)go('Timer')});
 mini.querySelector('button').onclick=()=>{
   go('Timer');
   if($('stop').getBoundingClientRect().bottom>innerHeight-nav.offsetHeight)
     clock.scrollIntoView({block:'center',behavior:'instant'});
 };
 phone.addEventListener('change',()=>{
   if(phone.matches)go(active);
   else if(launcher&&!join.closest('dialog,#marshalAccessBlocked'))$('marshalScoringFormatBanner').before(join);
 });
 if(phone.matches)go(active);

}
nav.onclick=e=>{const b=e.target.closest('button[data-tab]');if(b)go(b.dataset.tab)};
body.append(nav);body.classList.add('araMobile');
})();