// node claude-edition/test/coverage.test.js — the WHOLE lecture is asked about: every slide that carries content gets a question once the count allows it,
// including the shapes slides really have (an outline list «• Physical Assessment / ◦ Inspection …», a numbered list under a lead, a numbered heading over items,
// «Title / Is the science of …», a topic continued over several slides); and a list continued over slides is never asked as complete («which is NOT listed»).
global.window = {}; require('../engine.js'); require('../rules.js'); const E = window.QZE, R = E.rules; const assert = require('assert');
const mk = (arr) => arr.map((t, i) => ({ ref: 'd1p' + (i + 1), text: t, doc_id: 'd', page_no: i + 1 }));
const pages = mk([
  'Assessment Techniques\n• Physical Assessment\n◦ Inspection\n◦ Palpation\n◦ Auscultation\n◦ Percussion',
  'Uses of Documentation Forms\nKardex\nMedication administration record\nFlow sheets and checklists\nCare plans',
  'Uses of Documentation Forms (continued_1)\nIncident report\nDocument out-of-the-ordinary\nBe objective\nInclude incident and action taken',
  'Cholinergic Neurons\nThe neurons that are cholinergic\n(1) all preganglionic neurons,\n(2) all parasympathetic postganglionic neurons,\n(3) sympathetic postganglionic neurons that innervate sweat glands, and',
  'Microbial Genetics\nIs the science of heredity; includes the study of genes and how they are expressed.',
  'Breaking the Chain\n4. Mode of transmission\nHand hygiene\nPersonal protective equipment\nFood safety\nCleaning and disinfection',
  'Oxygen Requirements\nObligate aerobes require oxygen to live.\nFacultative anaerobes can grow with or without oxygen.\nMicroaerophiles require low oxygen concentrations to grow.',
  'Temperature Classes\nPsychrophiles grow best at cold temperatures below fifteen degrees.\nMesophiles grow best at moderate temperatures near body temperature.\nThermophiles grow best at high temperatures above forty five degrees.',
  'Key Terms\nGenotype: the genetic makeup of an organism carried in its DNA.\nPhenotype: the observable characteristics of an organism such as colour.\nMutation: a permanent change in the base sequence of the DNA.']);
const st = (n) => ({ count: n, focus: 'balanced', field: 'health', difficulty: 'mixed', language: 'source', external_mode: 'source_only' });
(async () => {
  // 1) the shapes are read
  const m = R.mine(pages); const L = (lead) => m.lists.find((l) => l.lead === lead);
  assert(L('Physical Assessment') && L('Physical Assessment').items.join('|') === 'Inspection|Palpation|Auscultation|Percussion', 'outline list: ' + JSON.stringify(m.lists.map((l) => l.lead)));
  assert(!m.lists.some((l) => l.items.includes('Physical Assessment')), 'no list mixing the two outline levels');
  const ch = L('The neurons that are cholinergic'); assert(ch && ch.items.length === 3 && ch.items.every((it) => !/,?\s*and$/.test(it)), 'numbered items under a lead: ' + JSON.stringify(ch));
  assert(L('Mode of transmission') && L('Mode of transmission').items.length === 4, 'a numbered heading over plain items');
  assert(L('Incident report') && L('Incident report').partial, 'a list on a continued slide is incomplete'); assert(m.lists.filter((l) => l.topic === L('Incident report').topic).every((l) => l.partial), 'all parts of a continued topic are incomplete');
  assert(m.defs.some((d) => d.term === 'Microbial Genetics' && /science of heredity/.test(d.tail)), '«Title / Is the science of …» is a definition');
  console.log('1) outline list, numbered list, numbered heading, continued topic, «Title / Is …» definition: all read');

  // 2) with as many questions as slides, every slide is asked about; with fewer, every TOPIC first
  const gen = async (n) => (await R.generate(E.buildPlan(R.analyse(pages), st(n), E.support(pages.map((p) => p.text), 'health')), pages, st(n), () => {})).accepted;
  const q = await gen(18); const per = {}; q.forEach((c) => new Set(c.evidence.map((e) => e.page)).forEach((p) => { per[p] = (per[p] || 0) + 1; }));
  const missed = pages.filter((p) => !per[p.ref]).map((p) => p.ref); console.log(`2) 18 questions over 9 slides: ${9 - missed.length}/9 slides asked about`, JSON.stringify(per));
  assert.deepStrictEqual(missed, [], 'every slide gets a question');
  const q7 = await gen(8); const topics = new Set(q7.flatMap((c) => c.evidence.map((e) => (pages.find((p) => p.ref === e.page).text.split('\n')[0]).replace(/\s*\(cont[^)]*\)$/, ''))));
  assert(topics.size >= 7, '8 questions reach at least 7 of the 8 topics: ' + topics.size); console.log(`   8 questions reach ${topics.size} of 8 topics`);

  // 3) never «which is NOT listed» / «which set» from an incomplete list; wrong options never from the rest of its topic
  const bad = q.filter((c) => ['listNot', 'setOf'].includes(c.form) && c.evidence.some((e) => ['d1p2', 'd1p3'].includes(e.page)));
  assert.deepStrictEqual(bad.map((c) => c.stem), [], 'no NOT-listed / set question from a continued list');
  q.filter((c) => c.form === 'listBelongs' && c.evidence.some((e) => ['d1p2', 'd1p3'].includes(e.page))).forEach((c) => {
    const topicText = E.norm(pages[1].text + ' ' + pages[2].text); c.options.filter((_, i) => i !== c.correct_index).forEach((o) => assert(!topicText.includes(E.norm(o)), 'a wrong option is not from the same topic: ' + o)); });
  console.log('3) continued lists: no «NOT listed», wrong options from other topics');

  // 4) NO PADDING: asked for far more than the lecture holds, the quiz is shorter - never a «Review» copy, never the same question text twice, never the same
  //    sentence blanked again - and every slide that can be asked about still is
  const big = await gen(80); const norm = (t) => E.norm(String(t).replace(/^(Review|مراجعة): /, ''));
  assert(big.length < 80, 'shorter than asked: ' + big.length); assert(!big.some((c) => /^(Review|مراجعة): /.test(c.stem) || c.review), 'no review copies');
  const stems = big.map((c) => norm(c.stem)); assert.strictEqual(new Set(stems).size, stems.length, 'no question text twice');
  const blanked = big.filter((c) => /cloze/i.test(c.form || '')).map((c) => c.evidence[0].quote); assert.strictEqual(new Set(blanked).size, blanked.length, 'no sentence blanked twice');
  assert.deepStrictEqual(pages.filter((p) => !big.some((c) => c.evidence.some((e) => e.page === p.ref))).map((p) => p.ref), [], 'still every slide');
  assert.strictEqual((await gen(200)).length, big.length, 'asking for more gives the same real questions, not more copies');
  console.log(`4) asked for 80 from 9 slides: ${big.length} real questions (no copy, no repeated text, no sentence blanked twice); asked for 200: the same`);

  // 5) THE WHOLE LECTURE, its end included: a 30-slide lecture asked for 10 questions - every third of it gets questions, no long run of slides is skipped
  const long = mk(Array.from({ length: 30 }, (_, i) => { const t = ['Antigen', 'Antibody', 'Vaccine', 'Pathogen', 'Toxin', 'Enzyme', 'Hormone', 'Receptor', 'Neuron', 'Synapse', 'Platelet', 'Plasma', 'Lymph', 'Spleen', 'Thymus', 'Marrow', 'Insulin', 'Glucagon', 'Cortisol', 'Thyroxine', 'Nephron', 'Alveolus', 'Bronchus', 'Pleura', 'Sinus', 'Cornea', 'Retina', 'Cochlea', 'Dermis', 'Keratin'][i];
    return `${t}\n${t}: a structure or substance described in section ${i + 1} of the course with its own distinct role in the body.\n${t} is studied in detail because its failure leads to a characteristic group of clinical findings.`; }));
  const q10 = (await R.generate(E.buildPlan(R.analyse(long), st(10), E.support(long.map((p) => p.text), 'health')), long, st(10), () => {})).accepted; const at = q10.flatMap((c) => [...new Set(c.evidence.map((e) => E.pn(e.page)))]);
  const thirds = [0, 1, 2].map((k) => at.filter((n) => n > k * 10 && n <= (k + 1) * 10).length); let run = 0, longest = 0; for (let n = 1; n <= 30; n++) { run = at.includes(n) ? 0 : run + 1; longest = Math.max(longest, run); }
  console.log(`5) 10 questions over 30 slides: per third ${thirds.join('/')}, longest run of skipped slides ${longest}`); assert(thirds.every((x) => x >= 2), 'every third of the lecture is asked about'); assert(longest <= 5, 'no long run of slides skipped');
  // 6) a list keeps its words, not its numbering; a list introduced by «Examples are:» is named after its slide; a verb is not a term; a heading is not blanked
  const L6 = R.mine(mk(['Function of DNA in Microbiology\nI- Replication\nII- Transcription\nIII- Translation\nIV- Mutation', 'Dynamics of transmission\nExamples are:\n• Human reservoirs\n• Animal reservoirs\n• Reservoir in non-living things',
    'Parasympathetic Effects\nStimulates: digestion, reduction in heart rate and blood pressure\nEffects of the two branches of the ANS']));
  const fd = L6.lists.find((l) => /Function of DNA/.test(l.lead)); assert(fd && fd.items.join('|') === 'Replication|Transcription|Translation|Mutation', 'numbering gone: ' + JSON.stringify(fd && fd.items));
  assert(!L6.lists.some((l) => /^Examples are/i.test(l.lead)) && L6.lists.some((l) => l.lead === 'Dynamics of transmission'), 'named after its slide: ' + JSON.stringify(L6.lists.map((l) => l.lead)));
  assert(!L6.defs.some((d) => d.term === 'Stimulates'), 'a verb is not a term'); assert(!L6.cloze.some((c) => /two branches of the ANS/.test(c.sentence)), 'a heading is not blanked');
  console.log('6) list numbering removed; «Examples are» named after its slide; «Stimulates» not a term; a heading not blanked');
  // 7) the text a student reads is readable, whatever form wrote it: no box / symbol, no Arabic option in an English question, no broken words; codes stay
  const tf = (stem, options) => R.textFault({ stem, options });
  assert(tf('Which of the following does the lecture state about "There are 2 major regulatory system in the body"?', ['Bram', '·الأعصاب(الأعصابالشوكيةوالأعصابالقحفية)', 'الجهازالعصبيا·لكي(0Nº)', 'Sensory input']), 'picture text as options');
  assert(tf('Two students summarise. Student A: "\uF0D8 The blood is collected"', ['Both', 'Only A', 'Only B', 'Neither']), 'a symbol-font box');
  assert.strictEqual(tf('Emerges from ____', ['S2-S4', 'T1 to L2', 'C1–C4', 'T1–T6']), null); assert.strictEqual(tf('Which is used in CO2 fixation?', ['NADPH', 'H2O', 'Vitamin B12', 'IL-6']), null);
  assert.strictEqual(tf('ما وظيفة DNA؟', ['حمل المعلومات الوراثية', 'الهضم', 'الحركة', 'الإخراج']), null);
  console.log('7) unreadable text refused at acceptance (picture text, symbol boxes); codes (S2-S4, CO2, B12, IL-6) and Arabic questions with English terms kept');
  { // 8) MORE SECTIONS THAN QUESTIONS: the sections left without one are those that teach least - not those whose types ran out (a real 50-question quiz of a
    // 56-section lecture left out its whole parathyroid part at the end, 54 words, while a 13-word slide kept its question)
    const W = [40, 9, 45, 38, 8, 42, 39, 41, 60, 58];      // the words of sections S1..S10: S2 and S5 teach little, S9 and S10 most (at the end)
    const objectives = W.map((w, i) => ({ id: 'o' + (i + 1), statement: 'Fact ' + (i + 1) + ' of the lecture', pages: ['d1p' + (i + 1)], section: 'S' + (i + 1), section_label: 'Section ' + (i + 1),
      supports: i >= 8 ? { mechanisms: { pages: ['d1p' + (i + 1)] } } : { basic_recall: { pages: ['d1p' + (i + 1)] }, understanding: { pages: ['d1p' + (i + 1)] } } }));      // (the last two support another type: their quota runs out first)
    const an = { objectives, page_words: Object.fromEntries(W.map((w, i) => ['d1p' + (i + 1), w])), page_sections: Object.fromEntries(W.map((w, i) => ['d1p' + (i + 1), 'S' + (i + 1)])) };
    const plan = E.buildPlan(an, { count: 8, difficulty: 'medium', language: 'source' }, null); const got = new Set(plan.slots.map((x) => x.section_key));
    assert.strictEqual(plan.slots.length, 8); assert.strictEqual(got.size, 8, 'as many sections asked as there are questions');
    assert(got.has('S9') && got.has('S10') && !got.has('S2') && !got.has('S5'), 'the two sections that teach least are the ones left out: ' + [...got].sort().join(','));
    console.log('8) more sections than questions: the ones left out are those that teach least (8 of 10: S2 and S5, 9 and 8 words), never the end of the lecture'); }
  console.log('coverage tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
