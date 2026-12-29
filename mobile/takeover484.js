// HTTPS Main only. Keep credentials in memory. Never send the event, roster or phone files.
export async function submit484(ready,user,key,session,confirmOwner){
 const r=ready?.body;
 if(!r||r.format!=='BSARA-PLAN-C-TAKEOVER-READY'||!r.eventId||!r.takeoverId)throw Error('Select the laptop READY file.');
 if(!user||user.isAnonymous||!key)throw Error('Sign in as the organiser and enter the Registration Centre key.');
 const url=window.BSARA_ENDPOINT;
 if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url))throw Error('Configure the Apps Script endpoint first.');
 const idToken=await user.getIdToken(true);
 if(session&&!confirmOwner())throw Error('Check the current Main session, timers and sync queue.');
 const body={action:session?'emergencyTakeover':'emergencyRetry',event:r.eventId,ready,idToken,key,session,confirmed:!!session};
 const res=await fetch(url,{method:'POST',credentials:'omit',body:JSON.stringify(body)});
 if(!res.ok)throw Error('Connection lost. Recover with the same READY file.');
 const response=await res.json(),proof=response.result;
 if(response.error)throw Error(response.error);
 if(proof?.body?.format!=='BSARA-PLAN-C-TAKEOVER-COMMITTED'||proof.body.eventId!==r.eventId||
    proof.body.takeoverId!==r.takeoverId||proof.body.payloadHash!==r.payloadHash||!proof.mac)
   throw Error('No matching confirmation. Use recovery with the original READY file.');
 download484(proof,'COMMITTED');
 return proof;
}
export function download484(proof,tag){
 const a=document.createElement('a'),r=proof.body;
 a.download=[r.eventId,r.takeoverId.slice(0,8),tag].join('-')+'.json';
 a.href=URL.createObjectURL(new Blob([JSON.stringify(proof)],{type:'application/json'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function installTakeover484(host,anchor,context){
 const box=document.createElement('section');
 box.innerHTML=`<h3>Transfer a running Plan B event</h3>
 <p>Stop all phones and Main timers. Download the latest clean snapshot and review it with every phone backup on the laptop. Bring the READY file back here.</p>
 <label>Laptop READY file <input type="file" accept=".json" id="takeReady"></label>
 <label>Registration Centre key <input id="takeKey" type="password" autocomplete="off"></label>
 <button type="button" id="takeCommit">Confirm transfer to Plan C</button>
 <p id="takeStatus" role="status"></p>
 <a href="takeover-recovery.html" target="_blank" rel="noopener" style="color:#94dcff">Recover a confirmation after an interruption</a>`;
 anchor.appendChild(box);
 const button=box.querySelector('#takeCommit'),status=box.querySelector('#takeStatus'),key=box.querySelector('#takeKey');
 button.onclick=async()=>{
  button.disabled=true;
  try{
   const f=box.querySelector('#takeReady').files[0];
   if(!f||f.size>500000)throw Error('Choose the original READY JSON from this laptop.');
   const ready=JSON.parse(await f.text()),r=ready.body;
   const session=host.controlSessionId;
   const valid=()=>{
    const c=context();
    return r?.eventId===c.id&&c.source&&c.mode==='B'&&!c.pending.length&&!c.busy&&!c.locks.length&&
      !host.flushing&&host.connectedToServer&&host.controlSessionOwner&&session===host.controlSessionId;
   };
   if(!valid())throw Error('Connect the idle Plan B event matching this file.');
   if(!confirm(r.eventId+' · '+r.mainResultCount+' Main results · '+r.importedRunCount+' merged · '+r.phoneBackupCount+' phone backups. All phones stopped and checked? Confirm permanent transfer to this laptop.'))return;
   status.textContent='Checking Main and locking online scoring…';
   await submit484(ready,host.auth.currentUser,key.value,session,valid);
   status.textContent='Main locked. Load the COMMITTED file on the prepared laptop.';
  }catch(e){status.textContent=e.message+' Keep your READY file.'}
  finally{key.value='';button.disabled=false}
 };
}
