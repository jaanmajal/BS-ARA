'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const main=fs.readFileSync('index.html','utf8');
const device=fs.readFileSync('v30/device.js','utf8');
const ui=fs.readFileSync('v30/ui.js','utf8');

const clearResume=main.match(/function clearResumeMain\(\)\{[\s\S]*?\n\}/)?.[0];
const forget=main.match(/function forgetMain\(\)\{[\s\S]*?\n\}/)?.[0];
const connect=main.match(/\$\('connect'\)\.onclick=async\(\)=>\{[\s\S]*?\n\};/)?.[0];
assert.ok(clearResume,'resume-only cleanup helper exists');
assert.ok(forget,'full forget helper exists');
assert.ok(connect,'manual Connect handler exists');

// A remembered-device reconnect clears only the stale resume token. It must
// not revoke the private-device marker or delete the encrypted Registration key.
assert.match(clearResume,/sessionStorage\.removeItem\(resumeKey\)/);
assert.match(clearResume,/localStorage\.removeItem\(resumeKey\)/);
assert.doesNotMatch(clearResume,/MainDevice\.remember\(false\)|MainDevice\.save\(/);
assert.match(forget,/MainDevice\.remember\(false\)/);
assert.match(forget,/MainDevice\.save\('\s*','\s*','\s*'\)/);
assert.match(connect,/if\(\$\('keepMain'\)\.checked\)clearResumeMain\(\);else forgetMain\(\)/);

// The saved Registration key remains encrypted and bound to this device,
// Firebase user and event; it is never written to localStorage as plaintext.
assert.match(device,/indexedDB\.open\('bs-main-vault'/);
assert.match(device,/additionalData:bytes\(JSON\.stringify\(\[id,uid,event\]\)\)/);
assert.match(device,/crypto\.subtle\.encrypt/);
assert.match(device,/crypto\.subtle\.decrypt/);
assert.match(ui,/control\.readKey\(\)/);
assert.ok(main.includes('async rememberKey(value){'),'Main bridge saves the Registration Centre key');
assert.ok(main.includes('MainDevice.save(uid,id,value)'),'Main bridge persists the encrypted key');
console.log('PASS: Keep me signed in reconnect preserves encrypted Registration Centre key; explicit forget/sign-out still clears it.');
