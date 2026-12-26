// Private-device opt-in. Firebase owns login persistence. Never store the login password.
window.MainDevice=(()=>{
 const marker='bs-main-device-v1',tab='bs28-test-control-session';
 const read=(storage,key)=>{try{return storage.getItem(key)}catch{return null}};
 const id=read(localStorage,marker)||read(sessionStorage,tab)||(crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''));
 const supported=!!(navigator.locks&&crypto.subtle&&window.indexedDB);
 let held=false;
 const ready=supported?new Promise(resolve=>{
   navigator.locks.request('bs-main-'+id,{ifAvailable:true},lock=>{
     held=!!lock;resolve(held);
     if(lock)return new Promise(()=>{});
   }).catch(()=>resolve(false));
 }):Promise.resolve(true);
 function remember(enabled){
   if(enabled&&supported&&held)localStorage.setItem(marker,id);
   else if(read(localStorage,marker)===id)localStorage.removeItem(marker);
 }
 const trusted=()=>supported&&held&&read(localStorage,marker)===id;
 // Bind the encrypted organiser key to the verified user, event and control session.
 function access(op){
   return new Promise((resolve,reject)=>{
     const req=indexedDB.open('bs-main-vault',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('entries');
     req.onerror=req.onblocked=()=>reject(Error('Device storage unavailable'));
     req.onsuccess=()=>{
       const db=req.result;
       try{
         const tx=db.transaction('entries','readwrite'),request=op(tx.objectStore('entries'));
         tx.oncomplete=()=>resolve(request.result);
         tx.onabort=()=>reject(tx.error);
       }catch(e){reject(e)}finally{db.close()}
     };
   });
 }
 const bytes=s=>new TextEncoder().encode(s);
 let writes=Promise.resolve();
 function save(uid,event,value){
   const task=async()=>{
     if(!supported)return;
     if(!value)return access(s=>s.delete(id));
     if(!trusted())return;
     const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
     const iv=crypto.getRandomValues(new Uint8Array(12));
     const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(JSON.stringify([id,uid,event]))},key,bytes(value));
     if(trusted())await access(s=>s.put({key,iv,ciphertext},id));
   };
   writes=writes.catch(()=>{}).then(task);
   return writes;
 }
 async function load(uid,event){
   if(!trusted())return '';
   try{
     await writes;
     const item=await access(s=>s.get(id));
     if(!item||!trusted())return '';
     const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv,additionalData:bytes(JSON.stringify([id,uid,event]))},item.key,item.ciphertext);
     return trusted()?new TextDecoder().decode(data):'';
   }catch{return ''}
 }
 return {id,ready,supported,trusted,remember,save,load,marker,tab};
})();
