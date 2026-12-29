#!/usr/bin/env node
/* Turns plain-text drafts into the JSON content files.
 * Usage: node tools/import.js <examId> <draftDir>
 * JSON in content/<exam>/ is the source of truth. Run this only to create a NEW exam:
 * it refuses to overwrite existing files unless --force is given. Format: see README. */
const fs = require('fs'), path = require('path');
const [exam, dir] = process.argv.slice(2);
const force = process.argv.includes('--force');
const out = path.join(__dirname, '..', 'content', exam);
const read = re => fs.readdirSync(dir).filter(f => re.test(f)).sort().map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
let seed = 20270601;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
const pad = (n, w) => String(n).padStart(w, '0');
const die = m => { console.error(m); process.exit(1); };

// ---- cards
const cards = [];
for (const block of read(/^cards.*\.txt$/).split(/^@/m).slice(1)) {
  const lines = block.trim().split('\n');
  const [c, area, priority, label, codes, title] = lines[0].split('|');
  const card = { id: `${exam}-${c}`, area, title, codes: codes.split(','), priority, label };
  for (const l of lines.slice(1)) { const m = l.match(/^(note|idea|why|example|trap): (.*)$/); if (!m) die('card line? ' + l); card[m[1] === 'note' ? 'labelNote' : m[1]] = m[2]; }
  cards.push(card);
}
// ---- questions
const questions = []; const bag = {}; let cardId = null, qn = 0;
const nextPos = n => { if (!bag[n] || !bag[n].length) bag[n] = shuffle([...Array(n).keys()]); return bag[n].pop(); };
for (const block of read(/^q.*\.txt$/).split(/^(?=[@#]c?\d*[a-z])/m)) {
  const b = block.trim(); if (!b) continue;
  if (b.startsWith('#c')) { cardId = `${exam}-${b.slice(1).trim()}`; continue; }
  const lines = b.split('\n'); const h = lines[0].slice(1).split(' ');
  const q = { id: `${exam}-q${pad(++qn, 3)}`, card: cardId, type: h[0], level: +h[1], codes: h[2].split(',') };
  if (h[3]) q.skill = h[3];
  const stem = []; const opts = []; const pairs = []; const steps = []; const wrong = [];
  for (const l of lines.slice(1)) {
    let m;
    if ((m = l.match(/^([+-]) (.*?) \|\| (.*)$/))) opts.push({ text: m[2], correct: m[1] === '+', why: m[3] });
    else if ((m = l.match(/^> (.*?) => (.*?) \|\| (.*)$/))) pairs.push({ text: m[1], answer: m[2], why: m[3] });
    else if ((m = l.match(/^\d+\. (.*?) \|\| (.*)$/))) steps.push({ text: m[1], why: m[2] });
    else if ((m = l.match(/^# (-?[\d.]+) tol ([\d.]+) unit (.*)$/))) Object.assign(q, { answer: +m[1], tolerance: +m[2], unit: m[3] });
    else if ((m = l.match(/^= (.*)$/))) q.explanation = m[1];
    else if ((m = l.match(/^! (-?[\d.]+) \|\| (.*)$/))) wrong.push({ value: +m[1], why: m[2] });
    else if (l.trim()) stem.push(l);
  }
  q.stem = stem.join('\n');
  if (opts.length) {
    let o = opts;
    if (q.type !== 'flaw') {
      if (q.type === 'multi') o = shuffle(opts);
      else { const right = opts.filter(x => x.correct), rest = shuffle(opts.filter(x => !x.correct)); if (right.length !== 1) die(q.id + ' needs one right option'); o = rest; o.splice(nextPos(opts.length), 0, right[0]); }
    }
    q.options = o.map((x, i) => ({ id: 'abcdef'[i], ...x }));
  }
  if (pairs.length) { q.targets = [...new Set(pairs.map(p => p.answer))].sort(); q.items = pairs.map((p, i) => ({ id: 'i' + (i + 1), ...p })); }
  if (steps.length) q.steps = steps.map((s, i) => ({ id: 's' + (i + 1), ...s })); // stored in the correct order
  if (wrong.length) q.commonErrors = wrong;
  questions.push(q);
}
// ---- cases, tasks, mock
const skillMap = s => s.split('+').map(x => { const [skill, marks] = x.split(':'); return { skill, marks: +marks }; });
function parseSections(text) {
  const res = []; let cur = null;
  for (const l of text.split('\n')) { const m = l.match(/^%(\w+) ?(.*)$/); if (m) res.push(cur = { tag: m[1], head: m[2].split(' | ').map(s => s.trim()), body: [] }); else if (cur) cur.body.push(l); }
  res.forEach(s => s.text = s.body.join('\n').trim()); return res;
}
function buildParts(secs, isMock) {
  const cases = [], tasks = []; let t = null, c = null; let ex = 0; const intros = {};
  for (const s of secs) {
    if (s.tag === 'case') { cases.push(c = { id: `${exam}-case-${s.head[0]}`, name: s.head[1], summary: s.head[2], preseen: s.text }); }
    else if (s.tag === 'task' || s.tag === 'part') {
      const h = s.head; const base = isMock
        ? { id: `${exam}-m1-${h[0]}`, part: h[0], taskNo: +h[1], role: h[2], recipient: h[3], format: h[4], codes: h[5].split(','), marks: +h[6], skills: skillMap(h[7]), area: h[8] }
        : { id: `${exam}-${h[0]}`, case: c.id, title: h[1], role: h[2], recipient: h[3], format: h[4], codes: h[5].split(','), marks: +h[6], skills: skillMap(h[7]), area: h[8] };
      tasks.push(t = { ...base, exhibits: [] }); ex = 0;
    }
    else if (s.tag === 'intro') intros[t.taskNo] = s.text;
    else if (s.tag === 'uses') t.uses = s.head[0].split(',').map(x => `${exam}-m1-${x}`);
    else if (s.tag === 'ex') t.exhibits.push({ id: `${t.id}-e${++ex}`, title: s.head[0], source: s.head[1], body: s.text });
    else if (s.tag === 'req') t.requirement = s.text;
    else if (s.tag === 'skill') { const [k, v] = s.text.split(/: (.*)/s); t.skillSentence = `Professional skills marks are available for ${v.trim()}`; if (t.skills[0].skill !== k) die(t.id + ' skill mismatch'); }
    else if (s.tag === 'hints') t.hints = s.text.split('\n').filter(Boolean);
    else if (s.tag === 'model') t.model = s.text;
    else if (s.tag === 'check') t.checklist = s.text.split('\n').filter(Boolean).map((l, i) => { const [m, x, a] = l.split(' | '); return { id: `${t.id}-k${i + 1}`, marks: +m, text: x, accept: a }; });
    else die('tag? ' + s.tag);
  }
  return { cases, tasks, intros };
}
const T = buildParts(parseSections(read(/^t.*\.txt$/)));
const M = buildParts(parseSections(read(/^m.*\.txt$/)), true);
const mock = { id: `${exam}-m1`, title: 'Full mock exam 1', minutes: 195, company: M.cases[0].name, summary: M.cases[0].summary, preseen: M.cases[0].preseen, intros: M.intros, parts: M.tasks };
fs.mkdirSync(out, { recursive: true });
const w = (f, d) => { const p = path.join(out, f); if (fs.existsSync(p) && !force) die(`${p} exists. Edit the JSON directly, or use --force.`); fs.writeFileSync(p, JSON.stringify(d, null, 1) + '\n'); };
w('cards.json', cards); w('questions.json', questions); w('cases.json', T.cases); w('tasks.json', T.tasks); w('mocks.json', [mock]);
console.log(cards.length, 'cards', questions.length, 'questions', T.cases.length, 'cases', T.tasks.length, 'tasks', mock.parts.length, 'mock parts');
