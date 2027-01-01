// Local test adapter. Accept only synthetic identities on stdin.
const readline=require('node:readline');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const handler=require('../operations/handler.cjs');
(async()=>{
 const port=Number(process.env.FIREBASE_DATABASE_EMULATOR_PORT||9902);
 const env=await initializeTestEnvironment({projectId:'demo-bsara',database:{host:'127.0.0.1',port}});
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.database();
  for await (const line of readline.createInterface({input:process.stdin})){
   const [uid,p]=JSON.parse(line);
   try{
    const admin=uid==='test-organiser'||uid==='cs3Papt9wmcoTCD92Vggf0xcvX02';
    console.log(JSON.stringify(await handler(db,{uid,admin,anonymous:!admin},p)));
   }catch(e){console.error(e);console.log(JSON.stringify({error:e.message}))}
  }
 });
 await env.cleanup();
})();
