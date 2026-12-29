#!/usr/bin/env node
/* Writes dist/blind-questions.json (no answers) and dist/answer-key.json (only the removed parts, by id). */
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), exam = process.argv[2] || 'sbl';
const L = f => JSON.parse(fs.readFileSync(path.join(root, 'content', exam, f + '.json'), 'utf8'));
const key = {}; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const E = L('explanations'), questions = L('questions').map(q => {
  const b = { id: q.id, card: q.card, type: q.type, level: q.level, codes: q.codes, skill: q.skill, stem: q.stem }, k = key[q.id] = {};
  if (q.options) { b.options = q.options.map(o => ({ id: o.id, text: o.text })); k.correct = q.options.filter(o => o.correct).map(o => o.id); k.why = Object.fromEntries(q.options.map(o => [o.id, o.why])); }
  if (q.items) { b.targets = q.targets; b.items = q.items.map(i => ({ id: i.id, text: i.text })); k.matches = Object.fromEntries(q.items.map(i => [i.id, i.answer])); k.why = Object.fromEntries(q.items.map(i => [i.id, i.why])); }
  if (q.steps) { // stored steps are in the right order with telling ids, so shuffle and rename them
    const a = q.steps.map(s => ({ s, r: rnd() })).sort((x, y) => x.r - y.r).map((x, i) => ({ id: 'pqrstuvw'[i], s: x.s })); b.steps = a.map(x => ({ id: x.id, text: x.s.text })); k.order = q.steps.map(s => a.find(x => x.s === s).id); k.why = Object.fromEntries(a.map(x => [x.id, x.s.why])); }
  if (q.type === 'number') { b.unit = q.unit; k.answer = q.answer; k.tolerance = q.tolerance; k.commonErrors = q.commonErrors; }
  k.explain = E[q.id];
  return b;
});
const strip = t => { const { model, checklist, ...b } = t; key[t.id] = { model, checklist }; return b; };
const tasks = L('tasks').map(strip), mocks = L('mocks').map(m => ({ ...m, parts: m.parts.map(strip) }));
const w = (f, d) => fs.writeFileSync(path.join(root, 'dist', f), JSON.stringify(d, null, 1) + '\n');
w('blind-questions.json', { exam, note: 'Answers, explanations, model answers and checklists removed. Hints remain.', questions, cases: L('cases'), tasks, mocks }); w('answer-key.json', key);
const t = JSON.stringify({ questions, tasks, mocks }); for (const k of ['"correct"', '"why"', '"explanation"', '"commonErrors"', '"model"', '"checklist"', '"answer"', '"tolerance"', '"explain"', '"idea"', '"reasoning"', '"remember"']) if (t.includes(k + ':')) throw new Error('leak ' + k);
console.log('blind files written:', questions.length, 'questions', tasks.length, 'tasks', mocks[0].parts.length, 'mock parts,', Object.keys(key).length, 'keys');
