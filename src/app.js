const DOWNLOADS = true; // false where the host blocks file downloads
(function () {
'use strict';
/* ---------- helpers ---------- */
const DAY = 864e5, $app = document.getElementById('app');
function h(sel, props, ...kids) {
  const [tag, ...cls] = sel.split('.'); const el = document.createElement(tag || 'div'); if (cls.length) el.className = cls.join(' ');
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
  const add = c => { if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false) el.append(c); }; kids.forEach(add); return el;
}
const plural = (n, w, p) => `${n} ${n === 1 ? w : p || w + 's'}`;
const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length;
const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDate = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const clock = s => { const n = Math.abs(Math.round(s)), H = Math.floor(n / 3600), M = Math.floor(n % 3600 / 60), S = n % 60; return (s < 0 ? '−' : '') + (H ? H + ':' + String(M).padStart(2, '0') : M) + ':' + String(S).padStart(2, '0'); };
const mark = n => String(Math.round(n * 100) / 100);
function rng(str) { let a = 2166136261; for (const c of str) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffled(a, seed) { const r = rng(seed); a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; }

/* Small, safe text format: paragraphs, **bold**, *italic*, lists, ### headings, tables. Never uses innerHTML. */
const curl = s => s.replace(/(^|[\s(\[*—–-])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[“])'/g, '$1‘').replace(/'/g, '’');
function inline(s) { s = curl(s); const out = []; const re = /\*\*(.+?)\*\*|\*(.+?)\*/g; let i = 0, m; while ((m = re.exec(s))) { if (m.index > i) out.push(s.slice(i, m.index)); out.push(m[1] ? h('strong', ...inline(m[1])) : h('em', m[2])); i = re.lastIndex; } if (i < s.length) out.push(s.slice(i)); return out; }
const isNum = s => /^[(−–\-$]*\d[\d,.]*\s?(%|m|kg)?\)?$/.test(s.replace(/\*/g, ''));
function md(text, label, head3 = 'h3') {
  const root = h('div.md'); const L = text.split('\n'); let i = 0;
  while (i < L.length) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('|')) {
      const rows = []; while (i < L.length && L[i].startsWith('|')) rows.push(L[i++].split('|').slice(1, -1).map(c => c.trim()));
      const head = rows[0], bodyRows = rows.slice(2); const right = head.map((_, k) => k > 0 && bodyRows.every(r => !r[k] || isNum(r[k])));
      root.append(h('div.tw', { tabindex: 0, role: 'region', 'aria-label': `Table ${root.querySelectorAll('.tw').length + 1}${label ? ': ' + label : ''}` }, h('table',
        h('thead', h('tr', head.map((c, k) => c ? h('th' + (right[k] ? '.r' : ''), { scope: 'col' }, inline(c)) : h('td')))),
        h('tbody', bodyRows.map(r => h('tr', r.map((c, k) => k ? h('td' + (right[k] ? '.r' : ''), inline(c)) : h('th', { scope: 'row' }, inline(c)))))))));
    } else if (l.startsWith('### ')) { root.append(h(head3, inline(l.slice(4)))); i++; }
    else if (/^- /.test(l)) { const ul = h('ul'); while (i < L.length && /^- /.test(L[i])) ul.append(h('li', inline(L[i++].slice(2)))); root.append(ul); }
    else if (/^\d+\. /.test(l)) { const ol = h('ol', { start: parseInt(l, 10) }); while (i < L.length && /^\d+\. /.test(L[i])) ol.append(h('li', inline(L[i++].replace(/^\d+\. /, '')))); root.append(ol); }
    else { const p = h('p'); let first = true; while (i < L.length && L[i].trim() && !/^(\||### |- |\d+\. )/.test(L[i])) { if (!first) p.append(h('br')); p.append(...inline(L[i++])); first = false; } root.append(p); }
  }
  return root;
}

/* ---------- storage: versioned, checked on load, works without localStorage ---------- */
const KEY = 'acca-practice:v1', VERSION = 1; let blocked = false;
const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, arr = x => Array.isArray(x) ? x : [], nn = (x, d = 0) => Number.isFinite(x) ? Math.max(0, x) : d, st = (x, max = 60000) => typeof x === 'string' ? x.slice(0, max) : '';
const REASONS = { knowledge: 'Did not know it', misread: 'Misread the requirement', application: 'Did not apply it to the case', calculation: 'Calculation slip', time: 'Ran out of time' };
function clean(raw) {
  raw = obj(raw); const s = obj(raw.settings), out = { v: VERSION, epoch: nn(raw.epoch), settings: { theme: ['light', 'dark'].includes(s.theme) ? s.theme : 'auto', exam: EXAMS[s.exam] ? s.exam : Object.keys(EXAMS)[0], sitting: st(s.sitting, 20), date: /^\d{4}-\d\d-\d\d$/.test(s.date) ? s.date : '' }, exams: {} };
  for (const e in EXAMS) {
    const X = EXAMS[e], r = obj(obj(raw.exams)[e]), o = out.exams[e] = { cards: {}, q: {}, log: [], session: null, daily: null, tasks: {}, mocks: {} };
    const cid = new Set(X.cards.map(c => c.id)), qid = new Set(X.questions.map(q => q.id));
    for (const k in obj(r.cards)) if (cid.has(k)) o.cards[k] = nn(r.cards[k]);
    for (const k in obj(r.q)) if (qid.has(k)) { const v = obj(r.q[k]); o.q[k] = { n: nn(v.n), right: nn(v.right), ok: !!v.ok, last: nn(v.last), box: Math.min(3, nn(v.box)), due: nn(v.due) }; }
    o.log = arr(r.log).filter(x => qid.has(obj(x).q)).slice(-500).map(x => ({ q: x.q, t: nn(x.t), why: REASONS[x.why] ? x.why : '' }));
    const ses = obj(r.session), ids = arr(ses.ids).filter(x => qid.has(x)); if (ids.length) { o.session = { kind: st(ses.kind, 20), title: st(ses.title, 120), ids, i: Math.min(nn(ses.i), ids.length), res: {} }; for (const k of ids) if (typeof obj(ses.res)[k] === 'boolean') o.session.res[k] = ses.res[k]; const cur = obj(ses.cur); if (ids.includes(cur.q) && (typeof cur.v === 'string' || Array.isArray(cur.v))) o.session.cur = { q: cur.q, n: nn(cur.n), done: !!cur.done, v: Array.isArray(cur.v) ? cur.v.slice(0, 12).map(x => st(x, 200)) : st(cur.v, 40) }; }
    const d = obj(r.daily); if (typeof d.date === 'string') o.daily = { date: st(d.date, 10), done: !!d.done };
    const work = (v, K) => { v = obj(v); const w = { text: st(v.text), ...(st(v.other) ? { other: st(v.other) } : {}), ...(Object.keys(obj(v.vc)).length ? { vc: Object.fromEntries(Object.entries(v.vc).filter(([, n]) => Number.isFinite(n)).slice(-8)) } : {}), secs: nn(v.secs), hints: nn(v.hints), open: !!v.open, checks: {}, band: Number.isFinite(v.band) ? v.band : null, saved: !!v.saved, history: arr(v.history).slice(-30).map(x => ({ t: nn(obj(x).t), tech: nn(obj(x).tech), skill: nn(obj(x).skill), secs: nn(obj(x).secs) })) }; for (const k of K.checklist) if (Number.isFinite(obj(v.checks)[k.id])) w.checks[k.id] = Math.min(k.marks, nn(v.checks[k.id])); return w; };
    for (const t of X.tasks) if (obj(r.tasks)[t.id]) o.tasks[t.id] = work(r.tasks[t.id], t);
    for (const m of X.mocks) if (obj(r.mocks)[m.id]) { const v = obj(r.mocks[m.id]); const mo = o.mocks[m.id] = { status: ['new', 'running', 'marking', 'done'].includes(v.status) ? v.status : 'new', secs: nn(v.secs), task: Math.min(3, nn(v.task, 1)) || 1, parts: {}, history: arr(v.history).slice(-20).map(x => ({ t: nn(obj(x).t), total: nn(obj(x).total), secs: nn(obj(x).secs) })) }; for (const p of m.parts) mo.parts[p.id] = work(obj(v.parts)[p.id], p); }
  }
  return out;
}
const EXAMS = window.EXAMS;
function load() { try { const t = localStorage.getItem(KEY); return clean(t ? JSON.parse(t) : {}); } catch (e) { if (!(e instanceof SyntaxError)) blocked = true; return clean({}); } }
let S = load(); let base = JSON.stringify(S); // what this tab last read or wrote
try { localStorage.setItem(KEY + ':test', '1'); localStorage.removeItem(KEY + ':test'); } catch (e) { blocked = true; }
/* Several tabs may be open. Before each write, read the store again and merge it three ways: base (what this tab
 * last saw), mine (S) and theirs (the store), so that tabs do not erase each other.
 * S is changed in place, because open pages hold references into it. */
const same = (a, b) => { if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false; const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => x in b && same(a[x], b[x])); };
const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x)), plain = x => !!x && typeof x === 'object' && !Array.isArray(x);
const EVENTS = { log: x => x.q + '|' + x.t, history: x => String(x.t) }, RECORDS = ['q', 'cards', 'tasks', 'mocks', 'parts'];
/* Typed text carries a count of the edits made by each tab, so a tab can see whether another version was
 * written with knowledge of its own words. If not, both versions are kept: one as text, one as other. */
const TAB = Math.random().toString(36).slice(2, 8), edited = w => { const n = (w.vc || {})[TAB] || 0, e = Object.entries(w.vc || {}).filter(([k]) => k !== TAB).slice(-7); w.vc = Object.fromEntries([...e, [TAB, n + 1]]); };
function mergeText(m, t) {
  if (m.text === t.text && m.other === t.other) return;
  const mv = m.vc || {}, tv = t.vc || {}, use = x => { m.text = x.text; if (x.other) m.other = x.other; else delete m.other; if (x.vc) m.vc = copy(x.vc); };
  if ((tv[TAB] || 0) >= (mv[TAB] || 0)) return use(t);                       // written after seeing all of this tab's words
  if (Object.keys(tv).every(k => (mv[k] || 0) >= tv[k])) return;             // this tab has seen all of theirs
  const vc = { ...mv }; for (const k in tv) vc[k] = Math.max(tv[k], vc[k] || 0);
  const [win, lose] = m.text.length > t.text.length || (m.text.length === t.text.length && m.text > t.text) ? [m, t] : [t, m]; // the same choice in every tab
  const extra = [lose.text, win.other, lose.other].filter((x, i, a) => x && x.trim() && !win.text.includes(x) && a.indexOf(x) === i).join('\n\n');
  use({ text: win.text, other: extra, vc });
}
function merge(b, m, t, path) {
  b = plain(b) ? b : {}; const typed = 'text' in m && 'text' in t; if (typed) mergeText(m, t);
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    if (typed && ['text', 'other', 'vc'].includes(k)) continue;
    const B = b[k], M = m[k], T = t[k];
    if (same(M, T)) continue;
    if (EVENTS[k] && Array.isArray(M) && Array.isArray(T)) {                 // event lists: keep the entries of both tabs
      const key = EVENTS[k], had = new Map(arr(B).map(x => [key(x), x])), mine = new Map(M.map(x => [key(x), x])); // entries stay the same objects
      for (const y of T) { const x = mine.get(key(y)); if (!x) M.push(copy(y)); else if (same(x, had.get(key(y)))) Object.assign(x, copy(y)); }
      M.sort((x, y) => x.t - y.t); if (k === 'log') M.splice(0, Math.max(0, M.length - 500)); continue;
    }
    if (RECORDS.includes(path) && T === undefined) continue;                 // records are removed only by a reset, which has a new epoch
    if (RECORDS.includes(path) && M === undefined) { m[k] = copy(T); continue; }
    if (path === 'q') { if (T.last > M.last) Object.assign(M, copy(T)); continue; } // same question in both tabs: latest answer
    if (plain(M) && plain(T) && k !== 'session' && k !== 'daily') { merge(B, M, T, k); continue; }
    if (same(M, B)) { if (T === undefined) delete m[k]; else m[k] = copy(T); } // only they changed it
    else if (k === 'secs' && !same(T, B)) m[k] = Math.max(M, T);
    // otherwise only this tab changed it, or both did and this is the latest edit: keep this tab's value
  }
}
let onSync = null; // set by a page that holds typed text
/* Bring in what other tabs have saved. Returns true if this tab holds something that the store does not. */
function pull() {
  const raw = localStorage.getItem(KEY); let theirs; try { theirs = clean(raw ? JSON.parse(raw) : {}); } catch (e) { return true; }
  const T = JSON.stringify(theirs); if (T !== base) {
    if (theirs.epoch > S.epoch) { for (const k in S) delete S[k]; Object.assign(S, copy(theirs)); } // reset or import in another tab
    else if (theirs.epoch === S.epoch) merge(JSON.parse(base), S, theirs, '');
    base = T;
  }
  return !same(S, theirs);
}
function save() { try { pull(); const t = JSON.stringify(S); localStorage.setItem(KEY, t); base = t; } catch (e) { if (!blocked) { blocked = true; banner(); } } }
function sync() {
  if (blocked) return; const ex = S.settings.exam; if (onSync) onSync.before();
  try { if (pull()) save(); } catch (e) { return; }
  theme(); if (S.settings.exam !== ex) return render();
  if (onSync) onSync.after(); else if (document.hidden && ['', 'topics', 'tasks', 'log'].includes((location.hash || '#/').split('/')[1])) { focusNext = false; render(); }
}
addEventListener('storage', e => { if (e.key === KEY || e.key === null) sync(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
const X = () => EXAMS[S.settings.exam], P = () => S.exams[S.settings.exam];
const card = id => X().cards.find(c => c.id === id), question = id => X().questions.find(q => q.id === id);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], qCount = id => { const n = X().questions.filter(q => q.card === id).length; return NUM[n] || String(n); };
const areaOf = q => card(q.card).area, areaName = a => X().meta.areas.find(x => x.id === a).name, skillName = s => X().meta.skills[s];
/* Chapters: each card belongs to one chapter section. Skills and question types belong to sections of the last chapter. */
const chapter = id => X().chapters.find(c => c.id === id), SECS = () => X().chapters.flatMap(c => c.sections.map(s => ({ c, s, url: `#/chapter/${c.id}/${s.id}` })));
const secOfCard = id => SECS().find(x => (x.s.cards || []).includes(id)), secOfSkill = k => SECS().find(x => x.s.skill === k), secOfType = t => SECS().find(x => (x.s.types || []).includes(t));
const secsOfCodes = (codes, skills = []) => { const out = []; codes.forEach(k => X().cards.filter(c => c.codes.includes(k)).forEach(c => out.push(secOfCard(c.id)))); skills.forEach(k => out.push(secOfSkill(k))); return out.filter((x, i) => x && out.findIndex(y => y.url === x.url) === i); };
const secLink = x => h('a', { href: x.url }, `Chapter ${x.c.id}, ${x.s.title}`), secList = (list, label) => h('nav.stack-s.related', { 'aria-label': label }, h('p', h('strong', label)), h('ul', list.map(x => h('li', secLink(x)))));
/* Outside pages, each opened and checked for the topic. They load only when the learner clicks. */
const ext = l => h('a', { href: l.url, rel: 'noopener noreferrer', target: '_blank' }, `${l.source}: ${curl(l.text)}`), extList = L => h('ul', L.map(l => h('li', ext(l), ' (opens a new tab)')));
const byCodes = (codes, id) => X().reading.links.map(l => ({ l, n: (l.not || []).includes(id) ? 0 : (l.also || []).includes(id) || (l.cards || []).includes(id) || (l.sections || []).includes(id) ? 9 : l.codes.filter(c => codes.includes(c)).length })).filter(x => x.n).sort((x, y) => y.n - x.n).map(x => x.l);
const reading = (codes, id, a = 2, b = 1) => { const L = byCodes(codes, id); return [...L.filter(l => l.source === 'ACCA').slice(0, a), ...L.filter(l => l.source !== 'ACCA').slice(0, b)]; };
const TYPE = { single: 'Choose one', multi: 'Choose two', match: 'Match', order: 'Put in order', number: 'Enter a number', flaw: 'Spot the flaw', decode: 'Decode the requirement', upgrade: 'Upgrade the point', exhibit: 'Choose the exhibit', sceptic: 'Tactful scepticism' };
const LEVEL = { 1: 'Foundation', 2: 'Applied', 3: 'Stretch' };

/* ---------- learning state ---------- */
const GAPS = [2, 7, 21];
function record(q, ok) {
  const p = P(), r = p.q[q.id] || { n: 0, right: 0, ok: false, last: 0, box: 0, due: 0 }, now = Date.now();
  const wasDue = r.due && r.due <= endOfToday();
  r.n++; r.last = now; r.ok = ok; if (ok) r.right++;
  if (!ok) { r.box = 0; r.due = now + GAPS[0] * DAY; p.log.push({ q: q.id, t: now, why: '' }); p.log = p.log.slice(-500); }
  else if (wasDue) { r.box++; r.due = r.box < GAPS.length ? now + GAPS[r.box] * DAY : 0; }
  p.q[q.id] = r;
}
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return +d; };
const dueList = () => Object.entries(P().q).filter(([, r]) => r.due && r.due <= endOfToday()).sort((a, b) => a[1].due - b[1].due).map(([k]) => k);
function cardStat(c) {
  const qs = X().questions.filter(q => q.card === c.id), tried = qs.filter(q => P().q[q.id]), right = tried.filter(q => P().q[q.id].ok).length;
  let s = 'new', text = P().cards[c.id] ? 'Read, not practised' : 'Not started';
  if (tried.length) { s = tried.length >= 2 && right / tried.length <= .5 ? 'weak' : tried.length === qs.length && right >= qs.length - 1 ? 'steady' : 'mixed'; text = ({ weak: 'Needs work', steady: 'Steady', mixed: 'In progress' })[s] + `: ${right} of ${tried.length} right`; }
  return { s, text, tried: tried.length, right, total: qs.length };
}
const areaStat = a => X().cards.filter(c => c.area === a).map(cardStat).reduce((x, y) => ({ tried: x.tried + y.tried, right: x.right + y.right, total: x.total + y.total, weak: x.weak + (y.s === 'weak') }), { tried: 0, right: 0, total: 0, weak: 0 });
const PRI = { high: 0, medium: 1, low: 2 };
function dailyIds() {
  const seed = today(), pick = dueList().slice(0, 5), byArea = {};
  X().questions.filter(q => !P().q[q.id]).forEach(q => { const c = card(q.card); (byArea[c.area] = byArea[c.area] || []).push([P().cards[c.id] ? 0 : 1, PRI[c.priority], q.level, q]); });
  const areas = shuffled(Object.keys(byArea), seed); areas.forEach(a => byArea[a].sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]));
  const usedCards = {}; let guard = 0;
  while (pick.length < 10 && areas.some(a => byArea[a].length) && guard++ < 400) for (const a of areas) { if (pick.length >= 10) break; const L = byArea[a]; if (!L.length) continue; const min = Math.min(...L.map(x => usedCards[x[3].card] || 0)); const k = L.findIndex(x => (usedCards[x[3].card] || 0) === min); const q = L.splice(k, 1)[0][3]; usedCards[q.card] = (usedCards[q.card] || 0) + 1; pick.push(q.id); }
  if (pick.length < 10) Object.entries(P().q).filter(([k]) => !pick.includes(k)).sort((a, b) => a[1].last - b[1].last).slice(0, 10 - pick.length).forEach(([k]) => pick.push(k));
  return shuffled(pick, seed + 'mix');
}
function startSession(kind, title, ids) { P().session = { kind, title, ids, i: 0, res: {} }; save(); go('#/session'); }
const openSession = () => { const s = P().session; return s && s.i < s.ids.length ? s : null; };

/* ---------- routing and page frame ---------- */
let ticker = null, onLeave = null, focusNext = false;
/* Reading pages offer a way back to the work the learner came from, at the same scroll position. */
const READ = ['card', 'chapter', 'technique'], WORK = { session: 'your question', task: 'your written task', mock: 'the mock', log: 'your error log' };
let origin = null, lastHash = '', restoreY = null;
const nameOf = x => (x || '#/').split('/')[1] || '';
function track(hash) {
  const from = nameOf(lastHash), to = nameOf(hash);
  if (READ.includes(to)) { if (WORK[from] && !(from === 'session' && !openSession() && !P().session)) origin = { hash: lastHash, y: scrollY, exam: S.settings.exam, text: from === 'session' && openSession() ? 'question ' + (P().session.i + 1) : from === 'session' ? 'your results' : WORK[from] }; }
  else if (!origin || origin.hash !== hash) origin = null;
  lastHash = hash;
}
function wayBack() {
  const s = openSession(), o = origin && origin.exam === S.settings.exam ? origin : s ? { hash: '#/session', y: null, text: `question ${s.i + 1} of “${curl(s.title)}”` } : null; if (!o) return null;
  return h('div.back', h('a.btn', { href: o.hash, 'data-t': 'back', onclick: () => { restoreY = o.y; } }, '← Back to ' + o.text));
}
const go = u => { if (location.hash === u) render(); else location.hash = u; };
const NAV = [['#/', 'Today', 'b'], ['#/topics', 'Chapters', 'b'], ['#/practice', 'Practice', 'b'], ['#/tasks', 'Written tasks', 'd'], ['#/tasks', 'Tasks', 'm'], ['#/mock', 'Mock exam', 'd'], ['#/log', 'Error log', 'd'], ['#/technique', 'Technique', 'd'], ['#/progress', 'Your data', 'd'], ['#/about', 'About', 'd'], ['#/more', 'More', 'm']];
const section = hash => ({ card: '#/topics', chapter: '#/topics', session: '#/practice', topics: '#/topics', practice: '#/practice', tasks: '#/tasks', task: '#/tasks', mock: '#/mock', log: '#/log', technique: '#/technique', progress: '#/progress', about: '#/about', more: '#/more' })[hash.split('/')[1]] || '#/';
function banner() { const old = document.querySelector('.notice'); if (old) old.remove(); if (blocked) document.body.insertBefore(h('div.notice', { role: 'status' }, 'Your browser is blocking storage, so progress will be lost when you close this page. You can still export it from ', h('a', { href: '#/progress' }, 'Your data'), '.'), $app); }
function theme() { const t = S.settings.theme; document.documentElement.dataset.theme = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t; }
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
function render() {
  if (onLeave) { onLeave(); onLeave = null; } onSync = null; clearInterval(ticker); ticker = null;
  try { if (!blocked) pull(); } catch (e) { /* storage unavailable */ }
  const hash = location.hash || '#/', [, name = '', a, b] = hash.split('/'); track(hash);
  const page = ({ '': home, topics, card: cardPage, chapter: chapterPage, practice, session, tasks: tasksPage, task: taskPage, mock: mockPage, log: logPage, technique, progress, about, more })[name] || notFound;
  const cur = section(hash), mobCur = ['#/', '#/topics', '#/practice', '#/tasks'].includes(cur) ? cur : '#/more';
  const main = h('main', { id: 'main' }); const exams = Object.keys(EXAMS);
  $app.replaceChildren(
    h('header.top', h('div.top-in', h('a.brand', { href: '#/' }, 'Working Papers'),
      exams.length > 1 ? h('select', { 'aria-label': 'Exam', style: 'width:auto', onchange: e => { S.settings.exam = e.target.value; save(); go('#/'); render(); } }, exams.map(e => { const o = h('option', { value: e }, EXAMS[e].meta.code); o.selected = e === S.settings.exam; return o; })) : h('span.exam-tag', 'ACCA ' + X().meta.code + ' practice'),
      h('nav.nav', { 'aria-label': 'Main' }, NAV.map(([u, t, k]) => h('a' + (k === 'b' ? '' : '.' + k), { href: u, 'aria-current': (k === 'm' ? mobCur : cur) === u ? 'page' : null }, t))))),
    main, h('footer', h('p', 'Independent study aid. Not affiliated with or endorsed by ACCA. ', h('a', { href: '#/about' }, 'How this was made'))));
  page(main, a && decodeURIComponent(a), b); if (READ.includes(name)) { const w = wayBack(); if (w) main.append(w); }
  const h1 = main.querySelector('h1'); document.title = (h1 ? h1.textContent + ' | ' : '') + 'Working Papers';
  if (h1) { h1.tabIndex = -1; if (focusNext) h1.focus({ preventScroll: true }); } scrollTo(0, 0); focusNext = true; fit();
  if (restoreY != null) { scrollTo(0, restoreY); restoreY = null; } else if (name === 'chapter' && b) { const el = document.getElementById('s-' + b); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView(); } }
}
function notFound(m) { m.append(h('div.stack', h('h1', 'Page not found'), h('p', h('a', { href: '#/' }, 'Go to today’s page')))); }
/* In-page confirmation: replaces the button's container with a question. */
function ask(host, text, yes, fn, no = 'Cancel') { const keep = [...host.childNodes]; const box = h('div.confirm.stack-s', { role: 'alertdialog', 'aria-label': text }, h('p', text), h('div.row', h('button.btn.danger', { onclick: fn, 'data-t': 'yes' }, yes), h('button.btn.quiet', { onclick: () => { host.replaceChildren(...keep); const b = host.querySelector('button'); if (b) b.focus(); } }, no))); host.replaceChildren(box); box.querySelector('button').focus(); }

/* ---------- today ---------- */
function sitting() {
  const M = X().meta, now = today(); let s = M.sittings.find(x => x.id === S.settings.sitting);
  if (S.settings.sitting !== 'own' && !s) s = M.sittings.find(x => x.id === M.defaultSitting) || M.sittings[0];
  const date = S.settings.date || (s ? s.from : ''); const days = date ? Math.round((new Date(date + 'T12:00') - new Date(now + 'T12:00')) / DAY) : null;
  return { s, date, days, exact: !!S.settings.date };
}
function nextStep() {
  const p = P();
  const mk = X().mocks.find(m => (p.mocks[m.id] || {}).status === 'running'); if (mk) return { t: 'Continue your mock exam', d: `${clock(mk.minutes * 60 - p.mocks[mk.id].secs)} left on the clock. It has been paused while you were away.`, b: 'Continue the mock', u: '#/mock/run' };
  const mm = X().mocks.find(m => (p.mocks[m.id] || {}).status === 'marking'); if (mm) return { t: 'Mark your mock exam', d: 'Your answers are saved. Compare them with the model answers while they are fresh.', b: 'Continue marking', u: '#/mock/mark' };
  const s = openSession(); if (s) return { t: s.title, d: `You are on question ${s.i + 1} of ${s.ids.length}.`, b: 'Continue', u: '#/session' };
  const t = X().tasks.find(t => { const w = p.tasks[t.id]; return w && w.text && !w.saved; }); if (t) return { t: 'Finish your written task', d: `“${t.title}” has ${plural(words(p.tasks[t.id].text), 'word')} so far.`, b: 'Continue writing', u: '#/task/' + t.id };
  const nc = X().cards.find(c => !p.cards[c.id]), started = Object.keys(p.cards).length || Object.keys(p.q).length;
  if (!started && nc) return { t: 'Start with one idea', d: `Read “${nc.title}”. It takes about two minutes, and ${qCount(nc.id)} short questions follow.`, b: 'Read the first card', u: '#/card/' + nc.id };
  if (!(p.daily && p.daily.date === today() && p.daily.done)) return { t: 'Ten mixed questions', d: 'A short session from across the syllabus, with any questions that are due to come back.', b: 'Start today’s ten', f: startDaily };
  if (nc) return { t: nc.title, d: 'Next card in the syllabus. Read it, then try its questions.', b: 'Read the next card', u: '#/card/' + nc.id };
  return { t: 'Write a full answer', d: 'You have read every card. Written practice is closest to the real exam.', b: 'Choose a written task', u: '#/tasks' };
}
const startDaily = () => { P().daily = { date: today(), done: false }; startSession('daily', 'Today’s ten questions', dailyIds()); };
function home(m) {
  const n = nextStep(), D = sitting(), p = P(), due = dueList().length, doneToday = p.daily && p.daily.date === today() && p.daily.done;
  const cardsLeft = X().cards.filter(c => !p.cards[c.id]).length, weeks = D.days == null ? 0 : Math.floor((D.days - 70) / 7);
  const box = h('div');
  const edit = h('details', h('summary', 'Change your sitting or exam date'), h('div.formgrid', { style: 'margin-top:.6rem' }, sittingFields(() => { render(); })));
  const T = X().meta.areas.map(a => ({ a, ...areaStat(a.id) })), sum = k => T.reduce((x, y) => x + y[k], 0);
  m.append(h('h1.vh', 'Today'), h('div.home',
    h('section.sheet.margin.next.stack', { 'aria-labelledby': 'nx' }, h('p.muted', 'Your next step'), h('h2', { id: 'nx' }, n.t), h('p', n.d), n.u ? h('a.btn.pri', { href: n.u, 'data-t': 'next' }, n.b) : h('button.btn.pri', { onclick: n.f, 'data-t': 'next' }, n.b)),
    h('section.sheet.stack-s', { 'aria-label': 'Countdown' },
      D.days == null ? h('p', 'Enter your exam date below to see a countdown. The exam is redesigned from September 2027, so check with ACCA which version you will sit.') : D.days < 0 ? h('p', 'Your exam date has passed. Choose another sitting below.') : [h('p', h('span.count', D.days), D.days === 1 ? ' day' : ' days'), h('p', D.exact ? `until ${fmtDate(D.date + 'T12:00')}` : `until ${fmtDate(D.date + 'T12:00')}, the ${D.s.label} date on ACCA’s timetable. Check it on your exam docket.`)],
      D.days > 0 && cardsLeft > 0 ? h('p.muted.small', weeks > 0 ? `About ${plural(Math.ceil(cardsLeft / weeks), 'card')} a week would cover every topic and leave ten weeks for mixed and timed work.` : `${plural(cardsLeft, 'card')} still to read. Start with the high-priority ones, and mix in timed writing now.`) : null,
      D.s && D.s.note && !D.exact ? h('p.muted.small', D.s.note) : null, edit),
    h('section.sheet.stack-s', h('h2', 'Today’s short session'), h('p', doneToday ? 'Done for today. Another set is ready if you want one, or stop here.' : `Ten mixed questions, about 15 minutes.${due ? ` ${plural(Math.min(due, 5), 'missed question')} will come back.` : ''}`), h('button.btn' + (doneToday ? '.quiet' : ''), { onclick: startDaily, 'data-t': 'daily' }, doneToday ? 'Do another ten' : 'Start the ten questions')),
    h('section.sheet.stack-s', h('h2', 'Come back to these'), h('p', due ? `${plural(due, 'question')} you missed ${due === 1 ? 'is' : 'are'} due today.` : 'Nothing is due. Questions you miss return after about 2, 7 and 21 days.'), due ? h('button.btn', { onclick: () => startSession('review', 'Questions to revisit', dueList().slice(0, 20)) }, 'Review them now') : null),
    h('section.sheet.span', { 'aria-labelledby': 'pr' }, h('h2', { id: 'pr' }, 'Progress by syllabus area'),
      h('table.schedule', { style: 'margin-top:.6rem' }, h('thead', h('tr', h('th', { scope: 'col' }, h('span.vh', 'Reference')), h('th', { scope: 'col' }, 'Area'), h('th.barcell', { scope: 'col' }, 'Right or missed'), h('th.r', { scope: 'col' }, 'Right'), h('th.r', { scope: 'col' }, 'Tried'))),
        h('tbody', T.map(t => h('tr', h('td.ref', t.a.id), h('th', { scope: 'row' }, h('a', { href: '#/chapter/' + t.a.id }, t.a.name), t.weak ? h('span.tag.new', `${plural(t.weak, 'topic')} ${t.weak === 1 ? 'needs' : 'need'} work`) : null), h('td.barcell', bar(t)), h('td.r', t.right), h('td.r', `${t.tried} of ${t.total}`)))),
        h('tfoot', h('tr', h('td'), h('th', { scope: 'row' }, 'All areas'), h('td.barcell'), h('td.r', h('span.dbl', sum('right'))), h('td.r', h('span.dbl', `${sum('tried')} of ${sum('total')}`))))),
      h('p.muted.small', { style: 'margin-top:.7rem' }, 'Counts use your latest attempt at each question. They show what to practise next. They do not predict an exam result.'))));
}
const bar = t => h('div.bar', { role: 'img', 'aria-label': `${t.right} right and ${t.tried - t.right} missed, of ${t.total}` }, h('i', { style: `width:${100 * t.right / t.total}%` }), h('i.w', { style: `width:${100 * (t.tried - t.right) / t.total}%` }));
function sittingFields(done) {
  const M = X().meta, cur = sitting();
  const sel = h('select', { 'data-t': 'sitting', onchange: e => { S.settings.sitting = e.target.value; if (e.target.value !== 'own') S.settings.date = ''; save(); done(); } }, M.sittings.map(s => h('option', { value: s.id }, s.label)), h('option', { value: 'own' }, 'A later sitting: enter the date')); sel.value = S.settings.sitting === 'own' ? 'own' : cur.s.id;
  return [h('label', 'Sitting', sel), h('label', 'Exam date, if yours is different', h('input', { type: 'date', value: S.settings.date, 'data-t': 'date', onchange: e => { S.settings.date = e.target.value; if (!e.target.value && S.settings.sitting === 'own') S.settings.sitting = ''; save(); done(); } }))];
}

/* ---------- topics and cards ---------- */
let topicFilter = 'all';
function topics(m) {
  const list = h('div.stack-l'); const F = { all: 'All', weak: 'Needs work', new: 'Not started', high: 'High priority' };
  const draw = () => { list.replaceChildren(...X().meta.areas.map(a => { const cs = X().cards.filter(c => c.area === a.id).map(c => [c, cardStat(c)]).filter(([c, s]) => topicFilter === 'all' || (topicFilter === 'high' ? c.priority === 'high' : topicFilter === 'new' ? s.tried === 0 : s.s === topicFilter)); if (!cs.length) return null; const t = areaStat(a.id);
      return h('section.area', h('div.row.between', h('h2', h('a', { href: '#/chapter/' + a.id }, `Chapter ${a.id}: ${a.name}`)), h('span.muted.num', `${t.right} right of ${t.tried} tried, ${t.total} in all`)), h('ul.tiles', cs.map(([c, s]) => h('li', h('a.tile.' + s.s, { href: '#/card/' + c.id }, h('strong', curl(c.title)), h('span.st', s.text + (c.priority === 'high' && !s.tried ? ' · high priority' : ''))))))); }).filter(Boolean)); if (!list.children.length) list.append(h('p.sheet', topicFilter === 'weak' ? 'No topic is marked as needing work. A topic appears here when half or fewer of its tried questions were right.' : 'Nothing to show for this filter.')); };
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Show' }, Object.entries(F).map(([k, t]) => h('button.chip', { 'aria-pressed': String(topicFilter === k), onclick: e => { topicFilter = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, t)));
  const K = X().chapters.filter(c => !X().meta.areas.some(a => a.id === c.id));
  m.append(h('div.stack', h('h1', 'Chapters'), h('p.muted', `${NUM[X().chapters.length] === undefined ? X().chapters.length : NUM[X().chapters.length].replace(/^./, x => x.toUpperCase())} chapters follow the syllabus. Read a chapter first if a subject is new to you. Each has short concept cards, and each card has four to six questions. Priority is our judgement; any syllabus outcome can be examined.`), chips), h('div', { style: 'height:1.5rem' }), list,
    K.map(c => h('section.area.stack-s', { style: 'margin-top:2rem' }, h('h2', h('a', { href: '#/chapter/' + c.id }, `Chapter ${c.id}: ${c.title}`)), h('p.muted', 'How marks are earned, how to read a requirement, and what each of the five skills looks like on the page.')))); draw();
}
/* A chapter: what it covers, how the ideas connect, key terms, how it is examined, mistakes, then its cards and questions. */
function chapterPage(m, id) {
  const c = chapter(id); if (!c) return notFound(m); m.className = 'narrow'; const all = X().chapters, nx = all[all.indexOf(c) + 1], area = X().meta.areas.find(a => a.id === id), qs = area ? X().questions.filter(q => areaOf(q) === id) : X().questions.filter(q => q.skill);
  const practise = (label, title, list, cls = '') => h('button.btn' + cls, { onclick: () => startSession('practice', title, shuffled(list.map(q => q.id), String(Date.now())).slice(0, 10)) }, label);
  const sec = s => { const cards = (s.cards || []).map(card), codes = cards.flatMap(k => k.codes), L = reading(codes, `${c.id}-${s.id}`, 3, 2), sk = s.skill && X().questions.filter(q => q.skill === s.skill);
    return h('section.stack-s', { 'aria-labelledby': 's-' + s.id }, h('h2', { id: 's-' + s.id, tabindex: -1 }, s.title), md(s.body, s.title),
      cards.length ? h('p', h('strong', cards.length > 1 ? 'Concept cards: ' : 'Concept card: '), cards.map((k, i) => [i ? ', ' : '', h('a', { href: '#/card/' + k.id }, curl(k.title))])) : null,
      sk && sk.length ? h('div', practise(`Practise ${skillName(s.skill).toLowerCase()} questions`, skillName(s.skill) + ' practice', sk, '.quiet')) : null,
      L.length ? h('details', h('summary', 'Read more'), extList(L)) : null); };
  m.append(h('div.stack', h('p', h('a', { href: '#/topics' }, 'Chapters')), h('h1', `Chapter ${c.id}: ${c.title}`),
    h('details.sheet', h('summary', 'On this page'), h('ul', c.sections.map(s => h('li', h('a', { href: `#/chapter/${c.id}/${s.id}`, onclick: e => { const el = document.getElementById('s-' + s.id); if (location.hash === e.currentTarget.getAttribute('href')) { e.preventDefault(); el.scrollIntoView(); el.focus({ preventScroll: true }); } } }, s.title))), h('li', h('a', { href: `#/chapter/${c.id}/practise` }, area ? 'Concept cards and questions' : 'Questions')))),
    h('article.sheet.margin.chapter', c.sections.map(sec)),
    h('section.stack-s', { 'aria-labelledby': 's-practise' }, h('h2', { id: 's-practise', tabindex: -1 }, area ? 'Concept cards and questions' : 'Questions'),
      area ? h('ul.list', X().cards.filter(k => k.area === id).map(k => { const s = cardStat(k); return h('li.row.between', h('div', h('a', { href: '#/card/' + k.id }, h('strong', curl(k.title))), h('p.muted.small', `${s.text}. Outcomes ${k.codes.join(', ')}`)), h('button.btn.quiet', { 'aria-label': `Practise ${k.title}`, onclick: () => startSession('card', k.title, X().questions.filter(q => q.card === k.id).map(q => q.id)) }, `${s.total} questions`)); })) : h('p', `${qs.length} questions practise a professional skill. Every written task does too.`),
      h('div.row', practise(area ? 'Ten questions from this chapter' : 'Ten questions on exam skills', area ? 'Chapter ' + id + ' practice' : 'Exam skills practice', qs, '.pri'), h('a.btn.quiet', { href: area ? '#/tasks' : '#/technique' }, area ? 'Written tasks' : 'Exam technique tables'), nx ? h('a.btn.quiet', { href: '#/chapter/' + nx.id }, 'Next chapter') : null))));
}
function cardPage(m, id) {
  const c = card(id); if (!c) return notFound(m); m.className = 'narrow'; const cs = X().cards, i = cs.indexOf(c), s = cardStat(c);
  if (!P().cards[id]) { P().cards[id] = Date.now(); save(); }
  const ids = X().questions.filter(q => q.card === id).map(q => q.id);
  m.append(h('div.stack', h('p', h('a', { href: '#/topics' }, 'Chapters'), h('span.muted', ' / '), h('a', { href: secOfCard(id).url }, `${c.area}: ${secOfCard(id).s.title}`)), h('h1', curl(c.title)),
    h('article.sheet.margin.concept', h('div', h('h2', 'The idea'), md(c.idea)), h('div', h('h2', 'Why the examiner cares'), h('p', inline(c.why))), h('div.eg', h('h2', 'Worked example'), h('p', inline(c.example))), h('div.trap', h('h2', 'Trap'), h('p', inline(c.trap)))),
    h('div.row', h('button.btn.pri', { 'data-t': 'cardq', onclick: () => startSession('card', c.title, ids) }, s.tried ? `Practise these ${qCount(id)} again` : `Try the ${qCount(id)} questions`), i < cs.length - 1 ? h('a.btn.quiet', { href: '#/card/' + cs[i + 1].id }, 'Next card') : null),
    h('p.muted.small', `${s.text}. Syllabus outcomes: ${c.codes.join(', ')}. ${X().meta.labels[c.label]}. ${c.labelNote || ''}`),
    (L => L.length ? h('div.stack-s', h('h2', { style: 'font-size:1.05rem' }, 'Read more'), extList(L)) : null)(reading(c.codes, id, 3, 2))));
}

/* ---------- practice ---------- */
const PF = { area: '', type: '', level: '', src: 'all', n: '10' };
function practice(m) {
  const pool = () => { const p = P().q, due = new Set(dueList()); return X().questions.filter(q => (!PF.area || areaOf(q) === PF.area) && (!PF.type || (PF.type === 'drill' ? ['decode', 'upgrade', 'exhibit', 'sceptic', 'flaw'].includes(q.type) : q.type === PF.type)) && (!PF.level || q.level === +PF.level) && (PF.src === 'all' || (PF.src === 'new' ? !p[q.id] : PF.src === 'missed' ? p[q.id] && !p[q.id].ok : due.has(q.id)))); };
  const count = h('p', { role: 'status', 'data-t': 'count' }), btn = h('button.btn.pri', { 'data-t': 'start', onclick: () => { const k = pool().map(q => q.id); startSession('practice', 'Practice', shuffled(k, String(Date.now())).slice(0, +PF.n)); } }, 'Start');
  const upd = () => { const n = pool().length; count.textContent = n ? `${plural(n, 'question')} match${n === 1 ? 'es' : ''}.` : 'No questions match. Widen one of the filters.'; btn.disabled = !n; };
  const sel = (k, label, opts) => { const s = h('select', { name: k, onchange: e => { PF[k] = e.target.value; upd(); } }, opts.map(([v, t]) => h('option', { value: v }, t))); s.value = PF[k]; return h('label', label, s); };
  m.className = 'narrow';
  m.append(h('div.stack', h('h1', 'Practice'), h('div.sheet.stack', h('div.formgrid',
    sel('area', 'Syllabus area', [['', 'All areas'], ...X().meta.areas.map(a => [a.id, `${a.id}  ${a.name}`])]),
    sel('type', 'Question type', [['', 'All types'], ['drill', 'All exam-skill drills'], ...Object.entries(TYPE)]),
    sel('level', 'Difficulty', [['', 'All levels'], ...Object.entries(LEVEL)]),
    sel('src', 'Which questions', [['all', 'All'], ['new', 'Not tried yet'], ['missed', 'Missed last time'], ['due', 'Due to come back']]),
    sel('n', 'How many', [['5', '5'], ['10', '10'], ['20', '20']])), count, btn),
    openSession() ? h('p', 'You have an unfinished set: ', h('a', { href: '#/session' }, P().session.title), '. Starting a new one replaces it.') : null,
    h('p.muted', 'These questions build knowledge and exam habits. All the marks in the real exam come from written answers, so mix in ', h('a', { href: '#/tasks' }, 'written tasks'), '.')));
  upd();
}
function session(m) {
  const p = P(), s = p.session; m.className = 'narrow';
  if (!s) { m.append(h('div.stack', h('h1', 'No questions in progress'), h('a.btn', { href: '#/practice' }, 'Choose some practice'))); return; }
  const shown = s.cur && s.cur.done && s.cur.q === s.ids[s.i] && s.cur.q in s.res; // answered, and the explanation is still open
  while (!shown && s.i < s.ids.length && s.ids[s.i] in s.res) s.i++;
  if (s.i >= s.ids.length) return sessionEnd(m, s);
  const q = question(s.ids[s.i]);
  m.append(h('div.stack', h('div.row.between', h('h1', { style: 'font-size:1.15rem' }, s.title), h('span.muted.num', `Question ${s.i + 1} of ${s.ids.length}`)), h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: `width:${100 * s.i / s.ids.length}%` })),
    h('div.sheet.margin.qsheet', questionView(q, {
      cur: s.cur && s.cur.q === q.id ? s.cur : null, nextText: s.i === s.ids.length - 1 ? 'See how it went' : 'Next question',
      draft: (v, n) => { P().session = s; s.cur = { q: q.id, n, done: false, v }; save(); },
      answer: (ok, v, n) => { P().session = s; s.res[q.id] = ok; s.cur = { q: q.id, n, done: true, v }; record(q, ok); save(); },
      next: () => { P().session = s; s.i++; delete s.cur; save(); render(); },
      another: () => similar(q, s.ids), add: id => { P().session = s; s.ids.splice(s.i + 1, 0, id); s.i++; delete s.cur; save(); render(); } }))));
}
/* Another question on the same topic: same card first, then the same chapter section. Not tried yet comes first, then missed. */
function similar(q, used) {
  const sec = secOfCard(q.card), rank = x => (x.card === q.card ? 0 : 10) + (!P().q[x.id] ? 0 : !P().q[x.id].ok ? 1 : 2);
  return X().questions.filter(x => !used.includes(x.id) && (x.card === q.card || sec.s.cards.includes(x.card))).sort((a, b) => rank(a) - rank(b))[0];
}
function sessionEnd(m, s) {
  const right = s.ids.filter(i => s.res[i]).length, wrong = s.ids.filter(i => !s.res[i]); if (s.kind === 'daily' && P().daily) P().daily.done = true; s.i = s.ids.length; save();
  const c = s.kind === 'card' ? question(s.ids[0]).card : null, cs = X().cards, nx = c && cs[cs.findIndex(x => x.id === c) + 1];
  m.append(h('div.stack', h('h1', 'Set complete'), h('div.sheet.margin.stack', h('p.total', { 'data-t': 'score' }, h('span.dbl', `${right} of ${s.ids.length}`), ' right'),
    wrong.length ? [h('p', `${wrong.length === 1 ? 'The one you missed comes' : 'The ones you missed come'} back in about two days. Reading these now will help:`), h('ul', { 'data-t': 'toread' }, [...new Set(wrong.map(i => question(i).card))].map(k => h('li', secLink(secOfCard(k)), h('span.muted', ' · card: '), h('a', { href: '#/card/' + k }, curl(card(k).title)))))] : h('p', 'Nothing to repeat from this set.'), h('p.muted', { 'data-t': 'honest' }, 'High scores here do not show exam readiness. The exam has no questions like these: every mark comes from a written answer. ', h('a', { href: '#/tasks' }, 'Try a written task'), '.')),
    h('div.row', nx ? h('a.btn.pri', { href: '#/card/' + nx.id }, 'Next card') : null, h('a.btn' + (nx ? '.quiet' : '.pri'), { href: '#/' }, 'Back to today'), h('a.btn.quiet', { href: '#/practice' }, 'More practice'))));
}
let uid = 0;
function questionView(q, io) {
  const root = h('div.q'), name = 'q' + (++uid), cur = io.cur, n = cur ? cur.n : (P().q[q.id] || {}).n || 0; let checked = false, fill, raw; /* fill puts a saved answer back; raw reads the answer in a form that can be saved */ const msg = h('p', { role: 'alert', style: 'color:var(--bad)' });
  const meta = h('p.muted.small', `${TYPE[q.type]} · ${LEVEL[q.level]}${q.skill ? ' · ' + skillName(q.skill) : ''}`);
  const stem = q.stem.split('\n').map(t => h('p.stem', inline(t))); let body, read, reveal;
  const order = a => n && q.type !== 'flaw' ? shuffled(a, q.id + n) : a;
  if (q.options) {
    const multi = q.type === 'multi', opts = order(q.options);
    body = h('fieldset' + (q.type === 'flaw' ? '.passage' : ''), h('legend.vh', multi ? 'Choose two' : 'Choose one'), h('div.opts', opts.map(o => { const el = h('label.opt', { 'data-oid': o.id }, h('input', { type: multi ? 'checkbox' : 'radio', name, value: o.id }), h('span', inline(o.text))); return el; })));
    read = () => { const v = [...body.querySelectorAll('input:checked')].map(i => i.value); if (!v.length) return 'Choose an answer first.'; if (multi && v.length !== 2) return `Choose exactly two. You have chosen ${v.length}.`; return v; };
    raw = () => [...body.querySelectorAll('input:checked')].map(i => i.value); fill = v => body.querySelectorAll('input').forEach(i => { i.checked = v.includes(i.value); });
    reveal = v => { body.classList.add('done'); opts.forEach(o => { const el = body.querySelector(`[data-oid="${o.id}"]`), mine = v.includes(o.id); el.querySelector('input').disabled = true; if (o.correct) el.classList.add('right'); else if (mine) el.classList.add('wrongpick'); el.append(h('span.verdict', q.type === 'flaw' ? (o.correct ? (mine ? 'This is the one. You found it.' : 'This is the one to spot') : mine ? 'Your choice, but this sentence is sound' : 'Not the one') : o.correct ? (mine ? 'Right, and you chose it' : 'Right answer') : mine ? 'Your choice' : 'Not the best answer'), h('span.why', inline(o.why))); }); const ok = opts.every(o => o.correct === v.includes(o.id)); return { ok, mine: ok ? null : opts.filter(o => v.includes(o.id) && !o.correct).map(o => o.why), note: multi && !ok ? `You found ${v.filter(x => opts.find(o => o.id === x).correct).length} of the two.` : '' }; };
  } else if (q.type === 'match') {
    const items = order(q.items);
    body = h('div', { style: 'margin-top:.8rem' }, items.map((it, k) => h('div.pair', { 'data-iid': it.id }, h('label', { for: name + k }, inline(it.text)), h('select', { id: name + k }, h('option', { value: '' }, 'Choose a match'), q.targets.map(t => h('option', { value: t }, t))))));
    read = () => { const v = [...body.querySelectorAll('select')].map(s => s.value); return v.some(x => !x) ? 'Choose a match for every line.' : v; };
    raw = () => [...body.querySelectorAll('select')].map((s, k) => items[k].id + '=' + q.targets.indexOf(s.value)); fill = v => v.forEach(x => { const [i, t] = x.split('='), k = items.findIndex(z => z.id === i); if (k >= 0) body.querySelectorAll('select')[k].value = q.targets[t] || ''; });
    reveal = v => { let r = 0; items.forEach((it, k) => { const el = body.children[k], good = v[k] === it.answer; if (good) r++; el.querySelector('select').disabled = true; el.append(h('p.why.small' + (good ? '.right' : '.wrongpick'), h('span.verdict', good ? 'Right. ' : `Best match: ${it.answer}. `), inline(it.why))); }); return { ok: r === items.length, note: `${r} of ${items.length} matched.` }; };
  } else if (q.type === 'order') {
    let cur2 = shuffled(q.steps, q.id + 'o' + n); if (cur2.every((x, k) => x === q.steps[k])) cur2 = cur2.slice(1).concat(cur2[0]); const live = h('p.vh', { 'aria-live': 'polite' }), ol = h('ol.steps'); body = h('div', ol, live); raw = () => cur2.map(s => s.id); fill = v => { const a = v.map(i => q.steps.find(s => s.id === i)).filter(Boolean); if (new Set(a).size === q.steps.length) { cur2 = a; draw(); } };
    const draw = (focusId, dir) => { ol.replaceChildren(...cur2.map((s, k) => h('li', { 'data-sid': s.id }, h('span.n', k + 1), h('span', inline(s.text)), h('span.mv', h('button', { type: 'button', 'aria-label': 'Move up: ' + s.text, disabled: k === 0, onclick: () => mv(k, -1) }, '↑'), h('button', { type: 'button', 'aria-label': 'Move down: ' + s.text, disabled: k === cur2.length - 1, onclick: () => mv(k, 1) }, '↓'))))); if (focusId) { const b = ol.querySelectorAll(`[data-sid="${focusId}"] button`), t = b[dir < 0 ? 0 : 1]; (t.disabled ? b[dir < 0 ? 1 : 0] : t).focus(); } };
    const mv = (k, d) => { const s = cur2[k]; cur2.splice(k, 1); cur2.splice(k + d, 0, s); draw(s.id, d); live.textContent = `Moved to position ${k + d + 1} of ${cur2.length}`; io.draft(raw(), n); }; draw();
    read = () => cur2; reveal = v => { const r = v.filter((s, k) => s === q.steps[k]).length; ol.replaceChildren(...q.steps.map((s, k) => { const was = v.indexOf(s); return h('li', h('span.n', k + 1), h('span', h('strong', inline(s.text))), h('span.small.' + (was === k ? 'right' : 'wrongpick'), h('span.verdict', was === k ? 'In place' : `You had ${was + 1}`)), h('span.why.small', inline(s.why))); })); return { ok: r === v.length, note: r === v.length ? '' : `${r} of ${v.length} in place. The best order is shown below.` }; };
  } else {
    const inp = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', id: name, 'aria-describedby': name + 'u' }); let val;
    body = h('div', h('div.numin', h('label', { for: name }, 'Your answer'), h('input', { type: 'hidden' }), inp, h('span.muted', { id: name + 'u' }, q.unit), h('button.btn.quiet', { type: 'button', 'aria-label': 'Change sign between plus and minus', onclick: () => { inp.value = /^[-−]/.test(inp.value) ? inp.value.slice(1) : '-' + inp.value; inp.focus(); } }, '+ / −')));
    raw = () => inp.value; fill = v => { inp.value = v; };
    read = () => { let t = inp.value.replace(/[\s$£%]/g, '').replace(/[−–]/g, '-'); if (/^\(.+\)$/.test(t)) t = '-' + t.slice(1, -1).replace(/^-/, ''); if (t.includes(',')) { if (!/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return 'Use a full stop for decimals, such as 37.5. Use commas only between thousands.'; t = t.replace(/,/g, ''); } val = Number(t); return !t || !Number.isFinite(val) ? 'Enter a number, such as 12.5.' : val; };
    reveal = v => { const ok = Math.abs(v - q.answer) <= q.tolerance + 1e-9, near = (q.commonErrors || []).filter(e => Math.abs(e.value - v) <= Math.max(q.tolerance, Math.abs(e.value) * .02)).sort((a, b) => Math.abs(a.value - v) - Math.abs(b.value - v))[0]; inp.disabled = true; body.querySelector('button').remove();
      const shown = Number(q.answer).toLocaleString('en-GB'); body.append(h('div.stack-s', { style: 'margin-top:1rem' }, h('p', h('strong', `Answer: ${q.unit === '%' ? shown + '%' : q.unit === '$' ? (q.answer < 0 ? '−$' + shown.slice(1) : '$' + shown) : q.unit === '$000' ? `$${shown},000` : shown + ' ' + q.unit}`)), h('details', h('summary', 'Other common slips'), h('ul', q.commonErrors.filter(e => ok || e !== near).map(e => h('li', h('strong.num', e.value.toLocaleString('en-GB') + ': '), inline(e.why))))))); return { ok, note: '', mine: !ok && near ? [near.why] : null }; };
  }
  const actions = h('div.row', { style: 'margin-top:1.2rem' }, h('button.btn.pri', { type: 'submit', 'data-t': 'check' }, 'Check answer'));
  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); if (checked) return; const v = read(); if (typeof v === 'string') { msg.textContent = v; return; } checked = true; msg.textContent = ''; const keep = raw(), r = reveal(v); io.answer(r.ok, keep, n); actions.remove(); feedback(r, true); } }, meta, h('div.stack-s', { style: 'margin-top:.4rem' }, stem), body, msg, actions); root.append(form); body.addEventListener('change', () => { if (!checked) io.draft(raw(), n); }); body.addEventListener('input', e => { if (!checked && e.target.type === 'text') { clearTimeout(root.t); root.t = setTimeout(() => { if (!checked && root.isConnected) io.draft(raw(), n); }, 300); } });
  /* Verdict and key reasoning first, then the idea, the exam and where to read. */
  function feedback(r, fresh) {
    const E = X().explanations[q.id], sec = secOfCard(q.card), skill = q.skill ? secOfSkill(q.skill) : secOfType(q.type), more = reading(q.codes, q.id), codes = q.codes.filter(c => sec.c.id === c[0] || !/^[IJ]/.test(c));
    const head = h('h2', { tabindex: -1 }, r.ok ? 'Right' : 'Not this time'), part = (cls, title, ...kids) => h('section' + cls, h('h3', title), kids);
    const fb = h('div.fb.' + (r.ok ? 'ok' : 'no'), { 'data-t': 'fb' }, h('div.stack-s', head, r.note ? h('p', r.note) : null, r.mine && r.mine.length ? h('p', h('strong', q.type === 'number' ? 'What probably happened: ' : 'About your choice: '), inline(r.mine.join(' '))) : null),
      part('.steps-r', q.type === 'number' ? 'The working' : 'How to get there', h('ol', E.reasoning.map(x => h('li', inline(x))))),
      h('p.remember', h('strong', 'Remember: '), inline(E.remember)),
      part('', 'The idea behind it', h('p', inline(E.idea)), E.note ? h('p.muted.small', E.note) : null),
      part('.inexam', 'In a written answer', h('p', inline(E.exam)), h('p.muted.small', 'Sample sentences may add details for illustration. In the exam, use only facts from the exhibits and pre-seen.')));
    if (!r.ok) {
      const entry = P().log.filter(x => x.q === q.id).pop(), other = io.another();
      fb.append(h('section.nextup', { 'data-t': 'nextup' }, h('h3', 'Before you move on'), h('p', 'Read ', secLink(sec), '. It takes about a minute, and your place here is kept.'), other ? h('button.btn', { type: 'button', 'data-t': 'another', onclick: () => io.add(other.id) }, 'Try another question on this topic') : null));
      if (entry) fb.append(h('fieldset', h('legend', { style: 'margin-bottom:.5rem' }, 'What went wrong? This goes in your error log.'), h('div.chips', Object.entries(REASONS).map(([k, t]) => h('label.chip', h('input', { type: 'radio', name: name + 'r', value: k, checked: entry.why === k, onchange: () => { entry.why = k; save(); } }), t)))));
    }
    fb.append(h('section.readmore', { 'data-t': 'read' }, h('h3', 'Read more'), h('ul', h('li', secLink(sec)), h('li', h('a', { href: '#/card/' + q.card }, 'Concept card: ' + curl(card(q.card).title))), skill ? h('li', secLink(skill)) : null, more.map(l => h('li', ext(l), ' (opens a new tab)'))),
      h('p.muted.small', `Syllabus outcome ${codes.join(', ')}. Use ${codes.length > 1 ? 'these codes' : 'this code'} to find the topic in any textbook for this syllabus.`)));
    root.append(fb, h('div.nextbar', h('button.btn.pri', { type: 'button', 'data-t': 'nextq', onclick: io.next }, io.nextText)));
    if (fresh) { head.focus({ preventScroll: true }); fb.scrollIntoView({ block: 'start' }); }
  }
  if (cur) { fill(cur.v); if (cur.done) { const v = read(); if (typeof v !== 'string') { checked = true; const r = reveal(v); actions.remove(); feedback(r, false); } } }
  return root;
}

/* ---------- error log ---------- */
let logFilter = '';
const TIPS = { knowledge: 'Read the card again before you retry the question.', misread: 'Underline the verb, the object and the limit before you look at the options.', application: 'Ask “so what for this organisation?” after every point.', calculation: 'Write down which figure is on top and which is underneath before you divide.', time: 'Set a limit for each question, and move on when it is reached.' };
function logPage(m) {
  m.className = 'narrow'; const all = P().log.map(x => ({ ...x, ref: x })).reverse(), wrap = h('div.stack');
  const counts = k => all.filter(x => x.why === k).length, top = Object.keys(REASONS).sort((a, b) => counts(b) - counts(a))[0];
  const draw = () => { const L = all.filter(x => !logFilter || x.why === logFilter); wrap.replaceChildren(L.length ? h('ul.list', L.slice(0, 60).map(x => { const q = question(x.q), sel = h('select', { 'aria-label': 'Reason', onchange: e => { x.ref.why = x.why = e.target.value; save(); } }, h('option', { value: '' }, 'Add a reason'), Object.entries(REASONS).map(([k, t]) => h('option', { value: k }, t))); sel.value = x.why; const r = P().q[x.q] || {};
      return h('li.stack-s', h('p', inline(q.stem.split('\n')[0].slice(0, 170) + (q.stem.length > 170 ? '…' : ''))), h('p.small', 'Read: ', secLink(secOfCard(q.card)), h('span.muted', ' or '), h('a', { href: '#/card/' + q.card }, 'the concept card')), h('p.muted.small', `${fmtDate(x.t)} · ${card(q.card).title} · ${r.ok ? 'right last time' : 'still to fix'}${r.due ? ` · returns ${fmtDate(r.due)}` : ''}`), h('div.row', h('div', { style: 'flex:1 1 13rem;max-width:18rem' }, sel), h('button.btn.quiet', { onclick: () => startSession('review', 'One question again', [q.id]) }, 'Try again'))); })) : h('p.sheet', all.length ? 'Nothing with this reason.' : 'Empty so far. When you miss a question, it is saved here with the reason you choose.')); };
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Show by reason' }, [['', `All (${all.length})`], ...Object.entries(REASONS).map(([k, t]) => [k, `${t} (${counts(k)})`])].map(([k, t]) => h('button.chip', { 'aria-pressed': String(logFilter === k), onclick: e => { logFilter = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); draw(); } }, t)));
  m.append(h('div.stack', h('h1', 'Error log'), all.length && counts(top) > 1 ? h('div.sheet.margin', h('p', h('strong', `Your most common reason: ${REASONS[top].toLowerCase()}. `), TIPS[top])) : h('p.muted', 'Patterns matter more than single slips.'), all.length ? chips : null, wrap)); draw();
}

/* ---------- written work: shared parts ---------- */
const newWork = () => ({ text: '', secs: 0, hints: 0, open: false, checks: {}, band: null, saved: false, history: [] });
const budget = t => Math.round((t.marks + t.skills.reduce((a, s) => a + s.marks, 0)) * X().meta.minutesPerMark * 60);
const skMarks = t => t.skills.reduce((a, s) => a + s.marks, 0);
/* The clock runs only while the page is open. Time is saved every few seconds. */
function timer(store, limit, onTick) {
  let run = false, t0 = 0, from = 0; const el = h('span.clock', { 'data-t': 'clock', role: 'timer' }), lab = h('span.muted.small');
  const now = () => run ? from + (Date.now() - t0) / 1000 : store.secs;
  const draw = () => { const left = limit - now(); el.textContent = clock(left); el.classList.toggle('over', left < 0); lab.textContent = left < 0 ? 'over time' : 'left'; };
  const T = { el, lab, get running() { return run; }, start() { if (run) return; run = true; from = store.secs; t0 = Date.now(); let k = 0; ticker = setInterval(() => { draw(); if (++k % 5 === 0) T.sync(); }, 1000); onTick && onTick(true); }, stop() { if (!run) return; T.sync(); run = false; clearInterval(ticker); ticker = null; draw(); onTick && onTick(false); }, sync() { store.secs = Math.round(now()); save(); }, draw }; draw(); return T;
}
/* The exhibit tabs stick below the header and clock, whose height depends on the screen. */
const barSpace = () => (document.querySelector('.top') || {}).offsetHeight + ((document.querySelector('.timerbar') || {}).offsetHeight || 0);
const fit = () => document.documentElement.style.setProperty('--stick', barSpace() + 'px'); addEventListener('resize', fit);
function workArea(tabs, answer, label) { // tabs: [title, node]
  const id = 'w' + (++uid), wrap = h('div.work', { 'data-view': 'answer' }), bar = h('div.tabs', { role: 'tablist', 'aria-label': label }), panel = h('div.panel', { role: 'tabpanel', id: id + 'p', tabindex: 0 }); let act = 0;
  const btns = [h('button.mob', { type: 'button', role: 'tab', id: id + 'a' }, 'Answer'), ...tabs.map((t, i) => h('button', { type: 'button', role: 'tab', id: id + i, 'aria-controls': id + 'p', 'data-t': 'ex' + i }, t[0]))];
  const top = {}; let view = 0;
  const show = (i, focus) => { const small = innerWidth < 1024, at = small && wrap.isConnected ? wrap.getBoundingClientRect().top + scrollY - barSpace() : 0; if (small && wrap.isConnected) top[view] = scrollY; view = i; if (i > 0) { act = i - 1; panel.replaceChildren(tabs[act][1]); panel.scrollTop = 0; panel.setAttribute('aria-labelledby', id + act); } wrap.dataset.view = i > 0 ? 'ex' : 'answer'; btns.forEach((b, k) => { const on = k === i || (k === act + 1 && i === 0 && innerWidth >= 1024); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); if (small && wrap.isConnected && scrollY >= at - 2) scrollTo(0, Math.max(at, top[i] || 0)); if (focus) btns[i].focus({ preventScroll: true }); };
  btns.forEach((b, i) => { b.addEventListener('click', () => show(i)); b.addEventListener('keydown', e => { const vis = btns.filter(x => x.offsetParent), k = vis.indexOf(b), to = e.key === 'ArrowRight' ? vis[(k + 1) % vis.length] : e.key === 'ArrowLeft' ? vis[(k - 1 + vis.length) % vis.length] : e.key === 'Home' ? vis[0] : e.key === 'End' ? vis[vis.length - 1] : null; if (to) { e.preventDefault(); show(btns.indexOf(to), true); } }); });
  bar.append(...btns); wrap.append(h('div.ex', bar, panel), h('div.answer', answer)); show(1); wrap.dataset.view = 'answer'; if (innerWidth < 1024) show(0); return wrap;
}
const exhibit = e => h('div.stack-s', h('h2', curl(e.title)), h('p.muted.small', curl(e.source)), md(e.body, e.title));
const reqBlock = t => h('div.req.stack-s', h('p', h('strong', 'Your role: '), t.role), h('p', h('strong', 'For: '), `${t.recipient}. `, h('strong', 'Format: '), t.format), md(t.requirement), h('p', h('strong', `(${t.marks} marks)`)), h('p', inline(t.skillSentence), ' ', h('strong', `(${skMarks(t)} marks)`)));
function writing(w, id, label, onInput) {
  const wc = h('span.muted.small.num', { 'data-t': 'wc' }), ta = h('textarea', { id, spellcheck: 'true', placeholder: 'Plan your headings, then write.' }); ta.value = w.text; let deb; const cnt = () => wc.textContent = plural(words(ta.value), 'word'); cnt();
  let last = w.text; const dirty = () => ta.value !== last; // last: the text that this box and the record last agreed on
  const take = () => { if (dirty()) { w.text = last = ta.value; edited(w); return true; } return false; };
  const flush = () => { clearTimeout(deb); take(); save(); show(); };
  const alt = h('div'); let shownOther = ''; // the version typed in another tab, if both were edited
  const show = () => { if (w.text !== ta.value) { const a = ta.selectionStart, z = ta.selectionEnd; ta.value = w.text; if (document.activeElement === ta) ta.setSelectionRange(a, z); cnt(); onInput && !document.hidden && onInput(true); } last = ta.value;
    if ((w.other || '') === shownOther) return; shownOther = w.other || ''; // rebuild only on change, or a click could lose its button
    alt.replaceChildren(...(w.other ? [h('div.sheet.stack-s', { 'data-t': 'other', role: 'status' }, h('p', h('strong', 'This answer was also edited in another tab. '), 'Nothing has been lost. This is the other version:'), h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:14rem;overflow:auto', tabindex: 0, role: 'region', 'aria-label': 'The other version' }, w.other), h('div.row', h('button.btn', { type: 'button', 'data-t': 'addother', onclick: () => { ta.value += '\n\n' + w.other; delete w.other; flush(); cnt(); } }, 'Add it to my answer'), h('button.btn.quiet', { type: 'button', onclick: () => { delete w.other; edited(w); save(); show(); ta.focus(); } }, 'Delete the other version')))] : [])); };
  show();
  ta.addEventListener('input', () => { cnt(); clearTimeout(deb); deb = setTimeout(flush, 350); onInput && onInput(); }); ta.addEventListener('blur', flush);
  return { node: h('div.stack-s', h('div.row.between', h('label', { for: id }, h('strong', label)), wc), ta, alt), ta, flush, take, show, dirty };
}
function marking(t, w, onChange) {
  const M = X().meta, tot = h('p.total', { 'data-t': 'total', role: 'status' }), name = 'm' + (++uid); const tech = () => t.checklist.reduce((a, k) => a + (w.checks[k.id] || 0), 0);
  const upd = first => { tot.replaceChildren(h('span.dbl', `${mark(tech() + (w.band || 0))} of ${t.marks + skMarks(t)}`)); if (first === true) return; save(); onChange && onChange(); };
  const skill = t.skills[0], scale = skill.marks / 4;
  const node = h('div.stack', h('p', 'Give marks only for what you wrote. A different point that is relevant, applied and developed can take the place of a line below. A repeated point earns nothing.'),
    h('ul.checks', t.checklist.map((k, i) => h('li', h('div', h('p', inline(k.text)), h('p.muted.small', 'Also accept: ', inline(k.accept))), h('fieldset.marks', { 'data-k': k.id }, h('legend.vh', `Marks for line ${i + 1}`), [...Array(k.marks + 1).keys()].map(v => h('label.chip', h('input', { type: 'radio', name: name + i, value: v, checked: w.checks[k.id] === v, onchange: () => { w.checks[k.id] = v; upd(); } }), h('span.vh', 'Marks: '), v)))))),
    h('p.muted.small', 'For a 2-mark line: 1 for a relevant point applied to the case, 2 if you also explained why it matters or what follows.'),
    h('fieldset.bands', { 'data-t': 'bands' }, h('legend', h('strong', `${skillName(skill.skill)}: ${skill.marks} professional skills marks`)), M.bands.map(b => h('label.opt', h('input', { type: 'radio', name: name + 'b', value: b.score, checked: w.band === b.score * scale, onchange: () => { w.band = b.score * scale; upd(); } }), h('span', h('strong', `${mark(b.score * scale)}  ${b.label}. `), b.text)))),
    h('p.muted.small', 'The descriptions are our suggestion. ACCA’s reports quote scores of 1.33, 2.66 and 4, but we found no published wording for each.'), tot); upd(true); return { node, tech };
}
function advice(t, w, secs) {
  const zero = t.checklist.filter(k => !w.checks[k.id]), half = t.checklist.filter(k => k.marks === 2 && w.checks[k.id] === 1), out = [];
  if (zero.length > t.checklist.length / 2) out.push('Breadth first: more than half of the lines have no marks. Before you write, list your headings and give each one a share of the marks.');
  if (half.length >= 2) out.push(`Develop your points: ${half.length} lines earned one mark of two. Add “this matters because…” and name the consequence for the organisation.`);
  if (w.band != null && w.band < 2.6) out.push(({ communication: 'Communication: write for the named reader. Use their concerns, and cut anything they do not need.', commercial: 'Commercial acumen: make each action possible for this organisation. Add who, when and roughly what it costs.', analysis: 'Analysis: connect two facts in each point, and say what the link shows.', scepticism: 'Scepticism: use claim, doubt, evidence, consequence, and stay courteous.', evaluation: 'Evaluation: weigh the points against each other, and finish with a clear judgement.' })[t.skills[0].skill]);
  if (secs > budget(t) * 1.1) out.push('Time: you went over. Next time, stop when the clock ends and see what you had by then.');
  if (!out.length) out.push('A solid answer by your own marking. Leave it for a week, then try a task that tests a different skill.');
  return h('ul', out.map(x => h('li', x)));
}

/* ---------- written tasks ---------- */
function tasksPage(m) {
  m.append(h('div.stack', h('h1', 'Written tasks'), h('p.muted', { style: 'max-width:66ch' }, 'Twelve case tasks with exhibits, a timer, hints and a marking checklist. This is the closest practice to the real exam, where every mark comes from writing.')));
  X().cases.forEach(c => m.append(h('section.area.stack-s', { style: 'margin-top:2rem' }, h('h2', c.name), h('p.muted', c.summary), h('ul.list', X().tasks.filter(t => t.case === c.id).map(t => { const w = P().tasks[t.id], last = w && w.history[w.history.length - 1]; return h('li.row.between', h('div', h('a', { href: '#/task/' + t.id }, h('strong', curl(t.title))), h('p.muted.small', `${t.format} · ${t.marks} + ${skMarks(t)} marks · ${skillName(t.skills[0].skill)} · about ${Math.round(budget(t) / 60)} minutes`)), h('span.small.num', last ? `Last marked: ${mark(last.tech + last.skill)} of ${t.marks + skMarks(t)}` : w && w.text ? 'Draft saved' : h('span.muted', 'Not started'))); })))));
}
function taskPage(m, id) {
  const t = X().tasks.find(x => x.id === id); if (!t) return notFound(m); m.className = 'wide';
  if (!P().tasks[id]) { P().tasks[id] = newWork(); save(); } const w = P().tasks[id], c = X().cases.find(x => x.id === t.case), lim = budget(t);
  const toggle = h('button.btn.quiet', { 'data-t': 'timer', onclick: () => tm.running ? tm.stop() : tm.start() }), tm = timer(w, lim, r => { toggle.textContent = r ? 'Pause' : w.secs ? 'Resume' : 'Start timer'; }); toggle.textContent = w.secs ? 'Resume' : 'Start timer';
  const wr = writing(w, 'ans', 'Your answer', synced => { if (!synced && !tm.running && !w.open) tm.start(); gate(); });
  const hintBox = h('div.stack-s'), lower = h('section.stack', { style: 'margin-top:2rem;max-width:60rem' });
  const hints = () => hintBox.replaceChildren(w.hints ? h('ol.hints', t.hints.slice(0, w.hints).map((x, i) => h('li', h('strong', `Hint ${i + 1}. `), inline(x)))) : '', w.hints < t.hints.length ? h('button.btn.quiet', { type: 'button', 'data-t': 'hint', onclick: () => { w.hints++; save(); hints(); } }, w.hints ? `Next hint (${t.hints.length - w.hints} left)` : 'Show a hint') : h('p.muted.small', 'No more hints.')); hints();
  const reveal = () => { tm.stop(); wr.flush(); w.open = true; save(); gate(); lower.querySelector('h2').focus(); lower.scrollIntoView(); };
  let shown = null;
  function gate() {
    const enough = words(wr.ta.value) >= 20, state = w.open ? 'open' : enough ? 'enough' : 'locked'; if (state === shown) return; shown = state;
    if (!w.open) { lower.replaceChildren(h('div.sheet.stack-s', h('h2', 'Model answer'), enough ? [h('p', 'Finished? Compare your answer with the model and mark it yourself.'), h('button.btn.pri', { 'data-t': 'compare', onclick: reveal }, 'Stop and mark my answer')] : [h('p', 'Locked until you have written something. Even a rough plan helps you to learn more from the model.'), (() => { const b = h('div'); b.append(h('button.linkbtn', { 'data-t': 'revealanyway', onclick: () => ask(b, 'Show the model answer without writing your own?', 'Show it', reveal, 'Keep it locked') }, 'Show it anyway')); return b; })()])); return; }
    const result = h('div.stack-s'), offer = () => result.replaceChildren(h('button.btn.pri', { 'data-t': 'savemark', onclick: () => fin() }, 'Save my marks')), mk = marking(t, w, () => { w.saved = false; offer(); });
    const fin = () => { const left = t.checklist.filter(k => w.checks[k.id] == null).length; if (left || w.band == null) { result.replaceChildren(h('p', { role: 'alert' }, `Still to mark: ${[left ? plural(left, 'checklist line') : '', w.band == null ? 'the professional skill' : ''].filter(Boolean).join(' and ')}.`), h('button.btn.pri', { 'data-t': 'savemark', onclick: fin }, 'Save my marks')); return; } w.saved = true; w.history.push({ t: Date.now(), tech: mk.tech(), skill: w.band, secs: w.secs }); save(); done(); };
    const done = () => { const b = h('div'); b.append(h('div.row', h('button.btn', { 'data-t': 'again', onclick: () => ask(b, 'Clear this answer and start again? Your past scores are kept.', 'Clear and start again', () => { const nw = { ...newWork(), history: w.history, vc: w.vc }; edited(nw); P().tasks[id] = nw; onLeave = null; clearInterval(ticker); save(); render(); }) }, 'Write it again'), h('a.btn.quiet', { href: '#/tasks' }, 'Another task'))); result.replaceChildren(h('div.sheet.margin.stack-s', { 'data-t': 'result' }, h('h3', `Saved: ${mark(mk.tech())} technical and ${mark(w.band)} for ${skillName(t.skills[0].skill).toLowerCase()}`), h('p.muted', `Time used: ${clock(w.secs)} of ${clock(lim)}. This is your own marking, not an ACCA mark.`), h('h4', 'What to do next'), advice(t, w, w.secs), h('p', 'To work on the skill, read ', secLink(secOfSkill(t.skills[0].skill)), '.'), w.history.length > 1 ? h('p.small.num', 'Earlier scores: ' + w.history.slice(0, -1).map(x => mark(x.tech + x.skill)).join(', ')) : null, b)); };
    lower.replaceChildren(h('h2', { tabindex: -1 }, 'Model answer and marking'), h('details.sheet', { open: true }, h('summary', 'Model answer'), h('p.muted.small', 'This is about the length to aim for. It is one good answer, not the only one.'), md(t.model), secList(secsOfCodes(t.codes, t.skills.map(s => s.skill)), 'Chapters behind this answer')), h('div.sheet', h('h3', 'Mark your answer'), mk.node, h('div', { style: 'height:1rem' }), result)); if (w.saved) done(); else offer();
  }
  m.append(h('p', h('a', { href: '#/tasks' }, 'Written tasks'), h('span.muted', ' / ' + c.name)), h('h1', curl(t.title)),
    h('div.timerbar', tm.el, tm.lab, toggle), h('p.muted.small', { style: 'margin-top:.6rem' }, `${t.marks + skMarks(t)} marks × ${X().meta.minutesPerMark} minutes. Use about ${Math.round((lim / 60) * (1 - X().meta.writingMinutesPerMark / X().meta.minutesPerMark))} of them to read and plan.`),
    workArea([...t.exhibits.map((e, i) => [`Exhibit ${i + 1}`, exhibit(e)]), ['Pre-seen', h('div.stack-s', h('h2', c.name), md(c.preseen, 'summary'))]], h('div.stack', reqBlock(t), wr.node, hintBox), 'Exhibits'), lower);
  gate(); onLeave = () => { tm.stop(); wr.flush(); };
  let was; onSync = { before: () => { was = { open: w.open, saved: w.saved, typed: wr.take() }; }, after: () => { const now = P().tasks[id]; if (now !== w) { if (now || !was.typed) { onLeave = null; return render(); } P().tasks[id] = w; save(); } wr.show(); tm.draw(); hints(); if (w.open !== was.open || w.saved !== was.saved) { shown = null; gate(); } } }; hide = () => { tm.running && tm.sync(); wr.flush(); };
}
let hide = null; const onHide = () => { if (onLeave && hide) hide(); }; addEventListener('pagehide', onHide); document.addEventListener('visibilitychange', () => document.hidden && onHide());

/* ---------- mock ---------- */
function mockPage(m, view) {
  const K = X().mocks[0]; if (!K) return notFound(m); const p = P(); if (!p.mocks[K.id]) { p.mocks[K.id] = { status: 'new', secs: 0, task: 1, parts: Object.fromEntries(K.parts.map(x => [x.id, newWork()])), history: [] }; save(); }
  const R = p.mocks[K.id]; const set = s => { R.status = s; save(); };
  if (view === 'preseen') { m.className = 'narrow'; m.append(h('div.stack', h('p', h('a', { href: '#/mock' }, 'Mock exam')), h('h1', `Pre-seen: ${K.company}`), h('p.muted', `About ${(Math.round(words(K.preseen.replace(/[|*#-]/g, ' ')) / 100) * 100).toLocaleString('en-GB')} words. Real ones vary in length, so read `, h('a', { href: X().meta.links.find(l => l.id === 'preseen').url, rel: 'noopener noreferrer', target: '_blank' }, 'ACCA’s specimen pre-seen'), ' (opens a new tab) as well.'), h('article.sheet.margin.preseen', md(K.preseen, 'pre-seen', 'h2')))); return; }
  if (view === 'run' && R.status === 'running') return mockRun(m, K, R, set);
  if (view === 'mark' && R.status === 'marking') return mockMark(m, K, R, set);
  if (view === 'results' && R.status === 'done') return mockResults(m, K, R, set);
  m.className = 'narrow'; const tech = K.parts.reduce((a, x) => a + x.marks, 0), sk = K.parts.reduce((a, x) => a + skMarks(x), 0);
  const act = { new: () => h('button.btn.pri', { 'data-t': 'mockstart', onclick: () => { set('running'); go('#/mock/run'); } }, 'Start the mock'), running: () => h('a.btn.pri', { href: '#/mock/run' }, `Continue: ${clock(K.minutes * 60 - R.secs)} left`), marking: () => h('a.btn.pri', { href: '#/mock/mark' }, 'Continue marking'), done: () => h('a.btn.pri', { href: '#/mock/results' }, 'See your results') }[R.status]();
  m.append(h('div.stack', h('h1', K.title), h('p', `${K.company}: ${K.summary.charAt(0).toLowerCase() + K.summary.slice(1)}.`),
    h('div.sheet.stack', h('h2', '1. Read the pre-seen'), h('p', 'Read this first, ideally a few days before. It stays available during the exam.'), h('a.btn', { href: '#/mock/preseen', 'data-t': 'preseen' }, 'Open the pre-seen')),
    h('div.sheet.stack', h('h2', '2. Sit the exam'), h('ul', h('li', `3 hours 15 minutes, three compulsory tasks, ${tech} technical and ${sk} professional skills marks.`), h('li', 'You can move between tasks and change any answer until you submit.'), h('li', 'The clock can be paused, and it pauses if you leave the page. Answers save as you type.'), h('li', 'Plan about 30 minutes for reading. Closed book: put your notes away.')), act),
    h('div.sheet.stack-s', h('h2', '3. Mark it yourself'), h('p', 'You then see a model answer and checklist for each part, and a breakdown by syllabus area and skill.'), R.history.length ? h('p.num', 'Earlier totals: ' + R.history.map(x => `${mark(x.total)} (${fmtDate(x.t)})`).join(', ')) : null)));
}
function mockRun(m, K, R, set) {
  m.className = 'wide'; const lim = K.minutes * 60; let writers = []; const holder = h('div');
  const pause = h('button.btn.quiet', { 'data-t': 'pause', onclick: () => tm.running ? tm.stop() : tm.start() }); const over = h('span.small', { role: 'status' });
  const tm = timer(R, lim, r => { pause.textContent = r ? 'Pause' : 'Resume'; draw(); });
  const tabs = h('div.chips', { role: 'group', 'aria-label': 'Tasks' }); const flush = () => writers.forEach(x => x.flush()); const end = h('div');
  function draw() {
    flush(); const cur = R.task; tabs.replaceChildren(...[1, 2, 3].map(n => h('button.chip', { 'aria-pressed': String(cur === n), 'data-t': 'task' + n, onclick: () => { R.task = n; draw(); scrollTo(0, 0); } }, `Task ${n}`)));
    if (!tm.running) { writers = []; tabs.hidden = true; holder.replaceChildren(h('div.sheet.stack', { style: 'max-width:40rem;margin-top:1.5rem' }, h('h2', R.secs ? 'Paused' : 'Ready when you are'), h('p', R.secs ? 'Your answers are saved. The questions are hidden while the clock is stopped.' : 'The clock starts when you press the button. Task 1 opens first.'), h('button.btn.pri', { 'data-t': 'resume', onclick: () => tm.start() }, R.secs ? 'Resume the exam' : 'Start the clock'))); return; } tabs.hidden = false;
    const parts = K.parts.filter(x => x.taskNo === cur), ex = K.parts.flatMap(x => x.exhibits); writers = parts.map(x => Object.assign(writing(R.parts[x.id], 'a' + x.id, `Your answer to ${x.part.slice(1) ? `part (${x.part.slice(1)})` : 'this task'}`), { pid: x.id, rec: R.parts[x.id] }));
    const multi = parts.length > 1; if (!multi) writers[0].node.querySelector('strong').textContent = 'Your answer';
    // Exhibits for this task open first. Exhibits for other tasks stay available, as in the real exam.
    const mine = parts.flatMap(x => x.exhibits); const list = [...mine, ...ex.filter(e => !mine.includes(e))];
    fit(); holder.replaceChildren(workArea([...list.map(e => [`Exhibit ${ex.indexOf(e) + 1}`, exhibit(e)]), ['Pre-seen', h('div.stack-s', h('h2', `Pre-seen: ${K.company}`), md(K.preseen, 'pre-seen'))]], h('div.stack-l', h('p', K.intros[cur]), parts.map((x, i) => h('section.stack', { 'data-part': x.id }, multi ? h('h2', `Part (${x.part.slice(1)})`) : null, reqBlock(x), writers[i].node))), 'Exhibits'));
  }
  end.append(h('button.btn', { 'data-t': 'submit', onclick: () => { flush(); const empty = K.parts.filter(x => words(R.parts[x.id].text) < 5).length; ask(end, `Submit all three tasks?${empty ? ` ${plural(empty, 'part')} ${empty === 1 ? 'is' : 'are'} empty.` : ''} You cannot change your answers after this.`, 'Submit', () => { tm.stop(); flush(); set('marking'); go('#/mock/mark'); }, 'Keep working'); } }, 'Submit the exam'));
  m.append(h('h1', { style: 'font-size:1.2rem' }, `${K.title}: ${K.company}`), h('div.timerbar', tm.el, tm.lab, pause, tabs, over), holder, h('div', { style: 'margin-top:2rem;max-width:40rem' }, end)); pause.textContent = R.secs ? 'Resume' : 'Start'; draw();
  onLeave = () => { flush(); if (tm.running) { tm.sync(); clearInterval(ticker); ticker = null; } save(); }; hide = () => { flush(); tm.running && tm.sync(); };
  onSync = { before: () => writers.forEach(x => x.take()), after: () => { if (P().mocks[K.id] !== R || R.status !== 'running' || writers.some((x, i) => x.rec !== R.parts[x.pid])) { onLeave = null; return render(); } writers.forEach(x => x.show()); tm.draw(); } };
}
function mockMark(m, K, R, set) {
  m.className = 'narrow'; const msg = h('p', { role: 'alert' });
  m.append(h('div.stack-l', h('div.stack-s', h('h1', 'Mark your mock'), h('p', 'Take one part at a time. Be as strict as a marker with 200 scripts to read. Marks save as you go.')),
    K.parts.map(x => { const w = R.parts[x.id]; return h('section.sheet.stack', { 'data-part': x.id }, h('h2', `Task ${x.taskNo}${K.parts.filter(y => y.taskNo === x.taskNo).length > 1 ? `, part (${x.part.slice(1)})` : ''}`), md(x.requirement), h('details', h('summary', `Your answer (${plural(words(w.text), 'word')})`), h('div', { style: 'white-space:pre-wrap;overflow-wrap:anywhere;padding:.6rem 0' }, w.text || 'You left this part blank.')), h('details', h('summary', 'Model answer'), md(x.model), secList(secsOfCodes(x.codes, x.skills.map(s => s.skill)), 'Chapters behind this answer')), marking(x, w).node); }),
    h('div.stack-s', msg, h('button.btn.pri', { 'data-t': 'finish', onclick: () => { const left = K.parts.filter(x => R.parts[x.id].band == null || x.checklist.some(k => R.parts[x.id].checks[k.id] == null)); if (left.length) { msg.textContent = 'Still to finish: ' + left.map(x => `${x.part.replace(/(\d)(\w)/, 'task $1 part ($2)')}`).join(', ') + '.'; return; } R.history.push({ t: Date.now(), total: mockTotal(K, R), secs: R.secs }); set('done'); go('#/mock/results'); } }, 'See the breakdown'))));
}
const techOf = (x, w) => x.checklist.reduce((a, k) => a + (w.checks[k.id] || 0), 0), mockTotal = (K, R) => K.parts.reduce((a, x) => a + techOf(x, R.parts[x.id]) + (R.parts[x.id].band || 0), 0);
function mockResults(m, K, R, set) {
  m.className = 'narrow'; const rows = K.parts.map(x => { const w = R.parts[x.id]; return { x, w, tech: techOf(x, w) }; }), byArea = {}; rows.forEach(r => { const a = byArea[r.x.area] = byArea[r.x.area] || { got: 0, of: 0 }; a.got += r.tech; a.of += r.x.marks; }); const sumT = rows.reduce((a, r) => a + r.tech, 0), sumS = rows.reduce((a, r) => a + (r.w.band || 0), 0);
  const table = (cap, head, data, foot) => h('div.sheet.stack-s', h('h2', cap), h('table.schedule', h('thead', h('tr', h('th', { scope: 'col' }, head), h('th.barcell', { scope: 'col' }, h('span.vh', 'Bar')), h('th.r', { scope: 'col' }, 'Marks'))), h('tbody', data.map(([n, g, o]) => h('tr', h('th', { scope: 'row' }, n), h('td.barcell', h('div.bar', { 'aria-hidden': 'true' }, h('i', { style: `width:${100 * g / o}%` }))), h('td.r', `${mark(g)} of ${mark(o)}`)))), foot ? h('tfoot', h('tr', h('th', { scope: 'row' }, 'Total'), h('td.barcell'), h('td.r', h('span.dbl', foot)))) : null));
  const low = rows.slice().sort((a, b) => a.tech / a.x.marks - b.tech / b.x.marks)[0], again = h('div');
  again.append(h('div.row', h('a.btn.pri', { href: '#/tasks' }, 'Practise a written task'), h('button.btn.quiet', { 'data-t': 'remock', onclick: () => ask(again, 'Clear your answers and sit the mock again? Your totals are kept.', 'Clear and restart', () => { R.parts = Object.fromEntries(K.parts.map(x => { const nw = { ...newWork(), vc: R.parts[x.id].vc }; edited(nw); return [x.id, nw]; })); R.secs = 0; R.task = 1; set('new'); go('#/mock'); }) }, 'Sit it again')));
  m.append(h('div.stack', h('h1', 'Mock results'), h('div.sheet.margin.stack-s', { 'data-t': 'mockresult' }, h('p.total', h('span.dbl', `${mark(sumT + sumS)} of 100`)), h('p', `${sumT} technical and ${mark(sumS)} professional skills, in ${clock(R.secs)} of ${clock(K.minutes * 60)}.`), h('p.muted', 'This comes from your own marking of a practice exam. Use it to choose what to work on. It does not predict your result.')),
    table('By syllabus area', 'Technical marks by area', Object.entries(byArea).sort().map(([a, v]) => [h('a', { href: '#/chapter/' + a }, `${a}  ${areaName(a)}`), v.got, v.of]), `${sumT} of 80`), h('p.muted.small', 'Each part is counted under its main area, although answers draw on several.'),
    table('By professional skill', 'Skill', rows.map(r => [h('a', { href: secOfSkill(r.x.skills[0].skill).url }, skillName(r.x.skills[0].skill)), r.w.band || 0, skMarks(r.x)]), `${mark(sumS)} of 20`),
    h('div.sheet.stack-s', h('h2', 'Where to begin'), h('p', `Your lowest share was task ${low.x.taskNo}, on ${areaName(low.x.area).toLowerCase()}.`), advice(low.x, low.w, 0), secList(secsOfCodes(low.x.codes, low.x.skills.map(s => s.skill)), 'Read these first'), rows.some(r => words(r.w.text) < 20) ? h('p', 'At least one part was blank or very short. Moving on when a part’s time is up is the quickest way to gain marks.') : null), again));
}

/* ---------- technique, data, about ---------- */
function technique(m) {
  const G = X().guide; m.className = 'narrow'; const tb = (head, rows) => h('div.tw.tight', { tabindex: 0, role: 'region', 'aria-label': head[0] }, h('table', h('thead', h('tr', head.map(x => h('th', { scope: 'col' }, x)))), h('tbody', rows.map(r => h('tr', r.map((c, i) => i ? h('td', c) : h('th', { scope: 'row' }, h('strong', c))))))));
  m.append(h('div.stack-l', h('div.stack-s', h('h1', 'Exam technique'), h('p', 'Quick reference tables. For the explanation behind them, read ', h('a', { href: '#/chapter/I' }, 'Chapter I: Professional skills and exam technique'), '.')), h('section.stack-s', h('h2', 'The exam in short'), h('ul', G.basics.map(x => h('li', x)))),
    h('section.stack-s', h('h2', 'What turns one mark into two'), h('p', G.point.intro), tb(['Marks', 'Sentence', 'Why'], G.point.rows.map(r => [r.marks, r.text, r.why]))),
    h('section.stack-s', h('h2', 'What the verbs ask for'), tb(['Verb', 'Do this', 'Trap'], G.verbs.map(v => [v.verb, curl(v.do), curl(v.trap)]))),
    h('section.stack', h('h2', 'The five professional skills'), G.skills.map(s => h('div.sheet.stack-s', h('h3', skillName(s.skill)), h('p', s.means), h('p', h('strong', 'Weak: '), inline(s.weak)), h('p', h('strong', 'Strong: '), inline(s.strong))))),
    h('section.stack-s', h('h2', 'A frame for sceptical emails'), h('ol', G.emailFrame.map(x => h('li', h('strong', x.step + '. '), x.text)))),
    h('section.stack-s', h('h2', 'Using the pre-seen'), h('ul', G.preseen.map(x => h('li', x)))), h('section.stack-s', h('h2', 'Working on screen'), h('ul', G.digital.items.map(x => h('li', x))))));
}
function progress(m) {
  m.className = 'narrow'; const msg = h('p', { role: 'status', 'data-t': 'iomsg' }), imp = h('div'), rst = h('div');
  const file = h('input', { type: 'file', accept: '.json,application/json', id: 'imp', 'data-t': 'import', onchange: async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 8e6) { msg.textContent = 'That file is not a progress file from this site. Nothing was changed.'; return; } take(await f.text(), 'file'); e.target.value = ''; } });
  const take = (text, kind) => { try { const d = JSON.parse(text); if (obj(d).app !== 'acca-practice' || !obj(d.data).exams) throw 0; if (d.data.v > VERSION) { msg.textContent = `That ${kind} comes from a newer version of this site.`; return; } const nw = clean(d.data), n = Object.values(nw.exams).reduce((a, x) => a + Object.keys(x.q).length, 0); ask(imp, `Replace the progress in this browser with the ${kind} from ${d.saved ? fmtDate(d.saved) : 'an unknown date'} (${plural(n, 'question')} tried)?`, 'Replace', () => { S = nw; S.epoch = Date.now(); save(); theme(); render(); document.querySelector('[data-t=iomsg]').textContent = 'Progress imported.'; }); } catch (x) { msg.textContent = `That ${kind} is not ${kind === 'file' ? 'a progress file' : 'progress'} from this site. Nothing was changed.`; } };
  imp.append(h('label.stack-s', { for: 'imp', style: 'display:grid' }, 'Choose a progress file', file));
  const paste = h('textarea', { id: 'imptext', rows: 3, 'data-t': 'importtext' });
  imp.append(h('div.stack-s', { style: 'margin-top:1rem' }, h('label.stack-s', { for: 'imptext', style: 'display:grid' }, 'Or paste copied progress', paste), h('button.btn', { type: 'button', 'data-t': 'importpaste', onclick: () => { if (paste.value.trim()) take(paste.value, 'text'); else msg.textContent = 'Paste your copied progress first.'; } }, 'Import pasted text')));
  rst.append(h('button.btn.danger', { 'data-t': 'reset', onclick: () => ask(rst, 'Delete all progress, answers and marks in this browser? This cannot be undone. Export a copy first if you may want it.', 'Delete everything', () => { S = clean({ settings: S.settings, epoch: Date.now() }); save(); render(); document.querySelector('[data-t=iomsg]').textContent = 'All progress has been deleted.'; }) }, 'Reset progress'));
  const th = h('select', { 'data-t': 'theme', onchange: e => { S.settings.theme = e.target.value; save(); theme(); } }, [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v }, t))); th.value = S.settings.theme;
  m.append(h('div.stack', h('h1', 'Your data and settings'), msg, h('div.sheet.stack', h('h2', 'Settings'), h('div.formgrid', sittingFields(render), h('label', 'Appearance', th))),
    h('div.sheet.stack-s', h('h2', 'Export'), h('p', 'Progress is kept only in this browser. Save a copy to move to another device, or before you clear your browser data. The file includes the answers you have written.'), h('button.btn', { type: 'button', 'data-t': 'copyprogress', onclick: async () => { const text = JSON.stringify({ app: 'acca-practice', saved: Date.now(), data: S }); try { await navigator.clipboard.writeText(text); msg.textContent = 'Progress copied. Paste it into a note or email to yourself.'; } catch (x) { const box = h('textarea', { rows: 4, readonly: true, 'aria-label': 'Your progress as text' }); box.value = text; msg.replaceChildren('Copying was blocked. Select and copy this text instead: ', box); box.select(); } } }, 'Copy progress as text'), !DOWNLOADS ? null : h('button.btn', { 'data-t': 'export', onclick: () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'acca-practice', saved: Date.now(), data: S })], { type: 'application/json' })); const a = h('a', { href: u, download: `acca-practice-${today()}.json` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); msg.textContent = 'Progress file saved to your downloads.'; } }, 'Export progress')),
    h('div.sheet.stack-s', h('h2', 'Import'), imp), h('div.sheet.stack-s', h('h2', 'Reset'), rst)));
}
function about(m) {
  m.className = 'narrow'; const M = X().meta, c = X();
  m.append(h('div.stack-l', h('h1', 'About this site'),
    h('section.stack-s', h('h2', 'What it is'), h('p', `An independent study aid for ACCA ${M.name} (${M.code}). It is not affiliated with, approved by or endorsed by ACCA.`), h('p', `It has ${c.chapters.length} chapters, ${c.cards.length} concept cards, ${c.questions.length} interactive questions, ${c.tasks.length} written tasks and ${c.mocks.length === 1 ? 'one full mock exam' : c.mocks.length + ' mock exams'}. All companies and people in it are invented.`)),
    h('section.stack-s', h('h2', 'Who wrote it'), h('p', 'The questions, cases and model answers were written by an AI and checked by a separate AI. No qualified examiner or tutor has checked them. They may contain mistakes, and a good answer of your own may differ from the model.'), h('p', `“Read more” links go to ACCA’s articles and OpenTuition’s free notes. Each page was opened on ${fmtDate(c.reading.checked + 'T12:00')} to check that it covers the topic. Pages can change, and ACCA’s older articles may lag behind the syllabus. Where no suitable page was found, only the syllabus code is given.`), h('p', 'Scores here come from practice questions and your own marking. They do not predict an exam result. Use official ACCA material alongside this site.')),
    h('section.stack-s', h('h2', 'Which exam it covers'), h('p', 'Content follows the SBL syllabus for September 2026 to June 2027. June 2027 is the final sitting of the current SBL exam. From September 2027 it is replaced by a redesigned exam, S2 Strategic Business Leader.'), h('p', 'If you sit in June 2027 or earlier, this is your syllabus. If you may sit later, or need to retake after June 2027, check ACCA’s transition tool. Each card says whether its topic also appears in the redesigned exam. That comparison is our own reading of the two study guides.')),
    h('section.stack-s', h('h2', 'Official ACCA resources'), h('ul', M.links.map(l => h('li', h('a', { href: l.url, rel: 'noopener noreferrer', target: '_blank' }, l.text), ' (opens a new tab)')))),
    h('section.stack-s', h('h2', 'Privacy'), h('p', 'Everything stays in your browser. There is no account, tracking or advertising, and the site sends nothing over the internet.'))));
}
function more(m) { m.className = 'narrow'; m.append(h('div.stack', h('h1', 'More'), h('ul.list', [['#/mock', 'Mock exam', '3 hours 15 minutes, with a pre-seen'], ['#/log', 'Error log', 'What you missed, and why'], ['#/technique', 'Exam technique', 'Verbs, professional skills and timing'], ['#/progress', 'Your data and settings', 'Export, import, reset, appearance'], ['#/about', 'About this site', 'How it was made, and official links']].map(([u, t, d]) => h('li', h('a', { href: u }, h('strong', t)), h('p.muted.small', d)))))); }

theme(); banner(); addEventListener('hashchange', render); render();
})();
