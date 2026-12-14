'use strict';
const editors = new Set(['glebur172@gmail.com','mashakashner2002@gmail.com','motroyl@gmail.com','hlebish7@gmail.com']);
const roles = new Set(['warehouse','manager','director','accountant','chief_accountant']);

exports.session = async function(token, verify, read, issue) {
  if (!token) return null;
  const user = await verify(token);
  if (!user || !user.email || user.uid.length > 121) return null;
  const fields = await read(user.uid, token);
  if (fields?.active?.booleanValue !== true || !roles.has(fields.role?.stringValue)) return null;
  const email = user.email.toLowerCase();
  const editor = editors.has(email) && fields.email?.stringValue?.trim().toLowerCase() === email;
  const mapRole = editor ? (email === 'glebur172@gmail.com' ? 'admin' : 'editor') : 'viewer';
  // A refreshed map ID token must never extend the underlying staff check.
  const mapUntil = Date.now() + 10 * 60 * 1000;
  return {mapRole, token: await issue('orders:'+user.uid, {mapRole, mapUntil})};
};
