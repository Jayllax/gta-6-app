import { trMsg } from './i18n.js';

/* Talks to api/index.php. Every call returns JSON or throws an error with .status (0 = no server or no internet). */
async function call(action, body = {}) {
  let res, data;
  try {
    res = await fetch('api/index.php?a=' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App': 'bench' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify(body),
    });
    data = await res.json();
  } catch {
    // No internet, or the answer was not JSON (for example no PHP on this server)
    throw Object.assign(new Error(trMsg('No connection to the server.')), { status: 0 });
  }
  if (!res.ok) throw Object.assign(new Error(trMsg(data.error || 'Something went wrong.')), { status: res.status });
  return data;
}

export const Store = {
  /* {setup, reset, in, uid, name, admin} */
  status: () => call('status'),
  setup: (name, password) => call('setup', { name, password }),
  owner: (password) => call('owner', { password }),
  login: (name, password) => call('login', { name, password }),
  logout: () => call('logout'),

  /* Invite and password links */
  code: (code) => call('code', { code }),
  join: (code, name, password) => call('join', { code, name, password }),

  /* Returns {rev, docs}, or {rev, same: true} when nothing changed since rev */
  load: (uid, rev) => call('load', { uid, rev }),
  /* changes: {id: record} to save, {id: null} to delete */
  save: (uid, changes) => call('save', { uid, changes }),

  /* Reminders on this device. All return {key, on, ran}: the site's key, if this device gets reminders, and seconds since the timer ran */
  pushInfo: (endpoint) => call('pushinfo', { endpoint }),
  pushOn: (device) => call('pushon', device),
  pushOff: (endpoint) => call('pushoff', { endpoint }),
  pushTest: (endpoint) => call('pushtest', { endpoint }),

  /* Your account */
  name: (name) => call('name', { name }),
  password: (password, next) => call('password', { password, new: next }),
  leave: (password) => call('leave', { password }),

  /* Owner only. people, invite, uninvite and remove return {people, invite} */
  people: () => call('people'),
  invite: () => call('invite'),
  uninvite: () => call('uninvite'),
  remove: (id) => call('remove', { id }),
  newPassword: (id) => call('newpassword', { id }),
};
