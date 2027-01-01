// Use the production v29 Realtime Database rules with the real organiser UID.
// This fixture does not weaken or replace any production permission.
const base=require('../firebase_rules_v29.json');
process.stdout.write(JSON.stringify({rules:base.rules}));
