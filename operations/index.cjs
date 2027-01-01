'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {defineSecret}=require('firebase-functions/params');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getDatabase}=require('firebase-admin/database');
const handle=require('./handler.cjs');
const unlockStage=require('./unlock.cjs');
const stageUnlockPin=defineSecret('BSARA_STAGE_UNLOCK_PIN');
initializeApp({databaseURL:process.env.BSARA_DATABASE_URL});
exports.raceOperations=onRequest({region:'asia-southeast1',cors:['https://jaanmajal.github.io'],secrets:[stageUnlockPin]},async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(req.method!=='POST'||!req.is('application/json'))return res.sendStatus(400);
 let a;
 try{a=await getAuth().verifyIdToken((req.headers.authorization||'').replace(/^Bearer /,''),true)}
 catch{return res.sendStatus(401)}
 const provider=a.firebase.sign_in_provider;
 const actor={uid:a.uid,admin:provider==='password'&&a.uid===process.env.BSARA_ORGANISER_UID,anonymous:provider==='anonymous'};
 if(!actor.admin&&!actor.anonymous)return res.sendStatus(403);
 try{const db=getDatabase();const result=req.body.action==='unlockStage'?await unlockStage(db,actor,req.body,stageUnlockPin.value()):await handle(db,actor,req.body);res.json(result)}
 catch(e){res.status(409).json({error:e.message.length<120?e.message:'Operation failed. Refresh and retry.'})}
});
