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
  console.log('engine tests ok');
})();
