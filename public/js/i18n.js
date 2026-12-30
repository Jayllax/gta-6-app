/* Language and colours. English is written in the code itself; js/da.js holds the Danish for each English text.
     tr('Save')            one text
     tx`${3} days left`    a text with values. In da.js it is written as '{0} days left'
   A text that is missing in da.js is simply shown in English. To add a language, make a file like da.js and load it here. */
import { G, TOOLS, CARDIO, PLANS, FOCUS, COLG, ICOG, ICO, INAME } from './data.js';

const KEY = 'bw-look'; // {lang, theme, picked}, read by js/look.js before the page is drawn
export const look = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};
export const setLook = (x) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...look(), ...x }));
  } catch {}
  window.paintLook();
};

export const LANG = look().lang == 'da' ? 'da' : 'en',
  LOC = LANG == 'da' ? 'da-DK' : 'en-GB';
const WORDS = LANG == 'da' ? (await import('./da.js')).default : null;
export const tr = (s) => WORDS?.[s] ?? s;
export const tx = (parts, ...values) =>
  tr(parts.reduce((all, p, i) => `${all}{${i - 1}}${p}`)).replace(/\{(\d)\}/g, (_, i) => values[i]);
/* 7.5 is written 7,5 in Danish */
export const dec = (n) => (LANG == 'da' ? String(n).replace('.', ',') : String(n));
/* Messages from the server, which can have a number in them */
export const trMsg = (s) => {
  const n = s.match(/\d{3}/)?.[0];
  return n && WORDS?.[s.replace(n, '{0}')] ? WORDS[s.replace(n, '{0}')].replace('{0}', n) : tr(s);
};

/* The goal colours are pastels for the dark look. On white they are made darker until they are easy to read. */
const light = (c) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const deeper = {};
export const deep = (c) => {
  if (deeper[c]) return deeper[c];
  // More saturated first, or the darker pastels turn grey
  let v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const top = Math.max(...v);
  v = v.map((x) => Math.max(0, top - (top - x) * 1.7));
  const hex = () => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  while (1.05 / (light(hex()) + 0.05) < 4.8) v = v.map((x) => x * 0.97);
  return (deeper[c] = hex());
};

if (WORDS) {
  // The texts in data.js
  for (const g of G) {
    g[1] = tr(g[1]);
    for (const e of g[2]) {
      e[5].en = e[1];
      e[1] = tr(e[1]);
      e[2] = tr(e[2]);
      e[3] = e[3].map(tr);
      e[4] = tr(e[4]);
    }
  }
  for (const x of [TOOLS, CARDIO]) for (const k in x) x[k] = tr(x[k]);
  for (const k in FOCUS) FOCUS[k][0] = tr(FOCUS[k][0]);
  for (const p of PLANS) [p.name, p.text] = [tr(p.name), tr(p.text)];
  for (const x of [...COLG, ...ICOG]) x[0] = tr(x[0]);
  for (const k of ICO) INAME[k] = tr(INAME[k] || k);

  // The texts in index.html
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode,
      s = n.data.replace(/\s+/g, ' ').trim();
    if (s && WORDS[s] !== undefined) n.data = n.data.match(/^\s*/)[0] + WORDS[s] + n.data.match(/\s*$/)[0];
  }
  document.querySelectorAll('[placeholder], [aria-label]').forEach((x) =>
    ['placeholder', 'aria-label'].forEach((a) => {
      const s = x.getAttribute(a);
      if (s) x.setAttribute(a, tr(s));
    }),
  );
  document.querySelectorAll('a[href="privacy.html"]').forEach((a) => a.setAttribute('href', 'privacy-da.html'));
}
