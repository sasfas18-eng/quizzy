// node claude-edition/test/calibration.test.js — THE CALIBRATION ON THE OWNER'S REAL EXAMS (docs/EXAM-CALIBRATION.md): since the owner's choice of 13 Dec a quiz
// is AT their level - clear and direct like their college exams, nothing between the lines (it was one step above them).
//  1) the forms: the four fixed forms of each type are untouched, in place (the development track counts each form by its place); the new ones are appended
//  2) no step deeper: no slot is given one, in any round; the slots are offered only their type's exam-level forms (EXAM_FORMS), which rotate
//  2b) the mix of types on Claude's path: the exams' shares times the square root of the lecture's material (equal material: the exams' own mix);
//     the local generator keeps its former weights
//  3) the full prompt (Claude): the college-exam rule (direct stems close to the slide, short sibling options, the exam's difficulty), the exam-level formats
//     and forms; a slot that still carries a step is explained as before; the compact prompt of a small provider is exactly what it was
//  4) a static check: options of two items each whose key is made of the items the options repeat most - a student counts and picks; the balanced set passes,
//     and so do the real exam's tie, the 2x2 grid of directions and Arabic options that only start with «و»
//  5) NOT/EXCEPT asked less (the real exams: 0-2%) - the local generator's weights (Claude's path: 2b)
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
const OLD = {"basic_recall": ["term from its meaning (options: four terms of the same kind from this lecture)", "complete a key statement with one decisive term blanked (options: four terms of the same kind)", "which item belongs to a group the lecture lists (options: one member and three items from other groups of the lecture)", "what a named structure / item does, as stated (options: four functions named in this lecture)"], "understanding": ["meaning in other words (options: four paraphrases, three of them wrong in one detail)", "which statement about this section is true (options: four statements, three altered in one detail)", "what an abbreviation used in the pages stands for (options: four expansions)", "why: which explanation of a stated point is correct (options: four explanations)"], "mechanisms": ["cause -> effect (options: four effects)", "effect -> cause (options: four causes)", "purpose of a step / structure (options: four purposes)", "what follows when a stated step / factor is absent, only as the lecture states it (options: four outcomes)"], "application": ["classify a new example into the lecture's categories (options: four categories of the lecture)", "apply a value / range from the lecture (options: four values or ranges)", "which member of a family fits a description (options: four members)", "which finding is expected in a described example (options: four findings)"], "critical_thinking": ["inference: two findings from the pages; which state / group / conclusion follows (options: four states or conclusions from this lecture)", "prediction: a stated condition; which combination of findings follows (options: four combinations; wrong ones reverse or swap one element)", "correct the claim: a claim with one detail altered; which corrected version matches the lecture (options: four versions of the claim, each changing a different detail; only one restores the lecture)", "best-supported conclusion from the lecture's evidence (options: four conclusions; wrong ones over-reach, reverse or misattribute)"], "scenarios": ["vignette: a short case through two findings from the pages; which state / phase / category explains them (options: four sibling states)", "prediction in a case: which further finding is expected (options: four findings)", "decision in context: the interpretation the lecture supports (options: four interpretations)", "two cases: which pairing of states / groups is correct (options: four pairings of named states)"], "compare_contrast": ["difference between two items (options: four contrasts)", "match items to their groups (options: four pairings of named items)", "which feature distinguishes A from B (options: four features)", "which feature is shared by both (options: four features)"], "best_answer": ["best description (options: four descriptions)", "most accurate statement (options: four statements)", "best example (options: four examples)", "best justification for a stated point (options: four justifications)"], "not_except": ["all of the following EXCEPT (options: three true items of one list and one item from elsewhere in the lecture)", "which is NOT true (options: three true statements and one altered)", "which is LEAST related (options: four items)", "which pairing is INCORRECT (options: four pairings)"], "sequence": ["correct order (options: four orders of the same steps)", "what comes next (options: four steps)", "what comes first (options: four steps)", "which step is missing from the sequence (options: four steps)"]};
const ORDER = Object.keys(OLD);

// 1) the forms
// (one form replaced, 29 Nov: «correct the claim … which corrected version matches the lecture» made stems that name the source and keys that echo the claim -
//  the forms are counted by a stable id since then, so a replaced form starts its own record and the others keep theirs)
const REPLACED = { critical_thinking: { 2: 'identify the decisive condition that makes a conclusion valid (options: four plausible conditions; one supported)' } };
for (const t of ORDER) { const want = OLD[t].map((f, i) => (REPLACED[t] && REPLACED[t][i]) || f); assert.deepStrictEqual(E.AI_FORMS[t].slice(0, 4), want, `the four forms of ${t} are untouched and in place`); }
assert(!Object.values(E.AI_FORMS).flat().some((f) => /matches the (?:lecture|source)/i.test(f)), 'no form asks a stem to name the source');
const added = Object.fromEntries(ORDER.map((t) => [t, E.AI_FORMS[t].length - 4]).filter(([, n]) => n));
assert.deepStrictEqual(added, { basic_recall: 3, understanding: 1, application: 1, scenarios: 1 }, 'the forms the real exams asked for, appended: ' + JSON.stringify(added));
for (const t of ORDER) for (const f of E.AI_FORMS[t]) assert(/\(options: [^)]*\)$/.test(f), 'every form says what its options are: ' + f);
assert(/each item in exactly two options/.test(E.AI_FORMS.basic_recall[5]), 'the pairs form keeps every item twice (no counting cue)');
console.log('1) forms: the 40 fixed forms untouched and in place; appended', JSON.stringify(added));

// 2) no step deeper; the exam-level forms
const types = ORDER; const mk = (n, from = 0) => Array.from({ length: n }, (_, i) => ({ slot: from + i + 1, qtype: types[(from + i) % types.length], objective: 'Section ' + ((from + i) % 5), section_key: 'S' + ((from + i) % 5), pages: ['d1p1'] }));
assert.strictEqual(E.DEEP, 0, 'no step deeper');
const r1 = E.assignForms(mk(60), null, null); const r2 = E.assignForms(mk(30, 60), r1, null);
assert(r1.concat(r2).every((s) => !s.step), 'no slot is given a step, in any round');
for (const t of ORDER) { const idx = E.EXAM_FORMS[t]; assert(idx && idx.length >= 1 && new Set(idx).size === idx.length && idx.every((i) => E.AI_FORMS[t][i] != null), `${t}: its exam-level forms are forms of the list`); }
assert(r1.concat(r2).every((s) => E.examForms(s.qtype).includes(s.shape)), 'every slot is offered an exam-level form');
for (const [t, bad] of [['understanding', /three of them wrong in one detail|altered in one detail/], ['basic_recall', /which two items together/], ['scenarios', /two cases|prediction/], ['not_except', /NOT true|LEAST|INCORRECT/], ['critical_thinking', /prediction|inference: two findings/]])
  assert(!E.examForms(t).some((f) => bad.test(f)), `${t}: the forms above the exam (${bad}) are no longer offered`);
const big = E.assignForms(Array.from({ length: 30 }, (_, i) => ({ slot: i + 1, qtype: 'basic_recall', objective: 'Section 1', section_key: 'S1', pages: ['d1p1'] })), null, null);
assert.strictEqual(new Set(big.map((s) => s.shape)).size, E.EXAM_FORMS.basic_recall.length, 'inside a section the exam-level forms of a type all rotate');
console.log(`2) no step deeper (${r1.length + r2.length} slots, two rounds); every slot offered one of its type's exam-level forms; the forms above the exam no longer offered`);

// 2b) the mix of types
const fakeA = (caps) => ({ objectives: Array.from({ length: 60 }, (_, i) => ({ id: 'o' + (i + 1), statement: 's' + i, pages: ['d1p' + (i % 20 + 1)], capacity: 2, supports: Object.fromEntries(ORDER.filter((c) => caps[c] > 0).map((c) => [c, { pages: ['d1p' + (i % 20 + 1)] }])) })),
  profile: { types: Object.fromEntries(ORDER.map((c) => [c, { capacity: caps[c] || 0, level: 'strong', pages: ['d1p1'] }])) } });
const eq = E.buildPlan(fakeA(Object.fromEntries(ORDER.map((c) => [c, 20]))), { count: 50, focus: 'balanced', difficulty: 'mixed', generator: 'claude' }, null).distribution;
assert(eq.basic_recall >= 18 && eq.basic_recall <= 22 && eq.scenarios >= 6 && eq.scenarios <= 8 && eq.best_answer >= 5 && eq.best_answer <= 7, 'equal material: the exams\' own mix (recall ~42%, cases ~14%, best answer ~13%): ' + JSON.stringify(eq));
assert(['critical_thinking', 'not_except', 'compare_contrast'].every((t) => eq[t] === 1), 'the rare types: one question each (the balanced focus keeps every type)');
const thin = E.buildPlan(fakeA({ basic_recall: 30, mechanisms: 20, scenarios: 1, best_answer: 4, understanding: 8, application: 4, critical_thinking: 2, compare_contrast: 3, not_except: 3, sequence: 2 }), { count: 50, focus: 'balanced', difficulty: 'mixed', generator: 'claude' }, null).distribution;
assert(thin.scenarios <= 1, 'a type the lecture barely supports stays small: ' + thin.scenarios);
const loc = E.buildPlan(fakeA(Object.fromEntries(ORDER.map((c) => [c, 20]))), { count: 50, focus: 'balanced', difficulty: 'mixed', generator: 'rules' }, null).distribution;
assert(loc.basic_recall <= 8, 'the local generator keeps its former weights: ' + JSON.stringify(loc));
console.log('2b) the mix on Claude\'s path:', JSON.stringify(eq), '- the local generator as before');

// 3) the prompts
const st = { language: 'source', field: 'health' }; const pages = { d1p1: 'The pectoral girdle is formed by the scapula and clavicle.' };
const slots = [{ slot: 1, qtype: 'basic_recall', objective: 'o', pages: ['d1p1'], difficulty: 'easy', shape: E.AI_FORMS.basic_recall[0], step: 'reverse' }, { slot: 2, qtype: 'sequence', objective: 'o', pages: ['d1p1'], difficulty: 'medium', shape: E.AI_FORMS.sequence[0], step: 'near_order' }, { slot: 3, qtype: 'mechanisms', objective: 'o', pages: ['d1p1'], difficulty: 'medium', shape: E.AI_FORMS.mechanisms[0] }];
const [sys, user] = E.P.generate(slots, pages, st, [], {}, false, []);
assert(/8\. Exam-like - the owner's college exams: clear and direct, nothing between the lines/.test(sys) && /taken from the SAME list of the lecture as the key/.test(sys) && /No near-misses that differ from the key in one small detail/.test(sys), 'the full prompt: the college-exam rule');
assert(/it replaces the Difficulty line above/.test(sys) && /hard = a short case whose one key detail must be recognised - never multi-step/.test(sys), 'the exam\'s own difficulty');
{ const sl = [{ slot: 1, qtype: 'scenarios', objective: 'o', pages: ['d1p1'], difficulty: 'hard', shape: E.examForms('scenarios')[0] }, { slot: 2, qtype: 'understanding', objective: 'o', pages: ['d1p1'], difficulty: 'easy', shape: E.examForms('understanding')[0] }];
  const [, u] = E.P.generate(sl, pages, st, [], {}, false, []); const sj2 = JSON.parse(u.slice(u.indexOf('SLOTS:\n') + 7, u.indexOf('\nPAGES:\n')));
  assert.strictEqual(sj2[0].format, E.QT_EXAM.scenarios); assert.strictEqual(sj2[1].format, E.QT_EXAM.understanding);
  const H = 'FORMS (by type, code: form):\n', forms = JSON.parse(u.slice(u.indexOf(H) + H.length, u.indexOf('\n', u.indexOf(H) + H.length)));
  assert.deepStrictEqual(Object.values(forms.understanding), E.examForms('understanding'), 'the FORMS the writer may switch to: the exam-level ones');
  assert.deepStrictEqual(Object.keys(forms.understanding), E.examForms('understanding').map((f) => E.formCode('understanding', f)), '...each by its code');
  assert(/use it for the short cases - one key detail each/.test(u) && !/not recall a sentence/.test(u), 'the material note: short cases, not deep reasoning');
  const [, cu2] = E.P.generate(sl, pages, st, [], {}, true, []); assert(/not recall a sentence/.test(cu2) && !cu2.includes(E.QT_EXAM.scenarios), 'the compact prompt keeps its own text'); }
assert(/LEVEL: a slot without "step" is written at the level of a real university exam/.test(user) && /ONE STEP DEEPER/.test(user), 'the level, explained');
const legend = (user.match(/^- (\w+): /gm) || []).map((x) => x.slice(2, -2)).sort(); assert.deepStrictEqual(legend, ['near_order', 'reverse', 'reword'], 'exactly the steps used, with reword (reverse falls back on it): ' + legend);
const sj = JSON.parse(user.slice(user.indexOf('SLOTS:\n') + 7, user.indexOf('\nPAGES:\n'))); assert.deepStrictEqual(sj.map((x) => x.step || null), ['reverse', 'near_order', null], 'each slot carries its own step');
const [, userNo] = E.P.generate([slots[2]], pages, st, [], {}, false, []); assert(!/LEVEL:/.test(userNo), 'no step in the batch: no level paragraph');
const [csys, cuser] = E.P.generate(slots, pages, st, [], {}, true, []); const [csys0, cuser0] = E.P.generate(slots.map(({ step, ...x }) => x), pages, st, [], {}, true, []);
assert(!/Exam-like|LEVEL:|"step"/.test(csys + cuser) && csys === csys0 && cuser === cuser0, 'the compact prompt of a small provider is exactly what it was');
console.log('3) prompts: full = the college-exam rule (direct, sibling options, the exam\'s difficulty), exam-level formats and forms, short cases; a slot that still carries a step is explained; compact = unchanged, byte for byte');

// 4) the pairs' counting cue
const ctx = { pages: { d1p1: 'The pectoral girdle is formed by the scapula and clavicle.' }, field: 'health', language: 'source', sourceAr: false };
const q = (o, ci, stem = 'Which of the following bones form the pectoral girdle?') => ({ qtype: 'basic_recall', stem, options: o, correct_index: ci, explanation: 'The lecture names the two bones of the girdle in one sentence.', evidence: [{ page: 'd1p1', quote: 'The pectoral girdle is formed by the scapula and clavicle.' }] });
const codes = (x) => E.validateQ(x, ctx).map((i) => i.code);
assert(codes(q(['Scapula and clavicle', 'Scapula and sternum', 'Clavicle and humerus', 'Ribs and pelvis'], 0)).includes('convergence_cue'), 'the key made of the most repeated items: caught');
assert(!codes(q(['Scapula and clavicle', 'Sternum and humerus', 'Scapula and sternum', 'Clavicle and humerus'], 0)).includes('convergence_cue'), 'every item twice: passes');
assert(!codes(q(['Scapula and clavicle.', 'Scapula and sternum.', 'Sternum and clavicle.', 'Humerus and scapula.'], 0)).includes('convergence_cue'), 'the real exam (a tie at the top): passes');
assert(!codes(q(['Posterior and superior to the bladder', 'Anterior and superior to the bladder', 'Posterior and inferior to the bladder', 'Anterior and inferior to the bladder'], 0, 'Where does the uterus lie in the pelvic cavity relative to the bladder?')).includes('convergence_cue'), 'the 2x2 grid of directions: passes');
assert(codes(q(['الكتف والترقوة', 'الكتف والقص', 'الترقوة والعضد', 'الأضلاع والحوض'], 0, 'ما العظمتان اللتان تكوّنان الحزام الصدري؟')).includes('convergence_cue'), 'the same cue in Arabic («و» joined to «ال»): caught');
assert(!codes(q(['وظيفة القلب', 'وريد الرئة', 'وحدة الكلية', 'وتر العضلة'], 0, 'ما الذي يصفه هذا السطر من المحاضرة تحديدًا؟')).includes('convergence_cue'), 'Arabic words that only start with «و»: not pairs');
console.log('4) the pairs\' counting cue: caught (English, Arabic); every item twice, the real exam\'s tie, the 2x2 grid of directions and words starting with «و» pass');

// 4b) the longest option is the key: glaring (a real quiz: 95 characters against 38-50) is written again, merely longer is a remark
const lc = (o) => E.validateQ({ ...q(o, 0, 'Which set of factors is stated as causing sepsis and septic shock in cancer patients?') }, ctx).find((i) => i.code === 'length_cue');
const glaring = lc(['Tumor necrosis, immune deficiency, antineoplastic therapy, malnutrition and comorbid conditions', 'Alopecia, xerostomia, anorexia and pain', 'Apheresis, stem cell return and marrow replacement', 'Hotlines, support groups and crisis intervention']);
assert(glaring && glaring.severity === 'decisive', 'the real quiz\'s glaring longest key: written again');
const longer = lc(['Tumor necrosis, immune deficiency and antineoplastic therapy here', 'Alopecia, xerostomia, anorexia and pain', 'Apheresis and marrow return', 'Hotlines and support groups']);      // (64 / 38 = 1.7)
assert(longer && longer.severity === 'minor', 'merely longer: a remark only (' + (longer && longer.severity) + ')');
assert(!lc(['Tumor necrosis and immune deficiency', 'Alopecia and xerostomia', 'Apheresis and stem cell return', 'Hotlines and support groups']), 'comparable lengths: nothing');
console.log('4b) the longest-answer cue: glaring is written again, merely longer is a remark, comparable lengths pass');

// 4c) a stem never names the lecture: «in / according to the lecture» taken out (the sentence reads the same), anything else left to the writer's rule
const cs = [['Which risk factor for cancer is linked in the lecture to lack of insurance and access to care?', 'Which risk factor for cancer is linked to lack of insurance and access to care?'],
  ['According to the lecture, which phase follows G1?', 'Which phase follows G1?'], ['Which finding is listed in the lecture as a manifestation of bladder neck obstruction?', 'Which finding is listed as a manifestation of bladder neck obstruction?'],
  ['Which statement, according to this lecture, is correct about cachexia?', 'Which statement is correct about cachexia?'], ['بحسب المحاضرة، ما وظيفة الكبد؟', 'ما وظيفة الكبد؟'], ['ما المرض المذكور في المحاضرة الذي يسبب الحمى؟', 'ما المرض المذكور الذي يسبب الحمى؟'],
  ['A nurse checks the source of bleeding from the wound. What is the first action?', null], ['Which lecture hall rule in the lecture notes applies?', null], ['في المحاضرات السابقة ذُكر أن الكبد ينتج الصفراء. ما وظيفته؟', null]];
for (const [a, b] of cs) assert.strictEqual(E.cleanStem(a), b || a, 'cleaned: ' + a);
assert(/Never name the lecture, the slides or the source in the stem/.test(E.P.generate(slots, pages, st, [], {}, false, [])[0]), 'the writer is told so');
console.log('4c) «in / according to the lecture» taken out of a stem (English, Arabic); «the source of bleeding», «lecture notes», «المحاضرات السابقة» left as they are');

// 4d) openings: the real exams open with «Which» about one stem in three (13-49%); a real quiz of ours: 25 of 30. The writer is told the mix, and how many of the
//     stems already written open with «Which» - above one in three, to open its own another way
const ex = (w, n) => Array.from({ length: n }, (_, i) => ({ purpose: 'p' + i, stem: i < w ? 'Which item is listed ' + i + '?' : 'The outermost layer ' + i + ' is:', type: 'basic_recall' }));
const [sysO, many] = E.P.generate([slots[2]], pages, st, ex(4, 6), {}, false, []); const [, few] = E.P.generate([slots[2]], pages, st, ex(2, 6), {}, false, []);
assert(/at most one stem in three opens with «Which»/.test(sysO) && /ends with a colon/.test(sysO), 'the writer is told the real exams\' mix of openings');
assert(/OPENINGS: 4 of the 6 stems above open with «Which» - more than one in three: open yours another way/.test(many), 'four of six: told to open another way');
assert(/OPENINGS: 2 of the 6 stems above open with «Which»\./.test(few), 'two of six: only the count');
assert(!/OPENINGS/.test(E.P.generate([slots[2]], pages, st, ex(4, 6), {}, true, [])[1]), 'the compact prompt: unchanged');
assert(E.WHICH.test('Which of the following?') && E.WHICH.test('أيّ مما يلي صحيح؟') && E.WHICH.test('أي العظام') && !E.WHICH.test('What is it?') && !E.WHICH.test('أين يقع؟'), 'what counts as a «Which» opening');
console.log('4d) openings: the real exams\' mix told; above one «Which» in three the writer is told to open its stems another way; the compact prompt unchanged');

// 5) NOT/EXCEPT asked less
assert(E.CALIB.not_except > 0 && E.CALIB.not_except < 0.6 && Object.keys(E.CALIB).join() === 'not_except', 'only NOT/EXCEPT is weighed down: ' + JSON.stringify(E.CALIB));
console.log('5) the local generator: NOT/EXCEPT weighed down (x' + E.CALIB.not_except + '); Claude\'s questions follow the college exams\' mix (NOT/EXCEPT ' + Math.round(100 * E.EXAM_MIX.not_except) + '%)');
// 6) the logic of the options (a real quiz after the calibration, «7-CVS 2»): the stem answering half of a two-part option; every distractor the key with ONE part
//    changed (the key in the middle); the writer and the blind reviewer told about synonyms, impossible values and the stem's own kind
const has = (x, code) => E.validateQ(x, ctx).some((i) => i.code === code && i.severity === 'decisive');
const Q2 = (stem, o, ci) => ({ ...q(o, ci, stem) });
const ecg = ['Pressure exerted on the arterial wall; waves P, Q, R and S only', 'Pressure exerted on the arterial wall; waves P, Q, R, S and T', 'Sum of electrical activity transmitted to the body surface; waves P, Q, R, S and T', 'Sum of electrical activity transmitted to the body surface; waves P, Q, R and S only'];
assert(has(Q2("An ECG is described as a tool that records the heart's electrical activity using surface electrodes. Which pair correctly gives what it records and the waves of a normal tracing?", ecg, 2), 'key_in_stem'), 'the stem names half of the key (electrical activity): caught');
assert(!has(Q2('Which pair correctly gives what an ECG records and the waves of a normal tracing?', ecg, 2), 'key_in_stem'), 'the same grid, the stem neutral: passes');
assert(!has(Q2('Which contrast between pulse pressure and mean arterial pressure (MAP) is correct?', ['Pulse pressure is the average pressure throughout the cardiac cycle; MAP is the difference between systolic and diastolic pressures', 'Pulse pressure is the highest pressure reached during systole; MAP is the lowest pressure reached during diastole', 'Pulse pressure is the difference between systolic and diastolic pressures; MAP is the average pressure throughout the cardiac cycle', 'Pulse pressure is the sum of systolic and diastolic pressures; MAP is the highest pressure reached during systole'], 2), 'key_in_stem'), 'a joining word («between») in the stem and the key tells nothing: passes');
const adh = (a, b, c) => `Released from the ${a} pituitary after hypothalamic osmoreceptors are ${b}; promotes ${c}`;
assert(has(Q2('Which is the best description of ADH (vasopressin) in the long-term regulation of arterial blood pressure?', [adh('anterior', 'stimulated by dehydration', 'water reabsorption and vasoconstriction'), adh('posterior', 'stimulated by dehydration', 'water reabsorption and vasoconstriction'), adh('posterior', 'inhibited by hypervolemia', 'water reabsorption and vasoconstriction'), adh('posterior', 'stimulated by dehydration', 'water excretion and vasodilation')], 1), 'convergence_cue'), 'every distractor the key with one part changed: caught');
assert(!has(Q2('Which is the best description of ADH (vasopressin) in the long-term regulation of arterial blood pressure?', [adh('posterior', 'stimulated by dehydration', 'water reabsorption and vasoconstriction'), adh('posterior', 'inhibited by hypervolemia', 'water excretion and vasodilation'), adh('anterior', 'stimulated by dehydration', 'water excretion and vasodilation'), adh('anterior', 'inhibited by hypervolemia', 'water reabsorption and vasoconstriction')], 0), 'convergence_cue'), 'every changed part in exactly two options: passes');
assert(!has(Q2('A ventricle has an EDV of 120 mL and an ESV of 50 mL. Which conclusion follows?', ['Stroke volume is 70 mL and ejection fraction is about 42%', 'Stroke volume is 170 mL and ejection fraction is about 71%', 'Stroke volume is 50 mL and ejection fraction is about 42%', 'Stroke volume is 70 mL and ejection fraction is about 58%'], 3), 'convergence_cue'), 'the middle is a distractor (no cue to the key): passes');
assert(!has(Q2('Which cells secrete the hormone that lowers blood glucose?', ['Beta cells of the pancreatic islets', 'Alpha cells of the pancreatic islets', 'Delta cells of the pancreatic islets', 'Acinar cells of the pancreatic islets'], 0), 'convergence_cue'), 'one part, four values (all equally far): passes');
assert(!has(Q2('Which statement about the leads of the 12-lead ECG is the most accurate?', ['The six precordial leads V1-V6 are a mixture of bipolar and unipolar leads viewing the horizontal plane.', 'The six precordial leads V1-V6 are all bipolar leads viewing the horizontal plane.', 'Leads I, II and III are bipolar limb leads, whereas aVR, aVL and aVF are unipolar limb leads.', 'Leads I, II and III are unipolar limb leads, whereas aVR, aVL and aVF are bipolar limb leads.'], 2), 'convergence_cue'), 'two pairs of statements: passes');
assert(/9\. Options only knowledge separates/.test(sys) && /«primary \(essential\)» and «idiopathic»/.test(sys) && /no fraction above 100%/.test(sys) && /changing ONE part of the key/.test(sys), 'the writer: the stem rules out nothing, no synonyms, the stem\'s own kind and possible values, no key in the middle');
assert(!/Options only knowledge separates/.test(csys), 'the compact prompt: unchanged');
const vb = E.P.verifyBatch([{ id: 'q1', c: { qtype: 'basic_recall', stem: 's', options: ['a', 'b', 'c', 'd'] } }], pages, false).join('\n');
assert(/same_as_other = it means the same as another option \(a synonym or other name/.test(vb) && /list BOTH options/.test(vb) && /a value that cannot exist/.test(vb) && /not of the kind the stem asks for/.test(vb), 'the blind reviewer: synonyms (both named), impossible values, the stem\'s own kind');
console.log('6) options: the stem answering half of a pair, and the key in the middle of one-change distractors - caught; balanced grids, a joining word, a middle distractor, one part of four values - pass; the writer and the reviewer told');
// 7) a second real quiz («Respiratory system», 10 questions): the key the odd one out (the only «increased» among three «decreased»); «X only» and «Y only» beside the
//    key that joins them; one question's stem saying another's answer in passing (three of its words in a row) - caught; two and two, a key among its own kind - pass
assert(has(Q2('A patient with chronic anemia shows a shift of the oxygen-hemoglobin dissociation curve that favors oxygen unloading to the tissues. Which change most likely explains this shift?', ['Increased 2,3-DPG in the red blood cells', 'Decreased H+ concentration in the blood', 'Decreased PCO2 in the blood', 'Decreased temperature of the tissues'], 0), 'convergence_cue'), 'the only «increased» among three «decreased»: caught');
assert(!has(Q2('A patient with chronic anemia shows a shift of the oxygen-hemoglobin dissociation curve that favors oxygen unloading to the tissues. Which change most likely explains this shift?', ['Increased 2,3-DPG in the red blood cells', 'Increased pH of the blood', 'Decreased PCO2 in the blood', 'Decreased temperature of the tissues'], 0), 'convergence_cue'), 'two and two: passes');
assert(!has(Q2('Which change shifts the curve to the left?', ['Decreased 2,3-DPG in the red blood cells', 'Decreased pH of the blood', 'Decreased PCO2 in the blood', 'Decreased temperature of the tissues'], 0), 'convergence_cue'), 'every option the same direction: passes');
assert(has(Q2('The respiratory neuronal center is located in:', ['the pons and the midbrain', 'the entire length of the medulla and pons', 'the medulla only, without the pons', 'the pons only, without the medulla'], 1), 'convergence_cue'), '«X only» and «Y only» beside the key that joins them: caught');
assert(!has(Q2('The respiratory neuronal center is located in:', ['the pons and the midbrain', 'the entire length of the medulla and pons', 'the cerebellum and the medulla', 'the spinal cord only'], 1), 'convergence_cue'), 'one «only», nothing joined: passes');
const pagesN = Array.from({ length: 20 }, (_, i) => E.norm(i === 3 ? 'Surfactant reduces the surface tension of the alveolar fluid.' : `Page ${i}: the surface area and O2 tension; airway resistance reduces flow; alveolar fluid lines the alveoli.`));
const common = (k) => pagesN.filter((t) => t.includes(k)).length >= Math.max(3, Math.ceil(pagesN.length * 0.15));
const q3 = { ...Q2('A newborn delivered at 28 weeks develops respiratory distress because the alveoli lack the secreted substance that reduces surface tension. Which pair of components makes up this substance?', ['Dipalmitoylphosphatidyl choline and Apo proteins', 'Sphingomyelin and elastin fibers', 'Sphingomyelin and Apo proteins', 'Dipalmitoylphosphatidyl choline and elastin fibers'], 0), slot: 3 };
const q7 = { ...Q2('Why does the fluid layer lining the alveolus contain surfactant?', ['It increases the surface area of the alveolar epithelium', 'It reduces the thickness of the capillary basement membrane', 'It increases the surface tension of the alveolar fluid', 'It reduces the surface tension of the alveolar fluid'], 3), slot: 7 };
assert.strictEqual(E.leaks(q7, [q3], false, common), 3, 'a stem that says another question\'s answer in passing (the phrase is rare, its words are not): caught');
const q6 = { ...Q2('The total quantity of blood present in the lung capillaries at any given instant is:', ['5 to 10 ml', '60 to 140 ml', '50 to 100 ml', '0.3 ml'], 1), slot: 6 };
assert.strictEqual(E.leaks(q7, [q6], false, common), null, 'an unrelated question: passes');
assert(/«during inspiration» already says «air flowing in»/.test(sys) && /never the odd one out/.test(sys), 'the writer: a stem that implies the answer, and the odd one out');
console.log('7) the odd one out, «X only» + «Y only» beside «X and Y», and one stem saying another\'s answer in passing - caught; balanced and unrelated ones pass');
// 8) the item-writing checklist (the classic test-wise cues) for the questions an AI writes - the local generator keeps its own forms:
//    a pair of opposites holding the key; absolute words only in the distractors; a stem's «a/an» only the key fits; overlapping ranges; the key alone in its form;
//    and the blind reviewer's guess from the wording alone (cue_guess = the key, with a named cue: written again; another option, or no cue: nothing)
const pair = (o, ci, stem = 'Why does the fluid layer lining the alveolus contain surfactant?') => Q2(stem, o, ci);
assert(has(pair(['It increases the surface area of the alveolar epithelium', 'It reduces the thickness of the capillary basement membrane', 'It increases the surface tension of the alveolar fluid', 'It reduces the surface tension of the alveolar fluid'], 3), 'convergence_cue'), 'the only pair of opposites holds the key: caught');
assert(!has(pair(['It increases the surface area of the alveolar epithelium', 'It reduces the surface area of the alveolar epithelium', 'It increases the surface tension of the alveolar fluid', 'It reduces the surface tension of the alveolar fluid'], 3), 'convergence_cue'), 'two pairs of opposites (a 2x2 grid): passes');
assert(!has(Q2('The QRS complex on a normal ECG tracing reflects:', ['ventricular repolarization', 'ventricular depolarization', 'atrial depolarization', 'atrial repolarization'], 1), 'convergence_cue'), 'the ECG waves grid: passes');
assert(!E.validateQ({ ...pair(['To increase oxygen supply', 'To decrease oxygen supply', 'To reduce bronchial secretion', 'To hide from immune defense'], 0, 'Why does sympathetic activity dilate the vessels of skeletal muscle?') }, { ...ctx, local: true }).some((i) => i.code === 'convergence_cue'), 'the local generator\'s own reversed sentence: kept as it was');
assert(has(Q2('Which statement about surfactant is correct?', ['It always increases surface tension', 'It is never secreted by type II cells', 'It reduces surface tension in the alveoli', 'It is found only in the bronchi'], 2), 'convergence_cue'), 'absolute words in every distractor, none in the key: caught');
assert(has(Q2('The cell that secretes surfactant is an', ['Alveolar type II cell', 'Macrophage of the septum', 'Ciliated columnar cell', 'Goblet cell of the bronchus'], 0), 'convergence_cue'), 'a stem ending in «an» that only the key fits: caught');
assert(!has(Q2('The cell that secretes surfactant is the:', ['Alveolar type II cell', 'Macrophage of the septum', 'Ciliated columnar cell', 'Goblet cell of the bronchus'], 0), 'convergence_cue'), 'no article at the end: passes');
assert(has(Q2('The total quantity of blood present in the lung capillaries at any given instant is:', ['5 to 10 ml', '60 to 140 ml', '50 to 100 ml', '0.3 ml'], 1), 'ambiguous_range'), 'a distractor range overlapping the key range: caught');
assert(!has(Q2('The total quantity of blood present in the lung capillaries at any given instant is:', ['5 to 10 ml', '60 to 140 ml', '250 to 400 ml', '0.3 ml'], 1), 'ambiguous_range'), 'ranges apart: pass');
assert(has(Q2('Which phase of bacterial growth shows cell numbers decreasing at a logarithmic rate?', ['Stationary phase', 'Lag phase', 'Death (decline) phase', 'Log phase'], 2), 'convergence_cue'), 'the key alone with a gloss in brackets: caught');
const vr = { chosen_index: 3, answerable_from_source: true, single_best_answer: true, sufficient_data: true, needs_outside_knowledge: false, flaws: [], severity: 'none' };
const insp = Q2('During a quiet inspiration, the thoracic cavity enlarges. Which finding is expected in the lungs at that moment?', ['Smaller lung volume, higher intrapulmonary pressure, air flowing out', 'Smaller lung volume, lower intrapulmonary pressure, air flowing in', 'Larger lung volume, higher intrapulmonary pressure, air flowing out', 'Larger lung volume, lower intrapulmonary pressure, air flowing in'], 3);
const tw = (r) => E._judge({ ...vr, ...r }, insp, { external_mode: 'source_only' }).filter((i) => i.code === 'testwise_cue');
assert.strictEqual(tw({ cue_guess: 3, cue: 'stem_implies' }).length, 1, 'the reviewer read the key from the wording alone (the stem implies it): written again');
assert.strictEqual(tw({ cue_guess: 1, cue: 'stem_implies' }).length, 0, 'the wording pointed elsewhere: nothing');
assert.strictEqual(tw({ cue_guess: 3, cue: null }).length + tw({ cue_guess: null }).length + tw({}).length, 0, 'no cue named, or none: nothing');
const vb2 = E.P.verifyBatch([{ id: 'q1', c: insp }], pages, false).join('\n'), vbc = E.P.verifyBatch([{ id: 'q1', c: insp }], pages, true).join('\n');
assert(/cue_guess: BEFORE solving, read the question as a student who has never studied this lecture/.test(vb2) && /"cue_guess"/.test(vb2), 'the full reviewer prompt asks for the guess from the wording');
assert(!/cue_guess/.test(vbc), 'the compact reviewer prompt: unchanged');
console.log('8) the checklist: opposites, absolute words, grammar, overlapping ranges, the key alone in its form - caught (AI questions; the local generator as it was); the reviewer\'s guess from the wording alone decides only when it names a cue and lands on the key');
console.log('calibration ok');
