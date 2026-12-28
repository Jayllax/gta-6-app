import {
  G,
  P,
  D,
  BIG,
  NOKG,
  SLOTS,
  mk,
  ONE,
  GEAR,
  LIGHT,
  OWNER_FIRST,
  COL,
  COLG,
  ICOG,
  ICO,
  INAME,
  QI,
  QC,
} from './data.js';
import { Store } from './store.js';

const $ = (i) => document.getElementById(i),
  E = {};
G.forEach((g) => g[2].forEach((e) => (E[e[0]] = e)));
const pad = (n) => String(n).padStart(2, '0'),
  iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
  dt = (s) => new Date(s + 'T12:00'),
  add = (s, n) => {
    const d = dt(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  },
  mon = (s) => add(s, -((dt(s).getDay() + 6) % 7));
const fmt = (s, o) => dt(s).toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short' }),
  now = () => iso(new Date());
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
/* localStorage. RAW keys belong to the device; LS keys belong to the person who is logged in, so two people can share a device. */
const RAW = {
    get(k) {
      try {
        return JSON.parse(localStorage.getItem(k));
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
    del(k) {
      try {
        localStorage.removeItem(k);
      } catch {}
    },
  },
  MINE = ['bw-s', 'bw-d', 'bw-r', 'bw-w'];
let uid = RAW.get('bw-uid') || '',
  me = RAW.get('bw-me') || { name: '', admin: false };
const mine = (k, u = uid) => (u ? k + ':' + u : k),
  LS = { get: (k) => RAW.get(mine(k)), set: (k, v) => RAW.set(mine(k), v) };

/* Records, one document each. Strength: date-day. Walk: date-walk {type:'walk',date,min}. Own level: habit-id {type:'habit',id,name,goal,icon,color,carry,created}, ticked per day in date-h-id {type:'check',h,date,time}. settings {type:'settings',fresh:{s,c}} = week from which carried levels were cleared. gear {type:'gear',kind:'plates',plates:[[kg,count]],max} or {type:'gear',kind:'fixed',fixed:[kg]}.
   S holds them all, with a copy in localStorage; dirty = ids not yet saved on the server. */
let S = LS.get('bw-s') || {},
  dirty = new Set(LS.get('bw-d') || []),
  online = false,
  loaded = false,
  busy = false,
  rev = null;
let today = now(),
  day = null,
  plan = 'p1',
  chosen = false,
  view = 'home';
const isD = (s) => typeof s == 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const okX = (x) =>
  Array.isArray(x) && x.length > 0 && x.every((e) => Array.isArray(e) && E[e[0]] && e[1] > 0 && e[1] < 9);
const okS = (s) =>
  s &&
  typeof s == 'object' &&
  D[s.day] &&
  isD(s.date) &&
  s.sets &&
  typeof s.sets == 'object' &&
  (s.day != 'r' || okX(s.ex));
const okW = (s) => s?.type == 'walk' && isD(s.date) && s.min > 0,
  okC = (s) => s?.type == 'settings',
  okN = (n, max) => typeof n == 'number' && n > 0 && n <= max,
  okG = (s) =>
    s?.type == 'gear' &&
    (s.kind == 'fixed'
      ? Array.isArray(s.fixed) && s.fixed.length > 0 && s.fixed.length <= 40 && s.fixed.every((w) => okN(w, 200))
      : s.kind == 'plates' &&
        okN(s.max, 6) &&
        Array.isArray(s.plates) &&
        s.plates.length > 0 &&
        s.plates.length <= 8 &&
        s.plates.every((p) => Array.isArray(p) && okN(p[0], 50) && okN(p[1], 40))),
  okH = (s) =>
    s?.type == 'habit' &&
    /^[a-z0-9]+$/.test(s.id) &&
    typeof s.name == 'string' &&
    s.goal >= 1 &&
    s.goal <= 7 &&
    isD(s.created),
  okT = (s) => s?.type == 'check' && typeof s.h == 'string' && isD(s.date),
  ok = (s) => okS(s) || okW(s) || okC(s) || okH(s) || okT(s) || okG(s);
const exs = (s) => (s.day == 'r' ? s.ex : D[s.day].ex);
const sid = () => today + '-' + day,
  cur = () => S[sid()];
const ticks = (s) => exs(s).reduce((n, [k, c]) => n + (s.sets[k] || []).slice(0, c).filter(Boolean).length, 0),
  total = (x) => x.reduce((n, e) => n + e[1], 0);
const past = () =>
  Object.values(S)
    .filter((s) => okS(s) && ticks(s) > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
const walks = () => Object.values(S).filter(okW);
const mirror = () => {
  LS.set('bw-s', S);
  LS.set('bw-d', [...dirty]);
};
function status(t) {
  $('save').textContent = t;
  $('sync').textContent = t;
}
async function flush() {
  mirror();
  if (!online || !loaded || busy || !dirty.size) return;
  busy = true;
  status('Saving…');
  try {
    while (dirty.size) {
      const ids = [...dirty].slice(0, 200),
        changes = {},
        at = {};
      ids.forEach((id) => {
        changes[id] = S[id] || null;
        at[id] = S[id]?.at;
      });
      await Store.save(uid, changes);
      ids.forEach((id) => {
        if (S[id]?.at === at[id]) dirty.delete(id);
      });
      mirror();
    }
    status('Saved and synced.');
  } catch (e) {
    trouble(e);
  }
  busy = false;
}
function trouble(e) {
  if (e.status == 401) {
    online = false;
    gate('login');
    return;
  }
  if (e.status == 409) {
    RAW.del('bw-uid');
    location.reload();
    return;
  }
  status(
    e.status
      ? e.message + ' Your changes are kept on this device.'
      : 'No connection. Saved on this device and synced later.',
  );
}
function put(id, v) {
  if (v) S[id] = { ...v, at: Date.now() };
  else delete S[id];
  dirty.add(id);
  flush();
  draw();
}
function edit(f) {
  const s = JSON.parse(
    JSON.stringify(cur() || { date: today, day, sets: {}, kg: {}, done: false, ...(day == 'r' ? { ex: D.r.ex } : {}) }),
  );
  s.kg = s.kg || {};
  f(s);
  chosen = true;
  put(sid(), s);
}
/* Takes in what the server has. Changes not yet saved from this device win. */
function take(docs) {
  const R = {};
  for (const k in docs) if (ok(docs[k])) R[k] = docs[k];
  for (const id of dirty) {
    const l = S[id],
      r = R[id];
    if (!l) {
      delete R[id];
      continue;
    }
    if (!loaded && okS(r) && okS(l)) {
      for (const k in r.sets)
        l.sets[k] = (l.sets[k] || []).length ? r.sets[k].map((v, i) => v || l.sets[k][i] || 0) : r.sets[k];
      l.kg = { ...r.kg, ...l.kg };
      l.done = l.done || r.done;
      if (r.ex) l.ex = r.ex;
    }
    R[id] = l;
  }
  S = R;
  const first = !loaded;
  loaded = true;
  if (first && !chosen) suggest();
  else if (day == 'r') draft();
  mirror();
  draw();
}
async function sync() {
  if (!online || busy) return;
  busy = true;
  try {
    const r = await Store.load(uid, loaded ? rev : null);
    if (r.docs) take(r.docs);
    rev = r.rev;
    status('Saved and synced.');
  } catch (e) {
    trouble(e);
  }
  busy = false;
  flush();
}
/* The code in an invite or password link: https://.../#join-code */
const linkCode = () => location.hash.match(/^#join-([a-z0-9]{10,40})$/)?.[1];
const DEMO_TEXT = 'You are trying it out. Everything is saved on this device only.';
/* Switches this device to the person the server says is logged in. Returns false when the page has to reload. */
function adopt(s) {
  const old = uid;
  me = { name: s.name, admin: s.admin };
  RAW.set('bw-me', me);
  if (old === s.uid) return true;
  if (!old && s.admin && RAW.get('bw-s')) {
    // From the first version, which had one person
    MINE.forEach((k) => {
      if (RAW.get(k) !== null) RAW.set(mine(k, s.uid), RAW.get(k));
      RAW.del(k);
    });
    RAW.del('bw-in');
  }
  RAW.set('bw-uid', s.uid);
  if (opened && old) {
    location.reload();
    return false;
  }
  uid = s.uid;
  if (!opened) {
    S = LS.get('bw-s') || {};
    dirty = new Set(LS.get('bw-d') || []);
    ws = LS.get('bw-w') || 0;
  }
  return true;
}
/* Asks the server who we are, and shows the app or the right form. */
async function connect() {
  const code = linkCode();
  if (uid == 'demo' && !code) {
    open();
    return status(DEMO_TEXT);
  }
  try {
    const s = await Store.status();
    if (s.reset) return gate('owner');
    if (!s.setup) return gate('setup');
    if (!s.in) return code ? openLink(code) : gate('login');
    if (code) {
      history.replaceState(null, '', location.pathname);
      say(`You are already logged in as ${s.name}. Log out first to use the link.`);
    }
    if (!adopt(s)) return;
    if (!s.name) return gate('name');
    online = true;
    open();
    if (view == 'settings') settings();
    await sync();
  } catch (e) {
    if (uid || opened) {
      open();
      status(uid == 'demo' ? DEMO_TEXT : 'No connection. Saved on this device and synced later.');
    } else gate('offline');
  }
}
async function openLink(code) {
  try {
    const c = await Store.code(code);
    gate(c.kind == 'password' ? 'newpassword' : 'join', c.name);
  } catch (e) {
    history.replaceState(null, '', location.pathname);
    gate('login');
    $('ge').textContent = e.message;
  }
}

/* Forms before the app: kind -> [title, text, button, asks for username, asks for a new password] */
const NEWPW = 'Use at least 10 characters, and a password you do not use anywhere else.';
const GATE = {
  login: ['Log in', 'Welcome back.', 'Log in', true, false],
  setup: [
    'Create the owner account',
    'You are the first one here, so this account runs the site. ' + NEWPW,
    'Create account',
    true,
    true,
  ],
  join: [
    'Create your account',
    'Other people in the app cannot see what you log. ' + NEWPW,
    'Create account',
    true,
    true,
  ],
  newpassword: ['Choose a new password', NEWPW, 'Save password', false, true],
  owner: ['New owner password', NEWPW, 'Save password', false, true],
  name: [
    'Choose a username',
    'The app now has accounts. Pick the name you want to log in with. Your password and progress stay the same.',
    'Save',
    true,
    null,
  ],
  offline: [
    'No connection',
    'The app could not reach the server. Check your internet and try again.',
    'Try again',
    false,
    null,
  ],
};
let opened = false;
function open() {
  $('gate').hidden = true;
  $('app').hidden = false;
  if (!opened) {
    opened = true;
    start();
  }
}
function gate(kind, name) {
  const [title, text, button, asksName, asksNew] = GATE[kind];
  $('app').hidden = true;
  $('gate').hidden = false;
  $('gate').dataset.kind = kind;
  $('gt').textContent = title;
  $('gp').textContent = (name ? `For ${name}. ` : '') + text;
  $('gb').textContent = button;
  $('ge').textContent = '';
  $('gnw').hidden = !asksName;
  $('gn').required = asksName;
  $('g1w').hidden = asksNew === null;
  $('g1').required = asksNew !== null;
  $('g1').autocomplete = asksNew ? 'new-password' : 'current-password';
  $('g2w').hidden = !asksNew;
  $('g2').required = !!asksNew;
  $('gmore').hidden = !['login', 'join', 'offline'].includes(kind);
  $('gnew').hidden = kind != 'login';
}
$('gform').onsubmit = async (e) => {
  e.preventDefault();
  const kind = $('gate').dataset.kind,
    name = $('gn').value.trim(),
    pw = $('g1').value;
  $('ge').textContent = '';
  if (GATE[kind][4] && pw != $('g2').value) {
    $('ge').textContent = 'The two passwords are not the same.';
    return;
  }
  $('gb').disabled = true;
  try {
    if (kind == 'setup') await Store.setup(name, pw);
    if (kind == 'login') await Store.login(name, pw);
    if (kind == 'owner') await Store.owner(pw);
    if (kind == 'name') await Store.name(name);
    if (kind == 'join' || kind == 'newpassword') {
      const done = await Store.join(linkCode(), name, pw),
        tried = RAW.get('bw-s:demo');
      if (done.new && tried) {
        // Bring along what was logged while trying it out
        const id = (await Store.status()).uid;
        RAW.set('bw-s:' + id, tried);
        RAW.set('bw-d:' + id, Object.keys(tried));
        MINE.forEach((k) => RAW.del(k + ':demo'));
      }
    }
    if (kind != 'offline') RAW.del('bw-uid');
    history.replaceState(null, '', location.pathname);
    location.reload();
  } catch (x) {
    $('ge').textContent = x.message;
    $('gb').disabled = false;
  }
};
$('gtry').onclick = () => {
  RAW.set('bw-uid', 'demo');
  history.replaceState(null, '', location.pathname);
  location.reload();
};
/* A short message at the top. Text only. */
function say(text) {
  clearTimeout(levelUp.t);
  $('live').innerHTML = `<div id="up"><span>${esc(text)}</span></div>`;
  levelUp.t = setTimeout(() => {
    $('live').innerHTML = '';
  }, 5000);
}

/* Settings: account */
const forget = () => {
  MINE.forEach((k) => RAW.del(mine(k)));
  ['bw-uid', 'bw-me', 'bw-in'].forEach(RAW.del);
  location.hash = '';
  location.reload();
};
function settings() {
  const demo = uid == 'demo' || !online;
  $('sname').textContent = uid == 'demo' ? 'Trying it out' : me.name;
  $('stext').textContent =
    uid == 'demo'
      ? 'Nothing you log leaves this device. If you get an invite link and create an account, it comes along.'
      : 'You are logged in' + (me.admin ? ' and run this site.' : '.');
  $('slogin').hidden = uid != 'demo';
  $('sacc').hidden = $('out').hidden = uid == 'demo';
  $('sleave').hidden = me.admin;
  $('speople').hidden = demo || !me.admin;
  gearForm();
  if (!demo && me.admin) people(Store.people);
}
$('slogin').onclick = () => {
  RAW.del('bw-uid');
  uid = '';
  gate('login');
};
$('pform').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await Store.password($('p1').value, $('p2').value);
    $('pform').reset();
    $('pmsg').textContent = 'Password changed. Your other devices have been logged out.';
  } catch (x) {
    $('pmsg').textContent = x.message;
  }
};
$('lform').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await Store.leave($('l1').value);
    forget();
  } catch (x) {
    $('lmsg').textContent = x.message;
  }
};

/* Settings: people (owner only) */
const link = (code) => location.origin + location.pathname + '#join-' + code;
async function people(ask) {
  try {
    const r = await ask();
    $('plist').innerHTML = r.people
      .map(
        (p) =>
          `<li data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${p.owner ? 'Owner' : 'Joined ' + esc(p.joined)}</small>${p.owner ? '' : '<button data-do="pw">New password link</button><button data-do="rm">Remove</button>'}</li>`,
      )
      .join('');
    $('iw').hidden = !r.invite;
    $('inew').textContent = r.invite ? 'Make a new link' : 'Make an invite link';
    if (r.invite) {
      $('ilink').value = link(r.invite.code);
      $('itext').textContent =
        `Works for ${r.invite.uses} more ${r.invite.uses == 1 ? 'person' : 'people'} and ${r.invite.days} more ${r.invite.days == 1 ? 'day' : 'days'}. Anyone with the link can join, so only send it to people you know.`;
    }
  } catch (e) {
    $('imsg').textContent = e.message;
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    $('imsg').textContent = 'Link copied.';
  } catch {
    $('imsg').textContent = 'Select the link and copy it.';
  }
}
$('inew').onclick = () => people(Store.invite);
$('ioff').onclick = () => people(Store.uninvite);
$('icopy').onclick = () => copy($('ilink').value);
$('plist').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const id = b.closest('li').dataset.id;
  if (b.dataset.do == 'rm') {
    if (!b.dataset.y) {
      b.dataset.y = 1;
      b.textContent = 'Tap again to delete the account and all its data';
      return;
    }
    return people(() => Store.remove(id));
  }
  try {
    const r = await Store.newPassword(id);
    const i = document.createElement('input');
    i.readOnly = true;
    i.value = link(r.code);
    i.setAttribute('aria-label', 'New password link');
    b.replaceWith(i);
    i.select();
    copy(i.value);
    $('imsg').textContent += ' It works once, for 2 days. Send it only to that person.';
  } catch (x) {
    $('imsg').textContent = x.message;
  }
};

/* Settings: what to use. Nothing is deleted, and a level that is switched on again starts with a fresh goal of 3. */
function use(changes) {
  const s = S.settings || {},
    off = { ...s.off },
    fresh = { ...s.fresh };
  for (const t in changes) {
    if (changes[t] && off[t]) fresh[t] = mon(now());
    off[t] = !changes[t];
  }
  put('settings', { ...s, type: 'settings', off, fresh });
}
$('us').onchange = (e) => use({ s: e.target.checked });
$('uc').onchange = (e) => use({ c: e.target.checked });
$('wremind').onclick = () => use({ s: false, c: false });

/* Settings: weights */
const gear = () => (okG(S.gear) ? S.gear : GEAR);
const r2 = (n) => Math.round(n * 100) / 100;
/* All loads from [kg, most per side], lightest first, each with the fewest plates: [[total, plates per side]] */
function loads(types, max) {
  const o = {},
    go = (i, w, p) => {
      if (p.length && (!o[r2(w * 2)] || p.length < o[r2(w * 2)].length)) o[r2(w * 2)] = p;
      if (i == types.length) return;
      for (let n = 0; n <= Math.min(types[i][1], max - p.length); n++)
        if (n || i + 1 < types.length) go(i + 1, w + types[i][0] * n, [...p, ...Array(n).fill(types[i][0])]);
    };
  go(0, 0, []);
  return Object.entries(o)
    .map(([w, p]) => [+w, p])
    .sort((x, y) => x[0] - y[0]);
}
function choices(k) {
  const g = gear();
  if (g.kind == 'fixed') return [...new Set(g.fixed)].sort((x, y) => x - y).map((w) => [w, null]);
  const t = [...g.plates].sort((x, y) => y[0] - x[0]).map(([w, n]) => [w, Math.floor(n / (ONE.includes(k) ? 2 : 4))]);
  return loads(t, g.max);
}
function hint(k) {
  const c = choices(k).map((x) => x[0]);
  if (!c.length) return '';
  const goal = (me.admin ? OWNER_FIRST : LIGHT)[k];
  return `Try first: ${c.filter((w) => w <= goal).pop() ?? c[0]} kg`;
}
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return n > 0 ? r2(n) : 0;
};
const plateRow = ([w, n]) =>
  `<div class="plate"><input inputmode="decimal" maxlength="5" aria-label="Plate weight in kg" value="${+w || ''}"> kg × <input inputmode="numeric" maxlength="2" aria-label="How many" value="${+n || ''}"><button type="button" aria-label="Remove this plate">×</button></div>`;
function gearForm() {
  if ($('wform').contains(document.activeElement) || $('wform').dataset.dirty) return;
  const g = gear(),
    fixed = g.kind == 'fixed';
  $('wform').kind.value = g.kind;
  $('wplates').innerHTML = (fixed ? GEAR : g).plates.map(plateRow).join('');
  $('wmax').value = (fixed ? GEAR : g).max;
  $('wfixed').value = fixed ? g.fixed.join('  ') : '';
  gearKind();
}
const gearKind = () => {
  const f = $('wform').kind.value == 'fixed';
  $('wp').hidden = f;
  $('wf').hidden = !f;
};
$('wform').oninput = () => {
  $('wform').dataset.dirty = 1;
  $('wmsg').textContent = '';
  gearKind();
};
$('wadd').onclick = () => {
  $('wform').dataset.dirty = 1;
  if ($('wplates').children.length < 8) $('wplates').insertAdjacentHTML('beforeend', plateRow([0, 4]));
};
$('wplates').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $('wform').dataset.dirty = 1;
  b.parentNode.remove();
};
$('wform').onsubmit = (e) => {
  e.preventDefault();
  const fixed = $('wform').kind.value == 'fixed',
    g = fixed
      ? {
          type: 'gear',
          kind: 'fixed',
          fixed: $('wfixed')
            .value.trim()
            .split(/[\s;]+|,\s+/)
            .map(num)
            .filter(Boolean),
        }
      : {
          type: 'gear',
          kind: 'plates',
          max: +$('wmax').value,
          plates: [...$('wplates').children]
            .map((r) => [...r.querySelectorAll('input')].map((i) => num(i.value)))
            .map(([w, n]) => [w, Math.floor(n)])
            .filter(([w, n]) => w && n),
        };
  if (!okG(g)) {
    $('wmsg').textContent = fixed
      ? 'Write at least one weight, for example 2 3 5.'
      : 'Add at least one plate with a weight and a number.';
    return;
  }
  delete $('wform').dataset.dirty;
  document.activeElement.blur();
  put('gear', g);
  const n = choices('flat-press').length;
  $('wmsg').textContent = n
    ? `Saved. You can make ${n} different weights with two dumbbells.`
    : 'Saved. You need at least four of the same plate to load two dumbbells.';
};

/* Backup and log out */
$('bout').onclick = () => {
  const u = URL.createObjectURL(
      new Blob([JSON.stringify({ app: 'bench-workout', docs: S }, null, 1)], { type: 'application/json' }),
    ),
    l = document.createElement('a');
  l.href = u;
  l.download = 'workout-backup-' + now() + '.json';
  l.click();
  setTimeout(() => URL.revokeObjectURL(u), 9000);
};
$('bin').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app != 'bench-workout' || !d.docs) throw 0;
    let n = 0;
    for (const k in d.docs)
      if (/^[a-z0-9-]{3,60}$/.test(k) && ok(d.docs[k])) {
        S[k] = { ...d.docs[k], at: Date.now() };
        dirty.add(k);
        n++;
      }
    chosen = false;
    suggest();
    $('bmsg').textContent = `${n} records added.`;
    flush();
    draw();
  } catch {
    $('bmsg').textContent = 'That file is not a workout backup.';
  }
};
$('out').onclick = async () => {
  if (dirty.size && !$('out').dataset.y) {
    $('out').dataset.y = 1;
    $('bmsg').textContent = 'Some changes are not synced yet and would be lost. Tap again to log out anyway.';
    return;
  }
  try {
    await Store.logout();
  } catch (e) {
    if (e.status != 401) {
      $('bmsg').textContent = 'No connection, so you could not be logged out.';
      return;
    }
  }
  forget();
};

/* Levels: goal 3 a week each, plus whatever was missed the week before. One per day counts, so a goal never passes 7. */
function weeks() {
  const A = {
    s: new Set(
      past()
        .filter((s) => s.done)
        .map((s) => s.date),
    ),
    c: new Set(walks().map((w) => w.date)),
  };
  const all = [...past().map((s) => s.date), ...A.c, ...habits().map((h) => h.created)].sort(),
    end = mon(now()),
    f = S.settings?.fresh || {},
    out = [],
    carry = { s: 0, c: 0 };
  for (let w = all.length && mon(all[0]) < end ? mon(all[0]) : end; w <= end; w = add(w, 7)) {
    const o = { w };
    for (const t of ['s', 'c']) {
      if (f[t] === w) carry[t] = 0;
      const goal = Math.min(7, 3 + carry[t]),
        n = [0, 1, 2, 3, 4, 5, 6].filter((i) => A[t].has(add(w, i))).length;
      o[t] = { goal, extra: goal - 3, n, lv: Math.min(n, goal) };
      carry[t] = goal - Math.min(n, goal);
    }
    out.push(o);
  }
  return out;
}
const quick = (q, v) => (q.includes(v) ? q : [...q.slice(0, -1), v]);
const habits = () =>
    Object.values(S)
      .filter(okH)
      .sort((a, b) => (a.order || 0) - (b.order || 0)),
  hcol = (h) => COL[h.color] || COL[0],
  hico = (h) => (ICO.includes(h.icon) ? h.icon : 'star'),
  cid = (h, d) => d + '-h-' + h.id;
/* Weeks of an own level. The first week only asks for the days that were left when it was made. */
function hweeks(h) {
  const end = mon(now()),
    out = [];
  let carry = 0,
    w = mon(h.created);
  if (w > end) w = end;
  for (const first = w; w <= end; w = add(w, 7)) {
    const base = w == first ? Math.min(h.goal, 7 - ((dt(h.created).getDay() + 6) % 7)) : h.goal,
      goal = Math.min(7, base + (h.carry ? carry : 0)),
      n = [0, 1, 2, 3, 4, 5, 6].filter((i) => S[cid(h, add(w, i))]).length,
      lv = Math.min(n, goal);
    out.push({ w, goal, extra: goal - base, n, lv });
    carry = goal - lv;
  }
  return out;
}
const hlevel = (h) => hweeks(h).at(-1);
const on = (t) => !S.settings?.off?.[t];
const level = () => weeks().at(-1),
  NAME = { s: 'Strength', c: 'Cardio' },
  CV = { s: 'var(--s)', c: 'var(--c)' };
function levelUp(t, before) {
  const h = typeof t == 'object' ? t : null,
    l = h ? hlevel(h) : level()[t],
    name = h ? esc(h.name) : NAME[t];
  if (l.n <= before) return;
  const full = l.lv >= l.goal;
  clearTimeout(levelUp.t);
  $('live').innerHTML =
    `<div id="up" style="--a:${h ? hcol(h) : CV[t]}"><svg viewBox="0 0 24 24"><use href="icons/icons.svg#i-${h ? hico(h) : t}"/></svg><span><b>${name} level ${l.lv}/${l.goal}</b>${l.n > l.goal ? 'Bonus day. Goal already done!' : full ? 'Goal complete for this week!' : `${l.goal - l.lv} more this week`}</span></div>`;
  levelUp.t = setTimeout(() => {
    $('live').innerHTML = '';
  }, 4500);
}
const ring = (l, name, ic, col) => {
  const g = 100 / l.goal;
  return `<div class="ring" style="--a:${col}"><svg viewBox="0 0 100 100" role="img" aria-label="${name} level ${l.lv} of ${l.goal}">${Array.from({ length: l.goal }, (_, i) => `<circle cx="50" cy="50" r="44" pathLength="100" class="${i < l.lv ? 'f' : ''}" stroke-dasharray="${g - 2.5} ${100 - g + 2.5}" stroke-dashoffset="${-(i * g + 1.25)}"/>`).join('')}</svg><div><svg viewBox="0 0 24 24" aria-hidden="true"><use href="icons/icons.svg#i-${ic}"/></svg><b>${l.lv}/${l.goal}</b></div></div>`;
};
function home() {
  $('welcome').hidden = !!(S.gear || S.settings || past().length || walks().length || habits().length);
  const L = level(),
    d = now(),
    left = 7 - ((dt(d).getDay() + 6) % 7),
    ss = past()
      .filter((s) => s.done)
      .map((s) => s.date),
    wd = walks().map((w) => w.date),
    sT = ss.includes(d),
    sY = ss.includes(add(d, -1)),
    cT = wd.includes(d);
  $('range').textContent =
    `${fmt(L.w)} to ${fmt(add(L.w, 6))}. ${left == 1 ? 'Last day!' : left + ' days left, today included.'}`;
  $('rings').innerHTML = ['s', 'c']
    .filter(on)
    .map((t) => {
      const l = L[t];
      return `<button class="card ${t == 'c' ? 'cardio' : ''}" data-t="${t}">${ring(l, NAME[t], t, CV[t])}<h2>${NAME[t]}</h2><p>${l.lv >= l.goal ? 'Goal complete' : `${l.goal - l.lv} to go`}${l.extra ? `, ${l.extra} carried over` : ''}</p></button>`;
    })
    .join('');
  // Title and text for today: strength decides if it is in use, otherwise cardio
  const [t1, t2] = !on('s')
    ? cT
      ? ['Walk done today', 'Nice. Extra walking today adds to the same day.']
      : ['Ready for a walk?', 'One walk today gives a level.']
    : sT && (cT || !on('c'))
      ? ['All done for today', 'Eat, sleep and recover.']
      : sT
        ? ['Strength done today', 'Rest those muscles tomorrow. A walk still counts today.']
        : sY
          ? [
              'Recovery day for strength',
              'You trained yesterday, so today is a good day ' + (on('c') ? 'for a walk.' : 'to rest.'),
            ]
          : L.s.lv >= L.s.goal
            ? ['Strength goal reached', 'Extra workouts are a bonus and don’t count towards next week.']
            : ['Ready for strength', 'Your muscles have had time to recover.'];
  $('tip').textContent = t1;
  $('tip2').textContent = t2;
  $('today').hidden = $('week').hidden = $('howsc').hidden = !on('s') && !on('c');
  $('goS').hidden = !on('s');
  $('goC').hidden = !on('c');
  const H = habits(),
    td = H.filter((h) => h.goal == 7 && !S[cid(h, d)]).map((h) => h.name);
  $('todo').textContent = !H.length
    ? 'Add something you want to do every week.'
    : td.length
      ? `Left today: ${td.join(', ')}.`
      : H.some((h) => h.goal == 7)
        ? 'Everything daily is done for today.'
        : '';
  $('habs').innerHTML =
    H.map((h) => {
      const l = hlevel(h),
        k = S[cid(h, d)];
      return `<div class="card hab" style="--a:${hcol(h)}" data-h="${h.id}"><button class="open" aria-label="${esc(h.name)}, details">${ring(l, esc(h.name), hico(h), hcol(h))}<h2>${esc(h.name)}</h2>${l.extra ? `<p>${l.extra} carried over</p>` : ''}</button><button class="mark ${k ? 'ok' : 'on'}">${k ? '✓ ' + (k.time ? 'Done ' + esc(k.time) : 'Done today') : 'Mark today'}</button></div>`;
    }).join('') + '<button class="add"><span>+</span>Add a level</button>';
  const c = S[now() + '-' + day],
    dn = D[day].name;
  $('goS').textContent = sT
    ? 'See today’s workout'
    : c && ticks(c)
      ? `Continue ${dn}`
      : day == 'r'
        ? 'Random workout'
        : `Start ${P[plan].name}, ${dn}`;
  $('goC').textContent = cT ? 'Add more walking' : 'Log a walk';
  $('dots').innerHTML = [...'MTWTFSS']
    .map((l, i) => {
      const k = add(L.w, i),
        a = ss.includes(k),
        b = wd.includes(k);
      return `<div class="${k == d ? 'now' : ''}" aria-label="${fmt(k)}: ${[on('s') && a && 'strength', on('c') && b && 'cardio'].filter(Boolean).join(' and ') || 'nothing logged'}">${l}${on('s') ? `<i class="${a ? 's' : ''}"></i>` : ''}${on('c') ? `<i class="${b ? 'c' : ''}"></i>` : ''}</div>`;
    })
    .join('');
  const x = ['s', 'c'].filter((t) => on(t) && L[t].extra);
  $('carry').hidden = !x.length;
  $('carryT').textContent =
    x.map((t) => `${L[t].extra} ${NAME[t].toLowerCase()}`).join(' and ') +
    ' from last week. If you were ill or away, you can clear this and go back to 3.';
}
$('rings').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) go(b.dataset.t == 's' ? 'workout' : 'cardio');
};

/* Own levels: tick, details, add and edit */
let hid = null,
  fv = null;
const tickDay = (h, d) => {
  const b = hlevel(h).n,
    k = cid(h, d),
    n = new Date();
  if (S[k]) put(k, null);
  else {
    put(k, {
      type: 'check',
      h: h.id,
      date: d,
      ...(d == now() ? { time: pad(n.getHours()) + ':' + pad(n.getMinutes()) } : {}),
    });
    levelUp(h, b);
  }
};
$('habs').onclick = (e) => {
  if (e.target.closest('.add')) return form();
  const x = e.target.closest('[data-h]');
  if (!x) return;
  const h = S['habit-' + x.dataset.h];
  if (!h) return;
  if (e.target.closest('.mark') && !S[cid(h, now())]) return tickDay(h, now());
  hid = h.id;
  detail();
  $('hd').showModal();
};
function detail() {
  const h = S['habit-' + hid];
  if (!h) {
    if ($('hd').open) $('hd').close();
    return;
  }
  const l = hlevel(h);
  $('hd').style.setProperty('--a', hcol(h));
  $('hdn').textContent = h.name;
  $('hdl').textContent = `Level ${l.lv}/${l.goal} this week.${l.extra ? ` ${l.extra} carried over.` : ''}`;
  $('hdays').innerHTML = [...'MTWTFSS']
    .map((c, i) => {
      const d = add(l.w, i),
        o = !!S[cid(h, d)];
      return `<button data-d="${d}" class="${o ? 'on' : ''}" aria-pressed="${o}" aria-label="${fmt(d)}" ${d > now() ? 'disabled' : ''}><small>${c}</small>${o ? '✓' : dt(d).getDate()}</button>`;
    })
    .join('');
}
$('hdays').onclick = (e) => {
  const b = e.target.closest('button'),
    h = S['habit-' + hid];
  if (b && h) {
    tickDay(h, b.dataset.d);
    detail();
  }
};
$('hclose').onclick = () => $('hd').close();
$('hedit').onclick = () => {
  $('hd').close();
  form(S['habit-' + hid]);
};
$('hd').onclose = () => {
  delete $('hdel').dataset.y;
  $('hdel').textContent = 'Delete this level';
};
$('hdel').onclick = () => {
  const b = $('hdel');
  if (!b.dataset.y) {
    b.dataset.y = 1;
    b.textContent = 'Tap again to delete it and its history';
    return;
  }
  for (const k in S)
    if (okT(S[k]) && S[k].h == hid) {
      delete S[k];
      dirty.add(k);
    }
  put('habit-' + hid, null);
  $('hd').close();
};
function form(h) {
  const n = habits().length;
  fv = h ? { ...h } : { name: '', goal: 7, icon: 'star', color: n % 6, carry: false };
  fopen();
}
function fopen() {
  $('hname').value = fv.name;
  fdraw();
  if (!$('hf').open) $('hf').showModal();
}
function fdraw() {
  $('hf').style.setProperty('--a', hcol(fv));
  $('hft').textContent = fv.id ? 'Edit level' : 'New level';
  const bt = (on, a, x) => `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" ${a}>${x}</button>`;
  $('hgoal').innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => bt(n == fv.goal, `data-n="${n}"`, n)).join('');
  const ib = (i) =>
      bt(
        i == fv.icon,
        `data-i="${i}" aria-label="${INAME[i] || i}"`,
        `<svg><use href="icons/icons.svg#i-${i}"/></svg>`,
      ),
    cb = (i) => bt(i == fv.color, `data-c="${i}" aria-label="Colour ${i + 1}" style="--x:${COL[i]}"`, ''),
    pl = (o, w) =>
      `<button type="button" class="more" data-more="1" aria-expanded="${!!o}" aria-label="${o ? 'Show fewer' : 'Show more'} ${w}">${o ? '−' : '+'}</button>`,
    all = (G, f) => G.map(([n, x]) => `<p>${n}</p>${x.map(f).join('')}`).join('');
  $('hico').innerHTML = quick(QI, fv.icon).map(ib).join('') + pl(fv.mi, 'icons') + (fv.mi ? all(ICOG, ib) : '');
  $('hcol').innerHTML = quick(QC, fv.color).map(cb).join('') + pl(fv.mc, 'colours') + (fv.mc ? all(COLG, cb) : '');
  $('hcw').hidden = fv.goal == 7;
  $('hcarry').checked = !!fv.carry;
}
$('hgoal').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    fv.goal = +b.dataset.n;
    fdraw();
  }
};
$('hico').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    if (b.dataset.more) fv.mi = !fv.mi;
    else fv.icon = b.dataset.i;
    fdraw();
  }
};
$('hcol').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    if (b.dataset.more) fv.mc = !fv.mc;
    else fv.color = +b.dataset.c;
    fdraw();
  }
};
$('hcarry').onchange = (e) => {
  fv.carry = e.target.checked;
};
$('hname').oninput = (e) => {
  fv.name = e.target.value;
  e.target.setCustomValidity('');
};
$('hcancel').onclick = () => $('hf').close();
$('hf').onclose = () => {
  fv = null;
};
$('hform').onsubmit = (e) => {
  e.preventDefault();
  const name = fv.name.trim();
  if (!name) {
    $('hname').focus();
    $('hname').setCustomValidity('Give it a name first');
    $('hname').reportValidity();
    return;
  }
  const id = fv.id || Date.now().toString(36);
  put('habit-' + id, {
    type: 'habit',
    id,
    name,
    goal: fv.goal,
    icon: fv.icon,
    color: fv.color,
    carry: fv.goal < 7 && !!fv.carry,
    created: fv.created || now(),
    order: fv.order || Date.now(),
  });
  $('hf').close();
};
$('wgear').onclick = () => go('settings');
$('gear').onclick = () => go('settings');
$('goS').onclick = () => go('workout');
$('goC').onclick = () => go('cardio');
$('fresh').onclick = () => {
  const w = mon(now());
  put('settings', { ...S.settings, type: 'settings', fresh: { ...(S.settings?.fresh || {}), s: w, c: w } });
};

/* Strength */
function next(p) {
  const l = past().find((s) => D[s.day].plan == p),
    ds = P[p].days;
  return l ? (l.date == today ? l.day : ds[(ds.indexOf(l.day) + 1) % ds.length]) : ds[0];
}
function suggest() {
  let l = past()[0];
  if (l && l.day == 'r' && l.date != today) l = past().find((s) => s.day != 'r');
  plan = l ? D[l.day].plan : 'p1';
  day = next(plan);
  build();
}
const lastKg = (k) => {
  const s = past().find((s) => !(s.date == today && s.day == day) && s.kg?.[k]);
  return s ? s.kg[k] : '';
};
const any = (a) => a[Math.floor(Math.random() * a.length)];
function shuffle() {
  const l = past()[0],
    old = new Set([...(l ? exs(l).map((e) => e[0]) : []), ...D.r.ex.map((e) => e[0])]),
    u = [];
  SLOTS.forEach((p) => {
    const f = p.filter((k) => !u.includes(k)),
      n = f.filter((k) => !old.has(k));
    u.push(any(n.length ? n : f));
  });
  D.r.ex = u.map(mk);
  LS.set('bw-r', { date: today, ex: D.r.ex });
}
function draft() {
  const c = S[today + '-r'],
    l = LS.get('bw-r');
  if (okS(c)) D.r.ex = c.ex;
  else if (l?.date == today && okX(l.ex) && l.ex.length == SLOTS.length) D.r.ex = l.ex;
  else shuffle();
}
const bkey = () => JSON.stringify([day, D[day].ex, gear()]);
function build() {
  if (day == 'r') draft();
  $('plans').innerHTML = Object.entries(P)
    .map(
      ([k, p]) =>
        `<button data-p="${k}" aria-pressed="${k == plan}" class="${k == plan ? 'on' : ''}">${p.name}<small>${p.sub}</small></button>`,
    )
    .join('');
  $('days').innerHTML =
    plan == 'r'
      ? '<button data-sh="1">Shuffle again</button>'
      : P[plan].days
          .map(
            (d) =>
              `<button data-d="${d}" aria-pressed="${d == day}" class="${d == day ? 'on' : ''}">${D[d].name}</button>`,
          )
          .join('');
  $('lead').textContent = P[plan].lead;
  $('dt').textContent = D[day].title;
  build.k = bkey();
  $('list').innerHTML = D[day].ex
    .map(
      ([k, n, r, x], j) =>
        `<div class="ex card" data-k="${k}"><button class="pic" data-how="${k}" aria-label="How to do ${E[k][1]}"><img src="img/${k}-2.jpg" alt=""><span>How to</span></button><div><h3>${E[k][1]}</h3><p class="goal">${+n} sets × ${esc(r)}${x ? ', ' + esc(x) : ' reps'}</p><div class="sets">${Array.from({ length: n }, (_, i) => `<button data-i="${i}" aria-label="Set ${i + 1}">${i + 1}</button>`).join('')}</div>${
          NOKG.includes(k)
            ? ''
            : `<label class="kg">${(gear().kind == 'fixed' ? 'Weight ' : 'Plates ') + (k == 'barbell-curl' ? 'on the bar' : gear().kind == 'fixed' ? 'per dumbbell' : ONE.includes(k) ? 'on one dumbbell' : 'on each dumbbell')} <select id="kg-${k}"><option value="">Choose weight</option>${choices(
                k,
              )
                .map(([w, p]) => `<option value="${w}">${w} kg${p ? `: ${p.join(' + ')} per side` : ''}</option>`)
                .join('')}</select><span></span></label>`
        }${day == 'r' ? `<button class="swap" data-j="${j}">Swap this one</button>` : ''}</div></div>`,
    )
    .join('');
  paint();
}
function paint() {
  if (build.k != bkey()) return build();
  const s = cur() || { day, ex: D[day].ex, sets: {}, kg: {} },
    n = ticks(s),
    t = total(D[day].ex);
  $('count').textContent = `${n} of ${t} sets done. Tap a number when you finish that set.`;
  $('fill').style.width = (n / t) * 100 + '%';
  const sh = document.querySelector('[data-sh]');
  if (sh) sh.hidden = n > 0;
  document.querySelectorAll('#list .ex').forEach((x) => {
    const k = x.dataset.k,
      a = s.sets[k] || [];
    let all = true,
      some = false;
    x.querySelectorAll('.sets button').forEach((b, i) => {
      const o = !!a[i];
      all = all && o;
      some = some || o;
      b.classList.toggle('on', o);
      b.setAttribute('aria-pressed', o);
      b.textContent = o ? '✓' : i + 1;
    });
    x.classList.toggle('done', all);
    const w = x.querySelector('.swap');
    if (w) w.hidden = some || !!s.done;
    const i = x.querySelector('select');
    if (i) {
      const l = lastKg(k),
        v = s.kg?.[k] || '';
      if (document.activeElement != i) {
        if (v && ![...i.options].some((o) => o.value == v)) i.add(new Option(v + ' kg', v));
        i.value = v;
      }
      x.querySelector('.kg span').textContent = l ? `Last time: ${l} kg` : hint(k);
    }
  });
  $('finish').textContent = s.done ? 'Continue this workout' : 'Finish and level up';
  $('finish').disabled = !n;
  $('finish').style.opacity = n ? 1 : 0.5;
  const ds = P[plan].days,
    nx = ds[(ds.indexOf(day) + 1) % ds.length];
  $('msg').hidden = !s.done;
  $('msg').textContent = s.done
    ? `Workout done: ${n} of ${t} sets.${day == 'r' ? '' : ` Next time: ${D[nx].name}.`}`
    : '';
}
$('plans').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    plan = b.dataset.p;
    day = next(plan);
    chosen = true;
    build();
  }
};
$('days').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.sh) {
    if (cur()) put(sid(), null);
    shuffle();
  } else day = b.dataset.d;
  chosen = true;
  build();
};
$('list').onclick = (e) => {
  const h = e.target.closest('[data-how]');
  if (h) {
    $('how').innerHTML = card(E[h.dataset.how]);
    $('dlg').showModal();
    return;
  }
  const w = e.target.closest('.swap');
  if (w) {
    const j = +w.dataset.j,
      u = D.r.ex.map((x) => x[0]);
    D.r.ex = D.r.ex.map((x, i) =>
      i == j
        ? mk(any(SLOTS[j].filter((k) => !u.includes(k)).concat(SLOTS[j].every((k) => u.includes(k)) ? [x[0]] : [])))
        : x,
    );
    LS.set('bw-r', { date: today, ex: D.r.ex });
    if (cur())
      edit((s) => {
        s.ex = D.r.ex;
      });
    else build();
    return;
  }
  const b = e.target.closest('.sets button');
  if (!b) return;
  const k = b.closest('.ex').dataset.k,
    i = +b.dataset.i,
    c = D[day].ex.find((x) => x[0] == k)[1],
    before = level().s.n;
  let on;
  edit((s) => {
    const a = Array.from({ length: c }, (_, j) => (s.sets[k]?.[j] ? 1 : 0));
    on = a[i] = a[i] ? 0 : 1;
    s.sets[k] = a;
    if (!on) s.done = false;
    if (ticks(s) == total(exs(s))) s.done = true;
    if (on && !NOKG.includes(k) && !s.kg[k] && lastKg(k)) s.kg[k] = lastKg(k);
  });
  if (on && !cur().done) rest(BIG.includes(k) ? 120 : 60);
  else stop();
  levelUp('s', before);
};
$('list').addEventListener('change', (e) => {
  const k = e.target.closest('.ex').dataset.k,
    v = e.target.value;
  e.target.blur();
  edit((s) => {
    s.kg[k] = v;
  });
});
$('finish').onclick = () => {
  const b = level().s.n;
  edit((s) => {
    s.done = !s.done;
  });
  stop();
  levelUp('s', b);
};

/* Rest timer */
let until = 0,
  tick,
  ac;
const mmss = (r) => Math.floor(r / 60) + ':' + pad(r % 60);
const clock = () => {
  const r = Math.ceil((until - Date.now()) / 1000);
  if (r <= 0) {
    clearInterval(tick);
    $('clock').textContent = 'Go!';
    beep();
    tick = setTimeout(stop, 5000);
    return;
  }
  $('clock').textContent = mmss(r);
};
function rest(s) {
  clearInterval(tick);
  try {
    ac = ac || new AudioContext();
    ac.resume();
  } catch {}
  until = Date.now() + s * 1000;
  $('rest').hidden = false;
  tick = setInterval(clock, 250);
  clock();
}
function stop() {
  clearInterval(tick);
  clearTimeout(tick);
  $('rest').hidden = true;
}
function beep() {
  try {
    const o = ac.createOscillator(),
      g = ac.createGain();
    o.connect(g).connect(ac.destination);
    o.frequency.value = 880;
    g.gain.value = 0.15;
    o.start();
    o.stop(ac.currentTime + 0.35);
  } catch {}
  try {
    navigator.vibrate?.(300);
  } catch {}
}
$('skip').onclick = stop;
$('more').onclick = () => rest(Math.max(0, (until - Date.now()) / 1000) + 30);

/* Cardio: the walk start time is kept, so the clock is right even if the phone was locked */
let ws = LS.get('bw-w') || 0;
const walkMin = () => Math.min(300, Math.max(1, Math.round((Date.now() - ws) / 60000)));
function wclock() {
  if (ws) $('wt').textContent = mmss(Math.floor((Date.now() - ws) / 1000));
}
setInterval(wclock, 1000);
function log(m) {
  const d = now(),
    id = d + '-walk',
    b = level().c.n;
  put(id, { type: 'walk', date: d, min: Math.min(999, (S[id]?.min || 0) + m) });
  levelUp('c', b);
}
function cardio() {
  const l = level().c,
    w = S[now() + '-walk'];
  $('cl').textContent = `Level ${l.lv}/${l.goal} this week. A day with a logged walk counts as one level.`;
  $('wgo').textContent = ws ? 'Finish and level up' : 'Start walk';
  $('wx').hidden = !ws;
  if (ws) wclock();
  else $('wt').textContent = '0:00';
  $('wtoday').hidden = !w;
  $('wtx').textContent = w ? `Today: ${w.min} min walked` : '';
}
$('wgo').onclick = () => {
  if (ws) {
    const m = walkMin();
    ws = 0;
    LS.set('bw-w', 0);
    log(m);
  } else {
    ws = Date.now();
    LS.set('bw-w', ws);
  }
  cardio();
};
$('wx').onclick = () => {
  ws = 0;
  LS.set('bw-w', 0);
  cardio();
};
const mv = () => parseInt($('wmin').value) || 0,
  ml = () => {
    $('wlog').textContent = mv() ? `Log ${mv()} min` : 'Log walk';
    $('wlog').disabled = !mv();
    document.querySelectorAll('#mins button').forEach((b) => b.classList.toggle('on', +b.textContent == mv()));
  };
$('mins').innerHTML = [15, 20, 30, 45, 60].map((m) => `<button>${m}</button>`).join('');
$('mins').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    $('wmin').value = b.textContent;
    ml();
  }
};
$('wmin').oninput = () => {
  $('wmin').value = $('wmin').value.replace(/\D/g, '');
  ml();
};
$('wlog').onclick = () => log(mv());
$('wdel').onclick = () => put(now() + '-walk', null);

/* Library */
function card([k, n, b, s, x]) {
  return `<div class="pics">${[1, 2].map((i) => `<figure><img src="img/${k}-${i}.jpg" width="575" height="500" alt="${n}, position ${i}"><figcaption>${(k == 'incline-curl' ? ['One arm', 'Other arm'] : ['Start', 'Finish'])[i - 1]}</figcaption></figure>`).join('')}</div><h3>${n}</h3><p class="goal">${b}</p><ol>${s.map((q) => `<li>${q}</li>`).join('')}</ol>${x ? `<p class="note">${x}</p>` : ''}`;
}
$('jump').innerHTML = G.map((g) => `<button data-g="${g[0]}">${g[1]}</button>`).join('');
$('jump').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) $('g-' + b.dataset.g).scrollIntoView();
};
$('lib').innerHTML = G.map(
  ([id, t, es]) =>
    `<section id="g-${id}"><h2>${t}</h2><div class="grid">${es.map((e) => `<article class="how card">${card(e)}</article>`).join('')}</div></section>`,
).join('');
$('shut').onclick = () => $('dlg').close();
$('dlg').onclick = (e) => {
  if (e.target == $('dlg')) $('dlg').close();
};

/* History */
function hist() {
  const hw = habits().map((h) => [h, hweeks(h)]);
  $('wks').innerHTML = weeks()
    .reverse()
    .slice(0, 12)
    .map(
      (w, i) =>
        `<div class="wk"><span>${i ? `${fmt(w.w)} to ${fmt(add(w.w, 6))}` : 'This week'}</span>${on('s') ? `<b>${NAME.s} ${w.s.lv}/${w.s.goal}</b>` : ''}${on('c') ? `<b class="cardio">${NAME.c} ${w.c.lv}/${w.c.goal}</b>` : ''}${hw
          .map(([h, ws]) => {
            const x = ws.find((q) => q.w == w.w);
            return x ? `<b style="--a:${hcol(h)}">${esc(h.name)} ${x.lv}/${x.goal}</b>` : '';
          })
          .join('')}</div>`,
    )
    .join('');
  const it = [
    ...past().map((s) => ({ id: s.date + '-' + s.day, date: s.date, at: s.at, s })),
    ...walks().map((w) => ({ id: w.date + '-walk', date: w.date, at: w.at, w })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  $('logs').innerHTML = it.length
    ? it
        .map(
          ({ id, date, s, w }) =>
            `<div class="log card ${w ? 'cardio' : ''}" data-id="${esc(id)}"><h3>${esc(fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>${
              w
                ? `<p class="goal">Walk, ${+w.min} min</p>`
                : `<p class="goal">${s.day == 'r' ? 'Random workout' : P[D[s.day].plan].name + ', ' + D[s.day].title}</p><ul>${exs(
                    s,
                  )
                    .filter((e) => (s.sets[e[0]] || []).some(Boolean))
                    .map(
                      ([k]) =>
                        `<li>${E[k][1]}: ${s.sets[k].filter(Boolean).length} sets${s.kg?.[k] ? ' at ' + esc(s.kg[k]) + ' kg' : ''}</li>`,
                    )
                    .join(
                      '',
                    )}</ul>${s.done ? '' : '<p class="lead">Not finished, so it gives no level yet.</p><button data-fin="1">Mark as finished</button>'}`
            }<button data-del="1">Delete</button></div>`,
        )
        .join('')
    : `<p class="lead" style="margin-top:16px">${on('s') || on('c') ? 'Your workouts and walks show up here.' : 'See each of your levels week by week above.'}</p>`;
}
$('logs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const id = b.closest('.log').dataset.id;
  if (b.dataset.fin) return put(id, { ...S[id], done: true });
  if (!b.dataset.y) {
    b.dataset.y = 1;
    b.textContent = 'Tap again to delete';
    setTimeout(() => {
      if (b.isConnected) {
        delete b.dataset.y;
        b.textContent = 'Delete';
      }
    }, 4000);
    return;
  }
  put(id, null);
};

function draw() {
  useOnly();
  paint();
  home();
  cardio();
  if ($('hd').open) detail();
  if (view == 'history') hist();
  if (view == 'settings') {
    gearForm();
    $('us').checked = on('s');
    $('uc').checked = on('c');
  }
}
/* Strength and cardio can be switched off in Settings, for example to use the app only for reminders */
function useOnly() {
  document.querySelectorAll('[data-need]').forEach((x) => {
    x.hidden = !on(x.dataset.need);
  });
}
const V = ['home', 'workout', 'cardio', 'exercises', 'history', 'settings'];
function go(v) {
  if (location.hash == '#' + v) route();
  else location.hash = v;
}
function route() {
  view = V.find((x) => '#' + x == location.hash) || 'home';
  if ((!on('s') && ['workout', 'exercises'].includes(view)) || (!on('c') && view == 'cardio')) view = 'home';
  V.forEach((x) => {
    $('v-' + x).hidden = x != view;
  });
  document
    .querySelectorAll('#nav a')
    .forEach((a) =>
      a.hash == '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    );
  draw();
  if (view == 'settings') settings();
  scrollTo(0, 0);
}
addEventListener('hashchange', () => (linkCode() ? location.reload() : opened && route()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = now();
  if (t != today && !(cur() && !cur().done && Date.now() - cur().at < 4 * 36e5)) {
    today = t;
    chosen = false;
    suggest();
  }
  draw();
  sync();
});
function start() {
  for (const k in S) if (!ok(S[k])) delete S[k];
  suggest();
  ml();
  route();
}
let shown = now();
setInterval(() => {
  if (now() != shown) {
    shown = now();
    draw();
  }
}, 30000);
setInterval(() => {
  if (!document.hidden) sync();
}, 60000);
addEventListener('online', () => (online ? sync() : connect()));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
/* Logged in before: show the app at once and sync afterwards */
if (location.protocol == 'http:' && !['localhost', '127.0.0.1'].includes(location.hostname))
  location.replace(location.href.replace('http:', 'https:'));
else {
  if (!linkCode() && (uid || RAW.get('bw-in'))) open();
  connect();
}
