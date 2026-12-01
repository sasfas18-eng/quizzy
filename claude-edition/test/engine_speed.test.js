// node test/engine_speed.test.js — parallel waves cut wall-time without changing what gets accepted (simulated latency).
global.window = {}; require('../engine.js'); const E = window.QZE; const assert = require('assert');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = ['Glucose', 'Membrane', 'Receptor', 'Enzyme', 'Ligand', 'Vesicle', 'Nucleus', 'Hormone', 'Antibody', 'Synapse', 'Capillary', 'Platelet'];
const V = ['stabilises', 'amplifies', 'suppresses', 'transports', 'degrades', 'binds', 'activates', 'filters', 'recruits', 'modulates', 'synthesises', 'releases'];
const N = ['sodium', 'calcium', 'oxygen', 'lactate', 'insulin', 'thyroxine', 'collagen', 'fibrin', 'myosin', 'cortisol', 'plasma', 'glucagon'];
const pagesList = Array.from({ length: 12 }, (_, i) => ({ ref: `d1p${i + 1}`, text: `Topic ${i}: ${W[i]} is the ${i % 2 ? 'rapid' : 'gradual'} regulator that ${V[i]} ${N[i]} inside ${N[(i + 5) % 12]} tissue.`, doc_id: 'd', page_no: i + 1 }));
const slots = pagesList.map((p, i) => ({ slot: i + 1, qtype: 'basic_recall', objective: 'o' + i, objective_id: 'o' + i, pages: [p.ref], difficulty: 'easy', task: null }));
const plan = { slots, requested: 12, feasible_count: 12 };
function llmFor(delay, bad = new Set()) { const calls = { generate: 0, verify: 0, explain: 0 }; let inflight = 0, maxInflight = 0;
  return { calls, get maxInflight() { return maxInflight; }, async json(task, sys, prompt) { inflight++; maxInflight = Math.max(maxInflight, inflight); await sleep(delay);
    try {
      if (task === 'generate') { calls.generate++; const slotsIn = JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n'))); const pages = JSON.parse(prompt.slice(prompt.indexOf('\nPAGES:\n') + 8, prompt.indexOf('\nReturn JSON')));
        return { questions: slotsIn.map((s) => { const ref = s.pages[0]; const text = pages[ref]; const term = text.match(/^Topic \d+: (\w+)/)[1]; return { slot: s.slot, unwritable_reason: null, stem: 'Complete according to the lecture: ' + text.replace(term, '_____'),
          options: [term, 'distractorOne', 'distractorTwo', 'distractorThree'], correct_index: 0, explanation: 'الإجابة مبنية على نص المحاضرة: «' + text + '». الخيارات الأخرى لا تظهر.', purpose: 'p' + ref + 'x', reasoning_pattern: 'r', evidence: [{ page: ref, quote: text }], uses_external: false }; }) }; }
      if (task === 'verify') { calls.verify++; const qs = JSON.parse(prompt.slice(prompt.indexOf('QUESTIONS:\n') + 11, prompt.indexOf('\nReturn JSON'))); return { results: qs.map((q) => ({ id: q.id, chosen_index: bad.has(q.id) ? 1 : 0, answerable_from_source: true, single_best_answer: true, sufficient_data: true, flaws: [], severity: 'none' })) }; }
      calls.explain++; const it = JSON.parse(prompt.slice(prompt.indexOf('ITEMS:\n') + 7, prompt.indexOf('\nReturn JSON'))); return { results: it.map((x) => ({ id: x.id, explanation_supported: true, contradicts_source: false, notes: '' })) };
    } finally { inflight--; } } }; }
(async () => {
  const st = { field: 'science', language: 'en', external_mode: 'source_only' }; const t = {};
  for (const w of [1, 4]) { const llm = llmFor(40); const t0 = Date.now(); const r = await E.generate(llm, plan, pagesList, st, () => {}, { concurrency: w }); t[w] = { ms: Date.now() - t0, n: r.accepted.length, calls: llm.calls, max: llm.maxInflight, order: r.accepted.map((c) => c.slot).join(',') }; }
  console.log('sequential', JSON.stringify({ ms: t[1].ms, n: t[1].n, max: t[1].max }), 'parallel x4', JSON.stringify({ ms: t[4].ms, n: t[4].n, max: t[4].max }));
  assert.strictEqual(t[1].n, 12); assert.strictEqual(t[4].n, 12); assert.strictEqual(t[1].order, t[4].order, 'same accepted set in the same order'); assert(t[1].max <= 2, 'one lane: at most the blind check and the explanation check side by side'); assert(t[4].max >= 3, 'batches overlap');
  assert(t[4].ms < t[1].ms * 0.6, `parallel must be clearly faster (${t[4].ms} vs ${t[1].ms})`); assert(t[4].calls.verify >= 2 && t[4].calls.verify <= 4, 'one batched verify per batch, or one for two batches when the checks would not fit the lanes: ' + t[4].calls.verify); assert.strictEqual(t[4].calls.explain, t[4].calls.verify);
  { const llm = llmFor(100); const t0 = Date.now(); await E.generate(llm, plan, pagesList, st, () => {}, { concurrency: 4 }); const ms = Date.now() - t0;      // 12 slots in 4 parallel batches: write, then the two checks side by side
    console.log('one wave of 4 batches at 100 ms per request: ' + ms + ' ms (write + checks side by side = 2 round-trips; 3 one after the other took 300+)'); assert(ms < 280, 'the blind check and the explanation check run together: ' + ms); }
  { // two questions fail the blind check: when the round already holds the count needed (`want`), no second round is started; without `want` the two are retried as before
    const bad = new Set(['q6', 'q12']); const a = llmFor(5, bad), b = llmFor(5, bad);
    const ra = await E.generate(a, plan, pagesList, st, () => {}, { concurrency: 4, want: 10 }); const rb = await E.generate(b, plan, pagesList, st, () => {}, { concurrency: 4 });
    console.log(`count already met: ${ra.accepted.length} accepted with ${a.calls.generate} write requests (no retry round); without a target: ${b.calls.generate} (retry round)`);
    assert.strictEqual(ra.accepted.length, 10); assert.strictEqual(a.calls.generate, 4, 'one round only'); assert(b.calls.generate > 4, 'the retry round still exists when the count is not met'); }
  { // AN ACCOUNT THAT ANSWERS TWO AT ONCE (served: 2): what the checks send back is written again in FULL requests - one question refused in each of the two batches of
    // the round goes out as one request once the writer has nothing else to write (it used to be one request per batch's refusals: each request's fixed part paid again)
    const once = new Set(['q2', 'q10']), seen = new Set(); const llm = llmFor(5); const json = llm.json.bind(llm); const sizes = [];
    llm.json = async (task, sys, prompt) => { if (task === 'generate') sizes.push(JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n'))).length);
      const r = await json(task, sys, prompt); if (task === 'verify') r.results.forEach((x) => { if (once.has(x.id) && !seen.has(x.id)) { seen.add(x.id); x.chosen_index = 1; } }); return r; };
    const r = await E.generate(llm, plan, pagesList, st, () => {}, { concurrency: 1, served: 2, pipeline: true, want: 12 });
    console.log(`two refused, one in each batch: written again in ${sizes.length - 2} request(s) - write requests ${JSON.stringify(sizes)}; ${r.accepted.length} accepted`);
    assert.strictEqual(r.accepted.length, 12, 'the whole count'); assert.deepStrictEqual(r.accepted.map((c) => c.slot).sort((a, b) => a - b), plan.slots.map((s) => s.slot), 'every slot of the plan, once');
    assert.strictEqual(sizes.length, 3, 'two writes for the round, ONE for both refused questions: ' + JSON.stringify(sizes)); assert.strictEqual(sizes[2], 2); }
  { // A PAGE IN THE BACKGROUND: a browser runs its timers once a minute in a hidden tab, so a check never waits for a timer there. The first batch is written at once,
    // the others take 800 ms: on a visible page its check waits for its neighbours (here a 60 s wait asked for, cut short when the writing ends); hidden, it goes at once
    const run = async (hidden) => { if (hidden) global.document = { visibilityState: 'hidden' }; const llm = llmFor(5); const json = llm.json.bind(llm); const t0 = Date.now(); let firstCheck = null;
      llm.json = async (task, sys, prompt) => { if (task === 'generate' && !/"slot":1[,}]/.test(prompt)) await sleep(800); if (task === 'verify' && firstCheck == null) firstCheck = Date.now() - t0; return json(task, sys, prompt); };
      const r = await E.generate(llm, plan, pagesList, st, () => {}, { concurrency: 3, served: 2, pipeline: true, want: 12, checkWaitMs: 60000 }); delete global.document; return { n: r.accepted.length, firstCheck }; };
    const shown = await run(false), hidden = await run(true);
    console.log(`first check: ${shown.firstCheck} ms on a visible page (it waits for its neighbours), ${hidden.firstCheck} ms on a hidden one (at once)`);
    assert.strictEqual(hidden.n, 12); assert(hidden.firstCheck < 400 && shown.firstCheck >= 700, 'a hidden page checks at once: ' + JSON.stringify({ shown, hidden })); }
  { // WHAT AN EARLIER RUN OF THE QUIZ LEARNT IS NOT ASKED AGAIN: a part that refused every type it supports, and a part found asked out, get no slot in the next run
    // (a real quiz of a 550-word lecture ran three times and asked the same impossible things in each)
    const objectives = pagesList.map((p, i) => ({ id: 'o' + (i + 1), statement: 'Fact of topic ' + i, pages: [p.ref], section: 'S' + (i + 1), section_label: 'Topic ' + i, supports: { basic_recall: { pages: [p.ref] }, understanding: { pages: [p.ref] } } }));
    const an = { objectives, page_words: Object.fromEntries(pagesList.map((p) => [p.ref, 12])), page_sections: Object.fromEntries(pagesList.map((p, i) => [p.ref, 'S' + (i + 1)])) };
    const run = async (refusedPrior) => { const pl = E.buildPlan(an, { count: 10, difficulty: 'medium', language: 'source' }, null); const llm = llmFor(2); const json = llm.json.bind(llm); const asked = [];
      llm.json = async (task, sys, prompt) => { if (task === 'generate') JSON.parse(prompt.slice(prompt.indexOf('SLOTS:\n') + 7, prompt.indexOf('\nPAGES:\n'))).forEach((x) => asked.push(x.pages[0])); return json(task, sys, prompt); };
      const r = await E.generateToCount(llm, pl, pagesList, st, () => {}, { concurrency: 4, refusedPrior }); return { n: r.accepted.length, asked }; };
    const before = await run(null), after = await run({ types: { o3: ['basic_recall', 'understanding'] }, exhausted: ['o5'] });
    console.log(`refused before: ${after.n} accepted, pages asked ${[...new Set(after.asked)].sort().join(',')} (without it: ${[...new Set(before.asked)].sort().join(',')})`);
    assert(before.asked.includes('d1p3') || before.asked.includes('d1p5'), 'without the memory those parts are asked');
    assert.strictEqual(after.n, 10, 'the whole count'); assert(!after.asked.includes('d1p3') && !after.asked.includes('d1p5'), 'the refused part and the asked-out part are not asked again: ' + after.asked.join(',')); }
  console.log('engine speed tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
