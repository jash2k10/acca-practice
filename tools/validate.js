#!/usr/bin/env node
/* Checks every exam in content/. Exit code 1 if anything is wrong. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'content');
let errors = 0;
const words = s => s.replace(/[|*#-]/g, ' ').split(/\s+/).filter(Boolean).length;
const TYPES = ['single', 'multi', 'match', 'order', 'number', 'flaw', 'decode', 'upgrade', 'exhibit', 'sceptic'];
const PICK = ['single', 'decode', 'upgrade', 'exhibit', 'sceptic', 'flaw'];

/* Finds "a × b = c" in text and works it out. A percentage may be read as 35 or as 0.35. */
function checkSums(text) {
  const t = text.replace(/−/g, '-').replace(/(\d) kg\b/g, '$1'), N = '-?\\(?-?\\$?\\d[\\d,]*(?:\\.\\d+)?(?:m\\b|%)?\\)?', side = `${N}(?: [-+×÷] \\(?${N}\\)?)*`, bad = [], values = [];
  const val = s => { const j = s.replace(/[$,]/g, '').replace(/([\d.]+)m\b/g, '($1*1e6)').replace(/([\d.]+)%/g, '($1/100)').replace(/×/g, '*').replace(/÷/g, '/'); if (!/^[\d.e+\-*/() ]+$/.test(j)) return NaN; try { return Function('return ' + j)(); } catch (e) { return NaN; } };
  for (const m of t.matchAll(new RegExp(`${side}(?: = ${side})+`, 'g'))) { const p = m[0].split(' = ').map(val); p.forEach((x, i) => { values.push(x); if (!i) return; const a = p[i - 1]; if (Number.isNaN(x) || Number.isNaN(a)) return bad.push('cannot read ' + m[0]); if (![x, x * 100, x / 100].some(y => Math.abs(a - y) <= Math.max(1e-9, Math.abs(a) * .006))) bad.push(m[0]); }); }
  return { bad, values };
}

for (const exam of fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'meta.json')))) {
  const load = f => JSON.parse(fs.readFileSync(path.join(root, exam, f + '.json'), 'utf8'));
  const meta = load('meta'), cards = load('cards'), questions = load('questions'), cases = load('cases'), tasks = load('tasks'), mocks = load('mocks'), guide = load('guide'), explanations = load('explanations'), chapters = load('chapters'), reading = load('reading');
  const err = (id, m) => { errors++; console.error(`  ERROR ${id}: ${m}`); };
  const str = (id, o, ks) => ks.forEach(k => { if (typeof o[k] !== 'string' || !o[k].trim()) err(id, `missing ${k}`); });
  const all = new Set(Object.values(meta.outcomes).flat()), E = meta.expected;
  const codesOk = (id, cs) => { if (!Array.isArray(cs) || !cs.length) return err(id, 'no codes'); cs.forEach(c => { if (!all.has(c)) err(id, 'unknown code ' + c); }); };
  console.log(`\n${meta.code}: ${meta.name}`);

  // ids: unique everywhere and well formed
  const ids = new Set(); const id = (x, re) => { if (ids.has(x)) err(x, 'duplicate id'); ids.add(x); if (!re.test(x)) err(x, 'badly formed id'); };
  const R = s => new RegExp(`^${exam}-${s}$`);
  cards.forEach(c => id(c.id, R('c\\d\\d'))); questions.forEach(q => id(q.id, R('q\\d{3}')));
  cases.forEach(c => id(c.id, R('case-[a-z]+'))); tasks.forEach(t => id(t.id, R('t\\d\\d')));
  mocks.forEach(m => { id(m.id, R('m\\d')); m.parts.forEach(p => id(p.id, R('m\\d-\\d[a-z]'))); });

  // counts
  [['cards', cards], ['questions', questions], ['tasks', tasks], ['cases', cases], ['mocks', mocks]].forEach(([k, a]) => { if (a.length !== E[k]) err(k, `expected ${E[k]}, found ${a.length}`); });
  cards.forEach(c => {
    str(c.id, c, ['title', 'idea', 'why', 'example', 'trap']); codesOk(c.id, c.codes);
    if (!meta.areas.some(a => a.id === c.area)) err(c.id, 'bad area');
    if (!meta.labels[c.label]) err(c.id, 'bad label'); if (!['high', 'medium', 'low'].includes(c.priority)) err(c.id, 'bad priority');
    const w = words([c.idea, c.why, c.example, c.trap].join(' ')); if (w < E.cardWords[0] || w > E.cardWords[1]) err(c.id, `card has ${w} words`);
    const n = questions.filter(q => q.card === c.id).length; if (n < E.questionsPerCard[0] || n > E.questionsPerCard[1]) err(c.id, `has ${n} questions`);
  });

  // questions
  const pos = {}, rank = {}, types = {}, levels = {}; let longest = 0, picks = 0;
  questions.forEach(q => {
    const e = m => err(q.id, m);
    if (!cards.some(c => c.id === q.card)) e('unknown card'); if (!TYPES.includes(q.type)) e('bad type');
    if (![1, 2, 3].includes(q.level)) e('bad level'); str(q.id, q, ['stem']); codesOk(q.id, q.codes);
    if (q.skill && !meta.skills[q.skill]) e('unknown skill');
    types[q.type] = (types[q.type] || 0) + 1; levels[q.level] = (levels[q.level] || 0) + 1;
    const uniq = (a, w) => { if (new Set(a).size !== a.length) e('repeated ' + w); };
    if (q.type === 'number') {
      if (!Number.isFinite(q.answer) || !(q.tolerance >= 0)) e('bad answer'); str(q.id, q, ['unit']);
      (q.commonErrors || []).forEach(x => { if (!x.why) e('error not explained'); if (Math.abs(x.value - q.answer) <= q.tolerance) e('common error equals the answer'); });
      if (!(q.commonErrors || []).length) e('no common errors');
    } else if (q.type === 'match') {
      if (!q.items || q.items.length < 3) e('too few items'); uniq(q.items.map(i => i.text), 'item');
      q.items.forEach(i => { str(q.id, i, ['id', 'text', 'answer', 'why']); if (!q.targets.includes(i.answer)) e('answer not in targets'); });
      if (q.targets.length < 2) e('too few targets');
    } else if (q.type === 'order') { if (!q.steps || q.steps.length < 4) e('too few steps'); q.steps.forEach(s => str(q.id, s, ['id', 'text', 'why'])); }
    else {
      const o = q.options || []; if (o.length < 3) e('too few options'); uniq(o.map(x => x.text), 'option');
      o.forEach(x => { str(q.id, x, ['id', 'text', 'why']); if (typeof x.correct !== 'boolean') e('correct missing'); if (/\b(option|answer) [A-F]\b/.test(x.why)) e('explanation refers to a letter'); });
      const right = o.filter(x => x.correct);
      if (q.type === 'multi') { if (right.length < 2 || right.length === o.length) e('multi needs 2+ right and 1+ wrong'); if (!/\bTWO\b/.test(q.stem) || right.length !== 2) e('stem must say how many'); }
      else if (right.length !== 1) e(`needs exactly one right option, has ${right.length}`);
      // examiners give no marks for questions, so a sceptical reply that is right must be made of statements
      if (q.type === 'sceptic') { right.forEach(x => { if (x.text.includes('?')) e('the right sceptical reply is phrased as a question'); }); }
      if (PICK.includes(q.type)) {
        const i = o.findIndex(x => x.correct); (pos[o.length] = pos[o.length] || Array(o.length).fill(0))[i]++;
        if (q.type !== 'flaw') { picks++; const r = 1 + o.filter(x => x.text.length > o[i].text.length).length; rank[r] = (rank[r] || 0) + 1; if (r === 1) longest++; }
      }
    }
  });
  if (types.number + 1 < E.numericRange[0] || types.number > E.numericRange[1]) err('questions', `numeric count ${types.number}`);
  TYPES.forEach(t => { if (!types[t]) err('questions', 'no question of type ' + t); });
  Object.entries(pos).forEach(([n, a]) => { const tot = a.reduce((x, y) => x + y, 0); if (tot > 20) a.forEach((v, i) => { const s = v / tot; if (s < 0.6 / n || s > 1.5 / n) err('position', `right answer in place ${i + 1} of ${n}: ${v} of ${tot}`); }); });
  if (longest / picks > 0.35) err('length', `the right option is the longest in ${longest} of ${picks}`);

  // explanations: all parts, within length limits, specific to the question
  const X = E.explain, len = {}, total = [], qid = new Set(questions.map(q => q.id));
  Object.keys(explanations).forEach(k => { if (!qid.has(k)) err(k, 'explanation for an unknown question'); });
  questions.forEach(q => {
    const x = explanations[q.id], e = m => err(q.id, m); if (!x) return e('no explanation');
    str(q.id, x, ['idea', 'exam', 'remember']); if (!Array.isArray(x.reasoning) || x.reasoning.length < 3 || x.reasoning.some(s => !s.trim())) return e('reasoning needs three steps');
    let sum = 0; for (const [k, t] of [['idea', x.idea], ['reasoning', x.reasoning.join(' ')], ['exam', x.exam], ['remember', x.remember]]) { const n = words(t); sum += n; (len[k] = len[k] || []).push(n); if (n < X[k][0] || n > X[k][1]) e(`${k} has ${n} words, not ${X[k].join(' to ')}`); }
    total.push(sum); if (sum < X.total[0] || sum > X.total[1]) e(`explanation has ${sum} words`);
    const all = [x.idea, ...x.reasoning, x.exam, x.remember, x.note || ''].join(' '); if (/\b(option|answer) [A-F]\b/.test(all)) e('explanation refers to a letter, but options are shuffled');
    if (q.type === 'sceptic' && /“[^”]*\?|"[^"]*\?/.test(x.exam)) e('sceptical model sentence is a question');
    (q.options || []).concat(q.items || [], q.steps || []).forEach(o => { if (words(o.why) < 5 || /^(wrong|right|on target|correct|sound|relevant|reasonable)[.:]?$/i.test(o.why.trim())) e('reason is too thin: ' + o.why); });
    // every sum shown must be right, and the working must reach the keyed answer
    const sums = checkSums(all); sums.bad.forEach(s => e('arithmetic: ' + s));
    if (q.type === 'number') { const near = sums.values.some(n => [1, 100, 1e-3].some(k => Math.abs(n * k - q.answer) <= Math.max(q.tolerance, 1e-6))); if (!near) e('the working never reaches ' + q.answer); }
  });
  const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
  // near-duplicate text: shared five-word runs between questions, and with the concept card
  const grams = t => { const w = t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean), s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(' ')); return s; };
  const share = (a, b) => { let n = 0; for (const g of a) if (b.has(g)) n++; return n / Math.max(1, Math.min(a.size, b.size)); };
  const G = questions.filter(q => explanations[q.id]).map(q => { const x = explanations[q.id]; return { q, parts: { idea: grams(x.idea), reasoning: grams(x.reasoning.join(' ')), exam: grams(x.exam), remember: grams(x.remember) } }; }); let worst = [0, ''];
  G.forEach((a, i) => { for (let j = i + 1; j < G.length; j++) for (const k in a.parts) { const s = share(a.parts[k], G[j].parts[k]); if (s > worst[0]) worst = [s, `${a.q.id} and ${G[j].q.id}, ${k}`]; if (s > X.maxShared) err(a.q.id, `${k} is close to ${G[j].q.id} (${Math.round(s * 100)}% shared)`); }
    const c = cards.find(c => c.id === a.q.card), s = share(a.parts.idea, grams([c.idea, c.why, c.example, c.trap].join(' '))); if (s > X.maxShared) err(a.q.id, `idea repeats the concept card (${Math.round(s * 100)}% shared)`); });
  const seenS = {}; G.forEach(({ q }) => { const x = explanations[q.id]; [x.idea, ...x.reasoning, x.exam, x.remember].join(' ').split(/(?<=[.!?:])\s+/).forEach(s => { if (words(s) < 7) return; if (seenS[s] && seenS[s] !== q.id) err(q.id, 'same sentence as ' + seenS[s] + ': ' + s); seenS[s] = q.id; }); });
  if (total.length) console.log(`  explanations: average ${avg(total)} words (${Math.min(...total)} to ${Math.max(...total)}); idea ${avg(len.idea)}, reasoning ${avg(len.reasoning)}, exam ${avg(len.exam)}, remember ${avg(len.remember)}; most alike: ${Math.round(worst[0] * 100)}% (${worst[1]})`);

  // chapters: one for each area plus exam technique; every card in one section; every link target exists
  const home = {}, secs = new Set(); meta.areas.forEach(a => { const c = chapters.find(c => c.id === a.id); if (!c) err('chapters', 'none for area ' + a.id); });
  chapters.forEach(c => {
    str('chapter ' + c.id, c, ['title']); const at = c.sections.map(s => s.id), n = words(c.sections.map(s => s.body).join(' ')); if (n < E.chapterWords[0] || n > E.chapterWords[1]) err('chapter ' + c.id, `has ${n} words`);
    if (at[0] !== 'covers' || at.slice(-3).join() !== 'terms,exam,mistakes' || at.length < 6) err('chapter ' + c.id, 'sections missing or out of order');
    c.sections.forEach(s => { const id = c.id + '-' + s.id; if (secs.has(id)) err(id, 'duplicate section'); secs.add(id); str(id, s, ['id', 'title', 'body']); (s.cards || []).forEach(k => { const K = cards.find(x => x.id === k); if (!K) return err(id, 'unknown card ' + k); if (K.area !== c.id) err(id, k + ' belongs to another area'); home[k] = home[k] || id; }); });
  });
  cards.forEach(c => { if (!home[c.id]) err(c.id, 'not in any chapter'); });
  const every = k => chapters.flatMap(c => c.sections.flatMap(s => s[k] || [])); Object.keys(meta.skills).forEach(s => { if (!every('skill').includes(s)) err('chapters', 'no section for skill ' + s); }); ['decode', 'upgrade', 'flaw', 'exhibit'].forEach(t => { if (!every('types').includes(t)) err('chapters', 'no section for type ' + t); });

  // outside pages: known hosts, known targets
  const linkIds = new Set(); reading.links.forEach(l => { str(l.id, l, ['id', 'source', 'text', 'url']); if (linkIds.has(l.id)) err(l.id, 'duplicate link'); linkIds.add(l.id); if (!/^https:\/\/(www\.accaglobal\.com|opentuition\.com)\/[\w\/.-]+$/.test(l.url)) err(l.id, 'unexpected address ' + l.url); l.codes.forEach(c => { if (!all.has(c)) err(l.id, 'unknown code ' + c); }); [...(l.also || []), ...(l.not || [])].forEach(q => { if (!qid.has(q)) err(l.id, 'unknown question ' + q); }); (l.cards || []).forEach(c => { if (!home[c]) err(l.id, 'unknown card ' + c); }); (l.sections || []).forEach(s => { if (!secs.has(s)) err(l.id, 'unknown section ' + s); }); if (!l.codes.length && !l.also && !l.cards && !l.sections) err(l.id, 'link is never shown'); });
  const covered = questions.filter(q => reading.links.some(l => !(l.not || []).includes(q.id) && ((l.also || []).includes(q.id) || l.codes.some(c => q.codes.includes(c))))).length;
  console.log(`  ${chapters.length} chapters, ${secs.size} sections; ${reading.links.length} outside links (${reading.links.filter(l => l.source === 'ACCA').length} ACCA), shown with ${covered} of ${questions.length} questions`);

  // written tasks
  const written = (t, exhibitsNeeded) => {
    str(t.id, t, ['role', 'recipient', 'format', 'requirement', 'skillSentence', 'model']); codesOk(t.id, t.codes);
    if (t.exhibits.length < exhibitsNeeded) err(t.id, 'too few exhibits'); t.exhibits.forEach(x => str(x.id, x, ['title', 'source', 'body']));
    const sum = t.checklist.reduce((a, k) => a + k.marks, 0); if (sum !== t.marks) err(t.id, `checklist adds to ${sum}, task has ${t.marks}`);
    t.checklist.forEach(k => { str(k.id, k, ['text', 'accept']); if (![1, 2].includes(k.marks)) err(k.id, 'odd marks'); });
    if (t.skills.some(s => s.skill === 'scepticism') && t.model.includes('?')) err(t.id, 'scepticism model answer contains a question');
    if (!t.hints || t.hints.length < 2) err(t.id, 'needs hints');
    t.skills.forEach(s => { if (!meta.skills[s.skill]) err(t.id, 'unknown skill'); if (!(s.marks > 0)) err(t.id, 'skill marks missing'); });
  };
  cases.forEach(c => str(c.id, c, ['name', 'summary', 'preseen']));
  tasks.forEach(t => { written(t, 2); str(t.id, t, ['title']); if (!cases.some(c => c.id === t.case)) err(t.id, 'unknown case'); });
  mocks.forEach(m => {
    m.parts.forEach(p => { written(p, 0); if (!p.exhibits.length && !p.uses) err(p.id, 'no exhibits'); (p.uses || []).forEach(u => { if (!m.parts.some(x => x.id === u)) err(p.id, 'uses unknown part'); }); });
    const tech = m.parts.reduce((a, p) => a + p.marks, 0), sk = {}; m.parts.forEach(p => p.skills.forEach(s => sk[s.skill] = (sk[s.skill] || 0) + s.marks));
    const st = Object.values(sk).reduce((a, b) => a + b, 0);
    if (tech !== meta.technicalMarks) err(m.id, `technical marks ${tech}`); if (st !== meta.skillsMarks) err(m.id, `skills marks ${st}`);
    Object.keys(meta.skills).forEach(s => { if (sk[s] !== E.skillMarksEach) err(m.id, `${s} has ${sk[s]} marks`); });
    if (new Set(m.parts.map(p => p.taskNo)).size !== 3) err(m.id, 'needs three tasks'); if (m.minutes !== meta.minutesTotal) err(m.id, 'minutes');
    console.log(`  mock: ${tech} technical + ${st} skills, ${m.parts.length} parts, pre-seen ${words(m.preseen)} words`);
  });

  const pre = mocks.map(m => [m.id, words(m.preseen)]); pre.forEach(([i, w]) => { if (w < E.preseenWords[0] || w > E.preseenWords[1]) err(i, `pre-seen has ${w} words`); });
  meta.sittings.forEach(s => { if (!/^\d{4}-\d\d-\d\d$/.test(s.from) || !s.from.startsWith(s.id)) err('sittings', s.id); }); if (!meta.sittings.some(s => s.id === meta.defaultSitting)) err('sittings', 'no default');
  guide.skills.filter(s => s.skill === 'scepticism').forEach(s => { if (s.strong.includes('?')) err('guide', 'strong scepticism example is a question'); });

  // syllabus coverage
  const quick = new Set(questions.flatMap(q => q.codes)); const cardsOnly = [...all].filter(c => /^[A-H]/.test(c) && !quick.has(c));
  if (cardsOnly.length) err('coverage', 'no quick question on: ' + cardsOnly);
  cards.forEach(c => { const q = new Set(questions.filter(x => x.card === c.id).flatMap(x => x.codes)); c.codes.forEach(k => { if (/^[A-H]/.test(k) && !q.has(k)) err(c.id, `outcome ${k} is not practised on this card`); }); });
  const onCards = new Set([...cards.flatMap(c => c.codes), ...guide.skills.flatMap(s => s.codes), ...guide.digital.codes]);
  const onWork = new Set([...questions, ...tasks, ...mocks.flatMap(m => m.parts)].flatMap(x => x.codes));
  const noCard = [...all].filter(c => !onCards.has(c)), noWork = [...all].filter(c => !onWork.has(c));
  if (noCard.length) err('coverage', 'not taught: ' + noCard); if (noWork.length) err('coverage', 'not practised: ' + noWork);

  console.log(`  ${cards.length} cards, ${questions.length} questions, ${cases.length} cases, ${tasks.length} written tasks, ${mocks.length} mock`);
  console.log('  types:', JSON.stringify(types)); console.log('  levels:', JSON.stringify(levels));
  console.log('  right-answer position:', JSON.stringify(pos)); console.log(`  right option is the longest: ${longest} of ${picks} (${Math.round(100 * longest / picks)}%); length rank:`, JSON.stringify(rank));
  console.log(`  syllabus outcomes: ${all.size}, taught ${all.size - noCard.length}, practised ${all.size - noWork.length}`);
}
console.log(errors ? `\nFAILED with ${errors} error(s)` : '\nPASSED'); process.exit(errors ? 1 : 0);
