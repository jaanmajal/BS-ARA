'use strict';
const assert=require('node:assert/strict');
const v28=require('../firebase_rules_v28.json');
const v29=require('../firebase_rules_v29.json');
const generated=require('./ownership-model.cjs')(v28);
assert.deepEqual(v29,generated,'Committed Firebase Rules v29 must be generated from the reviewed ownership model');
assert.deepEqual(v29,JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'../firebase_rules_v29_copy_paste.txt'),'utf8')),'Copy/paste rules must exactly match canonical v29');
assert.ok(!JSON.stringify(v29).includes('8d969eef'),'Public stage-reset PIN hashes must not appear in Rules');
console.log('PASS Rules v29 model, canonical/copy-paste parity and PIN-hash removal');
