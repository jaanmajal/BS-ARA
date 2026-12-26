(()=>{
'use strict';
const $=id=>document.getElementById(id), body=document.body, marshal=body.classList.contains('marshal-view');
const phone=matchMedia('(max-width: 800px), (max-width: 960px) and (pointer: coarse) and (max-height: 540px)'), params=new URLSearchParams(location.search);
const paths={
 Home:'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
 Drivers:'M15 20v-2c0-5-12-5-12 0v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M16 4q6 3 0 7 M18 14q4 1 3 6',
 Race:'M5 21V4m0 1c7-5 8 5 15 0v10c-7 5-9-5-15 0',
 Results:'M3 20V10h6v10m0 0V4h6v16m0 0v-7h6v7M2 20h20',
 More:'M4 6h16M4 12h16M4 18h16',
 Timer:'M10 2h4M12 2v3m6 2 2-2M12 9v5l3 1M12 5a8 8 0 1 0 .01 0',
 Penalties:'M4 4h16v16H4ZM8 12h8m-4-4v8',
 Groups:'M3 4h7v6H3zM14 4h7v6h-7zM3 14h7v6H3zM14 14h7v6h-7z',
 Event:'M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2M3 9h18M8 2v4m8-4v4M8 14h2m4 0h2',
 Connect:'M2 8q10-9 20 0M5 12q7-6 14 0M8 16q4-3 8 0M12 20v-1'
};
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
const add=(tag,id,html)=>{const e=document.createElement(tag);e.id=id;e.innerHTML=html;return e};
const tabs=marshal?['Timer','Penalties','Groups','Event']:['Home','Drivers','Race','Results','More'];
const nav=add('nav','araDock',tabs.map(k=>'<button type="button" data-tab="'+k+'">'+icon(k)+'<span>'+k+'</span></button>').join(''));
nav.setAttribute('aria-label',marshal?'Marshal navigation':'Main navigation');
const select=k=>nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===k?'page':'false'));
const top=()=>window.scrollTo({top:0,behavior:'instant'});
let go;
if(!marshal){
 const panels={Home:[],Drivers:['mainDriverRegistration'],Race:['bs28Panel','manualInputPanel','marshalStageManagement','penaltyPanel','stageGateSetup'],Results:['mainLeaderboardPanel','eventRecoveryPanel','a4Reports'],More:['eventSettingsPanel','eventUtilitiesPanel','luckyDrawPanel','eventQuickLinks','orderCard']};
 const setup=$('nwOpen')?.closest('section');
 if(!setup)return;
 setup.classList.add('araSetup');
 const dash=add('div','araHome','<div class="araHero"><small>EVENT OVERVIEW</small><strong id="araTitle"></strong><span id="araDate"></span><div class="araStats"><button type="button" data-go="Drivers"><b id="araCount"></b><span id="araUnit"></span></button><button type="button" data-go="Race" data-target="stageGateSetup"><b id="araStages"></b>Stages</button></div></div><h2>Quick access</h2>'+
 [['More','eventSettingsPanel','Connect','Event connection'],['Race','bs28Panel','Groups','Groups & stages'],['Race','marshalStageManagement','Race','Marshal access'],['Results','mainLeaderboardPanel','Results','Leaderboard']].map(([tab,id,key,title])=>'<button type="button" class="araLink" data-go="'+tab+'" data-target="'+id+'">'+icon(key)+title+'<span>›</span></button>').join(''));
 $('mainScoringFormatBanner').before(dash);
 const source=$('mainDriverRegistration');
 function update(){
   const d=source.dataset;
   $('araTitle').textContent=d.raceTitle||$('eventId').value||'Event setup';
   $('araDate').textContent=d.raceDate||'';
   $('araCount').textContent=d.raceDrivers||'0';$('araStages').textContent=d.raceStages||'0';$('araUnit').textContent=d.raceUnit||'Drivers';
 }
 new MutationObserver(update).observe(source,{attributes:true,attributeFilter:['data-race-title','data-race-date','data-race-drivers','data-race-stages','data-race-unit']});update();
 const heading=add('div','araHeading','');
 $('manualInputPanel').before(heading);
 let active='Home';
 const show=tab=>{
   active=tab;body.dataset.araTab=tab;select(tab);
   heading.textContent=({Drivers:'Driver registration',Race:'Race control',Results:'Results & reports',More:'Event tools'})[tab]||'';
   for(const [k,ids] of Object.entries(panels))for(const id of ids)$(id)?.classList.toggle('araAway',k!==tab);
 };
 go=(tab,target)=>{
   show(tab);
   const id=target||({Drivers:'mainDriverRegistration',Results:'mainLeaderboardPanel',Race:'bs28Panel'})[tab];
   if(id){
     const link=$('mainSectionShortcuts').querySelector('a[href="#'+id+'"]');
     if(link)link.click();
     else $(id)?.scrollIntoView();
   }
   requestAnimationFrame(()=>{if(!target||target===panels[tab][0])top()});
 };
 dash.onclick=e=>{const btn=e.target.closest('[data-go]');if(btn)go(btn.dataset.go,btn.dataset.target)};
 document.addEventListener('toggle',e=>{
   if(!phone.matches||!e.target.matches?.('details[data-main-section][open]'))return;
   const tab=Object.keys(panels).find(k=>panels[k].includes(e.target.parentElement.id));
   if(tab&&tab!==active)show(tab);
 },true);
 phone.addEventListener('change',()=>{if(phone.matches)go(active)});
 show('Home');
}else{
 const panel=$('marshalConnectionPanel');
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
 function closed(){
   const overlay=$('marshalAccessBlocked');
   if(!overlay)return;
   const box=overlay.querySelector('.marshal-closed-modal');
   if(box){box.style.maxHeight='90dvh';box.style.overflowY='auto';box.querySelector('.race-modal-actions').after(join)}
 }
 window.addEventListener('ara-access-closed',closed);
 if($('marshalAccessBlocked'))closed();
 join.onsubmit=e=>{
   e.preventDefault();
   const error=join.querySelector('[role=alert]');
   try{
     const url=new URL($('araLink').value.trim());
     const q=url.searchParams;
     if(url.origin!==location.origin||url.pathname!==location.pathname||url.username||url.password||q.get('marshal')!=='1'||!q.get('token')||!/^[a-zA-Z0-9-]{1,80}$/.test(q.get('event')||''))throw Error();
     const dest=new URL(location.pathname,location.origin);
     for(const key of ['event','marshal','token'])dest.searchParams.set(key,q.get(key));
     if(window.araSwitchBlocked?.()!==false){
       error.textContent='Finish the current run, save and sync all results, and check the stage lock before switching.';return;
     }
     if(current&&!confirm('Leave '+current+' and open '+q.get('event')+'?'))return;
     location.replace(dest.href);
   }catch{error.textContent='Use the full Marshal link copied by the organiser for this event.'}
 };
 const areas={Timer:$('stageSelect').closest('.timer-selectors'),Penalties:$('penaltyCounters').parentElement,Groups:$('bs28MarshalPanel'),Event:$('marshalConnectionPanel')};
 const groupButton=nav.querySelector('[data-tab="Groups"]');
 const available=()=>{groupButton.disabled=getComputedStyle(areas.Groups).display==='none'};
 new MutationObserver(available).observe(areas.Groups,{attributes:true});available();
 const mini=add('div','araMini','<span>STAGE TIMER</span><strong></strong><button type="button">Back to timer ↑</button>');
 body.append(mini);
 const time=$('clock'),copy=()=>{if(mini.classList.contains('visible'))mini.querySelector('strong').textContent=time.textContent};
 new MutationObserver(copy).observe(time,{childList:true,subtree:true,characterData:true});
 const sync=()=>{
   if(!phone.matches)return;
   const past=time.getBoundingClientRect().bottom<0;
   mini.classList.toggle('visible',past);copy();
   let tab='Timer';
   for(const [name,el] of Object.entries(areas))if(el.offsetHeight&&el.getBoundingClientRect().top<Math.max(90,innerHeight*.37))tab=name;
   select(tab);
 };
 go=tab=>{
   if(tab==='Event'){areas.Event.open=true;if(!join.isConnected||!join.closest('#marshalAccessBlocked'))mount();}
   if(tab==='Groups')$('bs28RotationDetails').open=true;
   const el=areas[tab];
   window.scrollTo({top:scrollY+el.getBoundingClientRect().top-(tab==='Timer'?10:65),behavior:'instant'});
   select(tab);
 };
 mini.querySelector('button').onclick=()=>go('Timer');
 window.addEventListener('scroll',sync,{passive:true});window.addEventListener('resize',sync);sync();
}
nav.onclick=e=>{const b=e.target.closest('button[data-tab]');if(b)go(b.dataset.tab)};
body.append(nav);body.classList.add('araMobile');
})();