// node claude-edition/test/coordinator.test.js — «نظرة المنسق» (a quiz setting, Claude only): the questions on what the course coordinator most likely asks.
//  1) the analysis asks every objective for its odds (1-5) and its most likely points; they are kept, and anything else is dropped
//  2) the plan: with the setting, the likely objectives are asked first and more often, the unlikely ones last - and every section is still asked when the count allows;
//     its slots carry their objective's points. Without the setting (or for the local generator) the plan is exactly as before
//  3) the writer's focus point is the coordinator's most likely point (one point per slot, never one already asked); without the setting, the slides' sentences as before
//  4) the prompt: the coordinator's rule only with the setting; the general rules at the college-exam level (siblings, not near-misses); the compact prompt unchanged
//  5) the forms by code: the writer names the form it used by its code (no text echoed back), read back to the same form; the codes are the development track's own
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
const { ORDER, AI_FORMS } = E;

(async () => {
  // 1) the analysis
  const [, ap] = E.P.analyze([{ ref: 'd1p1', text: 'Some text' }], 'health', false);
  assert(/"exam_odds":<1-5>,"exam_points":\["<statement>"\]/.test(ap) && /exam_odds = how likely the course coordinator/.test(ap) && /never the lecturer, the course, a date or the objectives slide itself/.test(ap), 'the analysis asks for odds and points');
  const chunk = [{ ref: 'd1p1', text: 'Alpha is the first item of the list.' }];
  const no = E.normObjectives({ objectives: [{ statement: 'A', pages: ['d1p1'], exam_odds: 5, exam_points: ['Alpha is the first item of the list', ' ', 'x', 'Beta comes second', 'Gamma third here', 'Delta fourth here'] },
    { statement: 'B', pages: ['d1p1'], exam_odds: 9, exam_points: 'no' }, { statement: 'C', pages: ['d1p1'] }] }, chunk);
  assert.strictEqual(no[0].exam_odds, 5); assert.deepStrictEqual(no[0].exam_points, ['Alpha is the first item of the list', 'Beta comes second', 'Gamma third here'], 'three points at most, empty and tiny ones dropped');
  assert(!('exam_odds' in no[1]) && !('exam_points' in no[1]) && !('exam_odds' in no[2]), 'odds outside 1-5 and points that are not a list are dropped; an old analysis has none');
  console.log('1) the analysis asks for the coordinator\'s odds and points; kept as given, at most three points, nothing invented');

  // 2) the plan
  const SEC = 6, PER = 5;      // six sections of five objectives each; in each section odds 5, 4, 3, 2, 1
  const ana = () => ({ objectives: Array.from({ length: SEC * PER }, (_, i) => ({ id: 'o' + (i + 1), statement: 's' + i, pages: ['d1p' + (i + 1)], capacity: 2, section: 'S' + Math.floor(i / PER), section_label: 'Section ' + Math.floor(i / PER),
    exam_odds: 5 - (i % PER), exam_points: ['point ' + i + ' a stated fact', 'point ' + i + ' another fact'], supports: { basic_recall: { pages: ['d1p' + (i + 1)] }, understanding: { pages: ['d1p' + (i + 1)] } } })) });
  const st = (coord, n, gen = 'claude') => ({ count: n, focus: 'balanced', difficulty: 'mixed', generator: gen, coordinator: coord });
  const oddsOf = (plan, a) => plan.slots.map((s) => a.objectives.find((o) => o.id === s.objective_id).exam_odds);
  const a1 = ana(), on = E.buildPlan(a1, st(true, 12), null), off = E.buildPlan(ana(), st(false, 12), null);
  const hist = (xs) => [5, 4, 3, 2, 1].map((k) => xs.filter((x) => x === k).length);
  const hOn = hist(oddsOf(on, a1)), hOff = hist(oddsOf(off, a1));
  assert(on.coordinator === true && !off.coordinator, 'the plan says it');
  assert(hOn[0] + hOn[1] > hOff[0] + hOff[1] && hOn[4] < hOff[4] + 1 && hOn[0] >= SEC, `the likely ones first: on ${hOn} off ${hOff}`);
  assert.strictEqual(new Set(on.slots.map((s) => s.section_key)).size, SEC, 'every section still asked when the count allows');
  assert(on.slots.every((s) => Array.isArray(s.points) && s.points.length), 'its slots carry their objective\'s points');
  assert(off.slots.every((s) => !('points' in s)) && off.pool.every((o) => !('pen' in o) && !('points' in o)), 'without the setting: no points, no weights');
  // the count beyond the lecture's natural questions: the extra ones go to the likely objectives too
  const big = E.buildPlan(ana(), st(true, 80), null), bigOff = E.buildPlan(ana(), st(false, 80), null);
  const exOn = hist(big.slots.filter((s) => s.extra).map((s) => a1.objectives.find((o) => o.id === s.objective_id).exam_odds)), exOff = hist(bigOff.slots.filter((s) => s.extra).map((s) => a1.objectives.find((o) => o.id === s.objective_id).exam_odds));
  assert(exOn[0] + exOn[1] > exOff[0] + exOff[1] && exOn[4] === 0 && exOn[0] >= exOn[2], `extra questions to the likely ones: on ${exOn} off ${exOff}`);
  assert(big.slots.filter((s) => s.extra).every((s) => s.points && s.points.length), 'extra slots carry points too');
  // without the setting the plan is the one an analysis without odds gives (nothing changed for the other quizzes); the local generator ignores the setting
  const strip = (a) => { a.objectives.forEach((o) => { delete o.exam_odds; delete o.exam_points; }); return a; };
  assert.deepStrictEqual(JSON.stringify(E.buildPlan(ana(), st(false, 20), null).slots), JSON.stringify(E.buildPlan(strip(ana()), st(false, 20), null).slots), 'off: as before');
  assert.deepStrictEqual(JSON.stringify(E.buildPlan(ana(), st(true, 20, 'rules'), null).slots), JSON.stringify(E.buildPlan(strip(ana()), st(false, 20, 'rules'), null).slots), 'the local generator: as before');
  // an old analysis (no odds) with the setting: every objective counts as 3 - the order of an analysis without odds
  assert.deepStrictEqual(E.buildPlan(strip(ana()), st(true, 20), null).slots.map((s) => s.objective_id), E.buildPlan(strip(ana()), st(false, 20), null).slots.map((s) => s.objective_id), 'no odds: the same objectives');
  console.log(`2) the plan, 12 of 30 objectives - by odds 5/4/3/2/1: with the setting ${hOn.join('/')}, without ${hOff.join('/')}; all ${SEC} sections asked; extra questions ${exOn.join('/')} (without ${exOff.join('/')})`);

  // 3) the focus point
  const pagesList = [{ ref: 'd1p1', text: 'Heading one\nThe first sentence of this slide is plain and long enough.\nThe definition of the main term on this slide is the coordinator\'s point.' },
    { ref: 'd1p2', text: 'Heading two\nAnother plain sentence that opens the second slide here.\nThe stage that marks the second slide is what coordinators ask.' }];
  const sent = []; const llm = { async json(task, sys, prompt) {
    if (task === 'generate') { sent.push([sys, prompt]); const sl = JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n'))); return { questions: sl.map((s) => ({ slot: s.slot, unwritable_reason: 'test' })) }; }
    return { results: [] }; }, scale: () => 1 };
  const slots = [{ slot: 1, qtype: 'basic_recall', objective_id: 'o1', objective: 'One', pages: ['d1p1'], section_key: 'S1', difficulty: 'easy', shape: AI_FORMS.basic_recall[0], points: ['The definition of the main term on this slide is the coordinator\'s point.'] },
    { slot: 2, qtype: 'basic_recall', objective_id: 'o2', objective: 'Two', pages: ['d1p2'], section_key: 'S2', difficulty: 'easy', shape: AI_FORMS.basic_recall[3], points: ['The stage that marks the second slide is what coordinators ask.'] }];
  const focus = async (coord) => { sent.length = 0; await E.generate(llm, { slots: JSON.parse(JSON.stringify(slots)), requested: 2 }, pagesList, { field: 'health', language: 'source', difficulty: 'easy', coordinator: coord }, () => {}, { concurrency: 1, aiOnly: true, oneRound: true });
    const [sys, pr] = sent[0]; return { sys, pr, sl: JSON.parse(pr.slice(pr.indexOf('SLOTS:\n') + 7, pr.indexOf('\nPAGES:\n'))) }; };
  const fOn = await focus(true), fOff = await focus(false);
  assert(/Focus on this source point: The definition of the main term/.test(fOn.sl[0].objective) && /Focus on this source point: The stage that marks/.test(fOn.sl[1].objective), 'with the setting: the coordinator\'s point');
  assert(/Focus on this source point: The first sentence of this slide/.test(fOff.sl[0].objective), 'without: the slide\'s first sentence, as before');
  // a point already asked (an earlier round accepted it) is not the focus again
  sent.length = 0; await E.generate(llm, { slots: JSON.parse(JSON.stringify(slots.slice(0, 1))), requested: 1 }, pagesList, { field: 'health', language: 'source', difficulty: 'easy', coordinator: true }, () => {},
    { concurrency: 1, aiOnly: true, oneRound: true, base: [{ slot: 9, stem: 'What is the main term defined on this slide?', options: ['The coordinator point', 'b', 'c', 'd'], correct_index: 0, evidence: [{ page: 'd1p1', quote: 'The definition of the main term on this slide is the coordinator\'s point.' }] }] });
  { const pr = sent[0][1]; const sl = JSON.parse(pr.slice(pr.indexOf('SLOTS:\n') + 7, pr.indexOf('\nPAGES:\n'))); assert(!/The definition of the main term/.test(sl[0].objective), 'a point already asked is not offered again: ' + sl[0].objective); }
  console.log('3) the focus point: the coordinator\'s most likely point with the setting, the slide\'s sentence without; a point already asked is not offered again');

  // 4) the prompt
  assert(fOn.sys.includes(E.COORD_RULE) && !fOff.sys.includes('Coordinator\'s view'), 'the coordinator\'s rule only with the setting');
  for (const sys of [fOn.sys, fOff.sys]) assert(sys.includes('Each distractor is a sibling of the key') && !sys.includes('Each distractor is a near-miss') && sys.includes('<=45 words') && sys.includes('see rule 8') && !sys.includes('hard = multi-step/close alternatives'), 'the general rules at the college-exam level');
  const [csys, cpr] = E.P.generate(slots, { d1p1: 'x' }, { language: 'source', field: 'health', coordinator: true }, [], {}, true, []);
  assert(!csys.includes('Coordinator\'s view') && csys.includes('Each distractor is a near-miss') && /"form":"<the form used>"/.test(cpr) && /its text, as given/.test(cpr), 'the compact prompt: unchanged');
  console.log('4) the prompt: the coordinator\'s rule with the setting only; siblings not near-misses, a short explanation, the exam\'s difficulty; the compact prompt unchanged');

  // 5) the forms by code
  assert(/"form":"<its code>"/.test(fOn.pr) && fOn.sl[0].shape === 'basic_recall.1' && fOn.sl[1].shape === 'basic_recall.4' && /FORMS \(by type, code: form\)/.test(fOn.pr), 'the full prompt: codes');
  let n = 0; for (const t of ORDER) AI_FORMS[t].forEach((f, i) => { const c = E.formCode(t, f); assert.strictEqual(E.formIndex(t, c), i); assert.strictEqual(E.formText(t, c), f); assert.strictEqual(E.formIndex(t, f), i); n++; });
  assert.strictEqual(E.formIndex('understanding', 'basic_recall.1'), -1, 'another type\'s code: cannot tell'); assert.strictEqual(E.formIndex('basic_recall', 'basic_recall.99'), -1, 'an unknown code: cannot tell');
  console.log(`5) forms by code: all ${n} read back to themselves (and their text still is); another type's or an unknown code is «cannot tell»`);
  console.log('coordinator ok');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
