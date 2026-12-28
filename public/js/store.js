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
    throw Object.assign(new Error('No connection to the server.'), { status: 0 });
  }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
  return data;
}

export const Store = {
  status: () => call('status'),
  setup: (password) => call('setup', { password }),
  login: (password) => call('login', { password }),
  logout: () => call('logout'),
  /* Returns {rev, docs}, or {rev, same: true} when nothing changed since rev */
  load: (rev) => call('load', { rev }),
  /* changes: {id: record} to save, {id: null} to delete */
  save: (changes) => call('save', { changes }),
};
