/* Drives the built page in a real browser. Run: node test/e2e.js [screenshotDir]
 * Needs Playwright (npm i -g playwright, or set NODE_PATH). */
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), assert = require('assert');
const url = 'file://' + path.join(__dirname, '..', 'dist', 'index.html'), shots = process.argv[2]; if (shots) fs.mkdirSync(shots, { recursive: true });
const C = f => require('../content/sbl/' + f + '.json'); const Q = C('questions'), T = C('tasks'), M = C('mocks')[0], CARDS = C('cards');
const KEY = 'acca-practice:v1'; let passed = 0; const ok = (c, m) => { assert(c, m); passed++; };
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['mobile', { width: 360, height: 740 }], ['desktop', { width: 1280, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, acceptDownloads: true, hasTouch: name === 'mobile' }); const p = await ctx.newPage(); const problems = [], net = [];
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); }); p.on('pageerror', e => problems.push('pageerror ' + e)); p.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) net.push(r.url()); });
    const flow = async w => { const o = await p.evaluate(() => { const W = document.documentElement.clientWidth; return { d: document.documentElement.scrollWidth - W, bad: [...document.querySelectorAll('main *')].filter(e => e.offsetParent && !e.closest('.tw,.tabs,.vh') && e.getBoundingClientRect().right > W + 1).slice(0, 3).map(e => e.className + ':' + e.textContent.slice(0, 40)) }; }); ok(o.d <= 0 && !o.bad.length, `${name} overflow on ${w}: ${JSON.stringify(o)}`); };
    const shot = async n => shots && p.screenshot({ path: `${shots}/${name}-${n}.png`, fullPage: false }); const full = async n => shots && p.screenshot({ path: `${shots}/${name}-${n}.png`, fullPage: true });
    const nav = async h => { await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(40); }; const state = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)).exams.sbl, KEY); const t = n => p.locator(`[data-t="${n}"]`);
    await p.goto(url); await flow('home'); await full('home-first');

    // every card
    for (const c of CARDS) { await nav('#/card/' + c.id); ok((await p.locator('h1').innerText()).replace('’', "'") === c.title, 'card ' + c.id); await flow(c.id); if (c.id === 'sbl-c16') await full('card'); }

    // every question, answered wrong then right
    const answer = async (q, right) => {
      if (q.options) { const want = right ? q.options.filter(o => o.correct) : q.type === 'multi' ? [q.options.find(o => o.correct), q.options.find(o => !o.correct)] : [q.options.find(o => !o.correct)]; for (const o of want) await p.locator(`[data-oid="${o.id}"] input`).check(); }
      else if (q.items) for (const [i, it] of q.items.entries()) await p.locator(`[data-iid="${it.id}"] select`).selectOption(right || i ? it.answer : q.targets.find(x => x !== it.answer));
      else if (q.steps) { const ids = () => p.locator('.steps li').evaluateAll(l => l.map(x => x.dataset.sid)); if (right) for (let k = 0; k < q.steps.length; k++) { let a = (await ids()).indexOf(q.steps[k].id); while (a > k) { await p.locator(`[data-sid="${q.steps[k].id}"] button`).first().click(); a--; } } else ok((await ids()).join() !== q.steps.map(s => s.id).join(), 'order starts solved ' + q.id); }
      else await p.locator('.numin input[type=text]').fill(String(right ? q.answer : q.commonErrors[0].value));
      await t('check').click(); ok((await p.locator('.fb h2').innerText()) === (right ? 'Right' : 'Not this time'), `${q.id} ${right}`);
    };
    const session = (ids) => p.evaluate(([k, ids]) => { const s = JSON.parse(localStorage.getItem(k)); s.exams.sbl.session = { kind: 'practice', title: 'Test', ids, i: 0, res: {} }; localStorage.setItem(k, JSON.stringify(s)); }, [KEY, ids]);
    await nav('#/'); const seen = {};
    for (const right of [false, true]) {
      await session(Q.map(q => q.id)); await p.goto('about:blank'); await p.goto(url + '#/session');
      for (const [i, q] of Q.entries()) { if (!right && i === 0) { await t('check').click(); ok((await p.locator('[role=alert]').innerText()).length > 5, 'empty answer message'); } await answer(q, right); const n = await p.locator('.q .why').count(); if (q.options) ok(n === q.options.length, 'explanations ' + q.id); await flow(q.id);
        if (!right && !seen[q.type]) { seen[q.type] = 1; await full('q-' + q.type); if (i % 3 === 0) await p.locator('.fb input[type=radio]').first().check({ force: true }); }
        if (!right && i === 5) { await p.reload(); ok((await p.locator('main').innerText()).includes('Question 7 of 160'), 'reload keeps place'); continue; }
        await t('nextq').click(); }
      ok((await t('score').innerText()).startsWith((right ? 160 : 0) + ' of 160'), 'set score');
    }
    let s = await state(); ok(Object.keys(s.q).length === 160 && s.log.length === 160, 'records'); ok(Object.values(s.q).every(r => r.ok && r.n === 2 && Math.abs(r.due - r.last - 2 * 864e5) < 6e7), 'missed return after about 2 days');
    // spaced return: 2 -> 7 -> 21 -> finished
    for (const gap of [7, 21, 0]) { await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.exams.sbl.q['sbl-q001'].due = Date.now() - 1000; localStorage.setItem(k, JSON.stringify(s)); }, KEY); await session(['sbl-q001']); await p.goto('about:blank'); await p.goto(url + '#/session'); await answer(Q[0], true); const r = (await state()).q['sbl-q001']; ok(gap ? Math.round((r.due - r.last) / 864e5) === gap : r.due === 0, 'gap ' + gap); await t('nextq').click(); }
    await nav('#/log'); await flow('log'); await shot('log'); await nav('#/topics'); await flow('topics'); await nav('#/practice'); await flow('practice'); await shot('practice');
    await p.locator('select[name=area]').selectOption('G'); await p.locator('select[name=type]').selectOption('number'); ok((await t('count').innerText()).startsWith(Q.filter(q => q.type === 'number' && CARDS.find(c => c.id === q.card).area === 'G').length + ' '), 'filter'); 

    // daily session
    await nav('#/'); await t('daily').click(); await p.waitForTimeout(50); ok((await p.locator('main').innerText()).includes('of 10'), 'daily has ten'); await nav('#/'); ok((await t('next').innerText()) === 'Continue', 'continue offered');
    for (let i = 0; i < 10; i++) { await nav('#/session'); const id = (await state()).session; const q = Q.find(x => x.id === id.ids.find(z => !(z in id.res))); await answer(q, i % 3 > 0); await t('nextq').click(); }
    await nav('#/'); ok((await p.locator('main').innerText()).includes('Done for today'), 'daily done'); await flow('home2'); await full('home-later');

    // all written tasks open; one completed
    for (const x of T) { await nav('#/task/' + x.id); ok(await t('revealanyway').isVisible(), 'model locked ' + x.id); ok(!(await p.locator('main').innerText()).includes('Mark your answer'), 'locked'); for (let k = 0; k < 3; k++) { await t('ex' + k).click(); await flow(x.id + ' ex' + k); } }
    await nav('#/tasks'); await flow('tasks'); await full('tasks'); await nav('#/task/sbl-t02'); if (name === 'mobile') await p.getByRole('tab', { name: 'Answer', exact: true }).click(); await shot('task'); await t('hint').click(); ok(await p.locator('.hints li').count() === 1, 'one hint'); await t('hint').click(); ok(await p.locator('.hints li').count() === 2, 'two hints');
    await p.locator('#ans').fill('Dear Peter. ' + 'Residents rely on the offices for tickets. '.repeat(8)); await p.waitForTimeout(1300); ok(/^23:|^30:|^31:/.test(await t('clock').innerText()), 'clock ' + await t('clock').innerText()); await p.reload(); ok((await p.locator('#ans').inputValue()).startsWith('Dear Peter'), 'draft kept'); await p.waitForTimeout(100);
    await t('compare').click(); await flow('task marking'); const t2 = T.find(x => x.id === 'sbl-t02'); await t('savemark').click(); ok((await p.locator('main').innerText()).includes('Still to mark'), 'marking must be complete');
    for (const [i, k] of t2.checklist.entries()) await p.locator(`[data-k="${k.id}"] input[value="${i % 3}"]`).check({ force: true }); await p.locator('[data-t=bands] input').nth(2).check(); ok((await t('total').innerText()) === '8.66 of 16', 'total ' + await t('total').innerText()); await full('task-marking'); await t('savemark').click(); ok((await t('result').innerText()).includes('6 technical and 2.66'), 'saved'); await p.reload(); ok(await t('result').isVisible(), 'result kept');
    await nav('#/task/sbl-t05'); await t('revealanyway').click(); await t('yes').click(); ok((await p.locator('main').innerText()).includes('Model answer and marking'), 'reveal by choice');

    // mock
    await nav('#/mock'); await flow('mock'); await shot('mock'); await t('preseen').click(); await p.waitForTimeout(50); await flow('preseen'); await full('preseen'); await nav('#/mock'); await t('mockstart').click(); await p.waitForTimeout(50); await t('resume').click(); await p.waitForTimeout(1200); ok(/^3:14:5\d/.test(await t('clock').innerText()), 'mock clock');
    if (name === 'mobile') await p.getByRole('tab', { name: 'Answer', exact: true }).click();
    for (const n of [1, 2, 3]) { await t('task' + n).click(); if (name === 'mobile') await p.getByRole('tab', { name: 'Answer', exact: true }).click(); for (const x of M.parts.filter(y => y.taskNo === n)) await p.locator('#a' + x.id).fill('My answer to ' + x.part + ' covers growth and cost.'); await flow('mock task ' + n); if (n === 1) await shot('mock-run'); }
    await t('pause').click(); ok(!(await p.locator('textarea').count()), 'hidden while paused'); const c1 = await t('clock').innerText(); await p.waitForTimeout(1300); ok(c1 === await t('clock').innerText(), 'clock stops'); await p.reload(); ok((await t('clock').innerText()) === c1, 'mock clock kept'); await t('resume').click(); if (name === 'mobile') await p.getByRole('tab', { name: 'Answer', exact: true }).click(); ok((await p.locator('#asbl-m1-3b').inputValue()).includes('3b'), 'mock answers kept');
    await t('submit').click(); await t('yes').click(); await p.waitForTimeout(50); await t('finish').click(); ok((await p.locator('main').innerText()).includes('Still to finish'), 'mock marking check'); let exp = 0;
    for (const x of M.parts) { for (const [i, k] of x.checklist.entries()) { const v = i % 2 ? 1 : k.marks; exp += v; await p.locator(`[data-k="${k.id}"] input[value="${v}"]`).check({ force: true }); } await p.locator(`[data-part="${x.id}"] [data-t=bands] input`).nth(1).check(); exp += 1.33; } await flow('mock mark'); await t('finish').click(); await p.waitForTimeout(50); ok((await t('mockresult').innerText()).startsWith(`${Math.round(exp * 100) / 100} of 100`), 'mock total ' + exp); await flow('mock results'); await full('mock-results');

    // export, reset, import
    await nav('#/progress'); await flow('progress'); const before = await p.evaluate(k => localStorage.getItem(k), KEY); const [d] = await Promise.all([p.waitForEvent('download'), t('export').click()]); const f = path.join(require('os').tmpdir(), name + '-progress.json'); await d.saveAs(f);
    await t('reset').click(); await t('yes').click(); ok(Object.keys((await state()).q).length === 0, 'reset'); const badf = f + '.bad.json'; fs.writeFileSync(badf, '{"x":1}'); await t('import').setInputFiles(badf); await p.waitForTimeout(100); ok((await t('iomsg').innerText()).includes('not a progress file'), 'bad import refused'); await t('import').setInputFiles(f); await t('yes').click(); await p.waitForTimeout(50); ok(await p.evaluate(k => localStorage.getItem(k), KEY) === before, 'import restores everything');
    for (const r of ['technique', 'about', 'more', 'nothing']) { await nav('#/' + r); await flow(r); if (r !== 'nothing') await full(r); }
    await nav('#/progress'); await t('theme').selectOption('dark'); for (const r of ['', 'topics', 'task/sbl-t02', 'card/sbl-c23']) { await nav('#/' + r); await shot('dark-' + (r.replace(/\//g, '-') || 'home')); }
    // contrast of text in both themes
    for (const th of ['light', 'dark']) { await nav('#/progress'); await t('theme').selectOption(th); const low = await p.evaluate(() => { const st = getComputedStyle(document.documentElement), hex = v => { v = st.getPropertyValue('--' + v).trim(); if (v.length === 4) v = '#' + [...v.slice(1)].map(c => c + c).join(''); return [1, 3, 5].map(i => parseInt(v.substr(i, 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); }, L = v => { const [r, g, b] = hex(v); return .2126 * r + .7152 * g + .0722 * b; }, cr = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }; return [['ink', 'paper'], ['ink', 'sheet'], ['muted', 'paper'], ['muted', 'sheet'], ['muted', 'wash'], ['muted', 'bad-wash'], ['accent', 'paper'], ['accent', 'sheet'], ['accent', 'wash'], ['accent-ink', 'accent'], ['good', 'good-wash'], ['good', 'sheet'], ['bad', 'bad-wash'], ['bad', 'sheet'], ['bad', 'paper'], ['amber', 'sheet'], ['ink', 'amber-wash'], ['margin', 'sheet']].map(([a, c]) => [a + '/' + c, +cr(a, c).toFixed(2)]).filter(x => x[1] < 4.5); }); ok(!low.length, th + ' contrast ' + JSON.stringify(low)); }

    // keyboard only: answer one question
    await session([Q[0].id]); await p.goto('about:blank'); await p.goto(url + '#/session'); for (let i = 0; i < 40 && !(await p.evaluate(() => document.activeElement.type === 'radio')); i++) await p.keyboard.press('Tab'); await p.keyboard.press('Space'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); ok(await t('fb').isVisible(), 'keyboard answer'); await p.keyboard.press('Tab');
    ok(!problems.length, 'console: ' + problems.join('; ')); ok(!net.length, 'network: ' + net); await ctx.close();

    // storage blocked
    const c2 = await b.newContext({ viewport: vp }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(String(e))); await p2.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })); await p2.goto(url); ok(await p2.locator('.notice').isVisible(), 'blocked notice'); await p2.locator('[data-t=next]').click(); await p2.locator('[data-t=cardq]').click(); await p2.locator('.opt input').first().check(); await p2.locator('[data-t=check]').click(); ok(await p2.locator('.fb').isVisible() && !e2.length, 'works without storage'); await c2.close();
    console.log(name, 'ok');
  }
  await b.close(); console.log(`E2E PASSED: ${passed} assertions`);
})().catch(e => { console.error('E2E FAILED:', e.message); process.exit(1); });
