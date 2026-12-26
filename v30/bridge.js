// Called from inside the existing Main Control closure.
window.BSARAOpen=function(event,control){
 const dialog=document.createElement('dialog');
 dialog.id='raceDialog';dialog.innerHTML='<div id="race"></div>';
 document.body.append(dialog);
 dialog.onclose=()=>dialog.remove();
 window.BSARARegistration(dialog.firstChild,event,control);
 dialog.showModal();
};
window.BSARAImport=function(v,r,c,locked){
 const id='online-'+r.id;
 v.drivers=v.drivers||{};
 if(v.drivers[id])return v;
 const size=v.registration?.mode==='team'?Number(v.registration.size):1;
 if(size!==Number(c.size))throw Error('Format mismatch. Main has '+size+' per entry, registration has '+c.size+'. Check the Event ID and registration format.');
 if(locked(v))throw Error(v.groupRotationV28?.enabled?'Race started. Refresh and select a late-entry group.':'Roster locked by race activity or a saved draw. Check Main race status before approving.');
 if(c.max&&Object.keys(v.drivers).length>=c.max)throw Error('Roster is full. Check walk-ins and refresh the dashboard.');
 const max=Object.values(v.drivers).reduce((n,d)=>/^\d+$/.test(d.num)&&Number.isSafeInteger(+d.num)?Math.max(n,+d.num):n,100);
 v.drivers[id]={num:String(max+1),name:r.name.toUpperCase()};
 if(c.size>1){
   v.registration.members=v.registration.members||{};
   v.registration.members[id]=Object.fromEntries(r.members.map((m,i)=>['m'+(i+1),m.toUpperCase()]));
 }
 return v;
};
