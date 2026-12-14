const test = require('node:test');
const assert = require('node:assert/strict');
const {session} = require('../functions/session');
const email = 'motroyl@gmail.com';
const profile = {active:{booleanValue:true},role:{stringValue:'warehouse'},email:{stringValue:email}};
const run = (fields, identity={uid:'example',email}) => session('example-token', async()=>identity, async()=>fields,
  async(uid,claims)=>({uid,claims}));
test('missing identity, inactive, missing and invalid profiles are denied',async()=>{
  assert.equal(await run(profile,null),null);
  for(const fields of [null,{}, {...profile,active:{booleanValue:false}}, {...profile,role:{stringValue:'unknown'}}])
    assert.equal(await run(fields),null);
});
test('only matching editor identities receive short-lived edit rights',async()=>{
  const value=await run(profile);
  assert.equal(value.token.uid,'orders:example');
  assert.equal(value.token.claims.mapRole,'editor');
  assert.ok(value.token.claims.mapUntil<=Date.now()+600000);
  assert.equal((await run({...profile,email:{stringValue:'different@example.org'}})).mapRole,'viewer');
  assert.equal((await run(profile,{uid:'test',email:'other@example.org'})).mapRole,'viewer');
});
test('database rules require a current staff session on all write paths',()=>{
  function visit(obj){
    for (const [key,rule] of Object.entries(obj)) {
      if (typeof rule==='object') visit(rule);
      else if (key==='.write'||key==='.read') {
        const allowed=Function('auth','now','return '+rule);
        const user={uid:'orders:test',token:{firebase:{sign_in_provider:'custom'},mapRole:'viewer',mapUntil:10}};
        assert.equal(allowed(user,1),key==='.read');
        user.token.mapRole='editor';
        assert.equal(allowed(user,1),true);
        assert.equal(allowed(user,11),false);
        user.token.firebase.sign_in_provider='google.com';
        assert.equal(allowed(user,1),false);
        assert.equal(allowed(null,1),false);
      }
    }
  }
  visit(require('../database.rules.json').rules);
});
