// node test/subject_pages.test.js — from the review of a real 50-question physiology quiz (76 slides):
//  1) a question's wrong option was right by another slide (a table twenty slides earlier, in other words) the checker never saw: two right answers went out;
//  2) a reviewer called the source sentence «garbled» and still passed the question as minor - its key was wrong;
//  3) a corrected explanation ended in a note about what «the explanation should» say, shown to the student.
// (The lecture here is invented: the same shapes, other facts.)
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const filler = (n) => `Topic ${n}\nThe secretion of this gland rises with the stimulus ${n}.\nIts secretion falls in the fasting state.`;
const PAGES = { d1p1: 'Hormone table\nRenin - juxtaglomerular cells - converts angiotensinogen.\nAngiotensin II - stimulates aldosterone secretion and thirst; constricts arterioles.' };
for (let i = 2; i <= 8; i++) PAGES['d1p' + i] = filler(i);
PAGES.d1p9 = 'Control of sodium reabsorption\n1. Angiotensin II stimulates sodium reabsorption in the proximal tubule.\n2. Sympathetic nerves increase renin release.';
const STEM = 'Angiotensin II is infused into the renal artery. Which process does it stimulate directly in the kidney?';
const OPTS = ['Sodium reabsorption in the proximal tubule', 'Release of aldosterone', 'Conversion of angiotensinogen', 'Renin release by sympathetic nerves'];
(async () => {
  { // 1a) THE PAGES THAT NAME THE STEM'S SUBJECT are shown to the checker: «angiotensin» is on two slides - the table is added; «secretion» is on every slide - nothing for it
    const items = [{ id: 'q1', c: { stem: STEM, options: OPTS, correct_index: 0 }, s: { pages: ['d1p9'] } }];
    const pgs = { d1p9: PAGES.d1p9 }; const n = E._subjectPages(items, PAGES, pgs, 2);
    assert.strictEqual(n, 1); assert.deepStrictEqual(Object.keys(pgs).sort(), ['d1p1', 'd1p9'], 'the table slide joins the slot\'s slide');
    const common = [{ id: 'q2', c: { stem: 'Which secretion falls in the fasting state?', options: OPTS, correct_index: 0 }, s: { pages: ['d1p2'] } }];
    const p2 = { d1p2: PAGES.d1p2 }; assert.strictEqual(E._subjectPages(common, PAGES, p2, 2), 0, 'a word on most slides names no subject'); assert.deepStrictEqual(Object.keys(p2), ['d1p2']);
    const big = { ...PAGES, d1p1: 'x'.repeat(3000) + ' angiotensin II raises thirst. ' + 'y'.repeat(3000) }; const pg3 = { d1p9: PAGES.d1p9 }; E._subjectPages(items, big, pg3, 2);
    assert(pg3.d1p1 && pg3.d1p1.length < 1000 && pg3.d1p1.includes('angiotensin II raises thirst'), 'a long page is shown around the word');
    console.log('1a) the checker also sees the slides that name a rare word of the stem (the table twenty slides away); a common word adds nothing');
  }
  { // 1b) IN A RUN: the blind check of the question carries the table slide, so «also correct» can be found - and the question is written again
    let verifyPrompts = [], drafts = 0;
    const plan = { slots: [{ slot: 1, qtype: 'application', objective: 'o1', objective_id: 'o1', pages: ['d1p9'], difficulty: 'medium' }], requested: 1 };
    const llm = { async json(task, sys, prompt) { await sleep(2);
      if (task === 'generate') { drafts++; const opts = drafts === 1 ? OPTS : [OPTS[0], 'Secretion in the fasting state', OPTS[2], OPTS[3]];
        return { questions: [{ slot: 1, stem: STEM, options: opts, correct_index: 0, explanation: 'Angiotensin II stimulates sodium reabsorption in the proximal tubule; the other options are not its direct renal action here.', purpose: 'action', evidence: [{ page: 'd1p9', quote: 'Angiotensin II stimulates sodium reabsorption in the proximal tubule.' }] }] }; }
      if (task === 'verify') { verifyPrompts.push(prompt); const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON')));
        return { results: qs.map((q) => { const both = /aldosterone secretion and thirst/.test(prompt) && q.options.includes(OPTS[1]);
          return both ? { id: q.id, chosen_index: 0, answerable_from_source: true, single_best_answer: false, sufficient_data: true, flaws: ['Aldosterone release is also stimulated by angiotensin II per the hormone table'], severity: 'decisive', weak_options: [{ index: q.options.indexOf(OPTS[1]), why: 'also_correct' }] }
            : { id: q.id, chosen_index: q.options.indexOf(OPTS[0]), answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' }; }) }; }
      const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON')));
      return { results: it.map((x) => ({ id: x.id, explanation_supported: true, contradicts_source: false })) }; } };
    const r = await E.generate(llm, plan, Object.entries(PAGES).map(([ref, text], i) => ({ ref, text, doc_id: 'd', page_no: i + 1 })), { language: 'en', external_mode: 'source_only' }, () => {}, { concurrency: 1 });
    assert(/aldosterone secretion and thirst/.test(verifyPrompts[0]), 'the first check carried the table slide');
    assert.strictEqual(r.accepted.length, 1); assert(!r.accepted[0].options.includes(OPTS[1]), 'the question with two right answers did not go out');
    assert(drafts >= 2, 'it was written again');
    console.log('1b) in a run: the check sees the table, the question with two right answers is written again');
  }
  { // 2) A SOURCE SAID TO BE GARBLED DECIDES; other remarks stay minor
    const c = { stem: 'Through how many nerves?', options: ['Three', 'Four', 'Five', 'Six'], correct_index: 2, qtype: 'mechanisms' };
    const base = { chosen_index: 2, answerable_from_source: true, single_best_answer: true, sufficient_data: true, severity: 'minor' };
    const sev = (f) => E._judge({ ...base, flaws: [f] }, c, { external_mode: 'source_only' }).filter((x) => x.code === 'verifier_flaw').map((x) => x.severity)[0];
    assert.strictEqual(sev("Source text is garbled (lists '5 nerves' then 9, 10), but the count of five is stated"), 'decisive');
    assert.strictEqual(sev('The slide sentence is scrambled across lines'), 'decisive');
    assert.strictEqual(sev('Garbled text on the page makes the list unclear'), 'decisive');
    assert.strictEqual(sev('Option 2 is slightly longer than the others'), 'minor');
    assert.strictEqual(sev('The stem says mainly while the source says entirely'), 'minor');
    assert(!E._GARBLED.test('The options are out of order') && !E._GARBLED.test('A broken bone heals by callus'), 'not about the source text');
    console.log('2) «the source text is garbled / scrambled» rejects the question; other remarks stay minor');
  }
  { // 3) AN EXPLANATION SPEAKS OF THE SUBJECT, never of itself
    assert.strictEqual(E._metaFree('Salivary flow is set by nerves alone. Both divisions raise it. The source does not cover hormones here, so the explanation should only state why the key is right.'),
      'Salivary flow is set by nerves alone. Both divisions raise it.');
    const ok = 'The correct explanation is that the valve closes when pressure reverses. An explanation based on gravity does not fit the lecture.';
    assert.strictEqual(E._metaFree(ok), ok, 'the word «explanation» about the subject (a question about explanations) stays');
    assert.strictEqual(E._metaFree('The explanation must name the receptor.'), '', 'a note only: nothing left (the caller keeps what it had)');
    console.log('3) a sentence about what «the explanation should» say is dropped; «the correct explanation is…» stays');
  }
  console.log('subject pages ok');
})().catch((e) => { console.error(e); process.exit(1); });
