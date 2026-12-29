'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getDatabase}=require('firebase-admin/database');
const handle=require('./handler.cjs');
if(!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.firebasedatabase\.app$/i.test(process.env.BSARA_DATABASE_URL||''))throw new Error('BSARA_DATABASE_URL is missing or invalid.');
if(!/^[A-Za-z0-9_-]{10,128}$/.test(process.env.BSARA_ORGANISER_UID||''))throw new Error('BSARA_ORGANISER_UID is missing or invalid.');
initializeApp({databaseURL:process.env.BSARA_DATABASE_URL});
exports.raceOperations=onRequest({region:'asia-southeast1',cors:['https://jaanmajal.github.io']},async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(req.method!=='POST'||!req.is('application/json'))return res.sendStatus(400);
 let a;
 try{a=await getAuth().verifyIdToken((req.headers.authorization||'').replace(/^Bearer /,''),true)}
 catch{return res.sendStatus(401)}
 const provider=a.firebase.sign_in_provider;
 const actor={uid:a.uid,admin:provider==='password'&&a.uid===process.env.BSARA_ORGANISER_UID,anonymous:provider==='anonymous'};
 if(!actor.admin&&!actor.anonymous)return res.sendStatus(403);
 try{res.json(await handle(getDatabase(),actor,req.body))}
 catch(e){res.status(409).json({error:e.message.length<120?e.message:'Operation failed. Refresh and retry.'})}
});
