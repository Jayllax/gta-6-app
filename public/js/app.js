import { tr, tx, dec, LANG, LOC, look, setLook, deep } from './i18n.js';
import { BADGES, medal } from './badges.js';
import { G, TOOLS, CARDIO, PLANS, FOCUS, BIG, GEAR, LIGHT, COL, COLG, ICOG, ICO, INAME, QI, QC } from './data.js';
import { Store } from './store.js';

const $ = (i) => document.getElementById(i),
  E = {};
// An exercise is [id, name, position, steps, note, {tools, w, reps, f, g}]
G.forEach((g) =>
  g[2].forEach((e) => {
    E[e[0]] = e;
    e[5].g = g[0];
  }),
);
const PM = Object.fromEntries(PLANS.map((p) => [p.id, p])),
  has = (k, f) => E[k][5].f.includes(f);
const pad = (n) => String(n).padStart(2, '0'),
  iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
  dt = (s) => new Date(s + 'T12:00'),
  add = (s, n) => {
    const d = dt(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  },
  mon = (s) => add(s, -((dt(s).getDay() + 6) % 7));
const fmt = (s, o) => dt(s).toLocaleDateString(LOC, o || { day: 'numeric', month: 'short' }),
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
  MINE = ['bw-s', 'bw-d', 'bw-r', 'bw-w', 'bw-f', 'bw-a', 'bw-l', 'bw-p'];
let uid = RAW.get('bw-uid') || '',
  me = RAW.get('bw-me') || { name: '', admin: false };
const mine = (k, u = uid) => (u ? k + ':' + u : k),
  LS = { get: (k) => RAW.get(mine(k)), set: (k, v) => RAW.set(mine(k), v) };

/* Records, one document each. Strength: date-day. Cardio: one per activity and day. Walk: date-walk {type:'walk',date,min,km,kcal}. Others: date-c-activity {type:'cardio',act,name,date,min,km,kcal}. Body weight: date-kg {type:'weight',date,kg}. Unlocked achievements: badges {type:'badges',got:{id:date}}. Calories eaten that day: date-kcal {type:'intake',date,kcal}. profile {type:'profile',name,pic}, where pic is a small square JPEG as a data address. Own goal: habit-id {type:'habit',id,name,goal,goals:[[week,goal]],icon,color,carry,created,steps:{total,step,unit} or {list:[{id,name}]}}, ticked per day in date-h-id {type:'check',h,date,time}. A goal with steps that is only partly done that day: date-p-id {type:'part',h,date,amount} or {...,done:[step id]}. When the day is full, that becomes a tick. settings {type:'settings',fresh:{s,c}} = week from which carried levels were cleared. Workouts since plans came along also keep {name, lv, ex}, so changing a plan never changes history. Own plan: plan-own-id {type:'plan',id,name,lv,ex}. Saved (bookmarked) plan: fav-planid {type:'fav',plan}. settings can also hold {off, goals:{s:[[week,goal]],c:[...]}, since:{s:week}, away:{s:[[week,week]]} = weeks it was switched off, nudge:false = no reminder when a window is closing, levels:false = no message when a level changes, sound:false, frozen:[week] = weeks no level can fall, have:'dbh'}. Reminder: rem-key {type:'remind',for,time:'08:30',days:'1234567',off}, where for is s, c or h-id. key is the same for the first one and for-something for more. gear {type:'gear',kind:'plates',plates:[[kg,count]],max} or {type:'gear',kind:'fixed',fixed:[kg]}.
   S holds them all, with a copy in localStorage; dirty = ids not yet saved on the server. */
let S = LS.get('bw-s') || {},
  dirty = new Set(LS.get('bw-d') || []),
  online = false,
  loaded = false,
  busy = false,
  rev = null;
let today = now(),
  day = null,
  chosen = false,
  view = 'home';
const isD = (s) => typeof s == 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
/* An exercise in a plan: [exercise, sets, reps, note, rest in seconds] */
const okX = (x) =>
  Array.isArray(x) &&
  x.length > 0 &&
  x.length <= 30 &&
  x.every(
    (e) =>
      Array.isArray(e) &&
      E[e[0]] &&
      Number.isInteger(e[1]) &&
      e[1] > 0 &&
      e[1] < 11 &&
      typeof e[2] == 'string' &&
      e[2].length < 40 &&
      (e[4] === undefined || (e[4] >= 0 && e[4] <= 600)),
  );
const okS = (s) =>
  s &&
  typeof s == 'object' &&
  typeof s.day == 'string' &&
  isD(s.date) &&
  s.sets &&
  typeof s.sets == 'object' &&
  (s.ex ? okX(s.ex) : !!PM[s.day]);
const okP = (s) => s?.type == 'plan' && /^own-[a-z0-9]+$/.test(s.id) && typeof s.name == 'string' && okX(s.ex);
const okW = (s) =>
    (s?.type == 'walk' ||
      (s?.type == 'cardio' && typeof s.act == 'string' && (!s.name || typeof s.name == 'string'))) &&
    isD(s.date) &&
    s.min > 0,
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
  okF = (s) => s?.type == 'fav' && typeof s.plan == 'string',
  okB = (s) => s?.type == 'weight' && isD(s.date) && okN(s.kg, 500),
  okE = (s) => s?.type == 'intake' && isD(s.date) && okN(s.kcal, 30000),
  okA = (s) => s?.type == 'badges' && !!s.got && typeof s.got == 'object' && Object.values(s.got).every(isD),
  okI = (s) =>
    s?.type == 'profile' &&
    (!s.name || typeof s.name == 'string') &&
    (!s.pic || /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.pic)),
  okR = (s) =>
    s?.type == 'remind' &&
    /^(s|c|h-[a-z0-9]+)$/.test(s.for) &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(s.time) &&
    /^[1-7]{1,7}$/.test(s.days),
  okQ = (s) =>
    s?.type == 'part' &&
    typeof s.h == 'string' &&
    typeof s.date == 'string' &&
    (+s.amount > 0 || Array.isArray(s.done)),
  ok = (s) =>
    okB(s) ||
    okE(s) ||
    okA(s) ||
    okI(s) ||
    okS(s) ||
    okR(s) ||
    okQ(s) ||
    okW(s) ||
    okC(s) ||
    okH(s) ||
    okT(s) ||
    okG(s) ||
    okP(s) ||
    okF(s);
/* Fills in what a plan leaves out: [id, sets, reps?, rest?] -> [id, sets, reps, note, rest] */
const REST = { cardio: 30, stretch: 10, core: 45, chest: 90, back: 90, legs: 90 };
const restOf = (k) => (BIG.includes(k) ? 120 : REST[E[k][5].g] || 60);
const full = ([k, n, reps, rest]) => [k, n, reps || E[k][5].reps, has(k, 'u') ? 'each side' : '', rest ?? restOf(k)];
const planEx = (id) => (PM[id] ? PM[id].ex.map(full) : S['plan-' + id]?.ex);
const exs = (s) => s.ex || planEx(s.day);
const isNum = (t) => /^[\d–]+$/.test(t);
/* "20 sec", "5 min" and "as many as you can" are saved in English and translated when shown */
const repText = (r) => tr(r).replace(/ sec$/, ' ' + tr('sec'));
const goalText = ([, n, reps, x]) =>
  `${+n} ${tr('sets')} × ${esc(repText(reps))}${isNum(reps) ? ' reps' : ''}${x ? ', ' + esc(tr(x)) : ''}`.replace(
    /^1 sets/,
    '1 set',
  );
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
  status(tr('Saving…'));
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
    status(tr('Saved and synced.'));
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
      ? e.message + ' ' + tr('Your changes are kept on this device.')
      : tr('No connection. Saved on this device and synced later.'),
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
  const s = JSON.parse(JSON.stringify(cur() || { date: today, day, ...now4(), sets: {}, kg: {}, done: false }));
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
  followLook();
  if (first && !chosen) suggest();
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
    status(tr('Saved and synced.'));
  } catch (e) {
    trouble(e);
  }
  busy = false;
  flush();
}
/* The code in an invite or password link: https://.../#join-code */
const linkCode = () => location.hash.match(/^#join-([a-z0-9]{10,40})$/)?.[1];
const DEMO_TEXT = tr('Trial mode. Data is saved on this device only.');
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
    act = CARDIO[LS.get('bw-a')] ? LS.get('bw-a') : 'walk';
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
      say(tx`You are already logged in as ${s.name}. Log out first to use the link.`);
    }
    if (!adopt(s)) return;
    if (!s.name) return gate('name');
    online = true;
    open();
    if (view == 'settings') settings();
    await sync();
    pushInit();
  } catch (e) {
    if (uid || opened) {
      open();
      status(uid == 'demo' ? DEMO_TEXT : tr('No connection. Saved on this device and synced later.'));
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
const NEWPW = tr('Use at least 10 characters, and a password you do not use anywhere else.');
const GATE = {
  login: [tr('Log in'), tr('Welcome back.'), tr('Log in'), true, false],
  setup: [
    tr('Create the owner account'),
    tr('The first account manages the site.') + ' ' + NEWPW,
    tr('Create account'),
    true,
    true,
  ],
  join: [
    tr('Create your account'),
    tr('Other people in the app cannot see what you log.') + ' ' + NEWPW,
    tr('Create account'),
    true,
    true,
  ],
  newpassword: [tr('Choose a new password'), NEWPW, tr('Save password'), false, true],
  owner: [tr('New owner password'), NEWPW, tr('Save password'), false, true],
  name: [
    tr('Choose a username'),
    tr('The app now has accounts. Pick the name you want to log in with. Your password and progress stay the same.'),
    tr('Save'),
    true,
    null,
  ],
  offline: [
    tr('No connection'),
    tr('The app could not reach the server. Check your internet and try again.'),
    tr('Try again'),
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
  $('gp').textContent = (name ? tx`For ${name}.` + ' ' : '') + text;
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
    $('ge').textContent = tr('The two passwords are not the same.');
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
  $('sname').textContent = uid == 'demo' ? tr('Trial mode') : me.name;
  $('stext').textContent =
    uid == 'demo'
      ? tr('Data stays on this device. It moves along when an account is created with an invite link.')
      : me.admin
        ? tr('Logged in as the owner of this site.')
        : tr('Logged in.');
  $('slogin').hidden = uid != 'demo';
  $('sacc').hidden = $('out').hidden = uid == 'demo';
  $('sleave').hidden = me.admin;
  $('speople').hidden = demo || !me.admin;
  profile();
  gearForm();
  prefs();
  reminders();
  pushInit();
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
    $('pmsg').textContent = tr('Password changed. Your other devices have been logged out.');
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
          `<li data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${p.owner ? tr('Owner') : tx`Joined ${esc(p.joined)}`}</small>${p.owner ? '' : `<button data-do="pw">${tr('New password link')}</button><button data-do="rm">${tr('Remove')}</button>`}</li>`,
      )
      .join('');
    $('iw').hidden = !r.invite;
    $('inew').textContent = r.invite ? tr('Make a new link') : tr('Make an invite link');
    if (r.invite) {
      $('ilink').value = link(r.invite.code);
      $('itext').textContent =
        tx`Works for ${r.invite.uses} more ${tr(r.invite.uses == 1 ? 'person' : 'people')} and ${r.invite.days} more ${tr(r.invite.days == 1 ? 'day' : 'days')}. Anyone with the link can join, so only send it to people you know.`;
    }
  } catch (e) {
    $('imsg').textContent = e.message;
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    $('imsg').textContent = tr('Link copied.');
  } catch {
    $('imsg').textContent = tr('Select the link and copy it.');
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
      b.textContent = tr('Tap again to delete the account and all its data');
      return;
    }
    return people(() => Store.remove(id));
  }
  try {
    const r = await Store.newPassword(id);
    const i = document.createElement('input');
    i.readOnly = true;
    i.value = link(r.code);
    i.setAttribute('aria-label', tr('New password link'));
    b.replaceWith(i);
    i.select();
    copy(i.value);
    $('imsg').textContent += ' ' + tr('It works once, for 2 days. Send it only to that person.');
  } catch (x) {
    $('imsg').textContent = x.message;
  }
};

/* Settings: what to use. Nothing is deleted. The level stays where it was while strength or cardio is switched off. */
function use(changes) {
  const s = S.settings || {},
    off = { ...s.off },
    fresh = { ...s.fresh },
    since = { ...s.since },
    away = { ...s.away },
    w = mon(now());
  for (const t in changes) {
    if (changes[t] && off[t]) {
      fresh[t] = w;
      away[t] = [...(away[t] || []), [since[t] || '2000-01-01', w]];
    }
    if (!changes[t] && !off[t]) since[t] = w;
    off[t] = !changes[t];
  }
  put('settings', { ...s, type: 'settings', off, fresh, since, away });
}
$('us').onchange = (e) => use({ s: e.target.checked });
$('uc').onchange = (e) => use({ c: e.target.checked });
/* Settings: weekly goals and equipment */
function setGoal(t, n) {
  const w = mon(now()),
    s = S.settings || {},
    g = (s.goals?.[t] || []).filter((x) => x[0] < w);
  put('settings', { ...s, type: 'settings', goals: { ...s.goals, [t]: [...g, [w, n]] } });
}
$('gs').onchange = (e) => setGoal('s', +e.target.value);
$('gc').onchange = (e) => setGoal('c', +e.target.value);
$('tools').innerHTML = Object.entries(TOOLS)
  .map(([k, n]) => `<label class="chk"><input type="checkbox" value="${k}"><span>${n}</span></label>`)
  .join('');
$('tools').onchange = () =>
  put('settings', {
    ...S.settings,
    type: 'settings',
    have: [...$('tools').querySelectorAll('input:checked')].map((i) => i.value).join(''),
  });
function prefs() {
  $('us').checked = on('s');
  $('uc').checked = on('c');
  $('snd').checked = sound();
  $('gsw').hidden = !on('s');
  $('gcw').hidden = !on('c');
  $('gs').value = goalAt('s', mon(now()));
  $('gc').value = goalAt('c', mon(now()));
  $('tools')
    .querySelectorAll('input')
    .forEach((i) => {
      i.checked = have().includes(i.value);
    });
  $('wcard').hidden = !on('s') || !/[db]/.test(have());
}
$('wremind').onclick = () => use({ s: false, c: false });
/* Language and colours. Kept on the device, so the login page has them too, and on the account, so every device and the notifications follow. */
$('langs').onclick = $('glangs').onclick = (e) => {
  const lang = e.target.closest('button')?.dataset.l;
  if (!lang || lang == LANG) return;
  setLook({ lang, picked: true });
  location.reload();
};
$('themes').onclick = (e) => {
  const theme = e.target.closest('button')?.dataset.v;
  if (!theme) return;
  setLook({ theme });
  put('settings', { ...S.settings, type: 'settings', theme });
  drawLook();
};
function drawLook() {
  for (const [id, key, now] of [
    ['langs', 'l', LANG],
    ['glangs', 'l', LANG],
    ['themes', 'v', look().theme || 'dark'],
  ])
    $(id)
      .querySelectorAll('button')
      .forEach((b) => {
        b.classList.toggle('on', b.dataset[key] == now);
        b.setAttribute('aria-pressed', b.dataset[key] == now);
      });
}
drawLook();
/* A choice made on this device goes to the account. Otherwise the device follows the account. */
function followLook() {
  const s = S.settings || {},
    l = look();
  if (l.picked) {
    setLook({ picked: false });
    if (s.lang != LANG && (s.lang || LANG != 'en')) put('settings', { ...s, type: 'settings', lang: LANG });
  } else if (s.lang && s.lang != LANG) {
    setLook({ lang: s.lang });
    if (look().lang == s.lang) return location.reload();
  }
  if (s.theme && s.theme != (l.theme || 'dark')) {
    setLook({ theme: s.theme });
    drawLook();
    draw();
  }
}
$('snd').onchange = (e) => {
  put('settings', { ...S.settings, type: 'settings', sound: e.target.checked });
  bling();
};

/* Profile: name, picture and body weight. The picture is made small on the device before it is saved. */
const weights = () =>
  Object.values(S)
    .filter(okB)
    .sort((a, b) => b.date.localeCompare(a.date));
const myName = () => S.profile?.name || (uid == 'demo' ? '' : me.name) || tr('Profile');
const face = (el) => {
  const pic = S.profile?.pic;
  el.innerHTML = pic ? `<img src="${pic}" alt="">` : esc([...myName()][0].toUpperCase());
};
const plus = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${dec(Math.abs(r2(n)))}`;
const intake = () =>
  Object.values(S)
    .filter(okE)
    .sort((a, b) => b.date.localeCompare(a.date));
let allKg = false,
  allEat = false;
const FEW = 3;
function profile() {
  const l = weights();
  face($('setava'));
  $('menopic').hidden = !S.profile?.pic;
  $('mename').value = S.profile?.name || '';
  $('mename').placeholder = myName();
  $('kgin').value = dec(S[now() + '-kg']?.kg || '');
  $('kglog').innerHTML = l
    .slice(0, allKg ? 400 : FEW)
    .map(
      (w, i) =>
        `<li><span>${fmt(w.date)}: ${dec(w.kg)} kg${l[i + 1] ? ` <small>${plus(w.kg - l[i + 1].kg)}</small>` : ''}</span><button data-d="${w.date}">${tr('Remove')}</button></li>`,
    )
    .join('');
  $('kgmore').hidden = allKg || l.length <= FEW;
  const meals = intake();
  $('eatlog').innerHTML = meals
    .slice(0, allEat ? 400 : FEW)
    .map(
      (x) => `<li><span>${fmt(x.date)}: ${x.kcal} kcal</span><button data-d="${x.date}">${tr('Remove')}</button></li>`,
    )
    .join('');
  $('eatmore').hidden = allEat || meals.length <= FEW;
}
const setProfile = (x) => {
  put('profile', { ...S.profile, type: 'profile', ...x });
  profile();
};
$('mebar').onclick = () => go('settings');
$('meform').onsubmit = (e) => {
  e.preventDefault();
  setProfile({ name: $('mename').value.trim() });
  $('memsg').textContent = tr('Name saved.');
};
$('kgform').onsubmit = (e) => {
  e.preventDefault();
  const kg = r2(num($('kgin').value));
  if (!(kg >= 20 && kg <= 500)) {
    $('memsg').textContent = tr('Enter a weight between 20 and 500 kg.');
    return;
  }
  put(now() + '-kg', { type: 'weight', date: now(), kg });
  profile();
  $('kgin').blur();
  $('memsg').textContent = tr('Weight logged.');
};
$('kglog').onclick = (e) => {
  const d = e.target.dataset.d;
  if (!d) return;
  put(d + '-kg', null);
  profile();
};
$('kgmore').onclick = () => {
  allKg = true;
  profile();
};
/* Calories eaten: added meal by meal, or typed as the total of the day */
function eat(add) {
  const n = Math.round(num($('eatin').value)),
    id = now() + '-kcal',
    kcal = (add ? S[id]?.kcal || 0 : 0) + n;
  if (!n || kcal > 30000) {
    $('eatmsg').textContent = n ? tr('The total for a day can be up to 30000 kcal.') : tr('Enter the calories first.');
    return;
  }
  put(id, { type: 'intake', date: now(), kcal });
  profile();
  $('eatin').value = '';
  $('eatin').blur();
  $('eatmsg').textContent = tx`Saved. Total today: ${kcal} kcal.`;
}
$('eatform').onsubmit = (e) => {
  e.preventDefault();
  eat(true);
};
$('eatset').onclick = () => eat(false);
$('eatlog').onclick = (e) => {
  const d = e.target.dataset.d;
  if (!d) return;
  put(d + '-kcal', null);
  $('eatmsg').textContent = '';
  profile();
};
$('eatmore').onclick = () => {
  allEat = true;
  profile();
};
$('menopic').onclick = () => setProfile({ pic: '' });
$('mefile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const r = new FileReader(),
      img = new Image();
    await new Promise((yes, no) => {
      r.onload = yes;
      r.onerror = no;
      r.readAsDataURL(f);
    });
    img.src = r.result;
    await img.decode();
    const c = document.createElement('canvas'),
      n = Math.min(img.naturalWidth, img.naturalHeight);
    c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#1c1622';
    x.fillRect(0, 0, 256, 256);
    x.drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 256, 256);
    let pic,
      q = 0.85;
    do pic = c.toDataURL('image/jpeg', q);
    while (pic.length > 30000 && (q -= 0.1) > 0.1);
    setProfile({ pic });
    $('memsg').textContent = tr('Picture saved.');
  } catch {
    $('memsg').textContent = tr('That file could not be opened as a picture.');
  }
};
/* The bar at the top of the overview. Only what has been logged is shown. */
function meBar() {
  face($('meava'));
  const d = now(),
    burnt = Math.round(walks().reduce((n, w) => n + (w.date == d ? +w.kcal || 0 : 0), 0)),
    eaten = S[d + '-kcal']?.kcal,
    [w, w2] = weights(),
    all = [...['s', 'c'].filter(on), ...habits()],
    isDaily = (t) => !!t.id && goalH(t, mon(d)) == 7,
    daily = all.filter(isDaily),
    weekly = all.filter((t) => !isDaily(t)),
    reached = weekly.filter((t) => {
      const l = wks(t).at(-1);
      return l.lv >= l.goal;
    }),
    stats = [
      w && [
        w.date == d ? tr('Weight') : tx`Weight, ${fmt(w.date)}`,
        `${dec(w.kg)} kg`,
        w2 && w2.kg != w.kg ? plus(w.kg - w2.kg) : '',
      ],
      eaten && [tr('Calorie intake'), `${eaten} kcal`],
      burnt && [tr('Calories lost'), `${burnt} kcal`],
      daily.length && [tr('Daily goals'), `${daily.filter((h) => S[cid(h, d)]).length}/${daily.length}`],
      weekly.length && [tr('Weekly goals'), `${reached.length}/${weekly.length}`],
    ].filter(Boolean);
  $('mewho').textContent = myName();
  const got = Object.keys(S.badges?.got || {}).length;
  $('melv').textContent =
    tx`Total level ${all.reduce((n, t) => n + rank(t).lv, 0)}` +
    (got ? ` · ${got} ${tr(got == 1 ? 'achievement' : 'achievements')}` : '');
  $('mestats').hidden = !stats.length;
  $('mestats').innerHTML = stats
    .map(([k, v, x]) => `<span><small>${k}</small><b>${v}${x ? ` <i>${x}</i>` : ''}</b></span>`)
    .join('');
}

/* Reminders. The server sends them, so the app does not have to be open. push = what the server knows about this device. */
let push = { on: false, ran: null },
  sub = null;
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
  iPhone =
    /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const worker = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error(tr('Close the app, open it again and retry.'))), 8000)),
  ]);
const subData = () => {
  const { endpoint, keys } = sub.toJSON();
  return { endpoint, ...keys, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
};
/* Asks the server how things are, and gives it this device's latest address if reminders are on here */
async function pushInit() {
  if (!online) return;
  try {
    if (canPush)
      sub = await worker().then(
        (w) => w.pushManager.getSubscription(),
        () => null,
      );
    push =
      sub && LS.get('bw-p') && Notification.permission == 'granted'
        ? await Store.pushOn(subData())
        : await Store.pushInfo(sub?.endpoint);
    reminders();
  } catch {}
}
async function pushOn() {
  $('rmsg').textContent = '';
  try {
    // First thing after the tap, or the iPhone refuses to ask
    if ((await Notification.requestPermission()) != 'granted') return reminders();
    const pm = (await worker()).pushManager,
      key = Uint8Array.from(atob(push.key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
      ask = () => pm.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    sub = await ask().catch(async () => {
      // Signed up earlier with other keys
      await (await pm.getSubscription())?.unsubscribe();
      return ask();
    });
    push = await Store.pushOn(subData());
    LS.set('bw-p', 1);
  } catch (e) {
    $('rmsg').textContent = tr('That did not work.') + ' ' + e.message;
  }
  reminders();
}
async function pushOff() {
  try {
    push = await Store.pushOff(sub?.endpoint);
    LS.set('bw-p', null);
    await sub?.unsubscribe();
    sub = null;
    $('rmsg').textContent = '';
  } catch (e) {
    $('rmsg').textContent = e.message;
  }
  reminders();
}
$('ron').onclick = pushOn;
$('roff').onclick = pushOff;
$('rtest').onclick = async () => {
  $('rmsg').textContent = tr('Sending…');
  try {
    await Store.pushTest(sub?.endpoint);
    $('rmsg').textContent = tr('Sent. It should show up within a few seconds.');
  } catch (e) {
    $('rmsg').textContent = e.message;
  }
};
/* What stands in the way of reminders on this device, or '' */
function pushStop() {
  if (uid == 'demo') return tr('Reminders need an account.');
  if (!canPush)
    return iPhone && !navigator.standalone
      ? tr(
          'On iPhone, reminders only work from the Home Screen. In Safari, tap Share, then Add to Home Screen, and open the app from there.',
        )
      : tr('This browser cannot show reminders. Use a phone or another browser.');
  if (!online) return tr('Offline. Reminders that are already set still arrive once the device is online.');
  if (push.key === undefined) return tr('One moment…');
  if (!push.key) return tr('This server cannot send reminders.');
  if (Notification.permission == 'denied')
    return tr('Notifications are blocked. Allow them for this app in the phone or browser settings.');
  return '';
}
const remItems = () => [
  ...['s', 'c'].filter(on).map((t) => [t, NAME[t]]),
  ...habits().map((h) => ['h-' + h.id, h.name]),
];
const DAYS = [tr('Monday'), tr('Tuesday'), tr('Wednesday'), tr('Thursday'), tr('Friday'), tr('Saturday'), tr('Sunday')];
const MAXR = 6;
/* The reminders of a goal, as [record id, record], in the order they were made */
const remsOf = (id) =>
  Object.entries(S)
    .filter(([k, m]) => k.startsWith('rem-') && okR(m) && m.for == id)
    .sort(([a], [b]) => (a < b ? -1 : 1));
const remOn = (id) => remsOf(id).some(([, m]) => !m.off);
/* A goal: on or off, then its reminders with time and days. Only built again when one is added or removed, so the time picker stays open while you use it. */
function remRows(el, items) {
  const k = JSON.stringify(items.map(([id, name]) => [id, name, remOn(id) && remsOf(id).map(([k]) => k)]));
  if (el.dataset.k !== k) {
    el.dataset.k = k;
    el.innerHTML = items
      .map(([id, name]) => {
        const all = remOn(id) ? remsOf(id) : [];
        return `<div class="rem" data-r="${id}"><label class="chk"><input type="checkbox" ${all.length ? 'checked' : ''}><span>${esc(name)}</span></label>${all
          .map(
            ([k], i) =>
              `<div class="rtime" data-k="${esc(k)}"><div><input type="time" aria-label="${tr('Time')} ${i + 1}, ${esc(name)}">${all.length > 1 ? `<button type="button" class="rdel">${tr('Remove')}</button>` : ''}</div><div class="rdays" role="group" aria-label="${tr('Days')} ${i + 1}, ${esc(name)}">${DAYS.map((d, i) => `<button type="button" data-n="${i + 1}" aria-label="${d}">${d[0]}</button>`).join('')}</div></div>`,
          )
          .join(
            '',
          )}${all.length && all.length < MAXR ? `<button type="button" class="radd">+ ${tr('Add another time')}</button>` : ''}</div>`;
      })
      .join('');
  }
  el.querySelectorAll('.rtime').forEach((x) => {
    const m = S[x.dataset.k],
      t = x.querySelector('[type=time]');
    if (t != document.activeElement) t.value = m.time;
    x.querySelectorAll('.rdays button').forEach((b) => {
      const o = m.days.includes(b.dataset.n);
      b.className = o ? 'on' : '';
      b.setAttribute('aria-pressed', o);
    });
  });
}
/* 3 hours after the last one, so a new time never lands on top of it */
function nextTime(id) {
  const last = remsOf(id)
    .map(([, m]) => m.time)
    .sort()
    .pop();
  return last
    ? `${String((+last.slice(0, 2) + 3) % 24).padStart(2, '0')}${last.slice(2)}`
    : id.startsWith('h-')
      ? '09:00'
      : '17:00';
}
const newRem = (id, k) => put(k, { type: 'remind', for: id, time: nextTime(id), days: '1234567' });
['rlist', 'hdr'].forEach((i) => {
  $(i).onchange = (e) => {
    const id = e.target.closest('.rem').dataset.r,
      k = e.target.closest('.rtime')?.dataset.k;
    if (k) return e.target.value && put(k, { ...S[k], time: e.target.value.slice(0, 5) });
    const is = e.target.checked,
      all = remsOf(id);
    if (is && !all.length) newRem(id, 'rem-' + id);
    all.forEach(([k, m]) => put(k, { ...m, off: !is }));
    if (is && !push.on && !pushStop()) pushOn();
  };
  $(i).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const box = b.closest('.rem'),
      id = box.dataset.r,
      again = (q) =>
        [...document.querySelectorAll(`#${i} [data-r="${id}"] ${q}`)].pop()?.focus({ preventScroll: true });
    if (b.classList.contains('radd')) {
      newRem(id, `rem-${id}-${Date.now().toString(36)}`);
      return again('.rdel');
    }
    const k = b.closest('.rtime').dataset.k,
      m = S[k];
    if (b.classList.contains('rdel')) {
      put(k, null);
      return again('.radd');
    }
    const n = b.dataset.n,
      days = m.days.includes(n) ? m.days.replace(n, '') : [...(m.days + n)].sort().join('');
    if (days) put(k, { ...m, days });
  };
});
function reminders() {
  const stop = pushStop();
  $('remt').textContent =
    stop || tr(push.on ? 'Notifications are on for this device.' : 'Notifications are off for this device.');
  $('ron').hidden = !!stop || push.on;
  $('roff').hidden = $('rtest').hidden = !!stop || !push.on;
  $('rlist').hidden = $('rnudgew').hidden = $('rlevelw').hidden = uid == 'demo';
  $('rnudge').checked = S.settings?.nudge !== false;
  $('rlevel').checked = S.settings?.levels !== false;
  remRows($('rlist'), remItems());
  // The timer on the server
  const late = online && !!push.key && (push.ran === null || push.ran > 3600);
  $('rtimer').hidden = !late;
  $('rtimer1').textContent = me.admin
    ? push.ran === null
      ? tr(
          'Setup needed: reminders are sent by a timer on the server. Add a cron job in the web host’s control panel that opens this address every 5 minutes:',
        )
      : tr(
          'The timer on the server has stopped, so no reminders are sent. Check that the cron job still opens this address:',
        )
    : tr('Reminders are currently unavailable.');
  $('rurl').hidden = !me.admin;
  $('rurl').value = new URL('api/remind.php', location.href.split('#')[0]).href;
  $('hdm').textContent =
    view == 'goal' && remOn(gkey)
      ? stop || (push.on ? '' : tr('Notifications are off for this device. Turn them on under Settings, Reminders.'))
      : '';
}
$('rnudge').onchange = (e) => put('settings', { ...S.settings, type: 'settings', nudge: e.target.checked });
$('rlevel').onchange = (e) => put('settings', { ...S.settings, type: 'settings', levels: e.target.checked });
$('rurl').onclick = () => $('rurl').select();
if (canPush)
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data == 'bling') bling();
    if (e.data == 'home' && opened) go('home');
  });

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
  const t = [...g.plates].sort((x, y) => y[0] - x[0]).map(([w, n]) => [w, Math.floor(n / (E[k][5].w == '1' ? 2 : 4))]);
  return loads(t, g.max);
}
function hint(k) {
  const c = choices(k).map((x) => x[0]);
  if (!c.length) return '';
  return tx`Start light: ${dec(c.filter((w) => w <= (LIGHT[k] || 0)).pop() ?? c[0])} kg`;
}
const num = (v) => {
  const n = parseFloat(String(v).replace(',', '.'));
  return n > 0 ? r2(n) : 0;
};
const plateRow = ([w, n]) =>
  `<div class="plate"><input inputmode="decimal" maxlength="5" aria-label="${tr('Plate weight in kg')}" value="${+w || ''}"> kg × <input inputmode="numeric" maxlength="2" aria-label="${tr('How many')}" value="${+n || ''}"><button type="button" aria-label="${tr('Remove this plate')}">×</button></div>`;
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
      ? tr('Write at least one weight, for example 2 3 5.')
      : tr('Add at least one plate with a weight and a number.');
    return;
  }
  delete $('wform').dataset.dirty;
  document.activeElement.blur();
  put('gear', g);
  const n = choices('flat-press').length;
  $('wmsg').textContent = n
    ? tx`Saved. ${n} weight combinations with two dumbbells.`
    : tr('Saved. Two dumbbells need at least four of the same plate.');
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
    $('bmsg').textContent = tx`${n} records added.`;
    flush();
    draw();
  } catch {
    $('bmsg').textContent = tr('That file is not a workout backup.');
  }
};
$('out').onclick = async () => {
  if (dirty.size && !$('out').dataset.y) {
    $('out').dataset.y = 1;
    $('bmsg').textContent = tr('Some changes are not synced yet and would be lost. Tap again to log out anyway.');
    return;
  }
  try {
    await Store.logout();
    await sub?.unsubscribe().catch(() => {});
  } catch (e) {
    if (e.status != 401) {
      $('bmsg').textContent = tr('No connection, so you could not be logged out.');
      return;
    }
  }
  forget();
};

/* Weekly goals: one for strength, one for cardio, plus whatever was missed the week before. One per day counts, so a goal never passes 7. */
/* The weekly goal is kept per week, so changing it never rewrites earlier weeks */
const gives = (s) => s.lv ?? PM[s.day]?.lv ?? 's';
const goalAt = (t, w) => (S.settings?.goals?.[t] || []).filter((x) => x[0] <= w).pop()?.[1] || 3;
const wasOff = (t, w) => (S.settings?.away?.[t] || []).some(([a, b]) => a <= w && w <= b);
/* A frozen week (sick or on holiday): levels cannot fall and nothing is carried over from it */
const frozen = (w) => (S.settings?.frozen || []).includes(w);
function freeze(w, is) {
  const f = (S.settings?.frozen || []).filter((x) => x != w);
  put('settings', { ...S.settings, type: 'settings', frozen: is ? [...f, w].sort() : f });
}
function weeks() {
  const A = {
    s: new Set(
      past()
        .filter((s) => s.done && gives(s) == 's')
        .map((s) => s.date),
    ),
    c: new Set([
      ...walks().map((w) => w.date),
      ...past()
        .filter((s) => s.done && gives(s) == 'c')
        .map((s) => s.date),
    ]),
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
      const base = goalAt(t, w),
        goal = Math.min(7, base + carry[t]),
        n = [0, 1, 2, 3, 4, 5, 6].filter((i) => A[t].has(add(w, i))).length;
      o[t] = { w, goal, base, extra: goal - base, n, lv: Math.min(n, goal), away: wasOff(t, w) || frozen(w) };
      carry[t] = frozen(w) ? 0 : goal - Math.min(n, goal);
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
  tint = (c) => (look().theme == 'light' ? deep(c) : c),
  hcol = (h) => tint(COL[h.color] || COL[0]),
  hico = (h) => (ICO.includes(h.icon) ? h.icon : 'star'),
  cid = (h, d) => d + '-h-' + h.id;
/* The goal is kept per week here too */
const goalH = (h, w) => Math.min(7, Math.max(1, +(h.goals || []).filter((x) => x[0] <= w).pop()?.[1] || h.goal));
/* Weeks of an own goal. The first week only asks for the days that were left when it was made. */
function hweeks(h) {
  const end = mon(now()),
    out = [];
  let carry = 0,
    w = mon(h.created);
  if (w > end) w = end;
  for (const first = w; w <= end; w = add(w, 7)) {
    const g = goalH(h, w),
      base = w == first ? Math.min(g, 7 - ((dt(h.created).getDay() + 6) % 7)) : g,
      goal = Math.min(7, base + (h.carry ? carry : 0)),
      n = [0, 1, 2, 3, 4, 5, 6].filter((i) => S[cid(h, add(w, i))]).length,
      lv = Math.min(n, goal);
    out.push({ w, goal, base, extra: goal - base, n, lv, away: frozen(w) });
    carry = frozen(w) ? 0 : goal - lv;
  }
  return out;
}
const hlevel = (h) => hweeks(h).at(-1);
/* Levels: every goal has one. A week with the goal reached gives a level, as soon as it is reached. A missed week takes one away when the week is over.
   At the top level, one more good week opens ten new levels, and those stay open. Days carried over from last week are not needed for a level.
   Worked out from the log every time, so it is always right, also after a late sync. Returns one {w, lv, max, d, open} per week. */
const STEP = 10;
/* The days that keep a level. With a goal of 6 or 7 days a week, one missed day does not cost the level, but going up takes them all. */
const keeps = (base) => (base > 5 ? base - 1 : base);
function climb(ws) {
  let lv = 0,
    max = STEP;
  return ws.map((x, i) => {
    let d = 0,
      open = false;
    if (x.n >= x.base) {
      if (lv < max) d = 1;
      else {
        open = true;
        max += STEP;
      }
    } else if (i < ws.length - 1 && !x.away && lv && x.n < keeps(x.base)) d = -1;
    lv += d;
    return { w: x.w, lv, max, d, open, ice: frozen(x.w) };
  });
}
const wks = (t) => (typeof t == 'object' ? hweeks(t) : weeks().map((o) => o[t]));
const rank = (t) => climb(wks(t)).at(-1);
/* Ten marks for the ten levels you are climbing now */
const lvl = (r) =>
  `<div class="lvl"><span>${tr('Level')} ${r.lv}<small> ${tr('of')} ${r.max}${r.ice ? ', ' + tr('frozen') : ''}</small></span><i aria-hidden="true">${Array.from({ length: STEP }, (_, i) => `<i class="${i < (r.lv ? ((r.lv - 1) % STEP) + 1 : 0) ? 'got' : ''}"></i>`).join('')}</i></div>`;
/* Completion window: a bar that drains until the day (daily goals) or the week (all others) is over. windows() fills it in. */
const win = (daily, done, need) =>
  `<div class="win" data-daily="${+daily}" data-done="${+done}" data-need="${need}" data-ice="${+(!daily && frozen(mon(now())))}"><small>${tr('Completion window')}</small><i aria-hidden="true"><i></i></i><span></span></div>`;
const winOf = (t) => {
  const l = wks(t).at(-1),
    daily = (t.id ? goalH(t, l.w) : l.base) == 7,
    done = daily ? (t.id ? !!S[cid(t, now())] : !!doneToday(t)) : l.lv >= l.goal;
  return win(daily, done, Math.max(0, l.base - l.n));
};
const doneToday = (t) =>
  past().some((s) => s.done && s.date == now() && gives(s) == t) || (t == 'c' && walks().some((w) => w.date == now()));
function windows() {
  document.querySelectorAll('.win').forEach((x) => {
    const daily = x.dataset.daily == '1',
      done = x.dataset.done == '1',
      ice = !done && x.dataset.ice == '1',
      from = daily ? now() : mon(now()),
      a = new Date(from + 'T00:00'),
      b = new Date(add(from, daily ? 1 : 7) + 'T00:00'),
      left = b - Date.now(),
      h = left / 36e5,
      days = Math.ceil(h / 24),
      // Late: three quarters of the time has passed, or every day that is left is needed
      late = !done && !ice && (left / (b - a) <= 0.25 || (!daily && +x.dataset.need >= days)),
      time =
        h < 1
          ? `${Math.max(1, Math.round(h * 60))} min`
          : daily || h < 24
            ? tx`${Math.floor(h + 0.02)} h`
            : tx`${days} days`;
    x.classList.toggle('late', late);
    x.classList.toggle('done', done);
    x.classList.toggle('ice', ice);
    x.querySelector('i > i').style.width = done ? '100%' : `${Math.max(2, (left / (b - a)) * 100)}%`;
    x.lastElementChild.textContent = done
      ? tr(daily ? 'Complete until tomorrow' : 'Complete until Monday')
      : ice
        ? tr('Frozen until Monday')
        : (late ? tr('Closing:') + ' ' : '') + tx`${time} left`;
  });
}
const on = (t) => !S.settings?.off?.[t];
const level = () => weeks().at(-1),
  NAME = { s: tr('Strength'), c: tr('Cardio') },
  CV = { s: 'var(--s)', c: 'var(--c)' };
function levelUp(t, before) {
  const h = typeof t == 'object' ? t : null,
    ws = wks(t),
    l = ws.at(-1),
    r = climb(ws).at(-1),
    name = h ? esc(h.name) : NAME[t];
  if (l.n <= before) return;
  const up = before < l.base && l.n >= l.base,
    title = up
      ? r.open
        ? tx`${name}: level ${r.max} unlocked` + ' 🏆'
        : tx`${name} level ${r.lv}!` + ' 💪'
      : `${name} ${l.lv}/${l.goal} ${l.lv >= l.goal ? '🎉' : '🔥'}`,
    text = up
      ? r.open
        ? tx`Levels up to ${r.max} are now available.`
        : r.lv == r.max
          ? tx`Level cap reached. One more completed week unlocks level ${r.max + STEP}.`
          : tr('Weekly goal complete.')
      : l.n > l.goal
        ? tr('Extra day. Goal already complete.')
        : l.lv >= l.goal
          ? tr('Goal complete for this week.')
          : tx`${l.goal - l.lv} more this week`;
  bling(up);
  clearTimeout(levelUp.t);
  $('live').innerHTML =
    `<div id="up" style="--a:${h ? hcol(h) : CV[t]}"><svg viewBox="0 0 24 24"><use href="icons/icons.svg#i-${h ? hico(h) : t}"/></svg><span><b>${title}</b>${text}</span></div>`;
  levelUp.t = setTimeout(() => {
    $('live').innerHTML = '';
  }, 4500);
}
/* A circle in n parts with lv of them filled. With many parts the gaps are left out. */
const arc = (n, lv, rad, cls = '') => {
  if (n > 14)
    return `<circle cx="50" cy="50" r="${rad}" class="${cls}"/><circle cx="50" cy="50" r="${rad}" pathLength="100" class="${cls} ${lv ? 'f' : ''}" stroke-dasharray="${(lv / n) * 100} 100"/>`;
  const g = 100 / n,
    gap = n > 1 ? 2.5 : 0;
  return Array.from(
    { length: n },
    (_, i) =>
      `<circle cx="50" cy="50" r="${rad}" pathLength="100" class="${cls} ${i < lv ? 'f' : ''}" stroke-dasharray="${g - gap} ${100 - g + gap}" stroke-dashoffset="${-(i * g + gap / 2)}"/>`,
  ).join('');
};
/* The week. For goals with steps, day is today and gets a thin ring inside. */
const ring = (l, name, ic, col, day) =>
  `<div class="ring" style="--a:${col}"><svg viewBox="0 0 100 100" role="img" aria-label="${tx`${name}, ${l.lv} of ${l.goal} this week`}">${arc(l.goal, l.lv, 44)}${day ? arc(day.n, day.lv, 35, 'day') : ''}</svg><div><svg viewBox="0 0 24 24" aria-hidden="true"><use href="icons/icons.svg#i-${ic}"/></svg><b>${l.lv}/${l.goal}</b></div></div>`;

/* Goals with steps: a list of your own, or an amount that is filled bit by bit. Both have a total, so the rings work the same. */
const MAXS = 50,
  MAXL = 20;
const stepsOf = (h) => {
  const x = h.steps;
  if (Array.isArray(x?.list)) {
    const list = x.list.filter((i) => typeof i?.id == 'string' && typeof i.name == 'string').slice(0, MAXL);
    return list.length ? { list, total: list.length, step: 1, unit: tr(list.length == 1 ? 'step' : 'steps') } : null;
  }
  const t = r2(+x?.total),
    p = r2(+x?.step);
  return t > 0 && p > 0 && p < t && t / p <= MAXS ? { total: t, step: p, unit: String(x.unit || '') } : null;
};
const pid = (h, d) => `${d}-p-${h.id}`;
/* How a day looks in parts: n in all, lv done, a = the amount, did = steps on the list that are done */
const dayOf = (h, d) => {
  const q = stepsOf(h);
  if (!q) return null;
  const full = !!S[cid(h, d)],
    p = S[pid(h, d)],
    did = q.list?.map((x) => x.id).filter((i) => full || p?.done?.includes(i)),
    a = full ? q.total : q.list ? did.length : Math.min(r2(+p?.amount || 0), q.total),
    n = Math.ceil(r2(q.total / q.step));
  return { n, lv: a >= q.total ? n : Math.min(n - 1, Math.floor(r2(a / q.step))), a, did, ...q };
};
const unit = (q) => (q.unit ? ' ' + esc(q.unit) : '');
/* Saves how far today is. A full day becomes a tick, and that counts for the week. */
function setPart(h, full, part) {
  const d = now();
  if (full) {
    if (S[pid(h, d)]) put(pid(h, d), null);
    if (!S[cid(h, d)]) tickDay(h, d);
    return;
  }
  if (S[cid(h, d)]) put(cid(h, d), null);
  put(pid(h, d), part ? { type: 'part', h: h.id, date: d, ...part } : null);
}
function stepDay(h, dir) {
  const q = dayOf(h, now()),
    a = Math.max(0, r2(q.a + dir * q.step));
  setPart(h, a >= q.total, a && { amount: a });
}
function stepTick(h, id) {
  const q = dayOf(h, now()),
    done = q.did.includes(id) ? q.did.filter((i) => i != id) : [...q.did, id];
  setPart(h, done.length >= q.total, done.length && { done });
}
/* The first step on the list that is left */
const nextOf = (q) => q.list?.find((x) => !q.did.includes(x.id));
/* The button on the front page: the next bit of today */
const doNext = (h) => {
  const q = dayOf(h, now()),
    x = q && nextOf(q);
  x ? stepTick(h, x.id) : q ? stepDay(h, 1) : tickDay(h, now());
};
function home() {
  meBar();
  $('welcome').hidden = !!(
    S.gear ||
    Object.keys(S.settings || {}).some((k) => !['type', 'at', 'lang', 'theme'].includes(k)) ||
    past().length ||
    walks().length ||
    habits().length
  );
  const L = level(),
    d = now(),
    left = 7 - ((dt(d).getDay() + 6) % 7),
    ss = past()
      .filter((s) => s.done && gives(s) == 's')
      .map((s) => s.date),
    wd = [
      ...walks().map((w) => w.date),
      ...past()
        .filter((s) => s.done && gives(s) == 'c')
        .map((s) => s.date),
    ],
    sT = ss.includes(d),
    sY = ss.includes(add(d, -1)),
    cT = wd.includes(d);
  $('range').textContent =
    tx`${fmt(L.w)} to ${fmt(add(L.w, 6))}. ${left == 1 ? tr('Last day!') : tx`${left} days left, today included.`}`;
  $('rings').innerHTML = ['s', 'c']
    .filter(on)
    .map((t) => {
      const l = L[t];
      return `<button class="card ${t == 'c' ? 'cardio' : ''}" data-t="${t}">${ring(l, NAME[t], t, CV[t])}<h2>${NAME[t]}</h2><p>${l.lv >= l.goal ? tr('Goal complete') : tx`${l.goal - l.lv} to go`}${l.extra ? ', ' + tx`${l.extra} carried over` : ''}</p>${lvl(rank(t))}${winOf(t)}</button>`;
    })
    .join('');
  // Title and text for today: strength decides if it is in use, otherwise cardio
  const [t1, t2] = !on('s')
    ? cT
      ? [tr('Cardio done today'), tr('More cardio today counts towards the same day.')]
      : [tr('Cardio today'), tr('Any activity counts.')]
    : sT && (cT || !on('c'))
      ? [tr('Done for today'), tr('Strength and cardio are logged.')]
      : sT
        ? [tr('Strength done today'), tr('A rest day is recommended tomorrow. Cardio still counts today.')]
        : sY
          ? [
              tr('Recovery day'),
              tr('Strength was trained yesterday.') +
                ' ' +
                (on('c') ? tr('Light cardio fits well today.') : tr('Rest is recommended today.')),
            ]
          : L.s.lv >= L.s.goal
            ? [tr('Strength goal reached'), tr('Extra workouts do not count towards next week.')]
            : [tr('Ready for strength'), tr('Pick a plan or a random workout.')];
  const ice = frozen(L.w),
    rest = ice && !sT && !cT;
  $('tip').textContent = rest ? tr('Frozen week') : t1;
  $('tip2').textContent = rest ? tr('Levels cannot fall this week.') : t2;
  $('frzt').textContent = ice ? tr('This week is frozen') : tr('Freeze week');
  $('frzp').textContent = ice
    ? tr(
        'Levels cannot fall and nothing carries over. Completed goals still raise a level. Only daily custom goals send reminders.',
      )
    : tr('For illness or holidays. Levels cannot fall during a frozen week, Monday to Sunday.');
  $('frzb').textContent = ice ? tr('Unfreeze this week') : tr('Freeze this week');
  $('today').hidden = $('week').hidden = $('howsc').hidden = !on('s') && !on('c');
  $('goS').hidden = !on('s');
  $('goC').hidden = !on('c');
  $('howg').textContent = ['s', 'c']
    .filter(on)
    .map((t) => `${goalAt(t, mon(d))} ${NAME[t].toLowerCase()}`)
    .join(` ${tr('and')} `);
  const H = habits(),
    td = H.filter((h) => h.goal == 7 && !S[cid(h, d)]).map((h) => h.name);
  $('todo').textContent = !H.length
    ? tr('Create a goal with its own schedule, steps, reminders and level.')
    : td.length
      ? tx`Left today: ${td.join(', ')}.`
      : H.some((h) => h.goal == 7)
        ? tr('All daily goals are done.')
        : '';
  $('habs').innerHTML =
    H.map((h) => {
      const l = hlevel(h),
        k = S[cid(h, d)],
        q = dayOf(h, d);
      return `<div class="card hab" style="--a:${hcol(h)}" data-h="${h.id}"><button class="open" aria-label="${esc(h.name)}, ${tr('details')}">${ring(l, esc(h.name), hico(h), hcol(h), q)}<h2>${esc(h.name)}</h2>${q ? `<p>${tx`${dec(q.a)} of ${dec(q.total)}${unit(q)} today`}</p>` : ''}${l.extra ? `<p>${tx`${l.extra} carried over`}</p>` : ''}${lvl(rank(h))}${winOf(h)}</button><button class="tick ${k ? 'ok' : 'on'}">${k ? '✓ ' + (k.time ? tx`Done ${esc(k.time)}` : tr('Done today')) : q ? (q.list ? tx`Next: ${esc(nextOf(q)?.name || '')}` : `+ ${dec(q.step)}${unit(q)}`) : tr('Mark today')}</button></div>`;
    }).join('') + `<button class="add"><span>+</span>${tr('Add a goal')}</button>`;
  lastWeek();
  windows();
  const c = past().find((s) => s.date == d && !s.done);
  $('goS').textContent = c ? tx`Continue ${sname(c)}` : sT ? tr('See today’s workout') : tr('Pick a workout');
  $('goC').textContent = cT ? tr('Add more cardio') : tr('Log cardio');
  $('dots').innerHTML = [...tr('MTWTFSS')]
    .map((l, i) => {
      const k = add(L.w, i),
        a = ss.includes(k),
        b = wd.includes(k);
      return `<div class="${k == d ? 'now' : ''}" aria-label="${fmt(k)}: ${[on('s') && a && tr('strength'), on('c') && b && tr('cardio')].filter(Boolean).join(` ${tr('and')} `) || tr('nothing logged')}">${l}${on('s') ? `<i class="${a ? 's' : ''}"></i>` : ''}${on('c') ? `<i class="${b ? 'c' : ''}"></i>` : ''}</div>`;
    })
    .join('');
  const x = ['s', 'c'].filter((t) => on(t) && L[t].extra);
  $('carry').hidden = !x.length;
  $('carryT').textContent =
    tx`${x.map((t) => `${L[t].extra} ${NAME[t].toLowerCase()}`).join(` ${tr('and')} `)} from last week. Clear to return to the normal goal.`;
}
/* What last week did to the levels. Shown until it is read. */
function lastWeek() {
  const w = mon(now()),
    x =
      LS.get('bw-l') == w
        ? []
        : [...['s', 'c'].filter(on), ...habits()]
            .map((t) => ({ t, r: climb(wks(t)).at(-2) }))
            .filter(({ r }) => r?.d || r?.open);
  $('lastw').hidden = !x.length;
  $('lastf').hidden = !x.some(({ r }) => r.d < 0);
  $('lastl').innerHTML = x
    .map(
      ({ t, r }) =>
        `<li style="--a:${t.id ? hcol(t) : CV[t]}"><b>${t.id ? esc(t.name) : NAME[t]}</b> ${r.open ? tx`kept level ${r.lv} and unlocked level ${r.max}` + ' 🏆' : r.d > 0 ? tx`went up to level ${r.lv}` + ' 💪' : tx`fell to level ${r.lv}` + ' 😟'}</li>`,
    )
    .join('');
}
$('frzb').onclick = () => {
  const w = mon(now());
  freeze(w, !frozen(w));
};
$('lastf').onclick = () => {
  freeze(add(mon(now()), -7), true);
  say(tr('Last week is frozen. Levels are restored.'));
};
$('lastb').onclick = () => {
  LS.set('bw-l', mon(now()));
  lastWeek();
};
$('rings').onclick = (e) => {
  const b = e.target.closest('[data-t]');
  if (b) go('goal-' + b.dataset.t);
};

/* Own goals: tick, details, add and edit */
let gkey = null, // The goal that is open: s, c or h-id
  hid = null, // and its id, if it is one of your own
  fv = null;
const tickDay = (h, d) => {
  const b = hlevel(h).n,
    k = cid(h, d),
    n = new Date();
  if (S[pid(h, d)]) put(pid(h, d), null);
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
  if (e.target.closest('.tick') && !S[cid(h, now())]) return doNext(h);
  go('goal-h-' + h.id);
};
const doneDays = (t) =>
  new Set([
    ...past()
      .filter((s) => s.done && gives(s) == t)
      .map((s) => s.date),
    ...(t == 'c' ? walks().map((w) => w.date) : []),
  ]);
/* The arrow after a week in which the level moved */
const sign = (r) =>
  r.d > 0 || r.open
    ? ` <span aria-label="${tx`up to level ${r.lv}`}">▲${r.lv}</span>`
    : r.d < 0
      ? ` <span aria-label="${tx`down to level ${r.lv}`}">▼${r.lv}</span>`
      : '';
/* The page of one goal: today, the week, the level, reminders and earlier weeks */
function goalPage() {
  const h = hid && S['habit-' + hid],
    t = h || gkey;
  if (hid && !h) return go('home');
  const d = now(),
    ws = wks(t),
    l = ws.at(-1),
    up = climb(ws),
    r = up.at(-1),
    ok = l.n >= l.base,
    risk = !r.lv
      ? ''
      : l.n >= keeps(l.base)
        ? ' ' + tx`Level ${r.lv} is safe.`
        : ' ' +
          tx`A missed week lowers it to level ${r.lv - 1}.` +
          (l.base > 5 ? ' ' + tr('One missed day does not cost the level.') : ''),
    col = h ? hcol(h) : CV[t],
    name = h ? esc(h.name) : NAME[t],
    q = h && dayOf(h, d),
    days = h ? null : doneDays(t),
    did = (k) => (h ? !!S[cid(h, k)] : days.has(k)),
    done = did(d);
  $('v-goal').style.setProperty('--a', col);
  $('gname').innerHTML =
    `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="icons/icons.svg#i-${h ? hico(h) : t}"/></svg><span>${name}</span>`;
  $('hedit').textContent = h ? tr('Edit') : tr('Change goal');
  // Today
  $('gday').innerHTML =
    `<div class="ring"><svg viewBox="0 0 100 100" role="img" aria-label="${tr('Today')}: ${q ? `${dec(q.a)} ${tr('of')} ${dec(q.total)}${unit(q)}` : done ? tr('done') : tr('not done yet')}">${q ? arc(q.n, q.lv, 44) : arc(1, +done, 44)}</svg><div aria-hidden="true">${q ? `<b>${dec(q.a)}</b><small>${tr('of')} ${dec(q.total)}${unit(q)}</small>` : `<b>${done ? '✓' : '–'}</b><small>${done ? tr('Done') : tr('Not yet')}</small>`}</div></div>`;
  $('gadd').textContent = h
    ? q
      ? done
        ? '✓ ' + tr('Done today')
        : `+ ${dec(q.step)}${unit(q)}`
      : done
        ? '✓ ' + tr('Done today')
        : tr('Mark today')
    : t == 's'
      ? tr('Go to workouts')
      : tr('Log cardio');
  $('gadd').disabled = !!h && done;
  $('gadd').hidden = !!q?.list;
  $('glist').innerHTML = (q?.list || [])
    .map((x) => {
      const o = q.did.includes(x.id);
      return `<button data-s="${esc(x.id)}" class="${o ? 'on' : ''}" aria-pressed="${o}"><i aria-hidden="true">${o ? '✓' : ''}</i><span>${esc(x.name)}</span></button>`;
    })
    .join('');
  $('gsub').hidden = !h || !!q?.list || !(q ? q.a : done);
  $('gsub').textContent = q ? `− ${dec(q.step)}${q.unit ? ' ' + q.unit : ''}` : tr('Undo');
  // This week
  $('gweek').innerHTML = ring(l, name, h ? hico(h) : t, col);
  $('hdl').textContent =
    `${l.lv >= l.goal ? tr('Goal complete') : tx`${l.goal - l.lv} to go`}${l.extra ? ', ' + tx`${l.extra} carried over` : ''}`;
  $('hdays').innerHTML = [...tr('MTWTFSS')]
    .map((c, i) => {
      const k = add(l.w, i),
        o = did(k),
        x = h && dayOf(h, k),
        part = x && !o && x.a ? Math.round((x.a / x.total) * 100) : 0;
      return `<button data-d="${k}" class="${o ? 'on' : ''}" ${h ? `aria-pressed="${o}"` : ''} aria-label="${fmt(k)}${part ? `, ${dec(x.a)} ${tr('of')} ${dec(x.total)}${unit(x)}` : h ? '' : o ? ', ' + tr('done') : ''}" ${part ? `style="background:linear-gradient(to top,color-mix(in srgb,var(--a) 45%,var(--bg)) ${part}%,var(--bg) ${part}%)"` : ''} ${!h || k > d ? 'disabled' : ''}><small>${c}</small>${o ? '✓' : dt(k).getDate()}</button>`;
    })
    .join('');
  $('gforgot').hidden = !h;
  // Level
  $('hdv').innerHTML = lvl(r) + winOf(t);
  windows();
  $('hdx').textContent =
    r.ice && !ok
      ? tx`Frozen week. Level ${r.lv} is safe.` +
        (r.lv < r.max ? ' ' + tx`A completed goal still gives level ${r.lv + 1}.` : '')
      : ok
        ? r.lv == r.max
          ? tx`Goal complete. One more completed week unlocks level ${r.max + STEP}.`
          : tr('Goal complete. The next level is available next week.')
        : r.lv == r.max
          ? tx`Complete this week to unlock level ${r.max + STEP}.` + risk
          : tx`Complete this week for level ${r.lv + 1}.` + risk;
  $('hdr').hidden = uid == 'demo';
  remRows($('hdr'), [[gkey, tr('Remind me')]]);
  reminders();
  // Earlier weeks
  $('gwks').innerHTML = ws
    .map((x, i) => [x, up[i]])
    .slice(0, -1)
    .reverse()
    .slice(0, 12)
    .map(
      ([x, u]) =>
        `<div class="wk"><span>${fmt(x.w)} ${tr('to')} ${fmt(add(x.w, 6))}${frozen(x.w) ? ', ' + tr('frozen') : ''}</span><b style="--a:${col}">${x.lv}/${x.goal}${sign(u)}</b></div>`,
    )
    .join('');
  $('gpast').hidden = ws.length < 2;
  $('hdel').hidden = !h;
}
const undel = () => {
  delete $('hdel').dataset.y;
  $('hdel').textContent = tr('Delete this goal');
};
$('gback').onclick = () => go('home');
$('gadd').onclick = () => {
  const h = hid && S['habit-' + hid];
  if (!h) return $(gkey == 's' ? 'goS' : 'goC').click();
  doNext(h);
};
$('gsub').onclick = () => {
  const h = S['habit-' + hid];
  stepsOf(h) ? stepDay(h, -1) : tickDay(h, now());
};
$('glist').onclick = (e) => {
  const b = e.target.closest('button'),
    id = b?.dataset.s;
  if (!b) return;
  stepTick(S['habit-' + hid], id);
  document.querySelector(`#glist [data-s="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
};
$('hdays').onclick = (e) => {
  const b = e.target.closest('button'),
    h = S['habit-' + hid];
  if (b && h) tickDay(h, b.dataset.d);
};
$('hedit').onclick = () => (hid ? form(S['habit-' + hid]) : go('settings'));
$('hdel').onclick = () => {
  const b = $('hdel'),
    id = hid;
  if (!b.dataset.y) {
    b.dataset.y = 1;
    b.textContent = tr('Tap again to delete it and its history');
    return;
  }
  for (const k in S)
    if ((okT(S[k]) || okQ(S[k])) && S[k].h == id) {
      delete S[k];
      dirty.add(k);
    }
  remsOf('h-' + id).forEach(([k]) => put(k, null));
  put('habit-' + id, null); // This also leaves the page
};
function form(h) {
  const n = habits().length;
  fv = h ? { ...h } : { name: '', goal: 7, icon: 'star', color: n % 6, carry: false };
  fopen();
}
function fopen() {
  $('hname').value = fv.name;
  const q = fv.steps && stepsOf(fv);
  $('qon').checked = !!q;
  fmode(q && !q.list ? 'amount' : 'list');
  $('qlist').innerHTML = '';
  (q?.list || [{}, {}]).forEach(addStep);
  $('qtotal').value = q && !q.list ? q.total : '';
  $('qunit').value = q && !q.list ? q.unit : '';
  $('qstep').value = q && !q.list ? q.step : '';
  fsteps();
  fdraw();
  if (!$('hf').open) $('hf').showModal();
}
function fdraw() {
  $('hf').style.setProperty('--a', hcol(fv));
  $('hft').textContent = fv.id ? tr('Edit goal') : tr('New goal');
  const bt = (on, a, x) => `<button type="button" class="${on ? 'on' : ''}" aria-pressed="${on}" ${a}>${x}</button>`;
  $('hgoal').innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => bt(n == fv.goal, `data-n="${n}"`, n)).join('');
  const ib = (i) =>
      bt(
        i == fv.icon,
        `data-i="${i}" aria-label="${INAME[i] || tr(i)}"`,
        `<svg><use href="icons/icons.svg#i-${i}"/></svg>`,
      ),
    cb = (i) =>
      bt(i == fv.color, `data-c="${i}" aria-label="${tr('Colour')} ${i + 1}" style="--x:${tint(COL[i])}"`, ''),
    pl = (o, w) =>
      `<button type="button" class="more" data-more="1" aria-expanded="${!!o}" aria-label="${tr(`Show ${o ? 'fewer' : 'more'} ${w}`)}">${o ? '−' : '+'}</button>`,
    all = (G, f) => G.map(([n, x]) => `<p>${n}</p>${x.map(f).join('')}`).join('');
  $('hico').innerHTML = quick(QI, fv.icon).map(ib).join('') + pl(fv.mi, 'icons') + (fv.mi ? all(ICOG, ib) : '');
  $('hcol').innerHTML = quick(QC, fv.color).map(cb).join('') + pl(fv.mc, 'colours') + (fv.mc ? all(COLG, cb) : '');
  $('hcw').hidden = fv.goal == 7;
  $('hspare').hidden = fv.goal < 6;
  $('hcarry').checked = !!fv.carry;
}
const sid4 = () => Math.random().toString(36).slice(2, 8);
function addStep(x) {
  if ($('qlist').children.length >= MAXL) return;
  $('qlist').insertAdjacentHTML(
    'beforeend',
    `<div data-s="${esc(x.id || sid4())}"><input type="text" maxlength="40" autocomplete="off" aria-label="${tr('Step')}" placeholder="${tr('Name of the step')}" value="${esc(x.name || '')}"><button type="button" aria-label="${tr('Remove this step')}">×</button></div>`,
  );
}
function fmode(m) {
  fv.mode = m;
  document.querySelectorAll('#qmode button').forEach((b) => {
    b.className = b.dataset.m == m ? 'on' : '';
    b.setAttribute('aria-pressed', b.dataset.m == m);
  });
  $('qa').hidden = m != 'amount';
  $('ql').hidden = m != 'list';
}
/* What is typed about steps: null if it is switched off, false if something is missing */
function fsteps() {
  $('qbox').hidden = !$('qon').checked;
  if (!$('qon').checked) return null;
  let steps, text;
  if (fv.mode == 'list') {
    const list = [...$('qlist').children]
      .map((x) => ({ id: x.dataset.s, name: x.firstChild.value.trim() }))
      .filter((x) => x.name);
    steps = list.length && { list };
    text = list.length ? tr('The day is done when every step is ticked off.') : tr('Write at least one step.');
    $('qadd').hidden = $('qlist').children.length >= MAXL;
  } else {
    const q = stepsOf({
      steps: { total: num($('qtotal').value), step: num($('qstep').value), unit: $('qunit').value.trim() },
    });
    steps = q && { total: q.total, step: q.step, unit: q.unit };
    text = q
      ? tx`${Math.ceil(r2(q.total / q.step))} taps fill the day. Each one adds ${dec(q.step) + (q.unit ? ' ' + q.unit : '')}.`
      : tx`Fill in both numbers. One tap must be smaller than the whole day, with at most ${MAXS} taps.`;
  }
  $('qtext').textContent = text;
  return steps || false;
}
$('qon').onchange = $('qbox').oninput = fsteps;
$('qmode').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  fmode(b.dataset.m);
  fsteps();
};
const newStep = () => {
  addStep({});
  fsteps();
  $('qlist').lastElementChild?.firstChild.focus();
};
$('qadd').onclick = newStep;
$('qlist').onclick = (e) => {
  if (!e.target.closest('button')) return;
  e.target.closest('[data-s]').remove();
  if (!$('qlist').children.length) addStep({});
  fsteps();
};
$('qlist').onkeydown = (e) => {
  if (e.key != 'Enter' || e.target.tagName != 'INPUT') return;
  e.preventDefault(); // Enter goes to the next step, it does not save
  const n = e.target.parentNode.nextElementSibling;
  n ? n.firstChild.focus() : e.target.value.trim() && newStep();
};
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
    $('hname').setCustomValidity(tr('Enter a name'));
    $('hname').reportValidity();
    return;
  }
  const steps = fsteps();
  if (steps === false) return (fv.mode == 'list' ? $('qlist').firstChild.firstChild : $('qtotal')).focus();
  const id = fv.id || Date.now().toString(36),
    old = S['habit-' + id],
    w = mon(now()),
    was = old ? old.goals || [[mon(old.created), old.goal]] : [];
  put('habit-' + id, {
    type: 'habit',
    id,
    name,
    goal: fv.goal,
    goals: [...was.filter((x) => x[0] < w), [w, fv.goal]],
    icon: fv.icon,
    color: fv.color,
    carry: fv.goal < 7 && !!fv.carry,
    ...(steps && { steps }),
    created: fv.created || now(),
    order: fv.order || Date.now(),
  });
  // Fewer steps can mean that today is already done, and another kind of steps starts today over
  const h = S['habit-' + id],
    p = S[pid(h, now())],
    q = dayOf(h, now());
  if (p && q?.a >= q?.total) setPart(h, true);
  else if (p && !q?.a) put(pid(h, now()), null);
  $('hf').close();
};
$('wgear').onclick = () => go('settings');
$('gear').onclick = () => go('settings');
$('goS').onclick = () => {
  const s = past().find((s) => s.date == now());
  if (s) {
    today = s.date;
    day = s.day;
  }
  go('workout');
};
$('goC').onclick = () => go('cardio');
$('fresh').onclick = () => {
  const w = mon(now());
  put('settings', { ...S.settings, type: 'settings', fresh: { ...(S.settings?.fresh || {}), s: w, c: w } });
};

/* Workouts: pick a plan (day = its id), then tick off the sets. day is null while choosing. */
const own = () =>
  Object.values(S)
    .filter(okP)
    .sort((a, b) => a.name.localeCompare(b.name));
const planOf = (id) => PM[id] || S['plan-' + id];
/* Plans saved with the bookmark, in the order they were saved */
const favs = () =>
  Object.values(S)
    .filter((s) => okF(s) && planOf(s.plan))
    .sort((a, b) => a.at - b.at)
    .map((s) => planOf(s.plan));
const sname = (s) =>
  s.day == 'r' ? tr('Random workout') : PM[s.day]?.name || s.name || planOf(s.day)?.name || tr('Workout');
/* What is on the list now, and what a new workout remembers */
const curEx = () => cur()?.ex || (day == 'r' ? rnd.ex : planEx(day)) || [];
const now4 = () => ({
  ex: curEx(),
  name: day == 'r' ? tr('Random workout') : planOf(day)?.name || tr('Workout'),
  lv: day == 'r' ? 's' : (planOf(day)?.lv ?? 's'),
});
function suggest() {
  const s = past().find((s) => s.date == today && !s.done);
  day = s ? s.day : null;
  build();
}
const lastKg = (k) => {
  const s = past().find((s) => !(s.date == today && s.day == day) && s.kg?.[k]);
  return s ? s.kg[k] : '';
};
const any = (a) => a[Math.floor(Math.random() * a.length)];

/* Equipment: which letters of TOOLS this person has. Until it is chosen, it follows what they have trained with. */
const have = () =>
  S.settings?.have ?? [...new Set(past().flatMap((s) => exs(s).flatMap((e) => [...E[e[0]][5].tools])))].join('');
const chose = () => S.settings?.have !== undefined;
const can = (k) => [...E[k][5].tools].every((t) => have().includes(t));
const needs = (ex) => [...new Set(ex.flatMap((e) => [...E[e[0]][5].tools]))].sort();
const needText = (ex) =>
  needs(ex)
    .map((t) => TOOLS[t])
    .join(', ') || tr('No equipment');
const secs = (reps) => (/min/.test(reps) ? 60 : 1) * (parseInt(reps) || 0);
const isTime = (reps) => /\d+ (sec|min)$/.test(reps);
const minutes = (ex) =>
  Math.max(
    5,
    Math.round(
      ex.reduce((t, e) => t + e[1] * ((isTime(e[2]) ? secs(e[2]) : 40) * (e[3] ? 2 : 1) + (e[4] ?? 60)), 0) / 300,
    ) * 5,
  );

/* Random workout */
let rnd = { focus: LS.get('bw-f') || 'full', ex: [] };
function pool(g, used) {
  const all = G.find((x) => x[0] == g)[2].map((e) => e[0]),
    ok = (k) => !used.includes(k) && !has(k, 'h');
  if (rnd.focus == 'cali') return all.filter((k) => ok(k) && has(k, 'c') && can(k));
  if (rnd.focus == 'gym') return all.filter((k) => ok(k) && E[k][5].tools == 'm');
  return all.filter((k) => ok(k) && can(k));
}
function shuffle() {
  const l = past()[0],
    old = [...(l ? exs(l).map((e) => e[0]) : []), ...rnd.ex.map((e) => e[0])],
    u = [];
  (FOCUS[rnd.focus] || FOCUS.full)[1].forEach((g) => {
    const p = pool(g, u),
      n = p.filter((k) => !old.includes(k));
    if (p.length) u.push(any(n.length ? n : p));
  });
  rnd.ex = u.map((k) => full([k, 3]));
  LS.set('bw-r', { date: today, focus: rnd.focus, ex: rnd.ex });
}
function draft() {
  const l = LS.get('bw-r');
  if (l?.date == today && l.focus && okX(l.ex)) rnd = { focus: l.focus, ex: l.ex };
  else shuffle();
}

/* Choosing a plan */
let cat = 'all';
const markBtn = (p) =>
  `<button class="save-plan" data-mark="${esc(p.id)}" aria-label="${tr('Save')} ${esc(p.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.500a1.500 1.500 0 0 1 1.500-1.500h9a1.500 1.500 0 0 1 1.500 1.500V21l-6-4.500L6 21z"/></svg></button>`;
/* Shows on every bookmark whether the plan is saved */
const marks = () =>
  document.querySelectorAll('[data-mark]').forEach((b) => b.setAttribute('aria-pressed', !!S['fav-' + b.dataset.mark]));
/* Only writes what changed, so the pictures do not blink */
const drawn = {};
const show = (id, html) => {
  if (drawn[id] !== html) $(id).innerHTML = drawn[id] = html;
};
const planCard = (p, ex, mine) => {
  const t = needs(ex),
    miss = chose() && t.some((x) => !have().includes(x));
  return `<div class="card plan"><span class="thumbs">${ex
    .slice(0, 4)
    .map((e) => `<img src="img/${e[0]}-2.webp" alt="" loading="lazy">`)
    .join(
      '',
    )}</span><div class="pname"><button class="open" data-plan="${esc(p.id)}"><b>${esc(p.name)}</b></button>${markBtn(p)}</div>${p.text ? `<span>${esc(p.text)}</span>` : ''}<small>${ex.length} ${tr(ex.length == 1 ? 'exercise' : 'exercises')}, ${tr('about')} ${minutes(ex)} min${ex.some((e) => has(e[0], 'h')) ? ', ' + tr('hard') : ''}</small><small class="${miss ? 'miss' : ''}">${mine || (!t.length && p.cat == 'No equipment') ? '' : esc(tr(p.cat)) + '. '}${t.length ? (miss ? tr('Some equipment missing:') : tr('Needs:')) + ' ' + needText(ex).toLowerCase() : tr('No equipment needed')}</small></div>`;
};
function choose() {
  const mine = own(),
    done = past().find((s) => s.date == today && s.done);
  $('pdone').hidden = !done;
  if (done)
    $('pdone').innerHTML =
      `<b>${tr('Done today')}: ${esc(sname(done))}</b><button data-plan="${esc(done.day)}">${tr('See it')}</button>`;
  const saved = favs();
  $('pfavs').hidden = !saved.length;
  show('pfav', saved.map((p) => planCard(p, planEx(p.id), !PM[p.id])).join(''));
  show(
    'pown',
    mine.map((p) => planCard(p, p.ex, true)).join('') ||
      `<p class="lead">${tr('No plans yet. Create one, or customize a ready-made plan.')}</p>`,
  );
  const cats = ['all', ...(chose() ? ['fits'] : []), ...new Set(PLANS.map((p) => p.cat))];
  if (!cats.includes(cat)) cat = 'all';
  $('pcats').innerHTML = cats
    .map(
      (c) =>
        `<button data-c="${c}" aria-pressed="${c == cat}" class="${c == cat ? 'on' : ''}">${c == 'all' ? tr('All') : c == 'fits' ? tr('Available equipment') : tr(c)}</button>`,
    )
    .join('');
  show(
    'pready',
    PLANS.map((p) => [p, planEx(p.id)])
      .filter(([p, ex]) => cat == 'all' || (cat == 'fits' ? needs(ex).every((t) => have().includes(t)) : p.cat == cat))
      .map(([p, ex]) => planCard(p, ex))
      .join('') || `<p class="lead">${tr('Nothing here yet.')}</p>`,
  );
  marks();
}
/* Saves a plan or takes it off again. Keeps the page still when the list above grows or shrinks. */
function mark(b) {
  const id = b.dataset.mark,
    on = !S['fav-' + id],
    y = b.getBoundingClientRect().top;
  put('fav-' + id, on ? { type: 'fav', plan: id } : null);
  marks();
  if (b.isConnected) scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' });
  else document.querySelector(`[data-mark="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  say(on ? tr('Saved to the top of Workouts.') : tr('Removed from saved plans.'));
}
$('pcats').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) {
    cat = b.dataset.c;
    choose();
  }
};
const openPlan = (id) => {
  day = id;
  chosen = true;
  build();
  scrollTo(0, 0);
};
['pdone', 'pfav', 'pown', 'pready', 'dmark'].forEach((i) => {
  $(i).onclick = (e) => {
    const m = e.target.closest('[data-mark]');
    if (m) return mark(m);
    const b = e.target.closest('[data-plan]');
    if (b) openPlan(b.dataset.plan);
  };
});
$('prnd').onclick = () => openPlan('r');
$('pnew').onclick = () => editPlan();
$('back').onclick = () => {
  day = null;
  chosen = true;
  build();
  scrollTo(0, 0);
};
$('pedit').onclick = () => {
  const p = S['plan-' + day];
  // A ready-made or random workout is copied, so the original stays
  editPlan(
    p || {
      name: day == 'r' ? tr('Random mix') : tx`My ${planOf(day)?.name.toLowerCase() || 'plan'}`,
      lv: now4().lv,
      ex: curEx(),
    },
  );
};

/* The open workout */
const bkey = () => JSON.stringify([day, curEx(), gear(), rnd.focus]);
const kgField = (k) => {
  const w = E[k][5].w,
    c = w == '1' || w == '2' ? choices(k) : [],
    f = gear().kind == 'fixed',
    bar = E[k][5].tools.includes('b');
  if (!w) return '';
  const label =
    !c.length || E[k][5].tools.includes('m')
      ? w == 'k'
        ? 'Kettlebell'
        : tr('Weight')
      : tr(f ? 'Weight' : 'Plates') +
        ' ' +
        tr(bar ? 'on the bar' : f ? 'per dumbbell' : w == '1' ? 'on one dumbbell' : 'on each dumbbell');
  const field =
    c.length && !E[k][5].tools.includes('m')
      ? `<select id="kg-${k}"><option value="">${tr('Choose weight')}</option>${c.map(([w, p]) => `<option value="${w}">${dec(w)} kg${p ? ': ' + tx`${p.map(dec).join(' + ')} per side` : ''}</option>`).join('')}</select>`
      : `<span class="kgin"><input id="kg-${k}" inputmode="decimal" maxlength="6" autocomplete="off"> kg</span>`;
  return `<label class="kg">${label} ${field}<span class="last"></span></label>`;
};
function build() {
  if (day && day != 'r' && !cur() && !planOf(day)) day = null;
  if (day == 'r' && !cur() && !rnd.ex.length) draft();
  build.k = bkey();
  $('chooser').hidden = !!day;
  $('session').hidden = !day;
  if (!day) return choose();
  const p = planOf(day),
    ex = curEx();
  $('dt').textContent = cur() ? sname(cur()) : now4().name;
  $('lead').textContent = `${p?.text ? p.text + ' ' : ''}${tx`About ${minutes(ex)} minutes.`} ${needText(ex)}.`;
  show('dmark', p ? markBtn(p) : '');
  $('pedit').textContent = S['plan-' + day] ? tr('Edit plan') : tr('Customize');
  $('rnd').hidden = day != 'r';
  $('rfocus').innerHTML = Object.entries(FOCUS)
    .map(([k, f]) => `<option value="${k}" ${k == rnd.focus ? 'selected' : ''}>${f[0]}</option>`)
    .join('');
  $('rtext').textContent = have()
    ? tx`Equipment used: ${[...have()]
        .map((t) => TOOLS[t]?.toLowerCase())
        .filter(Boolean)
        .join(', ')}. Change it in Settings.`
    : tr('No equipment selected. Add equipment in Settings for more variety.');
  $('list').innerHTML = ex
    .map(
      (e, j) =>
        `<div class="ex card" data-j="${j}" data-k="${e[0]}"><button class="pic" data-how="${e[0]}" aria-label="${tr('How to do')} ${E[e[0]][1]}"><img src="img/${e[0]}-2.webp" alt=""><span>${tr('How to')}</span></button><div><h3>${E[e[0]][1]}</h3><p class="goal">${goalText(e)}</p><div class="sets">${Array.from({ length: e[1] }, (_, i) => `<button data-i="${i}" aria-label="${tr('Set')} ${i + 1}">${i + 1}</button>`).join('')}</div>${isTime(e[2]) ? `<button class="hold" data-hold="${secs(e[2])}">${tr('Start')} ${esc(repText(e[2]))}</button>` : ''}${kgField(e[0])}${day == 'r' ? `<button class="swap">${tr('Swap this one')}</button>` : ''}</div></div>`,
    )
    .join('');
  paint();
}
function paint() {
  if (build.k != bkey()) return build();
  if (!day) return choose();
  marks();
  const s = cur() || { day, ex: curEx(), sets: {}, kg: {} },
    n = ticks(s),
    t = total(s.ex || curEx());
  $('count').textContent = tx`${n} of ${t} sets done. Tap a number to complete a set.`;
  $('fill').style.width = (n / t) * 100 + '%';
  $('rsh').hidden = $('rfw').hidden = n > 0 || !!s.done;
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
    const i = x.querySelector('.kg select, .kg input');
    if (i) {
      const l = lastKg(k),
        v = s.kg?.[k] || '';
      if (document.activeElement != i) {
        if (v && i.options && ![...i.options].some((o) => o.value == v)) i.add(new Option(dec(v) + ' kg', v));
        i.value = v;
      }
      x.querySelector('.last').textContent = l ? tx`Last time: ${dec(l)} kg` : hint(k);
    }
  });
  $('finish').textContent = s.done
    ? tr('Continue this workout')
    : gives(s.date ? s : now4())
      ? tr('Finish workout')
      : tr('Finish');
  $('finish').disabled = !n;
  $('finish').style.opacity = n ? 1 : 0.5;
  $('msg').hidden = !s.done;
  $('msg').textContent = s.done ? tx`Workout done: ${n} of ${t} sets.` : '';
}
$('rsh').onclick = () => {
  if (cur()) put(sid(), null);
  shuffle();
  build();
};
$('rfocus').onchange = (e) => {
  rnd.focus = e.target.value;
  LS.set('bw-f', rnd.focus);
  if (cur()) put(sid(), null);
  shuffle();
  build();
};
const lvn = () => {
  const t = gives(cur() || now4());
  return t ? [t, level()[t].n] : null;
};
/* Sets are saved per exercise, so the same exercise twice in a plan shares its ticks. The builder does not allow that. */
function tickSet(k, i, value) {
  const c = curEx().find((x) => x[0] == k)[1],
    before = lvn();
  let on;
  edit((s) => {
    const a = Array.from({ length: c }, (_, j) => (s.sets[k]?.[j] ? 1 : 0));
    on = a[i] = value ?? (a[i] ? 0 : 1);
    s.sets[k] = a;
    if (!on) s.done = false;
    if (ticks(s) == total(exs(s))) s.done = true;
    if (on && E[k][5].w && !s.kg[k] && lastKg(k)) s.kg[k] = lastKg(k);
  });
  if (on && !cur().done) rest(curEx().find((x) => x[0] == k)[4] ?? restOf(k));
  else stop();
  if (before) levelUp(...before);
}
$('list').onclick = (e) => {
  const h = e.target.closest('[data-how]');
  if (h) return how(h.dataset.how);
  const x = e.target.closest('.ex');
  if (!x) return;
  const k = x.dataset.k;
  if (e.target.closest('.swap')) {
    const u = rnd.ex.map((x) => x[0]),
      p = pool(E[k][5].g, u);
    if (!p.length) return say(tr('There is nothing else to swap with. Add more equipment in Settings.'));
    const ex = curEx().map((o) => (o[0] == k ? full([any(p), o[1]]) : o));
    rnd.ex = ex;
    LS.set('bw-r', { date: today, focus: rnd.focus, ex });
    if (cur())
      edit((s) => {
        s.ex = ex;
      });
    else build();
    return;
  }
  const t = e.target.closest('.hold');
  if (t) {
    const i = (cur()?.sets[k] || []).concat(Array(10).fill(0)).findIndex((v) => !v),
      n = curEx().find((x) => x[0] == k)[1];
    return rest(+t.dataset.hold, tr('Go'), () => i < n && tickSet(k, i, 1));
  }
  const b = e.target.closest('.sets button');
  if (b) tickSet(k, +b.dataset.i);
};
$('list').addEventListener('change', (e) => {
  const k = e.target.closest('.ex').dataset.k,
    v = e.target.tagName == 'INPUT' ? String(num(e.target.value) || '') : e.target.value;
  e.target.blur();
  edit((s) => {
    s.kg[k] = v;
  });
});
$('finish').onclick = () => {
  const b = lvn();
  edit((s) => {
    s.done = !s.done;
  });
  stop();
  if (b) levelUp(...b);
};
function how(k) {
  $('how').innerHTML = card(E[k]);
  $('dlg').showModal();
}

/* Exercise list with search and filters, used by the library and the plan builder */
const F = { lib: { g: 'chest', q: '' }, pick: { g: 'all', q: '' } };
const GN = Object.fromEntries(G.map((g) => [g[0], g[1]]));
function find({ g, q, mine }) {
  const w = q.toLowerCase().split(/\s+/).filter(Boolean);
  return G.flatMap((x) => x[2]).filter((e) => {
    const o = e[5],
      // Exercises are also found by their English name
      text = (
        e[1] +
        ' ' +
        (o.en || '') +
        ' ' +
        GN[o.g] +
        ' ' +
        ([...o.tools].map((t) => TOOLS[t]).join(' ') || tr('No equipment')) +
        (o.f.includes('c') ? ' calisthenics' : '')
      ).toLowerCase();
    return (
      (w.length ? w.every((x) => text.includes(x)) : true) &&
      (g == 'all' ||
        o.g == g ||
        (g == 'cali' && o.f.includes('c')) ||
        (g == 'none' && !o.tools) ||
        (g == 'gym' && o.tools.includes('m'))) &&
      (!mine || can(e[0]))
    );
  });
}
const chips = (f, all) =>
  [
    ...(all ? [['all', tr('All')]] : []),
    ...G.map((g) => [g[0], g[1]]),
    ['cali', tr('Calisthenics')],
    ['none', tr('No equipment')],
    ['gym', tr('Gym machines')],
  ]
    .map(
      ([k, n]) =>
        `<button type="button" data-g="${k}" aria-pressed="${k == f.g}" class="${k == f.g ? 'on' : ''}">${n}</button>`,
    )
    .join('');
const tags = (e) =>
  [[...e[5].tools].map((t) => TOOLS[t]).join(', ') || tr('No equipment'), e[5].f.includes('h') && tr('Hard')]
    .filter(Boolean)
    .join('. ');

/* Plan builder */
let pe = null;
function editPlan(p) {
  const parse = ([k, n, reps, x, rest]) => {
    const m = reps.match(/^(\d+)(?:–(\d+))?(?: (sec|min))?$/);
    return {
      k,
      n,
      mode: !m ? 'max' : m[3] || 'reps',
      a: m ? +m[1] : 10,
      b: m?.[2] ? +m[2] : 0,
      rest: rest ?? restOf(k),
    };
  };
  pe = { id: p?.id, name: p?.name || '', lv: p ? (p.lv ?? 's') : 's', ex: (p?.ex || []).map(parse) };
  $('pname').value = pe.name;
  $('plv').value = pe.lv;
  $('pt').textContent = pe.id ? tr('Edit plan') : tr('New plan');
  $('pdel').hidden = !pe.id;
  delete $('pdel').dataset.y;
  $('pdel').textContent = tr('Delete plan');
  $('perr').textContent = '';
  drawPlan();
  $('pe').showModal();
  $('pe').scrollTop = 0;
}
const opt = (v, cur, t = v) => `<option value="${v}" ${v == cur ? 'selected' : ''}>${t}</option>`;
const RESTS = [0, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180, 240, 300];
function drawPlan() {
  $('pex').innerHTML =
    pe.ex
      .map((x, j) => {
        const e = E[x.k],
          rests = RESTS.includes(x.rest) ? RESTS : [...RESTS, x.rest].sort((a, b) => a - b);
        return `<li data-j="${j}"><div class="ptop"><img src="img/${x.k}-2.webp" alt=""><b>${e[1]}</b><button type="button" data-do="up" aria-label="${tr('Move up')}" ${j ? '' : 'disabled'}>↑</button><button type="button" data-do="down" aria-label="${tr('Move down')}" ${j < pe.ex.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-do="rm" aria-label="${tr('Remove')} ${e[1]}">×</button></div>
<div class="pset"><label>${tr('Sets')}<select data-f="n">${Array.from({ length: 10 }, (_, i) => opt(i + 1, x.n)).join('')}</select></label><label>${tr('Count')}<select data-f="mode">${opt('reps', x.mode, tr('Reps'))}${opt('sec', x.mode, tr('Seconds'))}${opt('min', x.mode, tr('Minutes'))}${opt('max', x.mode, tr('Max'))}</select></label>${x.mode == 'max' ? '' : `<label>${x.mode == 'reps' ? tr('From') : tr('Time')}<input data-f="a" inputmode="numeric" maxlength="3" value="${x.a}"></label>${x.mode == 'reps' ? `<label>${tr('To')}<input data-f="b" inputmode="numeric" maxlength="3" value="${x.b || ''}" placeholder="–"></label>` : ''}`}<label>${tr('Rest')}<select data-f="rest">${rests.map((r) => opt(r, x.rest, r < 60 ? r + ' s' : r / 60 + ' min')).join('')}</select></label></div></li>`;
      })
      .join('') || `<li class="lead">${tr('No exercises yet.')}</li>`;
}
$('pex').onclick = (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  const j = +b.closest('li').dataset.j,
    [x] = pe.ex.splice(j, 1);
  if (b.dataset.do != 'rm') pe.ex.splice(j + (b.dataset.do == 'up' ? -1 : 1), 0, x);
  drawPlan();
};
$('pex').onchange = (e) => {
  const f = e.target.dataset.f,
    x = pe.ex[+e.target.closest('li').dataset.j];
  if (!f) return;
  if (f == 'mode') {
    x.mode = e.target.value;
    x.a = { reps: 8, sec: 30, min: 5, max: 10 }[x.mode];
    x.b = x.mode == 'reps' ? 12 : 0;
    drawPlan();
  } else x[f] = Math.max(0, parseInt(e.target.value) || 0);
};
$('pname').oninput = (e) => {
  pe.name = e.target.value;
};
$('plv').onchange = (e) => {
  pe.lv = e.target.value;
};
$('pcancel').onclick = () => $('pe').close();
$('pdel').onclick = () => {
  const b = $('pdel');
  if (!b.dataset.y) {
    b.dataset.y = 1;
    b.textContent = tr('Tap again to delete. History is kept');
    return;
  }
  if (S['fav-' + pe.id]) put('fav-' + pe.id, null);
  put('plan-' + pe.id, null);
  $('pe').close();
};
$('psave').onclick = () => {
  const name = pe.name.trim(),
    err = !name
      ? tr('Enter a name for the plan.')
      : !pe.ex.length
        ? tr('Add at least one exercise.')
        : pe.ex.some((x) => x.mode != 'max' && !x.a)
          ? tr('Fill in the reps or time for every exercise.')
          : '';
  $('perr').textContent = err;
  if (err) return;
  const id = pe.id || 'own-' + Date.now().toString(36);
  put('plan-' + id, {
    type: 'plan',
    id,
    name: name.slice(0, 40),
    lv: pe.lv,
    ex: pe.ex.map((x) => [
      x.k,
      x.n || 1,
      x.mode == 'max'
        ? 'as many as you can'
        : x.mode == 'reps'
          ? x.b > x.a
            ? `${x.a}–${x.b}`
            : String(x.a)
          : `${x.a} ${x.mode}`,
      has(x.k, 'u') ? 'each side' : '',
      x.rest,
    ]),
  });
  $('pe').close();
  // If today's workout has already started, it keeps the exercises it started with
  openPlan(id);
};
function drawPick() {
  $('kchips').innerHTML = chips(F.pick, true);
  const l = find({ ...F.pick, mine: $('kmine').checked });
  $('kn').textContent = `${l.length} ${tr(l.length == 1 ? 'exercise' : 'exercises')}`;
  $('klist').innerHTML = l
    .map((e) => {
      const on = pe.ex.some((x) => x.k == e[0]);
      return `<li><button type="button" class="kinfo" data-how="${e[0]}" aria-label="${tr('How to do')} ${e[1]}"><img src="img/${e[0]}-2.webp" alt="" loading="lazy"></button><span><b>${e[1]}</b><small>${GN[e[5].g]}. ${tags(e)}</small></span><button type="button" data-k="${e[0]}" class="${on ? 'on' : ''}" aria-pressed="${on}" aria-label="${on ? tr('Remove') : tr('Add')} ${e[1]}">${on ? '✓' : '+'}</button></li>`;
    })
    .join('');
}
$('padd').onclick = () => {
  $('kmine').checked = chose();
  $('kq').value = F.pick.q = '';
  drawPick();
  $('pick').showModal();
};
$('kq').oninput = (e) => {
  F.pick.q = e.target.value;
  drawPick();
};
$('kmine').onchange = drawPick;
$('kchips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  F.pick.g = b.dataset.g;
  const x = $('kchips').scrollLeft;
  drawPick();
  $('kchips').scrollLeft = x;
};
$('klist').onclick = (e) => {
  const h = e.target.closest('[data-how]');
  if (h) return how(h.dataset.how);
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const k = b.dataset.k,
    i = pe.ex.findIndex((x) => x.k == k);
  if (i >= 0) pe.ex.splice(i, 1);
  else {
    if (pe.ex.length >= 30) return;
    const [, , reps, , rest] = full([k, 3]),
      m = reps.match(/^(\d+)(?:–(\d+))?(?: (sec|min))?$/);
    pe.ex.push({
      k,
      n: m[3] == 'min' || E[k][5].g == 'stretch' ? 1 : 3,
      mode: m[3] || 'reps',
      a: +m[1],
      b: +m[2] || 0,
      rest,
    });
  }
  const on = i < 0;
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on);
  b.textContent = on ? '✓' : '+';
  $('kdone').textContent = tx`Done (${pe.ex.length} in the plan)`;
};
$('kdone').onclick = () => $('pick').close();
$('pick').onclose = drawPlan;

/* Rest timer */
let until = 0,
  tick,
  ac;
const mmss = (r) => Math.floor(r / 60) + ':' + pad(r % 60);
const clock = () => {
  const r = Math.ceil((until - Date.now()) / 1000);
  if (r <= 0) {
    clearInterval(tick);
    beep();
    const f = after;
    after = null;
    if (f) {
      stop();
      f();
      return;
    }
    $('clock').textContent = tr('Go!');
    tick = setTimeout(stop, 5000);
    return;
  }
  $('clock').textContent = mmss(r);
};
let after = null;
function rest(s, label = tr('Rest'), then = null) {
  if (!s) return stop();
  after = then;
  $('rlabel').textContent = label;
  clearInterval(tick);
  audio();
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
/* Sound is made here, not played from a file. 'ambient' follows the phone's silent switch and leaves music playing. */
function audio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    ac = ac || new AudioContext();
    if (ac.state != 'running') ac.resume();
  } catch {}
  return ac;
}
const sound = () => S.settings?.sound !== false;
/* A phone only allows sound after a tap, so the first tap gets it ready */
addEventListener('click', () => sound() && audio(), true);
/* A short, bright chime: two notes for a goal, a rising run for a new level */
function bling(big) {
  if (!sound() || !audio()) return;
  try {
    const t0 = ac.currentTime + 0.02;
    (big
      ? [
          [0, 784],
          [0.09, 1047],
          [0.18, 1319],
          [0.3, 2093],
        ]
      : [
          [0, 1175],
          [0.1, 1760],
        ]
    ).forEach(([t, f]) =>
      [
        [1, 0.16],
        [2, 0.05],
        [3.01, 0.02],
      ].forEach(([m, v]) => {
        const o = ac.createOscillator(),
          g = ac.createGain();
        o.frequency.value = f * m;
        g.gain.setValueAtTime(0.0001, t0 + t);
        g.gain.exponentialRampToValueAtTime(v, t0 + t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 0.8 / m);
        o.connect(g).connect(ac.destination);
        o.start(t0 + t);
        o.stop(t0 + t + 0.85);
      }),
    );
  } catch {}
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
$('more').onclick = () => rest(Math.max(0, (until - Date.now()) / 1000) + 30, $('rlabel').textContent, after);

/* Cardio: pick an activity, then use the timer or type the minutes.
   The start time is kept, so the clock is right even if the phone was locked. */
let ws = LS.get('bw-w') || 0,
  act = LS.get('bw-a') || 'walk',
  allActs = false;
if (!CARDIO[act]) act = 'walk';
const MAXMIN = 720;
const aname = (w) => (w.type == 'walk' ? CARDIO.walk : w.name || CARDIO[w.act] || tr('Cardio'));
/* "Run, 30 min, 5 km (6:00 per km), 320 kcal" */
const atext = (w) => {
  const km = +w.km || 0,
    pace =
      km && ['run', 'walk'].includes(w.act || 'walk') ? ` (${tx`${mmss(Math.round((w.min * 60) / km))} per km`})` : '';
  return `${aname(w)}, ${+w.min} min${km ? `, ${dec(km)} km${pace}` : ''}${+w.kcal ? `, ${+w.kcal} kcal` : ''}`;
};
const startedMin = () => Math.min(MAXMIN, Math.max(1, Math.round((Date.now() - ws) / 60000)));
function wclock() {
  if (!ws) return;
  const t = Math.floor((Date.now() - ws) / 1000);
  $('wt').textContent = t < 3600 ? mmss(t) : `${Math.floor(t / 3600)}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}`;
}
setInterval(wclock, 1000);
const actId = (d) => d + (act == 'walk' ? '-walk' : '-c-' + act);
/* What is typed under distance and calories, added to what was logged earlier that day */
const typed = (old) => {
  const km = Math.min(num($('wkm').value), 500),
    kcal = Math.min(Math.round(num($('wkcal').value)), 10000);
  return {
    ...(km || old?.km ? { km: r2((old?.km || 0) + km) } : {}),
    ...(kcal || old?.kcal ? { kcal: (old?.kcal || 0) + kcal } : {}),
  };
};
const untype = () => {
  $('wkm').value = $('wkcal').value = '';
};
function log(m) {
  const d = now(),
    id = actId(d),
    b = level().c.n,
    old = S[id],
    name = act == 'other' ? $('wname').value.trim().slice(0, 30) || old?.name || '' : '';
  put(id, {
    ...(act == 'walk' ? { type: 'walk' } : { type: 'cardio', act }),
    ...(name ? { name } : {}),
    date: d,
    min: Math.min(MAXMIN, (old?.min || 0) + m),
    ...typed(old),
  });
  untype();
  levelUp('c', b);
}
function cardio() {
  const l = level().c,
    td = Object.entries(S).filter(([, w]) => okW(w) && w.date == now());
  $('cl').textContent = tx`${l.lv} of ${l.goal} this week. Any cardio counts, once per day.`;
  // The ones used lately come first, so most people never need the full list
  const used = walks()
      .sort((x, y) => y.date.localeCompare(x.date))
      .map((w) => w.act || 'walk'),
    first = [...new Set([act, ...used, 'walk', 'run', 'cycle', 'swim', 'gym'])].filter((k) => CARDIO[k]),
    show = allActs ? [...new Set([...first, ...Object.keys(CARDIO)])] : first.slice(0, 5);
  $('acts').innerHTML =
    show
      .sort((x, y) => Object.keys(CARDIO).indexOf(x) - Object.keys(CARDIO).indexOf(y))
      .map(
        (k) => `<button data-a="${k}" aria-pressed="${k == act}" class="${k == act ? 'on' : ''}">${CARDIO[k]}</button>`,
      )
      .join('') +
    `<button class="more" data-more="1" aria-expanded="${allActs}">${allActs ? tr('Fewer') : tr('More')}</button>`;
  $('wnw').hidden = act != 'other';
  $('wgo').textContent = ws ? tr('Finish') : tr('Start');
  $('wx').hidden = !ws;
  if (ws) wclock();
  else $('wt').textContent = '0:00';
  const have1 = S[actId(now())];
  $('wmt').textContent = have1
    ? tr('Optional. Saved with the next time logged, or added to what is logged today.')
    : tr('Optional. Fill in first, and it is saved together with the time.');
  $('wplus').hidden = !have1;
  if (have1) $('wplus').textContent = tx`Add to today’s ${aname(have1).toLowerCase()}`;
  $('wtoday').hidden = !td.length;
  $('wtx').innerHTML = td
    .map(([id, w]) => `<li><span>${esc(atext(w))}</span><button data-id="${esc(id)}">${tr('Remove')}</button></li>`)
    .join('');
  $('cplans').hidden = !on('s');
}
$('acts').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.more) allActs = !allActs;
  else {
    act = b.dataset.a;
    allActs = false;
    LS.set('bw-a', act);
  }
  cardio();
};
$('cplans').onclick = () => {
  cat = 'Cardio';
  day = null;
  chosen = true;
  build();
  go('workout');
};
$('wgo').onclick = () => {
  if (ws) {
    const m = startedMin();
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
const mv = () => Math.min(MAXMIN, parseInt($('wmin').value) || 0),
  ml = () => {
    $('wlog').textContent = mv() ? tx`Log ${mv()} min` : tr('Log it');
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
$('wplus').onclick = () => {
  const id = actId(now()),
    old = S[id];
  if (!old) return;
  if (!num($('wkm').value) && !num($('wkcal').value)) return say(tr('Enter a distance or calories first.'));
  put(id, { ...old, ...typed(old) });
  untype();
  say(tx`Saved: ${atext(S[id])}`);
};
$('wtx').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) put(b.dataset.id, null);
};

/* Library */
function card([k, n, b, s, x, o]) {
  const c = o.f.includes('n')
    ? ['', '']
    : o.f.includes('a')
      ? [tr('One side'), tr('Other side')]
      : [tr('Start'), tr('Finish')];
  return `<div class="pics">${[1, 2].map((i) => `<figure><img src="img/${k}-${i}.webp" width="460" height="400" loading="lazy" alt="${n}, ${tr('position')} ${i}">${c[i - 1] ? `<figcaption>${c[i - 1]}</figcaption>` : ''}</figure>`).join('')}</div><h3>${n}</h3><p class="goal">${b}</p><p class="note">${tags(E[k])}</p>${s.length ? `<ol>${s.map((q) => `<li>${q}</li>`).join('')}</ol>` : `<p class="note">${tr('Follow the instructions on the machine, or ask the staff. Start light.')}</p>`}${x ? `<p class="note">${x}</p>` : ''}`;
}
function drawLib() {
  $('jump').innerHTML = chips(F.lib);
  const l = find({ ...F.lib, g: F.lib.q ? 'all' : F.lib.g, mine: $('lmine').checked });
  $('ln').textContent = `${l.length} ${tr(l.length == 1 ? 'exercise' : 'exercises')}`;
  $('lib').innerHTML = l.map((e) => `<article class="how card">${card(e)}</article>`).join('');
}
$('jump').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  F.lib = { g: b.dataset.g, q: '' };
  $('lq').value = '';
  const x = $('jump').scrollLeft;
  drawLib();
  $('jump').scrollLeft = x;
};
$('lq').oninput = (e) => {
  F.lib.q = e.target.value.trim();
  drawLib();
};
$('lmine').onchange = drawLib;
$('shut').onclick = () => $('dlg').close();
$('dlg').onclick = (e) => {
  if (e.target == $('dlg')) $('dlg').close();
};

/* Achievements. js/badges.js holds the list, this works out how far each one is. */
function stats() {
  const all = [...['s', 'c'].filter(on), ...habits()].map((t) => {
      const ws = wks(t);
      return [ws, climb(ws)];
    }),
    lvs = all.map(([, up]) => up.at(-1).lv),
    many = Math.max(2, lvs.length),
    by = {};
  let top = 0,
    row = 0,
    back = 0;
  for (const [ws, up] of all) {
    let run = 0,
      lost = false;
    ws.forEach((x, i) => {
      const full = x.n >= x.base;
      if (full) run++;
      else if (i < ws.length - 1 && !x.away) run = 0;
      row = Math.max(row, run);
      top = Math.max(top, up[i].lv);
      if (up[i].d < 0) lost = true;
      if (lost && up[i].d > 0) back = 1;
      if (x.away) return;
      by[x.w] = by[x.w] || [0, 0];
      by[x.w][0] += full;
      by[x.w][1]++;
    });
  }
  const ok2 = ([n, of]) => of > 1 && n == of,
    perfect = Object.values(by).filter(ok2).length,
    [n, of] = by[mon(now())] || [0, 0],
    done = past().filter((s) => s.done),
    runs = walks();
  return {
    top,
    row,
    back,
    perfect,
    week: perfect ? [1, 1] : [n, Math.max(2, of)],
    total: lvs.reduce((a, b) => a + b, 0),
    all: (lv) => [lvs.filter((x) => x >= lv).length, many, lvs.reduce((a, b) => a + Math.min(b, lv), 0) / (lv * many)],
    lifts: done.filter((s) => gives(s) == 's').length,
    moves: new Set(done.flatMap((s) => Object.keys(s.sets).filter((k) => s.sets[k].some(Boolean)))).size,
    cardio: runs.length + done.filter((s) => gives(s) == 'c').length,
    kinds: new Set(runs.map((w) => w.act || 'walk')).size,
    km: r2(runs.reduce((a, w) => a + (+w.km || 0), 0)),
    goals: habits().length,
    plans: own().length,
    days: Object.values(S).filter(okT).length,
  };
}
/* Every achievement that is shown: {group, id, tier, icon, name, text, v, of, part, got: date, '' or null}. Once unlocked, always unlocked. */
function badges() {
  const st = stats(),
    had = S.badges?.got || {};
  return BADGES.flatMap(([group, l]) =>
    l
      .filter(([id, , , , , , need]) => had[id] || !need || on(need))
      .map(([id, tier, icon, name, text, f]) => {
        const [v, of, part = v / of] = f(st);
        return {
          group,
          id,
          tier,
          icon,
          name: tr(name),
          text: tr(text),
          v,
          of,
          part,
          got: had[id] || (v >= of ? '' : null),
        };
      }),
  );
}
const has1 = (b) => b.got !== null;
const badge = (b) =>
  `<div class="card bdg ${has1(b) ? 'got' : ''}">${medal(b.tier, b.icon, has1(b))}<h3>${b.name}</h3><p>${b.text}</p>${
    has1(b)
      ? `<small>✓ ${b.got ? tx`Unlocked ${fmt(b.got)}` : tr('Unlocked')}</small>`
      : `<div class="prog t${b.tier}"><i aria-hidden="true"><i style="width:${Math.min(100, b.part * 100)}%"></i></i><small>${dec(Math.min(b.v, b.of))}/${dec(b.of)}</small></div>`
  }</div>`;
function drawBadges() {
  const all = badges(),
    got = all.filter(has1),
    last = got.filter((b) => b.got).sort((a, b) => b.got.localeCompare(a.got) || b.tier - a.tier)[0] || got.at(-1),
    soon = all
      .filter((b) => !has1(b) && b.part > 0)
      .sort((a, b) => b.part - a.part)
      .slice(0, 4);
  $('bmed').innerHTML = medal(last?.tier || 1, last?.icon || 'trophy', !!last);
  $('bnum').textContent = tx`${got.length} of ${all.length} unlocked`;
  $('bbar').style.width = (got.length / all.length) * 100 + '%';
  $('blast').textContent = last ? tx`Latest: ${last.name}` : tr('Complete a goal for one week to get started.');
  $('bnext').hidden = !soon.length;
  $('bsoon').innerHTML = soon.map(badge).join('');
  $('ball').innerHTML = BADGES.map(([g]) => {
    const l = all.filter((b) => b.group == g);
    return l.length
      ? `<h2 class="sub">${tr(g)}<small>${l.filter(has1).length}/${l.length}</small></h2><div class="bdgs">${l.map(badge).join('')}</div>`
      : '';
  }).join('');
}
/* Saves what has just been unlocked and tells about it, after any message about a level */
let news = [];
function unlock() {
  if (!opened || (!loaded && uid != 'demo')) return;
  const fresh = badges().filter((b) => b.got === '');
  if (!fresh.length) return;
  const got = { ...S.badges?.got };
  fresh.forEach((b) => (got[b.id] = now()));
  news.push(...fresh);
  setTimeout(tell, 400);
  put('badges', { type: 'badges', got });
}
function tell() {
  if (!news.length) return;
  if ($('up')) return setTimeout(tell, 500);
  const l = news.sort((a, b) => b.tier - a.tier),
    b = l[0];
  news = [];
  bling(true);
  clearTimeout(levelUp.t);
  $('live').innerHTML =
    `<button id="up" class="ub">${medal(b.tier, b.icon, true)}<span><b>${l.length > 1 ? tx`${l.length} achievements unlocked!` : tr('Achievement unlocked!')}</b>${l
      .map((x) => x.name)
      .slice(0, 3)
      .join(', ')}${l.length > 3 ? '…' : ''}</span></button>`;
  $('up').onclick = () => {
    $('live').innerHTML = '';
    go('achievements');
  };
  levelUp.t = setTimeout(() => {
    $('live').innerHTML = '';
  }, 5500);
}

/* History */
$('hback').onclick = () => go('settings');
$('hall').onclick = () => go('history');
/* Workouts and cardio, newest first */
const logged = () =>
  [
    ...past().map((s) => ({ id: s.date + '-' + s.day, date: s.date, at: s.at, s })),
    ...Object.entries(S)
      .filter(([, w]) => okW(w))
      .map(([id, w]) => ({ id, date: w.date, at: w.at, w })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
function hist() {
  const cols = [...['s', 'c'].filter(on), ...habits()].map((t) => {
    const ws = wks(t),
      up = climb(ws);
    return [t, Object.fromEntries(ws.map((x, i) => [x.w, { ...x, r: up[i] }]))];
  });
  $('wks').innerHTML = weeks()
    .reverse()
    .slice(0, 12)
    .map(
      ({ w }, i) =>
        `<div class="wk"><span>${i ? `${fmt(w)} ${tr('to')} ${fmt(add(w, 6))}` : tr('This week')}${frozen(w) ? ', ' + tr('frozen') : ''}</span>${cols
          .map(([t, by]) => {
            const x = by[w];
            return x
              ? `<b style="--a:${t.id ? hcol(t) : CV[t]}">${t.id ? esc(t.name) : NAME[t]} ${x.lv}/${x.goal}${sign(x.r)}</b>`
              : '';
          })
          .join('')}</div>`,
    )
    .join('');
  const it = logged();
  $('logs').innerHTML = it.length
    ? it
        .map(
          ({ id, date, s, w }) =>
            `<div class="log card ${w ? 'cardio' : ''}" data-id="${esc(id)}"><h3>${esc(fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase()))}</h3>${
              w
                ? `<p class="goal">${esc(atext(w))}</p>`
                : `<p class="goal">${esc(sname(s))}</p><ul>${exs(s)
                    .filter((e) => (s.sets[e[0]] || []).some(Boolean))
                    .map(
                      ([k]) =>
                        `<li>${E[k][1]}: ${s.sets[k].filter(Boolean).length} ${tr('sets')}${s.kg?.[k] ? ` ${tr('at')} ${esc(dec(s.kg[k]))} kg` : ''}</li>`,
                    )
                    .join(
                      '',
                    )}</ul>${s.done ? '' : `<p class="lead">${tr('Not finished. Does not count yet.')}</p><button data-fin="1">${tr('Mark as finished')}</button>`}`
            }<button data-del="1">${tr('Delete')}</button></div>`,
        )
        .join('')
    : `<p class="lead" style="margin-top:16px">${tr(on('s') || on('c') ? 'Workouts and cardio appear here.' : 'Goals are listed by week above.')}</p>`;
}
$('logs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const id = b.closest('.log').dataset.id;
  if (b.dataset.fin) return put(id, { ...S[id], done: true });
  if (!b.dataset.y) {
    b.dataset.y = 1;
    b.textContent = tr('Tap again to delete');
    setTimeout(() => {
      if (b.isConnected) {
        delete b.dataset.y;
        b.textContent = tr('Delete');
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
  if (view == 'goal') goalPage();
  if (view == 'history') hist();
  if (view == 'achievements') drawBadges();
  if (view == 'settings') {
    $('hrec').innerHTML = logged()
      .slice(0, 3)
      .map((x) => `<li><small>${fmt(x.date)}</small> ${esc(x.w ? atext(x.w) : sname(x.s))}</li>`)
      .join('');
    gearForm();
    prefs();
    reminders();
  }
  unlock();
}
/* Strength and cardio can be switched off in Settings, for example to use the app only for reminders */
function useOnly() {
  document.querySelectorAll('[data-need]').forEach((x) => {
    x.hidden = !on(x.dataset.need);
  });
}
const V = ['home', 'workout', 'cardio', 'exercises', 'achievements', 'history', 'settings'];
function go(v) {
  if (location.hash == '#' + v) route();
  else location.hash = v;
}
let homeY = 0;
function route() {
  const was = view,
    m = location.hash.match(/^#goal-(s|c|h-([a-z0-9]+))$/);
  if (was == 'home') homeY = scrollY;
  view = V.find((x) => '#' + x == location.hash) || 'home';
  if (m && (m[2] ? S['habit-' + m[2]] : on(m[1]))) {
    view = 'goal';
    gkey = m[1];
    hid = m[2] || null;
    undel();
  }
  if ((!on('s') && ['workout', 'exercises'].includes(view)) || (!on('c') && view == 'cardio')) view = 'home';
  [...V, 'goal'].forEach((x) => {
    $('v-' + x).hidden = x != view;
  });
  document
    .querySelectorAll('#nav a')
    .forEach((a) =>
      a.hash == '#' + ({ goal: 'home', history: 'settings' }[view] || view)
        ? a.setAttribute('aria-current', 'page')
        : a.removeAttribute('aria-current'),
    );
  draw();
  if (view == 'settings') settings();
  if (view == 'exercises') drawLib();
  // Back from a goal: to where you were in the overview
  scrollTo(0, was == 'goal' && view == 'home' ? homeY : 0);
}
addEventListener('hashchange', () => (linkCode() ? location.reload() : opened && route()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = now();
  if (t != today && !(day && cur() && !cur().done && Date.now() - cur().at < 4 * 36e5)) {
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
  setTimeout(warm, 4000);
  route();
  if (uid == 'demo') followLook();
}
/* Keeps the pictures of your own plans and latest workouts on the device, so they show without internet */
function warm() {
  const k = new Set([...own().flatMap((p) => p.ex), ...past().slice(0, 6).flatMap(exs)].map((e) => e[0]));
  [...k].slice(0, 60).forEach((k) => [1, 2].forEach((i) => fetch(`img/${k}-${i}.webp`).catch(() => {})));
}
let shown = now();
setInterval(() => {
  if (now() != shown) {
    shown = now();
    draw();
  } else windows();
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
