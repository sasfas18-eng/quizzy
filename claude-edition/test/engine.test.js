// node test/engine.test.js — batched verification keeps its strictness and uses 2 calls per group.
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
(async () => {
  let calls = 0; const mk = (i) => ({ qtype: 'understanding', stem: 'q' + i, options: ['a', 'b', 'c', 'd'], correct_index: 1, explanation: 'e', evidence: [], uses_external: false });
  const items = [0, 1, 2].map((i) => ({ id: 'q' + i, c: mk(i) }));
  const llm = { async json(task) { calls++; if (task === 'verify') return { results: [
    { id: 'q0', chosen_index: 1, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' },
    { id: 'q1', chosen_index: 2, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' },   // solver disagrees
    { id: 'q2', chosen_index: 1, answerable_from_source: true, single_best_answer: false, sufficient_data: true, flaws: [], severity: 'none' } ] };       // ambiguous
    return { results: [{ id: 'q0', explanation_supported: false, contradicts_source: true, notes: 'x' }] }; } };
  const r = await E.llmCheckBatch(llm, items, {}, {});
  assert.strictEqual(calls, 2);
  assert(r[0].some((i) => i.code === 'explanation_unsupported'), 'bad explanation caught');
  assert(r[1].some((i) => i.code === 'solver_disagrees'), 'wrong key caught');
  assert(r[2].some((i) => i.code === 'ambiguous_key'), 'ambiguity caught');
  const missing = await E.llmCheckBatch({ async json() { return { results: [] }; } }, items, {}, {});
  assert(missing.every((x) => x.some((i) => i.code === 'verifier_error' && i.severity === 'decisive')), 'missing result is a rejection, never a silent pass');
  // the lecturer's own questions (lectureQuestions): found only with their key in the lecture, and the key must be one of the options it names
  { const pg = (ref, ...l) => ({ ref, text: l.join('\n') }); const opts = ['A. Granite', 'B. Basalt', 'C. Marble', 'D. Shale'];
    const one = E.lectureQuestions([pg('d1p1', 'Quiz Time', 'Which rock forms when lava cools quickly at the surface?', ...opts), pg('d1p2', 'Answer', 'Correct Answer: B. Basalt', 'Lava that cools fast at the surface forms basalt, a fine-grained rock.')]);
    assert.strictEqual(one.length, 1); assert.strictEqual(one[0].options[one[0].correct_index], 'Basalt'); assert.strictEqual(one[0].stem, 'Which rock forms when lava cools quickly at the surface?');
    assert.deepStrictEqual(one[0].evidence.map((e) => e.page), ['d1p1', 'd1p2']); assert(/^The lecture's answer: Basalt\. Lava that cools fast/.test(one[0].explanation));
    assert.strictEqual(E.lectureQuestions([pg('d1p1', 'Quiz Time', 'Which rock forms when lava cools quickly at the surface?', ...opts), pg('d1p2', 'Igneous Rocks', 'Basalt is fine-grained.')]).length, 0, 'no answer in the lecture: not taken');
    assert.strictEqual(E.lectureQuestions([pg('d1p1', 'Which rock forms when lava cools quickly at the surface?', ...opts, 'Correct answer: C. Basalt')]).length, 0, 'the letter and the option it names disagree: not taken');
    assert.strictEqual(E.lectureQuestions([pg('d1p1', 'Which rock forms when lava cools quickly at the surface?', ...opts, 'The answer is a rock that cools fast.')]).length, 0, '«answer is a …» is a sentence, not a key');
    assert.strictEqual(E.lectureQuestions([pg('d1p1', 'Igneous Rocks', 'A. Granite', 'B. Basalt', 'C. Marble')]).length, 0, 'three lettered lines are not a question');
    const ar = E.lectureQuestions([pg('d1p1', 'سؤال', 'ما الصخر الذي يتكون عندما تبرد الحمم بسرعة على السطح؟', 'A. الجرانيت', 'B. البازلت', 'C. الرخام', 'D. الطفل', 'الإجابة الصحيحة: B')]);
    assert.strictEqual(ar.length, 1); assert.strictEqual(ar[0].options[ar[0].correct_index], 'البازلت'); assert(/البازلت\.$/.test(ar[0].explanation) && ar[0].explanation.length >= 25, 'an explanation long enough for the checks: ' + ar[0].explanation); }
  {      // the lecturer's question with Arabic letters (abjad أ ب ج د, and the alphabet's أ ب ت ث as a deck numbers them), and «A- …» options
    const pg = (ref, ...l) => ({ ref, text: l.join('\n') });
    const ab = E.lectureQuestions([pg('d1p1', 'سؤال', 'ما الصخر الذي يتكون عندما تبرد الحمم بسرعة على السطح؟', 'أ) الجرانيت', 'ب) البازلت', 'ج) الرخام', 'د) الطفل'), pg('d1p2', 'الإجابة: ج')]);
    assert.strictEqual(ab.length, 1); assert.strictEqual(ab[0].options[ab[0].correct_index], 'الرخام', 'abjad: ج is the third option');
    const al = E.lectureQuestions([pg('d1p1', 'سؤال', 'ما الصخر الذي يتكون عندما تبرد الحمم بسرعة على السطح؟', 'أ- الجرانيت', 'ب- البازلت', 'ت- الرخام', 'ث- الطفل', 'الإجابة الصحيحة: ب')]);
    assert.strictEqual(al.length, 1); assert.strictEqual(al[0].options[al[0].correct_index], 'البازلت');
    const da = E.lectureQuestions([pg('d1p1', 'Quiz', 'Which rock forms when lava cools quickly at the surface?', 'A- Granite', 'B- Basalt', 'C- Marble', 'D- Shale', 'Answer: B')]);
    assert.strictEqual(da.length, 1); assert.strictEqual(da[0].options[da[0].correct_index], 'Basalt');
    const st = (t) => (E.lectureQuestions([pg('d1p1', 'Quiz', t, 'A. One', 'B. Two', 'C. Three', 'D. Four', 'Answer: B')])[0] || {}).stem;
    assert.strictEqual(st('Someone who prefers hands-on practice would likely learn best by'), 'Someone who prefers hands-on practice would likely learn best by:', 'an unfinished sentence ends with «:»');
    assert.strictEqual(st('Which rock forms when lava cools quickly at the surface'), 'Which rock forms when lava cools quickly at the surface?', 'a question without its mark gets «?»');
    assert.strictEqual(st('ما الصخر الذي يتكون عندما تبرد الحمم بسرعة على السطح'), 'ما الصخر الذي يتكون عندما تبرد الحمم بسرعة على السطح؟', 'an Arabic question gets «؟»');
    assert.strictEqual(E.lectureQuestions([pg('d1p1', 'Waves', 'The venous pulse shows these waves in order of the cycle:', 'a-wave from atrial contraction', 'b-wave', 'c-wave from valve bulging', 'd-wave', 'Answer: a')]).length, 0, '«a-wave» is a word, not an option');
  }
  {      // the key's own line of a cited page as first evidence, when the quote is only beside it (E.anchorKey) - and never where that would mislead
    const pages = { d1p2: 'Sample Handling\n• Labelling the bottle\n• Cooling the sample to 4 °C\n• Recording the collection time\nCorrect Answer: B. Filtration\nFlow is expressed in L/min.\n• Do not freeze the sample' };
    const mk = (key, quote, extra = {}) => ({ qtype: 'basic_recall', stem: 'Which step is listed for sample handling?', options: [key, 'Boiling the bottle', 'Shaking the sample', 'Opening the seal'], correct_index: 0, evidence: [{ page: 'd1p2', quote }], ...extra });
    assert.deepStrictEqual(E.anchorKey(mk('Cooling the sample to 4 °C', '• Labelling the bottle'), pages), { page: 'd1p2', quote: '• Cooling the sample to 4 °C' }, 'the key line of a list joins the quote beside it');
    assert.strictEqual(E.anchorKey(mk('Cooling the sample to 4 °C', '• Cooling the sample to 4 °C'), pages), null, 'a quote that carries the key is enough');
    assert.strictEqual(E.anchorKey(mk('Recording the collection time', '• Labelling the bottle', { stem: 'Which step is NOT listed?' }), pages), null, 'never in a NOT question');
    assert.strictEqual(E.anchorKey(mk('Filtration', '• Labelling the bottle'), pages), null, "never the lecturer's «Correct Answer: B» line");
    assert.strictEqual(E.anchorKey(mk('2.4 L/min', '• Labelling the bottle'), pages), null, 'a figure of the key must be in the line, not only its unit');
    assert.strictEqual(E.anchorKey(mk('Freezing the sample', '• Labelling the bottle'), pages), null, 'never a line that negates the key');
  }
  console.log('engine tests ok');
})();
