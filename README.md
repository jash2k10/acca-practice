# Working Papers: ACCA practice

Play page: https://jash2k10.github.io/acca-practice/

A static study site. Independent study aid, not affiliated with or endorsed by ACCA. Questions were written by an AI and checked by a separate AI, not by a qualified examiner. First exam: Strategic Business Leader (SBL), June 2027 syllabus. No server, no dependencies, no external requests.

- `npm run validate` checks content, marks, syllabus coverage and figures
- `docs/index.html` is the live page (GitHub Pages). After a build, copy `dist/index.html` over it to release
- `npm run build` writes `dist/index.html` (one self-contained file) and the blind files for a tester
- `npm test` drives the built page in Chromium at 360x740 and 1280x800. Needs Playwright (`NODE_PATH` may need to point at it)

## Content

`content/<exam>/*.json` is the source of truth. Ids never change and are never reused, because saved progress refers to them. The order in which `steps` are stored is the right order. Option order is stored, and the page shuffles it on repeat attempts. Skills marks are data on each task (`skills: [{skill, marks}]`), so an exam with other splits needs no engine change.

`tools/figures.js` recomputes SBL figures from the exhibit tables. If you change a number, update that script too.

Teaching text sits beside the questions:

- `explanations.json`: one entry for each question id: `idea`, `reasoning` (steps; the working, for number questions), `exam`, `remember` and an optional `note`. Number questions no longer carry their own `explanation` field; if you use `tools/import.js` for them, move that text here.
- `chapters.json`: chapters A to H, and I for professional skills. Section ids are link targets, so do not change them.
- `reading.json`: outside pages, each opened and confirmed on the `checked` date. `not` lists questions that a page does not suit. Add a page only after you have opened it. A question with no suitable page shows its syllabus code only.

A session keeps an unchecked choice or an open explanation in `session.cur`, so a learner can read a chapter and come back to the same place. Sessions saved without it still load.

## Adding an exam

1. Create `content/<exam>/meta.json` and `guide.json` (copy SBL and edit: areas, outcomes, skills, sittings, expected counts).
2. Add the other JSON files. `tools/import.js` can create the first five from plain-text drafts; its parser shows the format.
3. Run validate and build. An exam picker appears once there are two exams. Page text that names SBL facts (About, Mock) needs a review for the new exam.

Progress is saved in localStorage under `acca-practice:v1`, separately for each exam. Several tabs may be open: `merge()` in `src/app.js` combines changes before each write. Typed text records which tab edits it has seen (`vc`). If two tabs changed the same answer without seeing each other, the second version is kept in `other` and shown to the learner. A reset or import raises `epoch`, which replaces the data in every tab.

## Rules that the validator enforces

- Each card has 4 to 6 questions, and they practise every outcome listed on the card.
- The right reply to a scepticism question, and any scepticism model answer, contains no question. ACCA's examiners give no marks for questions.
- Each question has every part of its explanation, within the word limits in `meta.json` (`expected.explain`). No two explanations share more than 15% of their five-word phrases, and no sentence appears twice.
- Sums written in explanations are recomputed, and the working ends at the keyed answer.
- Every chapter, section, card and reading link has a target.
- The mock pre-seen has 2,300 to 2,800 words. `tools/figures.js` checks that its tables add up and agree with the exhibits.
- Sitting dates in `meta.json` come from ACCA's exam timetable. Check them there before each session.
