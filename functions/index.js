'use strict';
const {initializeApp} = require('firebase-admin/app');
const {getAuth} = require('firebase-admin/auth');
const {onRequest} = require('firebase-functions/v2/https');
const {session} = require('./session');
const map = getAuth(initializeApp());
const projectId = 'sklad-18f38';
const orders = getAuth(initializeApp({projectId}, 'orders'));

async function readProfile(uid, token) {
  // Use the caller's own Firestore permissions across projects.
  const path = 'https://firestore.googleapis.com/v1/projects/'+projectId+
    '/databases/(default)/documents/users/'+encodeURIComponent(uid);
  const response = await fetch(path, {
    headers: {Authorization:'Bearer '+token}, signal:AbortSignal.timeout(8000)
  });
  if ([401,403,404].includes(response.status)) return null;
  if (!response.ok) throw Error('Profile unavailable');
  return (await response.json()).fields;
}

exports.ordersMapSession = onRequest({
  region:'europe-west1', invoker:'public', maxInstances:4, timeoutSeconds:30,
  cors:['https://hlebish.github.io','https://localhost','capacitor://localhost','https://warehouse-map-b6ed6.web.app','https://warehouse-map-b6ed6.firebaseapp.com']
}, async (req,res)=>{
  res.set('Cache-Control','no-store');
  if (req.method !== 'POST') return res.sendStatus(405);
  try {
    const result = await session(req.body?.idToken,
      token => orders.verifyIdToken(token).catch(()=>null), readProfile,
      (uid, claims) => map.createCustomToken(uid,claims));
    if (!result) return res.sendStatus(403);
    return res.json(result);
  } catch (error) {
    console.error('Map session failed', error.code || error.name);
    return res.sendStatus(503);
  }
});
