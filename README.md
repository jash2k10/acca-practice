# Working Papers: ACCA practice

A static study site. First exam: Strategic Business Leader (SBL), June 2027 syllabus. No server, no dependencies, no external requests.

- `npm run validate` checks content, marks, syllabus coverage and figures
- `npm run build` writes `dist/index.html` (one self-contained file) and the blind files for a tester
- `npm test` drives the built page in Chromium at 360x740 and 1280x800. Needs Playwright (`NODE_PATH` may need to point at it)

## Content

`content/<exam>/*.json` is the source of truth. Ids never change and are never reused, because saved progress refers to them. The order in which `steps` are stored is the right order. Option order is stored, and the page shuffles it on repeat attempts. Skills marks are data on each task (`skills: [{skill, marks}]`), so an exam with other splits needs no engine change.

`tools/figures.js` recomputes SBL figures from the exhibit tables. If you change a number, update that script too.

## Adding an exam

1. Create `content/<exam>/meta.json` and `guide.json` (copy SBL and edit: areas, outcomes, skills, sittings, expected counts).
2. Add the other five JSON files. `tools/import.js` can create them from plain-text drafts; its parser shows the format.
3. Run validate and build. An exam picker appears once there are two exams. Page text that names SBL facts (About, Mock) needs a review for the new exam.

Progress is saved in localStorage under `acca-practice:v1`, separately for each exam. Several tabs may be open: `merge()` in `src/app.js` combines changes before each write. Typed text records which tab edits it has seen (`vc`). If two tabs changed the same answer without seeing each other, the second version is kept in `other` and shown to the learner. A reset or import raises `epoch`, which replaces the data in every tab.

## Rules that the validator enforces

- Each card has 4 to 6 questions, and they practise every outcome listed on the card.
- The right reply to a scepticism question, and any scepticism model answer, contains no question. ACCA's examiners give no marks for questions.
- The mock pre-seen has 2,300 to 2,800 words. `tools/figures.js` checks that its tables add up and agree with the exhibits.
- Sitting dates in `meta.json` come from ACCA's exam timetable. Check them there before each session.
