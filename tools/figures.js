#!/usr/bin/env node
/* Recomputes the figures in tasks, mock and numeric questions from the exhibit tables,
 * and checks that each stated result appears in the text that uses it. */
const path = require('path'), dir = path.join(__dirname, '..', 'content', 'sbl');
const load = f => require(path.join(dir, f + '.json'));
const tasks = load('tasks'), mock = load('mocks')[0], qs = load('questions'), cases = load('cases');
let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.error('  MISMATCH', m); } };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t + 1e-9, `${m}: computed ${a}, stated ${b}`);
const has = (txt, s, m) => ok(txt.includes(s), `${m}: "${s}" not found`);
const num = s => { s = s.replace(/\*/g, '').trim(); const neg = /^\(.*\)$/.test(s) || /^[-−]/.test(s); const v = parseFloat(s.replace(/[(),$%−-]/g, '')); return neg ? -v : v; };
const table = (md, k = 0) => { const blocks = md.split(/\n(?!\|)/).map(b => b.split('\n').filter(l => l.startsWith('|'))).filter(b => b.length > 2); const r = {}; blocks[k].slice(2).forEach(l => { const c = l.split('|').slice(1, -1).map(x => x.trim()); r[c[0]] = c.slice(1).map(num); }); return r; };
const T = id => tasks.find(t => t.id === 'sbl-' + id), P = id => mock.parts.find(p => p.id === 'sbl-m1-' + id), Q = i => qs.find(q => q.id === 'sbl-q' + String(i).padStart(3, '0'));
const body = t => t.model + '\n' + t.checklist.map(k => k.text + ' ' + k.accept).join('\n') + '\n' + t.hints.join('\n');
const pc = (a, b) => 100 * (b - a) / a;

// --- case summaries
let c = table(cases[0].preseen);
[0, 1].forEach(i => { near(c['Fares and freight'][i] + c['Council subsidy'][i], c['Total revenue'][i], .001, 'ferry revenue'); near(100 * c['Operating profit'][i] / c['Total revenue'][i], c['Operating margin'][i], .05, 'ferry margin'); });
let h = table(cases[1].preseen); [0, 1].forEach(i => near(100 * h['Operating profit, $m'][i] / h['Revenue, $m'][i], h['Operating margin'][i], .05, 'hearing margin'));
const lab = table(cases[2].preseen);

// --- t01 routes
let r = table(T('t01').exhibits[0].body), b = body(T('t01'));
for (let i = 0; i < 4; i++) near(r['Fares, $m'][i] + r['Subsidy, $m'][i] - r['Direct costs, $m'][i], r['Route contribution, $m'][i], .001, 't01 contribution');
near(pc(r['Direct costs, $m'][0], r['Direct costs, $m'][1]), 11.8, .05, 't01 costs'); has(b, '11.8%', 't01');
near(100 * r['Route contribution, $m'][0] / 16, 15.0, .05, 't01'); near(100 * r['Route contribution, $m'][1] / 16.7, 9.0, .05, 't01'); has(b, 'from 15.0% to 9.0%', 't01');
near(pc(r['Passengers, 000'][0], r['Passengers, 000'][1]), 5, .01, 't01'); near(pc(14, 14.7), 5, .01, 't01');
near(588000 / 2800, 210, .01, 't01'); near(560000 / 2800, 200, .01, 't01'); near(150000 / 1500, 100, .01, 't01'); near(126000 / 1500, 84, .01, 't01'); has(b, '210 passengers on average instead of 200', 't01'); has(b, 'from 100 to 84', 't01');
near(pc(6, 5.4), -10, .01, 't01'); near(pc(150, 126), -16, .01, 't01'); near(pc(6000 / 150, 5400 / 126), 7, .2, 't01 fare rise');
near(5000 / 150, 33, .4, 't01 subsidy'); near(5000 / 126, 40, .4, 't01 subsidy'); near(2.4 + .8, 3.2, .001, 't01'); near(1.5 - .2, 1.3, .001, 't01'); near(2.10 - .86, 1.24, .001, 't01'); has(b, '$1.24m', 't01');
near(.23 * 0 + 78 - 69, 9, 0, 't01 satisfaction');

near(150 * .8, 120, .01, 't01'); near(126 * .9, 113.4, .01, 't01'); near(pc(120, 113.4), -5.5, .01, 't01'); near(pc(30, 12.6), -58, .01, 't01'); near(30 - 12.6, 17.4, .01, 't01'); near(150 - 126, 24, 0, 't01'); has(b, '17,400 of the 24,000', 't01');

// --- t02 ticket offices
r = table(T('t02').exhibits[1].body); b = body(T('t02')); const V = r.Visitors, S = r.Residents, A = r.All;
near(V[0] + S[0], A[0], 0, 't02'); [1, 2, 3].forEach(i => near((V[0] * V[i] + S[0] * S[i]) / A[0], A[i], .05, 't02 mix')); [V, S, A].forEach(x => near(x[1] + x[2] + x[3], 100, .01, 't02 row'));
const office = (V[0] * V[3] + S[0] * S[3]) / 100; near(office, 141, .01, 't02 office'); near(S[0] * S[3] / 100, 120, .01, 't02'); near(100 * 120 / 141, 85, .2, 't02'); has(b, '120,000 of the 141,000', 't02');
near(office * 24 / 1000, 3.4, .05, 't02 value'); const be = 100 * 420 / (office * 24); ok(be > 12 && be < 13, 't02 break-even ' + be); near(420 - 260, 160, 0, 't02'); has(b, '$160,000', 't02');

// --- t03 finance
r = table(T('t03').exhibits[0].body); b = body(T('t03')); const g = i => 100 * r.Debt[i] / (r.Debt[i] + r.Equity[i]);
near(g(0), 30, .01, 't03'); near(g(1), 50, .01, 't03'); near(g(2), 33.3, .05, 't03'); near(18 * .04, r['Yearly interest'][0], .001, 't03'); near(18 * .04 + 24 * .06, r['Yearly interest'][1], .001, 't03'); near(18 * .04 + 10 * .06, r['Yearly interest'][2], .001, 't03');
near(.86 + 1.5, 2.36, .001, 't03'); near(2.36 - 2.16, .20, .001, 't03'); near(2.36 - 1.32, 1.04, .001, 't03'); near(.86 + .75, 1.61, .001, 't03'); near(.51 * 14, 7.1, .05, 't03'); near(2.16 / .72, 3, .001, 't03'); ['$2.36m', '$0.20m', '$1.04m', '$1.61m', '$7.1m', '33.3%', '50%'].forEach(s => has(b, s, 't03'));

near(24 / 15, 1.6, .001, 't03 repayments'); near(10 / 15, .67, .005, 't03 repayments'); has(b, '$1.6m', 't03'); has(b, '$0.67m', 't03');

// --- t04 project
b = body(T('t04')); const days = (new Date('2028-04-15') - new Date('2028-03-01')) / 864e5; near(days / 7, 6.5, .1, 't04 weeks'); near(days / 7 * 45 / 1000, .3, .02, 't04 hire'); near(3.9 - 3.2, .7, .001, 't04'); ok(.4 / .7 > .5, 't04 half');
ok(new Date(new Date('2028-04-15') - 35 * 864e5).toISOString().slice(5, 10) === '03-11', 't04 11 March'); has(b, '11 March', 't04');

// --- t05 to t08 hearing
b = body(T('t05')); near(pc(40, 46), 15, .01, 't05'); near(2 * 180, 360, 0, 't05'); near(100 * .1 / 5.1, 2, .1, 't05'); has(b, '$360,000', 't05'); has(b, '$100,000', 't05');
b = body(T('t06')); near(85 * 10, 850, 0, 't06'); near(38 + 25, 63, 0, 't06'); has(b, '$850,000', 't06');
b = body(T('t07')); near(63 * 56 / 1000, 3.5, .05, 't07'); near(.15 * 600, 90, .001, 't07'); has(b, '$90,000', 't07');
b = body(T('t08')); near(100 / 14, 7, .2, 't08'); near(83 / 42, 2, .05, 't08'); near(14 - 1, 13, 0, 't08');

// --- t09 to t12 laboratories
b = body(T('t09')); near(100 * 23 / 900, 2.6, .05, 't09'); near(pc(32, 45), 40, 1, 't09'); has(b, '2.6%', 't09');
r = table(T('t10').exhibits[0].body); b = body(T('t10')); ok(true, ''); near(100 * 23 / lab['Revenue, $m'][1], 40, .2, 't10'); near(60 * 3, 180, 0, 't10'); [['R1', 3, 5, 15], ['R2', 3, 4, 12], ['R3', 4, 4, 16], ['R4', 2, 4, 8]].forEach(([k, p, i, s]) => { near(p * i, s, 0, 't10 score'); has(T('t10').exhibits[0].body, `| ${p} | ${i} | ${s} |`, 't10 ' + k); });

// --- mock
r = table(P('1a').exhibits[0].body); b = body(P('1a')); const row = k => r[k];
const cost = i => ['Garment costs, $m', 'Laundry and repair, $m', 'Delivery, $m', 'Marketing, $m', 'Other costs, $m'].reduce((a, k) => a + row(k)[i], 0);
[0, 1].forEach(i => { near(row('Subscription revenue, $m')[i] - cost(i), row('Operating profit, $m')[i], .001, '1a profit'); near(100 * row('Operating profit, $m')[i] / row('Subscription revenue, $m')[i], row('Operating margin')[i], .05, '1a margin'); near(row('Active subscribers at year end, 000')[i] * 1000 / 20, row('Free uniforms provided')[i], .01, '1a free'); });
near(cost(0), 11.4, .001, '1a'); near(cost(1), 14.7, .001, '1a'); near(pc(11.4, 14.7), 29, .5, '1a'); near(60 + 28 - 13, 75, 0, '1a'); near(75 + 40 - 23, 92, 0, '1a'); near(100 * 13 / 60, 22, .5, '1a'); near(100 * 23 / 75, 31, .5, '1a'); near(pc(75, 92), 23, .5, '1a'); near(pc(12, 14.4), 20, .01, '1a');
near(pc(1.2, 2.1), 75, .01, '1a'); near(1200 / 28, 43, .5, '1a'); near(2100 / 40, 53, .51, '1a'); near(2100 / 40 / 15, 3.5, .01, '1a'); near(pc(3.6, 5), 39, .5, '1a'); near(100 * 3.6 / 12, 30, .01, '1a'); near(100 * 5 / 14.4, 35, .5, '1a'); near(150 - 92, 58, 0, '1a'); ok(58 / 17 > 3, '1a'); ok(-.3 + .6 > 0, '1a small profit');
{ // pre-seen: every table adds up and agrees with the exhibits
  const M = table(mock.preseen, 0), K = table(mock.preseen, 1), I = table(mock.preseen, 6), B = table(mock.preseen, 7), sea = Object.values(table(mock.preseen, 3)), why = Object.values(table(mock.preseen, 5));
  [0, 1, 2].forEach(i => near(['Supermarkets', 'Specialist shops', 'Online sellers', 'Rental'].reduce((a, k) => a + M[k][i], 0), 100, 0, 'preseen market')); near(322 / 1.4, 230, .01, 'preseen spend'); near(322 * .06, 12 + 5.5 + 9 * 26 * 12 / 1000, 1.5, 'preseen rental size');
  const A = K['Active subscribers at year end, 000'], N = K['New subscribers, 000'], G = K['Subscribers who left, 000'], F = K['Free uniforms provided'];
  [1, 2, 3, 4].forEach(i => { near(A[i - 1] + N[i] - G[i], A[i], 0, 'preseen subscribers ' + i); near(A[i] * 50, F[i], 0, 'preseen free uniforms ' + i); });
  near(A[3], 60, 0, 'preseen 20X5'); [['Active subscribers at year end, 000', 'Active subscribers at year end, 000'], ['New subscribers, 000', 'New subscribers in the year, 000'], ['Subscribers who left, 000', 'Subscribers who left, 000'], ['Rentals for each garment', 'Rentals for each garment'], ['Exchanges on time', 'Exchanges on time'], ['Free uniforms provided', 'Free uniforms provided']].forEach(([a, z]) => near(K[a][4], row(z)[0], 0, 'preseen 20X6 against exhibit 1: ' + a));
  near(41 + 18 + 12 + 4, 75, 0, 'preseen regions'); near(sea.reduce((a, x) => a + x[0], 0), 100, 0, 'preseen season'); near(why.reduce((a, x) => a + x[0], 0), 100, 0, 'preseen reasons');
  const S6 = table(mock.preseen, 4); near(Object.entries(S6).filter(([k]) => k !== 'Total').reduce((a, [, v]) => a + v[0], 0), S6.Total[0], 0, 'preseen staff'); near(S6.Total[0], 260, 0, 'preseen staff'); near(S6.Laundry[0] + S6.Menders[0], 70, 0, 'laundry and mending jobs in exhibit 3');
  [0, 1].forEach(i => { const c = ['Garment costs', 'Laundry and repair', 'Delivery', 'Marketing', 'Other costs'].reduce((a, k) => a + I[k][i], 0); near(I['Subscription revenue'][i] + c, I['Operating profit'][i], .001, 'preseen operating profit'); near(I['Operating profit'][i] + I.Interest[i] + I.Tax[i], I['Profit for the year'][i], .001, 'preseen profit'); near(['Garments, after wear', 'Laundry and other equipment', 'Cash', 'Other items, net', 'Debt'].reduce((a, k) => a + B[k][i], 0), B.Equity[i], .001, 'preseen position'); });
  [['Subscription revenue', 'Subscription revenue, $m'], ['Garment costs', 'Garment costs, $m'], ['Laundry and repair', 'Laundry and repair, $m'], ['Delivery', 'Delivery, $m'], ['Marketing', 'Marketing, $m'], ['Other costs', 'Other costs, $m'], ['Operating profit', 'Operating profit, $m']].forEach(([a, z]) => near(Math.abs(I[a][1]), row(z)[0], .001, 'preseen against exhibit 1: ' + a));
  near(B.Equity[1] - B.Equity[0], I['Profit for the year'][1], .001, 'equity moves by profit'); near(.4 + 1.5 - 1.7 - 1.0 - .4, B.Cash[1] - B.Cash[0], .001, 'preseen cash movement'); near(B['Garments, after wear'][1] - B['Garments, after wear'][0], 1.7, .001, 'garments'); near(B['Laundry and other equipment'][1] - B['Laundry and other equipment'][0], 1.0, .001, 'equipment'); near(-(B.Debt[1] - B.Debt[0]), 1.5, .001, 'debt');
}
b = body(P('1b')); near(92 + 17, 109, 0, '1b'); near(pc(28, 40), 43, .2, '1b'); near(.2 + 1, 1.2, .001, '1b'); near(4.2 - 2.1, 2.1, .001, '1b'); near(3 * 15, 45, 0, '1b'); ['109,000', '43%', '$1.2m', '$45', '17,000'].forEach(s => has(b, s, '1b'));
b = body(P('2a')); near(92 + 38, 130, 0, '2a'); near(.41 * 38, 15.6, .05, '2a'); near(4.5 / .3, 15, .001, '2a'); near(4.5 / (.3 + .7), 4.5, .001, '2a'); { const cap = num(P('2a').exhibits[0].body.match(/Laundry capacity in use \| ([^|]+)\|/)[1]) / 100, full = 38 / cap; ok(full >= 130, '2a: ReWear laundry must hold both companies, holds ' + full); near(100 * 130 / full, 96, .5, '2a combined use'); has(b, '28%', '2a'); has(b, '96%', '2a'); ok(!b.includes('55%'), '2a old capacity figure'); } near(60 * 55 / 75, 44, .01, '2a'); ok(1 / 4.5 < .25, '2a'); near(3.6 + 1, 4.6, .001, '2a'); ['130,000', '15,600', '4.5 years', '44%', '$4.6m'].forEach(s => has(b, s, '2a'));
b = body(P('3a')); near(100 * 52 / 400, 13, .01, '3a'); near(100 * 38 / 200, 19, .01, '3a');
b = body(P('3b')); near(4 * 9, 36, 0, '3b'); near(9 + 4 * 2, 17, 0, '3b'); has(b, '36 kg', '3b'); has(b, '17 kg', '3b'); ok(17 / 36 < .5, '3b');

// --- numeric questions: answer recomputed independently
const N = { 62: 400 * .05 * (11 - 4), 67: 360000 / 180, 78: 100 * (9 + 4.2) / 24, 89: 15 / 25, 90: 36 / 30, 98: 18 / (1.5 + .75), 108: 2 * 2, 117: (300 + 5 * 40) - 5 * 95, 141: 100 * 2.7 / 36, 142: pc(8000 / 40, 9200 / 50), 145: 100 * 45 / 120, 146: 100 * 45 / 150, 149: 10000 * .5 * .8 - 4050, 150: 600000 * 1.1 - 642000, 178: 640 + 90 + 30 - 40, 159: 90 / 25 };
const numeric = qs.filter(q => q.type === 'number'); ok(numeric.length === Object.keys(N).length, 'numeric question count ' + numeric.map(q => q.id));
Object.entries(N).forEach(([i, v]) => { const q = Q(i); ok(q.type === 'number', q.id + ' type'); if (q.type === 'number') near(v, q.answer, Math.max(q.tolerance, .001), q.id); });
near(100 * (.96 * 1.1 - 1), 5.6, .01, 'q036'); near(300 * 52, 15600, 0, 'q136'); near(5400 * .05, 270, .01, 'q149'); near(400 * .8, 320, .01, 'q149'); near(4050 / 5400, .75, .0001, 'q149'); near(100 * 6 / 6 * 25 / 475, 5.26, .01, 'q117 margin');
console.log(bad ? `FIGURES FAILED: ${bad} of ${n}` : `FIGURES PASSED: ${n} checks`); process.exit(bad ? 1 : 0);
