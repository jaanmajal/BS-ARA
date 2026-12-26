// Reproduce the existing online Marshal permissions using a synthetic organiser.
const base=require('../firebase_rules_v28.json'),r=base.rules;
const p=r.events.$eventId.groupRotationV28;
p['.write']="("+r.stageLocks.$eventId['.read']+") && root.child('marshalAccessControl').child($eventId).child('token').isString() && data.child('enabled').val()==true && newData.child('enabled').val()==true && data.child('phase').val()=='RACING' && newData.child('phase').val()=='RACING' && data.child('version').val()==28 && newData.child('version').val()==data.child('version').val() && newData.child('groupCount').val()==data.child('groupCount').val() && newData.child('setupGroupCount').val()==data.child('setupGroupCount').val() && newData.child('groups').exists() && newData.child('stages').exists() && newData.child('orders').exists()";
p.stages={$ss:{'.validate':"auth.uid=='REPLACE_WITH_ORGANIZER_UID' || (data.exists() && "+['included','open','cancelled','updatedAt'].map(k=>"newData.child('"+k+"').val()==data.child('"+k+"').val()").join(' && ')+")"}};
const sim=JSON.parse(JSON.stringify(base).replaceAll('REPLACE_WITH_ORGANIZER_UID','test-organiser'));
console.log(JSON.stringify(require('../operations/rules.cjs')(sim,sim.rules.events.$eventId['.write'])))
