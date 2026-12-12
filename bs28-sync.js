// Snapshot callbacks can include unconfirmed local writes. Never acknowledge the queue here.
(function(root){
 'use strict';
 const copy=v=>JSON.parse(JSON.stringify(v));
 const stagePath=/^(results|penalties)\/([^/]+)\/(\d+)$/;
 function overlay(remote, queue, equal){
   const view=copy(remote), conflicts=[];
   for(const {path,value} of queue){
     const keys=String(path).split('/');
     if(keys.some(k=>!k||['__proto__','prototype','constructor'].includes(k)))continue;
     const saved=keys.reduce((o,k)=>o?.[k],remote)??null;
     if(equal(saved,value))continue;
     // A queued bulk copy must never mask other devices' results.
     if(['results','penalties'].includes(keys[0])&&(!stagePath.test(path)||saved!=null||value==null)){
       conflicts.push(path);continue;
     }
     if(path==='publicResultsEnabled'){conflicts.push(path);continue}
     const last=keys.pop();
     let target=view;
     for(const k of keys){
       if(!Object.hasOwn(target,k)||!target[k]||typeof target[k]!=='object')target[k]={};
       target=target[k];
     }
     if(value==null)delete target[last];else target[last]=copy(value);
   }
   return {view,conflicts};
 }
 async function create(ref,value,equal){
   if(value==null)throw Error('Automatic removal blocked');
   const tx=await ref.transaction(old=>old==null?copy(value):undefined,undefined,false);
   if(!tx.committed&&!equal(tx.snapshot.val(),value))throw Error('Existing record differs. Review the backup before continuing.');
 }
 async function write(ref,path,value,equal,retry=false){
   if(/^results(\/|$)/.test(path)){
     if(!stagePath.test(path))throw Error('Bulk results upload blocked');
     return create(ref,value,equal);
   }
   if(retry&&/^penalties(\/|$)/.test(path)){
     if(!stagePath.test(path))throw Error('Bulk penalties upload blocked');
     return create(ref,value,equal);
   }
   await ref.set(value);
 }
 // Main Control only. Both paths are committed or neither is changed.
 async function manual(ref,id,s,record,items,equal,valid){
   const tx=await ref.transaction(event=>{
     if(!valid(event)||!event?.drivers?.[id]||event.results?.[id]?.[s]!=null||(event.groupRotationV28?.enabled&&event.groupRotationV28.assignmentMode==='manual'))return;
     const existing=event.penalties?.[id]?.[s];
     if(existing!=null&&!equal(existing,items))return;
     const next=copy(event);
     next.results??={};next.results[id]??={};next.results[id][s]=record;
     if(items?.length){next.penalties??={};next.penalties[id]??={};next.penalties[id][s]=items}
     return next;
   },undefined,false);
   const saved=tx.snapshot.val();
   if(!equal(saved?.results?.[id]?.[s],record)||!equal(saved?.penalties?.[id]?.[s]??null,items??null))
     throw Error('Manual result conflict or assignment changed. Both changes retained for review.');
 }
 root.BS28_SYNC=Object.freeze({overlay,write,create,manual});
})(globalThis);
