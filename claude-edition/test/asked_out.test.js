// node test/asked_out.test.js — from the review of a real «7-CVS 2» quiz (50 questions from a 2,055-word lecture):
//  1) an explanation named an option by its place («so the first option is reversed») while the options are shown in another order (the student saw it last);
//  2) slides already asked out by accepted questions were written again and again (49 of 152 drafts refused as «repeats / gives away question N»).
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  { // 1) THE PLACE BECOMES THE OPTION'S WORDS (the draft is still in its writer's order)
    const cvs = ['Males have lower pressure than females', 'Pressure rises with body size', 'Pressure is higher in the elderly than in children', 'Pressure is higher in the lower limbs than the upper limbs'];
    assert.strictEqual(E._placeRefs('The lecture states Male > Female, so the first option is reversed. The other three are stated.', cvs, 'not_except'),
      'The lecture states Male > Female, so the option "Males have lower pressure than females" is reversed. The other three are stated.');
    assert.strictEqual(E._placeRefs('Option D is wrong: the limbs differ.', cvs, 'not_except'), 'The option "Pressure is higher in the lower limbs than the upper limbs" is wrong: the limbs differ.');
    assert.strictEqual(E._placeRefs('so the last statement is wrong.', ['a', 'b', 'c', 'The loop of Henle lies between the distal tubule and the collecting duct.'], 'not_except'), 'so the statement "The loop of Henle lies between the distal tubule and the collecting duct" is wrong.');
    assert.strictEqual(E._placeRefs('الخيار الأول خاطئ، والعبارة الأخيرة صحيحة.', ['أ١', 'ب٢', 'ج٣', 'د٤'], 'not_except'), 'الخيار «أ١» خاطئ، والعبارة «د٤» صحيحة.');
    // «the first statement» in a question of two-part options is half of the key, not an option: left as it is, and the explanation check is asked to word it again
    const half = 'The neural transmitter options reverse the first statement, and the fall in calcium options reverse the second.';
    assert.strictEqual(E._placeRefs(half, ['a', 'b', 'c', 'd'], 'best_answer'), half); assert(E._placeRef(half));
    assert.strictEqual(E._placeRefs('Choice a student makes; a first option of care.', ['a', 'b', 'c', 'd'], 'mechanisms'), 'Choice a student makes; a first option of care.', '«choice a» and «a first option» are not places');
    assert(E._placeRef('Options A and C swap the roles.') && E._placeRef('the first two options swap') && !E._placeRef('This option names the key.') && !E._placeRef('The other three options are stated.'));
    console.log('1a) «the first option» / «option D» / «the last statement» (EXCEPT) / «الخيار الأول» become the option\'s words; half of a two-part key is left for the check');
  }
  { // 1b) IN A REAL RUN: the writer names the key by its place; the quiz holds its words. A place it cannot resolve is sent to the explanation check, which words it again
    const pages = [{ ref: 'd1p1', text: 'Sex: Male > Female. Pressure rises with body size and with age.', doc_id: 'd', page_no: 1 }, { ref: 'd1p2', text: 'Pulse pressure is the difference between systolic and diastolic pressures.', doc_id: 'd', page_no: 2 }];
    const plan = { slots: [{ slot: 1, qtype: 'not_except', objective: 'o1', objective_id: 'o1', pages: ['d1p1'], difficulty: 'medium' }, { slot: 2, qtype: 'mechanisms', objective: 'o2', objective_id: 'o2', pages: ['d1p2'], difficulty: 'medium' }], requested: 2 };
    let notes = 0;
    const llm = { async json(task, sys, prompt) { await sleep(2);
      if (task === 'generate') return { questions: [
        { slot: 1, stem: 'Physiological factors that influence arterial blood pressure include all of the following EXCEPT:', options: ['Males have lower pressure than females', 'Pressure rises with body size', 'Pressure rises with age', 'Pulse pressure grows with sex'], correct_index: 0, explanation: 'The lecture states Male > Female, so the first option is reversed. Body size and age raise pressure.', purpose: 'factors', evidence: [{ page: 'd1p1', quote: 'Sex: Male > Female.' }] },
        { slot: 2, stem: 'A reading is 120/80 mmHg. What does the value of 40 mmHg obtained from it represent?', options: ['Pulse pressure', 'Mean arterial pressure', 'Diastolic pressure', 'Systolic pressure'], correct_index: 0, explanation: 'Pulse pressure is systolic minus diastolic, 120 - 80 = 40; the first two options differ from the others.', purpose: 'pulse', evidence: [{ page: 'd1p2', quote: 'Pulse pressure is the difference between systolic and diastolic pressures.' }] }] };
      if (task === 'verify') { const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON'))); return { results: qs.map((q) => ({ id: q.id, chosen_index: 0, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' })) }; }
      const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON')));
      assert(/naming an option by its place/.test(sys), 'the check is told that a place is not supported');
      return { results: it.map((x) => { if (!x.note) return { id: x.id, explanation_supported: true, contradicts_source: false }; notes++;
        return { id: x.id, explanation_supported: false, contradicts_source: false, corrected_explanation: 'Pulse pressure is systolic minus diastolic, 120 - 80 = 40 mmHg; mean arterial pressure and the readings themselves are other values.' }; }) }; } };
    const r = await E.generate(llm, plan, pages, { language: 'en', external_mode: 'source_only' }, () => {}, { concurrency: 1 });
    const by = Object.fromEntries(r.accepted.map((c) => [c.slot, c]));
    assert.strictEqual(r.accepted.length, 2);
    assert.strictEqual(by[1].explanation, 'The lecture states Male > Female, so the option "Males have lower pressure than females" is reversed. Body size and age raise pressure.');
    assert.strictEqual(notes, 1, 'only the place it could not resolve went to the check with a note'); assert(!E._placeRef(by[2].explanation), 'and the check worded it again: ' + by[2].explanation);
    assert.strictEqual(r.stats.place_named, 1);
    console.log('1b) in a run: «the first option» is saved as the option\'s words; «the first two options» is worded again by the explanation check');
  }
  { // 2) A PART ASKED OUT IS NOT CHASED: o1's slide holds one fact, the other slides six; once a question asks o1's fact, every other draft there is a repeat. With
    // one question where the others have two, o1 looked the least asked, and the refills went back to it (the real quiz: 15 of the 31 drafts of its second run
    // went back to such slides). After three such refusals (its section covered) the refills go elsewhere, and the next run of the quiz is told (refused_memo).
    // (Measured on this case: 9 drafts on o1's slide before, 5 now - its three planned slots and two early retries already out - for the same 25/25.)
    const W = ['Glucose', 'Membrane', 'Receptor', 'Enzyme', 'Ligand', 'Vesicle', 'Nucleus', 'Hormone', 'Antibody', 'Synapse', 'Capillary', 'Platelet'];
    const V = ['stabilises', 'amplifies', 'suppresses', 'transports', 'degrades', 'binds', 'activates', 'filters', 'recruits', 'modulates', 'synthesises', 'releases'];
    const N = ['sodium', 'calcium', 'oxygen', 'lactate', 'insulin', 'thyroxine', 'collagen', 'fibrin', 'myosin', 'cortisol', 'plasma', 'glucagon'];
    const T = ['alpha', 'beta', 'gamma', 'delta', 'kappa', 'sigma'];
    const line = (i, k) => `${W[i]}${T[k]} ${V[(i + k) % 12]} ${N[(i + 2 * k) % 12]} inside ${N[(i + 3 * k + 5) % 12]} tissue.`;
    const pages = Array.from({ length: 12 }, (_, i) => ({ ref: `d1p${i + 1}`, text: i === 0 ? line(0, 0) : [0, 1, 2, 3, 4, 5].map((k) => line(i, k)).join('\n'), doc_id: 'd', page_no: i + 1 }));
    const pool = pages.map((p, i) => ({ id: 'o' + (i + 1), statement: 'Fact ' + i, pages: [p.ref], section: 'S' + (i + 1), section_label: 'Topic ' + i, types: { basic_recall: { pages: [p.ref] }, understanding: { pages: [p.ref] } } }));
    let n = 0; const slots = []; pool.forEach((o, i) => { for (let k = 0; k < (i === 0 ? 3 : 2); k++) slots.push({ slot: ++n, qtype: 'basic_recall', objective: o.statement, objective_id: o.id, pages: o.pages, section_key: o.section, difficulty: 'easy' }); });
    const plan = { slots, requested: slots.length, pool }; const asked = {}; const noted = [];
    const llm = { async json(task, sys, prompt) { await sleep(3);
      if (task === 'generate') { const ss = JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n')));
        return { questions: ss.map((s) => { const ref = s.pages[0], i = +ref.slice(3) - 1, k = i === 0 ? 0 : Math.min(5, asked[ref] || 0); asked[ref] = (asked[ref] || 0) + 1; const text = line(i, k), term = W[i] + T[k];
          return { slot: s.slot, stem: 'Complete according to the lecture: ' + text.replace(term, '_____'), options: [term, 'distractorOne', 'distractorTwo', 'distractorThree'], correct_index: 0,
            explanation: 'الإجابة مبنية على نص المحاضرة: «' + text + '». الخيارات الأخرى لا تظهر.', purpose: 'p' + ref + 'k' + k, evidence: [{ page: ref, quote: text }] }; }) }; }
      if (task === 'verify') { const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON'))); return { results: qs.map((q) => ({ id: q.id, chosen_index: 0, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' })) }; }
      const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON'))); return { results: it.map((x) => ({ id: x.id, explanation_supported: true, contradicts_source: false })) }; } };
    const r = await E.generateToCount(llm, plan, pages, { language: 'en', external_mode: 'source_only' }, () => {}, { concurrency: 4, aiOnly: true, pipeline: true, served: 2,
      pageSection: Object.fromEntries(pages.map((p, i) => [p.ref, 'S' + (i + 1)])), onRefusedNote: (oid, qtype, out) => noted.push([oid, qtype, out]), hardUntil: () => Date.now() + 60000 });
    const drafts = Object.values(asked).reduce((a, b) => a + b, 0);
    console.log(`2) accepted ${r.accepted.length}/25; drafts on the asked-out slide d1p1: ${asked.d1p1} (of ${drafts}); asked_out ${r.stats.asked_out || 0}; noted ${JSON.stringify(noted)}`);
    assert.strictEqual(r.accepted.length, 25, 'the whole count, from the other slides');
    assert.strictEqual(r.accepted.filter((c) => c.evidence[0].page === 'd1p1').length, 1, 'one question on the one-fact slide');
    assert(asked.d1p1 <= 5, 'the asked-out slide is not chased by the refills: ' + asked.d1p1);
    assert.deepStrictEqual(noted.filter((x) => x[2]), [['o1', null, true]], 'the next run of the quiz is told that o1 is asked out (no type marked refused)');
    assert.strictEqual(r.stats.asked_out, 1);
  }
  { // 2b) A SECTION STILL WITHOUT A QUESTION KEEPS ALL ITS TRIES: its slide says what another section's slide says (every draft there repeats the accepted one), and
    // its part is never marked asked out - the section is tried up to its limit and reported, as before
    const same = 'Glucose is the gradual regulator that stabilises sodium inside thyroxine tissue.';
    const pages = [{ ref: 'd1p1', text: 'Topic 0: ' + same, doc_id: 'd', page_no: 1 }, { ref: 'd1p2', text: 'Topic 1: ' + same, doc_id: 'd', page_no: 2 }];
    const pool = [{ id: 'o1', statement: 'F0', pages: ['d1p1'], section: 'S1', types: { basic_recall: { pages: ['d1p1'] } } }, { id: 'o2', statement: 'F1', pages: ['d1p2'], section: 'S2', types: { basic_recall: { pages: ['d1p2'] } } }];
    const plan = { slots: [{ slot: 1, qtype: 'basic_recall', objective_id: 'o1', objective: 'F0', pages: ['d1p1'], section_key: 'S1', difficulty: 'easy' }, { slot: 2, qtype: 'basic_recall', objective_id: 'o2', objective: 'F1', pages: ['d1p2'], section_key: 'S2', difficulty: 'easy' }], requested: 2, pool };
    const noted = []; let drafts = 0;
    const llm = { async json(task, sys, prompt) { await sleep(2);
      if (task === 'generate') { const ss = JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n'))); drafts += ss.length;
        return { questions: ss.map((s) => ({ slot: s.slot, stem: 'Complete according to the lecture: ' + same.replace('Glucose', '_____'), options: ['Glucose', 'distractorOne', 'distractorTwo', 'distractorThree'], correct_index: 0, explanation: 'الإجابة مبنية على نص المحاضرة: «' + same + '». الخيارات الأخرى لا تظهر.', purpose: 'regulator', evidence: [{ page: s.pages[0], quote: same }] })) }; }
      if (task === 'verify') { const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON'))); return { results: qs.map((q) => ({ id: q.id, chosen_index: 0, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' })) }; }
      const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON'))); return { results: it.map((x) => ({ id: x.id, explanation_supported: true, contradicts_source: false })) }; } };
    const r = await E.generateToCount(llm, plan, pages, { language: 'en', external_mode: 'source_only' }, () => {}, { aiOnly: true, concurrency: 2, pageSection: { d1p1: 'S1', d1p2: 'S2' }, onRefusedNote: (oid, q, out) => noted.push([oid, q, out]), hardUntil: () => Date.now() + 20000 });
    console.log(`2b) a section without a question: ${r.accepted.length} accepted of 2, ${drafts} drafts (its tries kept), asked_out ${r.stats.asked_out || 0}, noted ${JSON.stringify(noted)}`);
    assert.strictEqual(r.accepted.length, 1, 'one of the two sections can carry the sentence');
    const open = r.accepted[0].evidence[0].page === 'd1p1' ? 'o2' : 'o1';      // the part whose section is still without a question (the covered one may be asked out)
    assert(drafts >= 5, 'the uncovered section keeps its tries: ' + drafts); assert(!noted.some((x) => x[0] === open && x[2]), 'a part of a section still without a question is never marked asked out: ' + JSON.stringify(noted));
  }
  { // 2c) WHAT CLAUDE SAYS WHEN IT REFUSES A PART ALREADY ASKED (real refusals the old pattern missed) marks it asked out; a refusal for another reason does not
    const yes = ['The only point left is the order, but accepted questions already cover the nurse\'s role tasks, so a new question here would repeat an accepted purpose.',
      'Scheduling the test is already the key of an accepted question, so a new question would repeat that fact.',
      'The only fact on this page is which wave represents which process. The accepted questions already cover the five waves.',
      'Its only fact, the capsule camera and waist recorder, is covered by other questions.', 'The page offers no point left that accepted questions do not already ask or state.'];
    const no = ['Page d1p29 has only headings and diagram labels with no full taught sentence.', 'The only source line on the brick analogy is marked as context (a label), so it cannot be quoted as evidence.', 'The page does not use any abbreviation that can be expanded for a question of this form.'];
    yes.forEach((t) => assert(E._EXHAUSTED.test(t), 'asked out: ' + t)); no.forEach((t) => assert(!E._EXHAUSTED.test(t), 'not asked out: ' + t));
    console.log('2c) refusals that say the part is already asked are recognised; the others are not');
  }
  { // 3) A LONG QUIZ'S FIRST QUESTIONS ARE STILL SEEN: a run that resumes 45 questions writes one more on slide 2 - the writer and the check are shown the accepted
    // question of slide 2 (the latest 40 alone left out questions 1-5: the real quiz accepted Q6 «the T wave is ventricular repolarization», the key of Q5)
    const pages = Array.from({ length: 46 }, (_, i) => ({ ref: `d1p${i + 1}`, text: `Topic ${i}: Fact${i} is stated on slide ${i + 1} of this lecture.`, doc_id: 'd', page_no: i + 1 }));
    const prior = pages.slice(0, 45).map((p, i) => ({ slot: i + 1, stem: `Which item is stated on slide ${i + 1} as fact number ${i}?`, options: [`Fact${i}`, 'w1', 'w2', 'w3'], correct_index: 0, qtype: 'basic_recall', purpose: 'prior ' + i, section_key: 'S' + (i + 1), evidence: [{ page: p.ref, quote: p.text }] }));
    const plan = { slots: [{ slot: 46, qtype: 'understanding', objective: 'Fact 1 again', objective_id: 'o2', pages: ['d1p2'], section_key: 'S2', difficulty: 'easy' }], requested: 1 };
    const seen = { write: '', check: '' };
    const llm = { async json(task, sys, prompt) { await sleep(2);
      if (task === 'generate') { seen.write = prompt; return { questions: [{ slot: 46, stem: 'Which statement about slide 2 of this lecture is true?', options: ['Fact1 is stated there', 'Fact9 is stated there', 'Fact7 is stated there', 'Fact8 is stated there'], correct_index: 0, explanation: 'Slide 2 states Fact1. The other facts are on other slides.', purpose: 'slide two', evidence: [{ page: 'd1p2', quote: pages[1].text }] }] }; }
      if (task === 'verify') { const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON'))); return { results: qs.map((q) => ({ id: q.id, chosen_index: 0, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' })) }; }
      seen.check = prompt; const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON'))); return { results: it.map((x) => ({ id: x.id, explanation_supported: true, contradicts_source: false })) }; } };
    await E.generate(llm, plan, pages, { language: 'en', external_mode: 'source_only' }, () => {}, { concurrency: 1, base: prior, want: 1 });
    const q2 = 'Which item is stated on slide 2 as fact number 1?';
    assert(seen.write.includes(q2), 'the writer sees the accepted question of the same slide'); assert(seen.check.includes(q2), 'the check sees it too');
    assert(seen.check.includes('Which item is stated on slide 45 as fact number 44?'), 'and still the latest');
    assert.deepStrictEqual(E._nearFirst([1, 2, 3, 4, 5].map((k) => ({ k, evidence: [{ page: 'p' + k }] })), 3, new Set(['p1']), new Set()).map((x) => x.k), [1, 4, 5], 'the near one, then the latest, in the quiz order');
    console.log('3) a run resuming 45 questions: the writer and the check see the accepted question of the same slide (question 2), not only the latest 40');
  }
  console.log('asked-out tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
