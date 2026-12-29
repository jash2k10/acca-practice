#!/usr/bin/env node
/* Builds dist/index.html: one self-contained file with every exam in content/. */
const fs = require('fs'), path = require('path');
const root = __dirname, C = path.join(root, 'content');
const order = ['sbl', 'sbr', 'afm', 'apm'];
const exams = fs.readdirSync(C).filter(d => fs.existsSync(path.join(C, d, 'meta.json'))).sort((a, b) => order.indexOf(a) - order.indexOf(b));
const data = {};
for (const e of exams) { data[e] = {}; for (const f of ['meta', 'guide', 'cards', 'questions', 'explanations', 'chapters', 'reading', 'cases', 'tasks', 'mocks']) data[e][f] = JSON.parse(fs.readFileSync(path.join(C, e, f + '.json'), 'utf8')); delete data[e].meta.expected; }
const read = f => fs.readFileSync(path.join(root, 'src', f), 'utf8');
const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
const app = read('app.js'); if (/<\/script/i.test(app)) throw new Error('script tag in app.js');
const html = read('index.html').replace('/*STYLE*/', () => read('style.css')).replace('/*DATA*/', () => 'window.EXAMS=' + json + ';').replace('/*APP*/', () => app);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true }); fs.writeFileSync(path.join(root, 'dist', 'index.html'), html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} KB, exams: ${exams.join(', ')}`);
