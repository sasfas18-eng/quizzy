/* Quizzy · Claude edition — engine (browser port of the Python pipeline: taxonomy, support, planner, validators, prompts, generator).
 * Pure logic, no DOM/db: it receives an `llm.json(task, system, prompt)` function. */
(() => {
const QT = {
  basic_recall: ['الاسترجاع الأساسي', 'A single fact, definition, term, number or label stated in the source. No inference.'],
  understanding: ['فهم المفاهيم', "Tests grasp of a concept's meaning/role/why — not wording recall. Options differ in meaning, not phrasing."],
  mechanisms: ['الآليات والتفاصيل', 'How/why something works: causal steps, components, conditions, exact details the source gives.'],
  application: ['تطبيق المعلومات', 'Apply a rule/formula/principle from the source to a new concrete situation or numbers.'],
  critical_thinking: ['التفكير النقدي', "Evaluate, infer a consequence, spot a flaw, weigh evidence — reasoning the source's content supports."],
  scenarios: ['سيناريو تخصصي', "A realistic case vignette in the source's own field (clinical for health content, a domain case elsewhere)."],
  compare_contrast: ['المقارنة والتمييز', 'Distinguish two or more related items the source treats side by side.'],
  best_answer: ['أفضل إجابة', 'Several options are partly true; exactly one is the most complete/appropriate per the source. Say best/most appropriate in the stem.'],
  not_except: ['الاستثناء / غير الصحيح', 'Stem must contain NOT or EXCEPT (Arabic: ما عدا / غير صحيحة). Three options true per the source; the key is the false one.'],
  sequence: ['ترتيب الخطوات', "List items in the stem (numbered 1..n, shuffled). Each option is a COMPLETE ordering of the same items (e.g. '2 → 4 → 1 → 3'). Only an order the source states."],
};
const ORDER = Object.keys(QT);
// the full prompt (Claude) describes these types at the level of the owner's college exams - direct, nothing between the lines; the compact prompt keeps QT's
const QT_EXAM = {
  understanding: 'What a stated concept means, what it is for or why it holds, as the lecture states it; the options differ clearly in meaning.',
  application: 'Apply a stated definition, category, rule or value to a short new example (one or two sentences).',
  critical_thinking: 'One short inference that follows directly from one or two statements of the lecture; every premise is on the pages.',
  scenarios: 'A short case (one or two sentences) whose ONE key detail is an example the lecture gives -> the category, stage, level, role or principle it shows.',
  best_answer: "The best definition, description, example or action per the lecture (say best / most appropriate in the stem): the key is the lecture's own statement, the other options are clearly less fitting." };
// the owner's real exams (docs/EXAM-CALIBRATION.md): NOT/EXCEPT is almost never asked (0-2%) - a quiz asks it less, still following its lecture
const CALIB = { not_except: 0.45 };
// and when Claude writes the questions (the settings' generator, «claude» by default), each type's weight is its share of those exams (252 questions) times the
// square root of what the lecture holds for it: a lecture with as much material for every type gets the exams' own mix, and a type the lecture barely supports
// stays small (it is never asked beyond what the lecture sustains). The local generator (the closed public site) keeps the former weights.
// «نظرة المنسق»: the turn an objective waits for, by its odds (5 = asked first; each question of a part adds about one per page of it, so an odds-5 objective
// gets two or three before an odds-3 one gets its first, and an odds-1 one comes only when the count needs it)
const COORD_PEN = { 5: 0, 4: 0.35, 3: 0.8, 2: 1.6, 1: 3 };
const EXAM_MIX = { basic_recall: 0.42, scenarios: 0.14, best_answer: 0.13, mechanisms: 0.09, application: 0.09, understanding: 0.06, sequence: 0.03, compare_contrast: 0.02, critical_thinking: 0.01, not_except: 0.01 };
const BASE_W = { basic_recall: .12, understanding: .14, mechanisms: .12, application: .12, critical_thinking: .08, scenarios: .10, compare_contrast: .10, best_answer: .08, not_except: .07, sequence: .07 };
const FOCUS = { balanced: {}, understand_apply: { understanding: 2, application: 2.2, mechanisms: 1.4, scenarios: 1.5, basic_recall: .5 },
  critical: { critical_thinking: 3, best_answer: 1.8, scenarios: 1.6, not_except: 1.3, basic_recall: .4 }, recall: { basic_recall: 3, not_except: 1.4, sequence: 1.4, compare_contrast: 1.2, critical_thinking: .4, scenarios: .4 } };
const FIELD_CUES = {
  health: /patient|clinical|diagnos|symptom|treatment|therapy|disease|cardiac|ventric|pharmac|anatom|physiolog|syndrome|مريض|سريري|تشخيص|أعراض|علاج|مرض|قلب|دواء|تشريح/gi,
  science: /experiment|molecule|chemical|reaction|organelle|mitochond|species|ecosystem|photosynth|atom|تجربة|جزيء|تفاعل|خلية|ذرة|كيمياء|أحياء|فيزياء/gi,
  engineering: /circuit|voltage|stress|beam|torque|thermodynamic|signal|turbine|دائرة|جهد|هندس|عزم|إشارة/gi,
  cs: /algorithm|function|variable|database|compiler|network|software|code|complexity|خوارزمية|برمج|قاعدة بيانات|شبكة/gi,
  math: /theorem|proof|integral|derivative|matrix|probability|variance|equation|نظرية|برهان|تكامل|مشتقة|مصفوفة|احتمال/gi,
  business: /market|revenue|profit|strategy|customer|accounting|inflation|supply|demand|سوق|إيراد|ربح|استراتيجية|محاسبة|اقتصاد/gi,
  law: /statute|contract|plaintiff|court|liability|jurisdiction|tort|قانون|عقد|محكمة|مسؤولية|دعوى/gi,
  humanities: /literature|philosoph|historical|society|culture|political|psycholog|أدب|فلسفة|تاريخ|مجتمع|ثقافة|سياسة|نفس/gi,
};
const FIELD_GUIDE = { health: 'Write a realistic CLINICAL vignette strictly using the concepts in the source.', other: 'Write a realistic applied case in the subject of the source. Do NOT use patients or clinical framing.' };
function detectField(t) { let best = 'other', sc = 2; for (const [k, rx] of Object.entries(FIELD_CUES)) { const n = (t.match(rx) || []).length; if (n > sc) { best = k; sc = n; } } return best; }

// ---------- heuristic support (same cues as the server edition)
const CUES = {
  mechanisms: [/\bmechanism/i, /\bbecause\b/i, /\bleads? to\b/i, /\bresults? in\b/i, /\bcauses?\b/i, /\bpathway/i, /آلية|بسبب|يؤدي إلى|ينتج عن|مسار/],
  application: [/\bformula/i, /\bequation/i, /\bcalculate/i, /\bexample/i, /\bapply/i, /=/, /\bsolve/i, /\bdose/i, /معادلة|قانون|مثال|احسب|تطبيق/, /\d+\s*(?:mg|kg|m|s|%|ml|mol|hz|v|a)\b/i],
  compare_contrast: [/\bvs\.?\b/i, /\bversus\b/i, /\bdiffer/i, /\bcompared? (?:to|with)/i, /\bwhereas\b/i, /\bunlike\b/i, /\bwhile\b/i, /\bsimilar/i, /بينما|بخلاف|الفرق|مقارنة|يختلف|على عكس/],
  sequence: [/\bstep\s*\d/i, /\bstages?\b/i, /\bphases?\b/i, /\bfollowed by\b/i, /\bnext\b/i, /\bfinally\b/i, /^\s*\d+[.)]\s/m, /مرحلة|خطوة|ثم |أولا|أولًا|تسلسل/],
  critical_thinking: [/\blimitation/i, /\bassum/i, /\badvantage/i, /\bdisadvantage/i, /\bhowever\b/i, /\bevidence/i, /\btrade-?off/i, /قيود|محدد|عيوب|مزايا|افتراض|دليل|لكن/],
  best_answer: [/\bmost (?:common|important|appropriate|likely)/i, /\bfirst[- ]line/i, /\bbest\b/i, /\bpreferred\b/i, /الأفضل|الأكثر|الأنسب/],
  not_except: [/\binclude[sd]?\b/i, /\btypes? of\b/i, /\bclassif/i, /\bcharacteristics/i, /\bcomponents?/i, /\bcriteria/i, /أنواع|تصنيف|خصائص|مكونات|معايير|^\s*[-•●▪]\s/m],
  understanding: [/\bdefin/i, /\bmeans?\b/i, /\brefers? to\b/i, /\bconcept/i, /\bprinciple/i, /تعريف|يعني|مفهوم|مبدأ/], basic_recall: [/\bdefin/i, /\d/, /تعريف|\d/],
  scenarios: [/\bcase\b/i, /\bpatient/i, /\bpresent(?:s|ing|ation)/i, /\bdiagnos/i, /\bsymptom/i, /\bscenario/i, /حالة|مريض|تشخيص|أعراض|سيناريو/],
};
function support(texts, field) {
  const text = texts.join('\n'); const words = Math.max(1, (text.match(/\w+/g) || []).length); const out = {};
  for (const code of ORDER) {
    const hits = (CUES[code] || []).reduce((a, rx) => a + (text.match(new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g')) || []).length, 0);
    let level, missing = null;
    const thr = { sequence: [6, 2], compare_contrast: [5, 2], application: [5, 2], scenarios: field === 'health' ? [6, 2] : [99, 3] }[code];
    if (code === 'scenarios' && field === 'health') { const c = (text.match(/patient|diagnos|symptom|clinical|treatment|مريض|تشخيص|أعراض|علاج/gi) || []).length; level = c >= 6 ? 'strong' : c >= 2 ? 'limited' : 'none'; }
    else if (thr) level = hits >= thr[0] ? 'strong' : hits >= thr[1] ? 'limited' : 'none';
    else level = hits / (words / 200) >= 1 ? 'strong' : hits >= 1 ? 'limited' : 'none';
    if (level === 'none') missing = { sequence: 'لا توجد عملية/خطوات مرتبة في النطاق.', compare_contrast: 'لا توجد عناصر متقابلة تُقارن.', application: 'لا توجد قوانين/أمثلة/أرقام.', scenarios: 'لا توجد مادة كافية لسيناريو تخصصي.' }[code] || 'إشارات النص لهذا النوع ضعيفة جدًا.';
    out[code] = { level, hits, missing };
  }
  out._meta = { words }; return out;
}

// ---------- planner
function lrm(weights, total) { const s = Object.values(weights).reduce((a, b) => a + b, 0); const o = {}; if (s <= 0 || total <= 0) { for (const k in weights) o[k] = 0; return o; }
  const raw = {}, base = {}; let used = 0; for (const k in weights) { raw[k] = weights[k] / s * total; base[k] = Math.floor(raw[k]); used += base[k]; }
  Object.keys(raw).sort((a, b) => (raw[b] - base[b]) - (raw[a] - base[a])).slice(0, total - used).forEach((k) => base[k]++); return base; }
function buildPlan(analysis, st, heur) {
  const requested = st.count || 20, focus = st.focus || 'balanced', objs = analysis.objectives, veto = {}; const prof = analysis.profile && analysis.profile.types ? analysis.profile.types : null;
  if (heur) for (const c of ORDER) if (heur[c].level === 'none' && c !== 'basic_recall' && c !== 'understanding' && !(prof && prof[c] && prof[c].capacity > 0)) veto[c] = heur[c].missing;      // the profile (which read the lecture properly) overrules the keyword cues
  if (prof) for (const c of ORDER) if (prof[c] && prof[c].capacity <= 0 && c !== 'basic_recall' && c !== 'understanding') veto[c] = 'لا يدعم محتوى المحاضرة هذا النوع.';
  const avail = Object.fromEntries(ORDER.map((c) => [c, []])); objs.forEach((o) => { for (const c in o.supports) if (avail[c] && !veto[c]) avail[c].push(o); });
  const cap = Object.fromEntries(objs.map((o) => [o.id, Math.max(1, o.capacity || 1, Math.min(6, (o.pages || []).length))])); /* (an objective over several slides can carry a question on each) */ const totalCap = Object.values(cap).reduce((a, b) => a + b, 0);
  const pairCap = Object.fromEntries(ORDER.map((c) => [c, avail[c].length])); const feasible = Math.min(requested, totalCap, Object.values(pairCap).reduce((a, b) => a + b, 0));
  // How many questions each type gets FOLLOWS THE LECTURE: with a profile, a type's weight is the square root of the questions its lecture can sustain (a type with four times the material gets
  // twice the share: lecture-driven, but never one type taking everything), and no type is asked for more than the lecture can sustain. Without a profile (an old analysis) the former recipe applies.
  const mult = FOCUS[focus] || {}; const weights = {}; const typeCap = Object.fromEntries(ORDER.map((c) => [c, prof && prof[c] ? Math.min(pairCap[c], Math.max(1, prof[c].capacity)) : pairCap[c]]));
  const exam = !!(st && st.generator && st.generator !== 'rules');
  // «نظرة المنسق» (the student's setting, Claude only): what the coordinator most likely asks comes first - an objective's odds (1-5, from the analysis) weigh its turn,
  // so the likely ones are asked first and more often, the unlikely ones last; its most likely points go with its slots (the writer's focus point). Without odds: as before.
  const coord = exam && !!(st && st.coordinator); const pen = (o) => (coord ? COORD_PEN[o.exam_odds || 3] : 0); const pts = (o) => (coord && o.exam_points ? { points: o.exam_points } : {});
  ORDER.forEach((c) => { if (pairCap[c] > 0) weights[c] = exam ? (prof && prof[c] ? Math.sqrt(Math.max(1, prof[c].capacity)) : 1) * EXAM_MIX[c] * (mult[c] || 1)
    : (prof && prof[c] ? Math.sqrt(Math.max(1, prof[c].capacity)) : BASE_W[c] * (heur && heur[c].level === 'strong' && !['basic_recall', 'understanding'].includes(c) ? 1.8 : 1)) * (mult[c] || 1) * (CALIB[c] || 1); });
  const quota = Object.keys(weights).length ? lrm(weights, feasible) : {};
  if (focus === 'balanced' && feasible >= Object.keys(weights).length) for (const c in weights) if (!quota[c]) { const d = Object.keys(quota).sort((a, b) => quota[b] - quota[a])[0]; if (quota[d] > 1) { quota[d]--; quota[c] = 1; } }
  for (let r = 0; r < 5; r++) { let over = 0; for (const c in quota) if (quota[c] > typeCap[c]) { over += quota[c] - typeCap[c]; quota[c] = typeCap[c]; }
    if (!over) break; const room = {}; for (const c in weights) if ((quota[c] || 0) < typeCap[c]) room[c] = weights[c]; const add = Object.keys(room).length ? lrm(room, over) : {}; for (const c in add) quota[c] = (quota[c] || 0) + add[c]; }
  const slots = [], used = new Set(), usedN = {}; const typeRoom = (o, c) => (usedN[o.id + '|' + c] || 0) < Math.max(1, Math.min(6, (o.pages || []).length));      // one question of a type per slide of the objective
  const secOf = (o) => ({ section_key: o.section || '', section_label: o.section_label || '' });
  const pageUse = {}, words = analysis.page_words || null;
  const push = (c, o) => { const sup = o.supports[c] || {}; slots.push({ qtype: c, objective_id: o.id, objective: o.statement, pages: pickPages(c, sup.pages || o.pages || [], pageUse, words), task: sup.task || null, ...secOf(o), ...pts(o) }); cap[o.id]--; usedN[o.id + '|' + c] = (usedN[o.id + '|' + c] || 0) + 1; used.add(o.id + '|' + c); };
  // COVER THE WHOLE LECTURE: each next question goes to the section with the fewest questions so far and, among those, the one FARTHEST from the sections already
  // asked about (so 10 questions over 14 pages reach the end of the lecture instead of piling up on its first pages); then the larger section.
  // a topic continued over several slides («… (continued_3)») is ONE topic: a short quiz reaches more topics before it returns to one
  const topicOf = (o) => o.section || String(o.statement || '').toLowerCase().replace(/\s*\((?:cont(?:inued)?[^)]*)\)\s*$/i, '').replace(/[^\p{L}\p{N} ]/gu, '').trim() || o.id; const nTopic = {}; const tUsed = (o) => nTopic[topicOf(o)] || 0;      // the lecture's own section when known (its headings)
  const tPages = {}; objs.forEach((o) => { (tPages[topicOf(o)] ||= new Set()); (o.pages || []).forEach((r) => tPages[topicOf(o)].add(r)); }); const tObjs = {}; objs.forEach((o) => { tObjs[topicOf(o)] = (tObjs[topicOf(o)] || 0) + 1; }); const tLoad = (o) => tUsed(o) / Math.max(1, tPages[topicOf(o)].size); const perPage = (o) => (nUsed[o.id] || 0) / Math.max(1, (o.pages || []).length) + 1.5 * slideLoad(o, pageUse, words);      // (questions of its part for each of its pages: a one-slide list is one slide)
  const posOf = Object.fromEntries(objs.map((o, i) => [o.id, i])), nUsed = {}; const far = (o) => { const taken = objs.filter((x) => nUsed[x.id]); return taken.length ? Math.min(...taken.map((x) => Math.abs(posOf[x.id] - posOf[o.id]))) : posOf[o.id] === 0 ? 1e3 : 0; };
  Object.keys(quota).sort((a, b) => pairCap[a] - pairCap[b]).forEach((c) => { let want = quota[c];
    while (want > 0) { const cand = avail[c].filter((o) => cap[o.id] > 0 && typeRoom(o, c)); if (!cand.length) break;
      cand.sort((a, b) => (1.5 * tLoad(a) + perPage(a) + pen(a)) - (1.5 * tLoad(b) + perPage(b) + pen(b)) || (nUsed[a.id] || 0) - (nUsed[b.id] || 0) || far(b) - far(a) || cap[b.id] - cap[a.id]); const o = cand[0]; push(c, o); nUsed[o.id] = (nUsed[o.id] || 0) + 1; nTopic[topicOf(o)] = tUsed(o) + 1; want--; } });
  // EVERY SECTION ONCE when the count allows it: a section (topic) still without a slot takes one from the section with the most slots (never that section's last one),
  // as a type the uncovered section supports (the same type when it can, else the basic ones)
  { const tSlots = (t) => slots.filter((s) => topicOf(objs.find((o) => o.id === s.objective_id) || {}) === t);
    const topics = [...new Set(objs.map(topicOf))]; const uncovered = topics.filter((t) => !tSlots(t).length);
    for (const t of uncovered) { const donorT = topics.map((x) => [x, tSlots(x).length]).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0]; if (!donorT) break;
      const o = objs.filter((x) => topicOf(x) === t && Object.keys(x.supports || {}).some((c) => avail[c] && !veto[c])).sort((a, b) => pen(a) - pen(b))[0]; if (!o) continue;
      const give = tSlots(donorT[0]).sort((a, b) => (b.qtype === 'basic_recall' ? 1 : 0) - (a.qtype === 'basic_recall' ? 1 : 0))[0];
      const c = o.supports[give.qtype] && !veto[give.qtype] ? give.qtype : ['basic_recall', 'understanding'].find((x) => o.supports[x] && !veto[x]) || Object.keys(o.supports).find((x) => avail[x] && !veto[x]);
      const sup = o.supports[c] || {}; slots.splice(slots.indexOf(give), 1, { qtype: c, objective_id: o.id, objective: o.statement, pages: pickPages(c, sup.pages || o.pages || [], pageUse, words), task: sup.task || null, ...secOf(o), ...pts(o) });
      cap[give.objective_id]++; cap[o.id]--; nUsed[give.objective_id]--; nUsed[o.id] = (nUsed[o.id] || 0) + 1; } }
  // MORE SECTIONS THAN QUESTIONS: the sections left without one were wherever the type quotas ran out - a real 50-question quiz of a 56-section endocrine lecture
  // left out its whole parathyroid part at the end («Effects of Parathyroid Hormone», 54 words; «Parathyroid Hormone»; «Hormonal Control of Calcium») while a 13-word
  // slide kept its question. A section left out takes the only slot of a covered section that teaches less than half as much (the type it had, when the section
  // left out supports it, else a basic one): as many sections asked as before, the questions on what the lecture says most about. (words: its pages' words)
  if (words) { const secW = {}; Object.entries(analysis.page_sections || {}).forEach(([r, k]) => { secW[k] = (secW[k] || 0) + (+words[r] || 0); });      // (every page of the section - its objectives may cite only one)
    const tWords = (t) => (secW[t] != null ? secW[t] : [...(tPages[t] || [])].reduce((n, r) => n + (+words[r] || 0), 0));
    const tSlots = (t) => slots.filter((s) => topicOf(objs.find((o) => o.id === s.objective_id) || {}) === t);
    const topics = [...new Set(objs.map(topicOf))]; const left = topics.filter((t) => !tSlots(t).length).sort((a, b) => tWords(b) - tWords(a));
    for (const t of left) { const w = tWords(t); if (!w) continue;
      const donorT = topics.filter((x) => x !== t && tSlots(x).length === 1 && tWords(x) * 2 < w).sort((a, b) => tWords(a) - tWords(b))[0]; if (!donorT) continue;
      const o = objs.filter((x) => topicOf(x) === t && Object.keys(x.supports || {}).some((c) => avail[c] && !veto[c])).sort((a, b) => pen(a) - pen(b))[0]; if (!o) continue;
      const give = tSlots(donorT)[0];
      const c = o.supports[give.qtype] && !veto[give.qtype] ? give.qtype : ['basic_recall', 'understanding'].find((x) => o.supports[x] && !veto[x]) || Object.keys(o.supports).find((x) => avail[x] && !veto[x]);
      const sup = o.supports[c] || {}; slots.splice(slots.indexOf(give), 1, { qtype: c, objective_id: o.id, objective: o.statement, pages: pickPages(c, sup.pages || o.pages || [], pageUse, words), task: sup.task || null, ...secOf(o), ...pts(o) });
      cap[give.objective_id]++; cap[o.id]--; nUsed[give.objective_id]--; nUsed[o.id] = (nUsed[o.id] || 0) + 1; } }
  let deficit = feasible - slots.length;
  Object.keys(weights).sort((a, b) => weights[b] - weights[a]).forEach((c) => avail[c].slice().sort((a, b) => (1.5 * tLoad(a) + perPage(a) + pen(a)) - (1.5 * tLoad(b) + perPage(b) + pen(b)) || far(b) - far(a)).forEach((o) => { if (deficit > 0 && cap[o.id] > 0 && typeRoom(o, c)) { push(c, o); nUsed[o.id] = (nUsed[o.id] || 0) + 1; nTopic[topicOf(o)] = tUsed(o) + 1; deficit--; } }));
  // THE REQUESTED COUNT IS ALWAYS PLANNED. The slots above are the "natural" ones (distinct objective x type pairs within each objective's capacity). When the lecture
  // is thinner than the request, the rest are REINFORCEMENT slots: the same material asked from another angle / another fact / another direction, spread evenly over
  // the lecture. They are still verified against the source like any other question; they are just not required to be about a brand-new topic.
  const pool = objs.map((o) => ({ id: o.id, statement: o.statement, pages: o.pages, section: o.section || '', section_label: o.section_label || '', ...(coord ? { pen: pen(o), ...pts(o) } : {}), types: Object.fromEntries(ORDER.filter((c) => o.supports[c] && !veto[c]).map((c) => [c, { pages: o.supports[c].pages || o.pages, task: o.supports[c].task || null }])) }));
  const perObj = {}; slots.forEach((s) => { perObj[s.objective_id] = (perObj[s.objective_id] || 0) + 1; });
  const natural = slots.length; slots.push(...reinforcementSlots(pool, perObj, requested - natural, {}, { pageUse, words }));
  slots.forEach((s) => { s.difficulty = difficultyFor(st, s.qtype); });
  slots.sort((a, b) => (Math.min(...(a.pages.length ? a.pages.map(pn) : [9999])) - Math.min(...(b.pages.length ? b.pages.map(pn) : [9999]))) || ORDER.indexOf(a.qtype) - ORDER.indexOf(b.qtype)); slots.forEach((s, i) => (s.slot = i + 1));
  const dist = Object.fromEntries(ORDER.map((c) => [c, slots.filter((s) => s.qtype === c).length]));
  const unsupported = ORDER.filter((c) => !dist[c]).map((c) => ({ qtype: c, label: QT[c][0], reason: veto[c] || (pairCap[c] === 0 ? 'لا يدعمها أي هدف تعليمي في النطاق المختار.' : 'لم تتسع لها حصة هذا الطلب (التركيز المختار).'),
    suggestion: { scenarios: 'أضف صفحات فيها حالات/أمثلة تطبيقية.', sequence: 'أضف صفحات تشرح خطوات/مراحل مرتبة.', compare_contrast: 'أضف صفحات تقارن بين عناصر متشابهة.', application: 'أضف أمثلة محلولة أو قوانين.', not_except: 'أضف قوائم أو تصنيفات.' }[c] || 'وسّع المصدر.' }));
  return { requested, feasible_count: slots.length, natural_count: natural, extra_count: slots.length - natural, slots, pool, distribution: dist, ...(coord ? { coordinator: true } : {}), profile: prof ? Object.fromEntries(ORDER.map((c) => [c, { capacity: prof[c].capacity, level: prof[c].level }])) : null, unsupported_types: unsupported, focus, difficulty: st.difficulty, objective_count: objs.length,
    shortfall: slots.length < requested ? { requested, possible: slots.length, reason: 'لا يوجد في هذا النطاق ما يُبنى عليه أي سؤال.', suggestions: ['وسّع نطاق الصفحات أو أضف لكتشرًا آخر.'] } : null };
}
const difficultyFor = (st, qtype) => (['easy', 'medium', 'hard'].includes(st.difficulty) ? st.difficulty : ({ basic_recall: 'easy', understanding: 'easy', critical_thinking: 'hard', scenarios: 'hard', best_answer: 'hard' }[qtype] || 'medium'));
// the angles a reinforcement question may take (the generator is told which one; the local generator rotates its question forms the same way)
const ANGLES = ['reverse', 'other_fact', 'not_true', 'apply', 'compare', 'detail'];
/** `n` extra slots over the objectives of `pool`, always on the objective that has the fewest questions so far (so the whole lecture stays covered), rotating its supported
 *  types and the angle. `counts` (objective id -> questions already planned/accepted) and `tries` (earlier attempts that produced nothing) steer the choice. */
// (Claude only) the types a short lecture page carries best - the extra and top-up questions take these first: a real 50-question quiz of short slides had 15 of its
// slots refused, all of the demanding kinds (a case, a best answer, an inference) on pages of one-line descriptions, and ended short
const PRODUCTIVE = ['basic_recall', 'understanding', 'mechanisms', 'not_except', 'compare_contrast', 'application'];
/* SPREAD BY THE LECTURE, NOT BY THE ANALYSIS: a slide whose list the analysis split into five objectives took five questions (a real microbiology quiz: «pathogenic
   properties of helminths», one question per item) while six other slides had none. Each next question goes to the PART of the lecture (its section, or the
   objective itself when the lecture has none) with the fewest questions FOR ITS NUMBER OF PAGES - a part of three slides takes about three times a one-slide list. */
/* ONE QUESTION, ONE SLIDE: an objective the analysis spread over several slides (the chain of infection's links over 44-51) was asked once or twice, always
   from its first slide, and the rest of its slides had none. Each question of such an objective is aimed at ITS slide with the fewest questions so far
   (a slide with text; a comparison or a sequence keeps its nearest neighbour too) - so its questions spread over its slides, each on a different fact. */
const MULTI_PAGE = new Set(['compare_contrast', 'sequence', 'critical_thinking']);
function pickPages(qtype, pages, use, words) { if (!pages || !pages.length || !use) return pages || []; if (pages.length === 1) { use[pages[0]] = (use[pages[0]] || 0) + 1; return pages; }
  const texty = words ? pages.filter((r) => (words[r] || 0) >= 12) : pages; const from = texty.length ? texty : pages;
  const p = from.slice().sort((a, b) => (use[a] || 0) - (use[b] || 0) || pn(a) - pn(b))[0]; const keep = [p];
  if (MULTI_PAGE.has(qtype)) { const nb = from.filter((x) => x !== p).sort((a, b) => Math.abs(pn(a) - pn(p)) - Math.abs(pn(b) - pn(p)))[0]; if (nb) keep.push(nb); }
  keep.forEach((x) => { use[x] = (use[x] || 0) + 1 / keep.length; }); return keep.sort((a, b) => pn(a) - pn(b)); }
/* THE SLIDE ITSELF IS WEIGHED TOO: a slide inside a long part (pH, inside eight pages of «growth requirements») that the analysis gave four objectives of its own
   took seven questions - two of them the same fact twice - because its part looked light for its size. An objective's lightest slide (questions already on it) counts. */
const slideLoad = (o, use, words) => { if (!use) return 0; const ps = (o.pages || []).filter((r) => !words || (words[r] || 0) >= 12); const from = ps.length ? ps : (o.pages || []); return from.length ? Math.min(...from.map((r) => use[r] || 0)) : 0; };
/** how many questions (accepted, or slots planned) already stand on each page */
/* THE ACCEPTED QUESTIONS SHOWN TO A WRITER OR TO A CHECK (at most n: the request keeps its size): those on the same slides or in the same section first, then the
 * latest. The latest alone left out a long quiz's first questions: a real «7-CVS 2» quiz resumed with 45 questions, and its next run - writer and check alike - saw
 * questions 6-45 only; it wrote and accepted «the T wave is ventricular repolarization» again, the key of question 5 on the same slide. (Kept in the quiz's order.) */
// THE PAGES THAT SPEAK OF THE QUESTION'S SUBJECT: an option can be right by another slide. In a real quiz a question asked what a hormone stimulates, its key
// from one slide; one of its wrong options was, by a table twenty slides earlier, also stimulated by that hormone. The checker saw only the first slide and passed
// a question with two right answers. So the checker also gets, around that word, the pages that name a rare word of the stem (a word of five letters or more on
// three pages of the lecture at most): its rarest words first, one page per question in turn, at most `max` pages in all.
function subjectPages(items, pages, pgs, max) { const refs = Object.keys(pages), N = new Map(refs.map((r) => [r, norm(pages[r])])), seen = new Map();
  const on = (w) => { if (!seen.has(w)) seen.set(w, refs.filter((r) => N.get(r).includes(w))); return seen.get(w); };
  const want = items.map((it) => [...new Set(toks(it.c.stem))].filter((w) => w.length >= 5 && /\p{L}/u.test(w)).map((w) => [w, on(w)]).filter(([, rs]) => rs.length && rs.length <= 3).sort((a, b) => a[1].length - b[1].length)
    .flatMap(([w, rs]) => rs.map((r) => [w, r])));
  let added = 0; for (let k = 0; added < max && want.some((l) => l.length > k); k++) for (const l of want) { if (added >= max) break; const x = l[k]; if (!x || pgs[x[1]]) continue;
    const t = pages[x[1]], at = t.toLowerCase().indexOf(x[0]); pgs[x[1]] = t.length <= 1200 || at < 0 ? t.slice(0, 1200) : t.slice(Math.max(0, at - 400), at + x[0].length + 400); added++; }
  return added; }
function nearFirst(list, n, refs, secs) { if (list.length <= n) return list; const near = (a) => (a.evidence || []).some((e) => refs.has(e.page)) || (!!a.section_key && secs.has(a.section_key));
  const keep = new Set(); for (let i = list.length - 1; i >= 0 && keep.size < n; i--) if (near(list[i])) keep.add(i); for (let i = list.length - 1; i >= 0 && keep.size < n; i--) keep.add(i);
  return list.filter((_, i) => keep.has(i)); }
function pageUseOf(qs, slots) { const u = {}; (qs || []).forEach((c) => { const ps = [...new Set((c.evidence || []).map((e) => e.page).filter(Boolean))]; ps.forEach((r) => { u[r] = (u[r] || 0) + 1 / ps.length; }); });
  (slots || []).forEach((s) => (s.pages || []).forEach((r) => { u[r] = (u[r] || 0) + 1 / s.pages.length; })); return u; }
function partLoad(pool, counts) { const part = (o) => o.section || o.id, pages = {}, load = {}, objs = {};
  pool.forEach((o) => { const k = part(o); (pages[k] ||= new Set()); (o.pages || []).forEach((r) => pages[k].add(r)); load[k] = (load[k] || 0) + ((counts && counts[o.id]) || 0); objs[k] = (objs[k] || 0) + 1; });
  const size = (k) => Math.max(1, pages[k].size);      // its slides (each question of an objective over several slides goes to a different one of them: pickPages)
  return { part, of: (o) => load[part(o)] / size(part(o)), add: (o) => { load[part(o)] = (load[part(o)] || 0) + 1; } }; }
function reinforcementSlots(pool, counts, n, tries, opts = {}) {
  // (opts.skip: objectives that cannot carry another question - Claude said every fact of their slide is already asked, or their slide is a diagram's labels only;
  //  only when nothing else is left are they asked again)
  if (opts.skip && opts.skip.size) { const rest = pool.filter((o) => !opts.skip.has(o.id)); if (rest.length) pool = rest; }
  const out = []; if (!pool.length || n <= 0) return out; const c = { ...counts }, t = tries || {}; const first = (o) => Math.min(...(o.pages.length ? o.pages.map(pn) : [9999]));
  const L = partLoad(pool, c);
  for (let i = 0; i < n; i++) {
    const key = (o) => 1.5 * L.of(o) + (c[o.id] || 0) / Math.max(1, (o.pages || []).length) + 1.5 * slideLoad(o, opts.pageUse, opts.words) + .5 * (t[o.id] || 0) + 2.5 * (o.pen || 0);      // (o.pen: «نظرة المنسق» - a question asked again goes to the likely ones: each extra one adds about one to its objective, so the odds weigh more here)      // (its part's questions per page AND its own per slide: no objective asked twice while another of a lighter part waits)
    const o = pool.slice().sort((a, b) => key(a) - key(b) || first(a) - first(b))[0]; L.add(o);
    let types = Object.keys(o.types).length ? Object.keys(o.types) : ['basic_recall'];
    if (opts.easy) { const no = (opts.refused && opts.refused[o.id]) || new Set(); const ok = types.filter((x) => !no.has(x)); const easy = PRODUCTIVE.filter((x) => ok.includes(x)); types = easy.length ? easy : ok.length ? ok : ['basic_recall']; }
    const k = (c[o.id] || 0) + (t[o.id] || 0); const type = types[k % types.length]; const sup = o.types[type] || {};
    out.push({ qtype: type, objective_id: o.id, objective: o.statement, pages: pickPages(type, sup.pages || o.pages, opts.pageUse, opts.words), task: sup.task || null, extra: true, variant: (c[o.id] || 0) + 1, angle: ANGLES[k % ANGLES.length], section_key: o.section || '', section_label: o.section_label || '', ...(o.points ? { points: o.points } : {}) });
    c[o.id] = (c[o.id] || 0) + 1;
  }
  return out;
}
const pn = (ref) => +String(ref).replace(/^d\d+p/, '');
const pageKey = (pages) => Math.min(...((pages && pages.length) ? pages.map(pn) : [9999]));

// ---------- validators
const STOP = new Set('the a an of in on to and or is are was were be by for with as at from that this these those it its which what how why when في من على إلى عن مع هو هي هذا هذه ذلك التي الذي ما ماذا كيف لماذا أو و ثم قد كان يكون'.split(' '));
const normRaw = (s) => s.normalize('NFKC').toLowerCase().replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}\s%=<>.+*/^-]/gu, ' ').replace(/\s+/g, ' ').trim();
// the same page texts, stems and options are compared again and again while a quiz is built (evidence, duplicates, leaks): each text is normalised once (pure function, bounded cache)
const NORM = new Map(); const norm = (s) => { const x = String(s || ''); let r = NORM.get(x); if (r === undefined) { r = normRaw(x); if (NORM.size >= 20000) NORM.clear(); NORM.set(x, r); } return r; };
const toks = (s) => (norm(s).match(/[\p{L}\p{N}_]+/gu) || []).filter((t) => !STOP.has(t) && t.length > 1);
const jac = (a, b) => { const A = new Set(a), B = new Set(b); if (!A.size || !B.size) return 0; let i = 0; A.forEach((x) => B.has(x) && i++); return i / (A.size + B.size - i); };
const iss = (code, message, severity = 'decisive') => ({ code, message, severity });
/* AN OPTION NAMED BY ITS PLACE («… so the first option is reversed», «option C»): the options are put in another order before the quiz is saved, and again for every
 * student, so the place points at another option - a real «7-CVS 2» quiz explained an EXCEPT question with «the first option is reversed» while the student saw that
 * option last, and 4 of 11 saved quizzes had one such explanation. The draft is still in its writer's order when it arrives: the place is replaced by the option's own
 * words, quoted («the option "Males have lower pressure than females" is reversed»). «Statement» names an option only in a NOT/EXCEPT question (elsewhere «the first
 * statement» is often half of a two-part key); what cannot be resolved here (two options at once, «the first two») is left to the explanation check (placeRef). */
const PLACE_EN = /(?<!\b[Aa]n?\s)\b(?:([Tt]he)\s+)?([Ff]irst|[Ss]econd|[Tt]hird|[Ff]ourth|[Ll]ast|[Ff]inal)\s+(option|choice|alternative|statement)(?![\w'’-])|\b([Oo]ption|[Cc]hoice)\s+\(?([A-D])\)?(?![\w'’-])/g;
const PLACE_AR = /(الخيار|العبارة)\s+(?:(الأولى|الثانية|الثالثة|الرابعة|الأخيرة|الأول|الثاني|الثالث|الرابع|الأخير)(?![\p{L}\p{N}])|\(?([أبجد])\)?(?![\p{L}\p{N}]))/gu;
const PLACE_N = { first: 0, second: 1, third: 2, fourth: 3, last: 3, final: 3, a: 0, b: 1, c: 2, d: 3, 'الأول': 0, 'الأولى': 0, 'الثاني': 1, 'الثانية': 1, 'الثالث': 2, 'الثالثة': 2, 'الرابع': 3, 'الرابعة': 3, 'الأخير': 3, 'الأخيرة': 3, 'أ': 0, 'ب': 1, 'ج': 2, 'د': 3 };
const PLACE_ANY = /\b(?:[Tt]he\s+)?(?:[Ff]irst|[Ss]econd|[Tt]hird|[Ff]ourth|[Ll]ast|[Ff]inal)\s+(?:two|three)\s+(?:options|choices|statements)\b|(?<!\b[Aa]n?\s)\b(?:[Ff]irst|[Ss]econd|[Tt]hird|[Ff]ourth|[Ll]ast|[Ff]inal)\s+(?:option|choice|alternative|statement)s?\b|\b(?:[Oo]ptions?|[Cc]hoices?)\s+\(?[A-D]\)?(?:\s*(?:,|and|or|&)\s*\(?[A-D]\)?)*(?![\w'’-])|(?:الخيار|الخيارين|العبارة)\s+(?:(?:الأولى|الثانية|الثالثة|الرابعة|الأخيرة|الأول|الثاني|الثالث|الرابع|الأخير)(?![\p{L}\p{N}])|\(?[أبجد]\)?(?![\p{L}\p{N}]))/u;
/** the explanation's places resolved to the options' words (opts: the options in the order the explanation was written for) */
function placeRefs(text, opts, qtype) {
  const t = String(text || ''); if (!t || !Array.isArray(opts) || opts.length !== 4) return t;
  const q = (i) => { const o = String(opts[i] || '').trim().replace(/[.。]+$/, ''); return /[؀-ۿ]/.test(t) ? `«${o}»` : `"${o}"`; };
  return t.replace(PLACE_EN, (m, the, ord, noun, lab, letter, at) => {
    if (ord && /^statement$/i.test(noun) && qtype !== 'not_except') return m;
    const i = PLACE_N[String(ord || letter).toLowerCase()]; if (i == null || !opts[i]) return m;
    const word = ord ? noun.toLowerCase() : lab.toLowerCase(); const start = at === 0 || /[.!?:]\s*$/.test(t.slice(0, at));
    return `${the || (start ? 'The' : 'the')} ${word} ${q(i)}`; })
    .replace(PLACE_AR, (m, noun, ord, letter) => { if (noun === 'العبارة' && qtype !== 'not_except') return m; const i = PLACE_N[ord || letter]; return i == null || !opts[i] ? m : `${noun} ${q(i)}`; });
}
// AN EXPLANATION SPEAKS OF THE SUBJECT, never of itself: a reviewer's correction came back ending in a note to itself («…, so the explanation should only state
// why the key is right.») - and a student read that note as the explanation. A sentence that talks about what the explanation should do, or why «the key» is
// right, is dropped (the explanation keeps its other sentences).
const META_EXP = /\b(?:the|this|that|an?) explanation\s+(?:should|must|needs?\s+to|has\s+to|ought\s+to)\b|\bwhy the key is (?:right|correct)\b|\bthe (?:distractors?|wrong options?) (?:should|must)\b/i;
const metaFree = (text) => { const t = String(text || ''); if (!META_EXP.test(t)) return t; return t.split(/(?<=[.!?؟])\s+/).filter((x) => !META_EXP.test(x)).join(' ').trim(); };
const placeRef = (text) => PLACE_ANY.test(String(text || ''));      // an option still named by its place (after placeRefs): the explanation check is asked to word it again
/** the owner's rules (shared/owner_rules.js: lecture_reader + quiz_engine), when the page loaded them */
const ownerRules = () => { try { const g = typeof window !== 'undefined' ? window : globalThis; return (g && g.QZ_OWNER) || null; } catch (_) { return null; } };
// the same characters in the same order once spaces and punctuation are set aside: a superscript or a hyphenated word the PDF split onto its own line («Ca» «2+» «and…»,
// «Excitation-» «Contraction coupling») is still the lecture's own text, word for word
const SQZ = new Map(); const squeeze = (s) => { const x = String(s || ''); let r = SQZ.get(x); if (r === undefined) { r = norm(x).replace(/[^\p{L}\p{N}%+=<>]/gu, ''); if (SQZ.size >= 5000) SQZ.clear(); SQZ.set(x, r); } return r; };
function quoteIn(quote, text) { const q = norm(quote), t = norm(text); if (q.length < 10) return false; if (t.includes(q)) return true; const qz = squeeze(quote); if (qz.length >= 16 && squeeze(text).includes(qz)) return true; const qt = q.split(' '); if (qt.length < 4) return false;
  const tt = t.split(' '), ts = new Set(tt); if (qt.filter((w) => ts.has(w)).length / qt.length < .92) return false; const n = qt.length, qs = new Set(qt);
  for (let i = 0; i < Math.max(1, tt.length - n + 1); i++) { const w = new Set(tt.slice(i, i + n + 3)); let c = 0; qs.forEach((x) => w.has(x) && c++); if (c / n >= .9) return true; } return false; }
const arRatio = (s) => { const L = [...s].filter((c) => /\p{L}/u.test(c)); return L.length ? L.filter((c) => /[؀-ۿ]/.test(c)).length / L.length : 0; };
const CLIN = /\b(patient|patients|symptom|symptoms|diagnos\w*|clinical\w*|physician|nurse)\b|مريض|مرضى|أعراض|تشخيص|سريري/i;
const NOTRX = /\b(NOT|EXCEPT|FALSE|INCORRECT|LEAST)\b|ما عدا|عدا|غير صحيح|ليس|لا يُعد|لا يعد|خاطئة|الخاطئ/i;
// an option that talks ABOUT the question or the statement (error types, «nothing is wrong», «only student A») instead of being lecture content
const META_OPT = /^(?:it|this|that)\s+(?:negates|swaps|replaces|turns|matches|reverses|contradicts|misstates|over-?generali[sz]es)\b.*\b(?:statement|lecture|claim|key word|sentence|two things|qualified)\b|\badds or drops\b|\b(?:the|this|that)\s+(?:statement|claim|note|sentence)\s+(?:is|was|has|negates|swaps|matches|contains)\b|^nothing\b|\bthe lecture\b|\bmatches the (?:lecture|source|text)\b|^(?:only|both|neither)\s+(?:student|statement|claim)s?\b|^(?:both|neither)\s*$|العبارة|المحاضرة|لا خطأ|الطالب\s*\((?:أ|ب)\)|^(?:كلاهما|لا أحد منهما)/i;
const ALLNONE = /\b(all|none) of the above\b|\bboth [A-D] and [A-D]\b|جميع (?:ما سبق|الإجابات)|كل ما سبق|لا شيء مما سبق|كلاهما/i;
// a word and its family, so that «integrates» meets «integration» and «reflexes» meets «reflex» (a light stemmer: enough to see that a stem names its key)
const SUF = ['ations', 'ation', 'ators', 'ator', 'ating', 'ated', 'ates', 'ate', 'itions', 'ition', 'ions', 'ion', 'ments', 'ment', 'ings', 'ing', 'ies', 'ied', 'ive', 'ory', 'ors', 'or', 'ers', 'er', 'ed', 'es', 'al', 'ly', 's', 'y', 'e'];
const stemW = (w) => { if (/[؀-ۿ]/.test(w)) { const b = w.replace(/^(?:وال|بال|كال|فال|لل|ال)(?=\p{L}{3})/u, ''); const s = b.replace(/(?:ات|ون|ين|ان|يه|ه|ي)$/, ''); return s.length >= 3 ? s : b; }
  for (const s of SUF) if (w.length - s.length >= 4 && w.endsWith(s)) return w.slice(0, -s.length); return w; };
const famToks = (s) => toks(s).filter((t) => t.length > 2 || /^\d+$/.test(t)).map(stemW);
/** the stem names its own key: every word that sets the key apart from the distractors is in the stem, in some form, and so is most of the key («…a nerve pathway called a
 * reflex arc?» → «Reflex»; «…the cortex that integrates and associates sensory information?» → «Integration and association of sensory information»). The words the options
 * share tell nothing, and a number in the stem is context (an age, a count), not the key. */
function keyInStem(stem, opts, ci) { const key = [...new Set(famToks(opts[ci]).filter((t) => !/^\d+$/.test(t)))], others = new Set(opts.filter((_, i) => i !== ci).flatMap(famToks));
  const own = key.filter((t) => !others.has(t)); if (!own.length) return null; const st = new Set(famToks(stem));
  return own.every((t) => st.has(t)) && key.filter((t) => st.has(t)).length >= key.length / 2 ? own : null; }
/* THE KEY'S OWN LINE AS EVIDENCE. The writer quoted the line BESIDE the answer («• Labelling the bottle» for the key «Cooling the sample to 4 °C», two items of one
 * list; a definition's sub-point for the key that names the group): the question was sound - the page holds its key - but the explanation lit the wrong line on the
 * slide (a real quiz: 36 of 476 questions). When the quotes carry under half of the key's words and ONE line of a page the question cites IS the key (all of its words, or 80% of a
 * long one, and mostly nothing else), that line is the first evidence. Never in a NOT/EXCEPT question (its key is what the lecture does not say), never for a long key;
 * never a line that negates where the key does not, nor the lecturer's «Correct Answer: C» line (a letter of ITS options); a figure of the key must be in the line.
 * (A line the owner's reading does not approve is not added: api-core checks it.) */
const ANS_LINE = /\banswer\b(?:\s+is)?\s*[:：]|(?:^|\s)(?:الإجابة|الاجابة|الجواب)(?:\s+الصحيحة)?\s*[:：]/i;      // the lecturer's «Correct Answer: C. …» names a letter of ITS options, not the quiz's
const NEG_W = /\b(?:not|no|never|without|except|cannot|neither|nor)\b|(?:^|\s)(?:لا|ليس|ليست|غير|دون|عدا)(?=\s|$)/i;
function anchorKey(c, pages) {
  const key = (c.options || [])[c.correct_index]; if (typeof key !== 'string' || negated(c)) return null;
  const kt = [...new Set(famToks(key).filter((t) => !/^\d+$/.test(t)))]; if (!kt.length || kt.length > 8) return null;
  const ev = c.evidence || [], have = new Set(ev.flatMap((e) => famToks(e.quote || ''))); if (kt.filter((t) => have.has(t)).length * 2 >= kt.length) return null;
  const negK = NEG_W.test(key), nums = key.match(/\d+(?:[.,]\d+)?/g) || [], seen = new Set(ev.map((e) => norm(e.quote || ''))); let best = null, tie = false;
  for (const ref of [...new Set(ev.map((e) => e.page))]) { const text = pages && pages[ref]; if (typeof text !== 'string') continue;
    for (const raw of text.split('\n')) { const line = raw.trim(), n = norm(line); if (line.length < 3 || seen.has(n) || (!negK && NEG_W.test(line)) || ANS_LINE.test(line)) continue;
      if (nums.some((d) => !new RegExp('(^|[^\\d.,])' + d.replace(/[.,]/g, '[.,]') + '(?![\\d])').test(line))) continue;      // a figure of the key is in the line («More than 100%»), not only its unit («4.8 L/min» is no «CO is expressed in L/min»)
      const lt = new Set(famToks(line)); const hit = kt.filter((t) => lt.has(t)).length;
      if (!lt.size || hit < (kt.length <= 3 ? kt.length : Math.ceil(kt.length * 0.8)) || hit * 2 < lt.size) continue;
      const score = hit / kt.length + hit / lt.size;
      if (!best || score > best.score + 1e-9) { best = { page: ref, quote: line, n, score }; tie = false; } else if (score > best.score - 1e-9 && n !== best.n) tie = true; } }
  return best && !tie ? { page: best.page, quote: best.quote } : null; }
// words that join a sentence and name nothing (a stem and an option may share them freely) - as famToks gives them
const FUNC_W = new Set('between during after before about above below their there other through throughout within without because while more less most least than into onto over under each every only also same both either neither such than then they them when where whereas which whose would could should shall must have has had does did been being very much many some most well just even still yet against among upon toward towards across along around'.split(' ').map((w) => stemW(w)));
const DIR_W = new Set('increased increase increases decreased decrease decreases reduced reduce reduces raised raise raises rise rises rising fall falls falling higher lower high greater smaller larger more less normal stimulated inhibited enhanced diminished elevated'.split(' ').map((w) => stemW(w)));
// words of opposite sense (a pair of options that differ only by one of them is a pair of opposites), compared after the light stemmer
const ANT = new Set(); [['increase', 'decrease'], ['increase', 'reduce'], ['increases', 'decreases'], ['increases', 'reduces'], ['increased', 'decreased'], ['increased', 'reduced'], ['raises', 'lowers'], ['raised', 'lowered'], ['higher', 'lower'], ['high', 'low'], ['more', 'less'], ['greater', 'smaller'], ['larger', 'smaller'], ['rises', 'falls'], ['rise', 'fall'],
  ['stimulates', 'inhibits'], ['stimulated', 'inhibited'], ['activates', 'inhibits'], ['excitatory', 'inhibitory'], ['dilation', 'constriction'], ['dilates', 'constricts'], ['vasodilation', 'vasoconstriction'], ['depolarization', 'repolarization'], ['contraction', 'relaxation'], ['contracts', 'relaxes'],
  ['inspiration', 'expiration'], ['influx', 'efflux'], ['positive', 'negative'], ['left', 'right'], ['superior', 'inferior'], ['anterior', 'posterior'], ['medial', 'lateral'], ['proximal', 'distal'], ['internal', 'external'], ['afferent', 'efferent'],
  ['sympathetic', 'parasympathetic'], ['systole', 'diastole'], ['systolic', 'diastolic'], ['acidosis', 'alkalosis'], ['hypertonic', 'hypotonic'], ['opens', 'closes'], ['opening', 'closure'], ['early', 'late'], ['fast', 'slow'], ['faster', 'slower'], ['shorter', 'longer'], ['maximum', 'minimum'], ['gain', 'loss'], ['hyperkalemia', 'hypokalemia'],
  ['promotes', 'opposes'], ['favours', 'opposes'], ['favors', 'opposes'], ['passive', 'active'], ['passively', 'actively'], ['acidic', 'alkaline'], ['acid', 'alkali'],
  ['compatible','incompatible'], ['stable','unstable'], ['possible','impossible'], ['موجب','سالب'], ['داخل','خارج'], ['سريع','بطيء'], ['يزيد', 'يقلل'], ['زيادة', 'نقص'], ['ارتفاع', 'انخفاض'], ['أعلى', 'أقل'], ['تمدد', 'تضيق'], ['انقباض', 'انبساط'], ['شهيق', 'زفير'], ['يمين', 'يسار']].forEach(([a, b]) => { const x = stemW(a), y = stemW(b); ANT.add(x + '|' + y); ANT.add(y + '|' + x); });
const ABS_W = /\b(?:always|never|all|none|every|only|completely|entirely|solely|exclusively|must|cannot|totally|absolutely)\b|دائمًا|دائما|أبدًا|أبدا|فقط|مطلقًا|جميع/i;
// the same option twice, but for an article or a full stop («The thalamus» / «Thalamus»)
const optKey = (o) => norm(o).replace(/\.+$/, '').replace(/^(?:the|a|an)\s+/, '').trim();
// Conservative quantity grammar: parse the complete expression or leave it in its original order.
const repairV1 = (() => {
  const digits = s => String(s).replace(/[٠-٩]/g, c => c.charCodeAt(0)-1632).replace(/[۰-۹]/g, c => c.charCodeAt(0)-1776)
    .replace(/٫/g,'.').replace(/٬/g,',').replace(/٪/g,'%').replace(/−/g,'-')
    .replace(/([⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, v => '^'+[...v].map(c=>'⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)<2?(c==='⁻'?'-':'+'):'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join(''))
    .replace(/\b\d{1,3}(?:,\d{3})+(?=\D|$)/g, v=>v.replace(/,/g,'')).replace(/[µμ]/g,'u').trim();
  const ns='(?:[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:\\s*(?:[x×]\\s*10\\s*\\^\\s*[+-]?\\d+|[eE][+-]?\\d+|\\/\\s*\\d+))?)';
  const names={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,twenty:20,thirty:30,forty:40,fifty:50,half:.5,'one-half':.5,'one-third':1/3,'two-thirds':2/3,'one-quarter':.25,'three-quarters':.75,نصف:.5,ثلث:1/3,ربع:.25};
  const units = new Map();
  const add=(dim,k,ls)=>ls.split('|').forEach(s=>units.set(s,[dim,k]));
  add('time',1,'s|sec|secs|second|seconds|ثانية|ثوان|ثواني'); add('time',60,'min|mins|minute|minutes|دقيقة|دقائق'); add('time',3600,'h|hr|hrs|hour|hours|ساعة|ساعات'); add('time',86400,'d|day|days|يوم|أيام');
  add('mass',1,'g|gram|grams|غرام');add('mass',.001,'mg|milligram|milligrams|ملغ');add('mass',.000001,'ug|mcg');add('mass',1000,'kg|kilogram|kilograms');
  add('volume',1,'L|l|liter|liters|litre|litres|لتر');add('volume',.001,'mL|ml|milliliter|milliliters|millilitre|millilitres|مل');add('volume',.000001,'uL|ul');
  add('flow',1,'mL/min|ml/min');add('flow',1000,'L/min|l/min');add('flow',1/60,'mL/h|ml/h');add('flow',1000/60,'L/h|l/h');
  add('percent',1,'%|percent|per cent|بالمئة');add('pressureHg',1,'mmHg|mm Hg');add('length',1,'cm');add('length',.1,'mm');
  const mult={hundred:100,thousand:1e3,million:1e6,billion:1e9,'ألف':1e3,'الف':1e3,'آلاف':1e3,'مليون':1e6,'مليار':1e9};
  const av = new RegExp('^('+ns+'|'+Object.keys(names).sort((a,b)=>b.length-a.length).join('|')+')(?:\\s+('+Object.keys(mult).join('|')+'))?\\s*(.*?)$','iu');
  function atom(s) { const m=av.exec(s.trim()); if(!m)return null; let t=m[1].toLowerCase(),v;
    if(Object.hasOwn(names,t)) v=names[t]; else if(t.includes('/')){let [a,b]=t.split('/');if(!+b)return null;v=+a/+b;} else v=Number(t.replace(/\s*[x×]\s*10\s*\^\s*/,'e').replace(/\s/g,''));
    v*=mult[(m[2]||'').toLowerCase()]||1; const u=m[3].trim(), z=units.get(u)||(u.length>3 && /^[a-z ]+$/i.test(u) ? units.get(u.toLowerCase()) : null);
    return !Number.isFinite(v)||(!z && u)?null:{v,dim:z?z[0]:'count',k:z?z[1]:1}; }
  function parse(s){const t=digits(s).replace(/^(?:(?:about|approximately|approx\.?|nearly|around|حوالي|نحو|تقريبًا)\s+|[~≈]\s*)/i,'').trim();
    const range=t.match(/^(.+?)(?:\s+(?:to|إلى|الى)\s+|\s*[–—]\s*|(?<=\d)\s*-\s*(?=[+\-]?\d))(.+)$/i);
    if(!range){const a=atom(t);return a?{lo:a.v*a.k,hi:a.v*a.k,dim:a.dim,range:false}:null;}
    let a=atom(range[1]),b=atom(range[2]);if(!a||!b)return null;
    if(a.dim==='count'&&b.dim!=='count')a={...a,k:b.k,dim:b.dim};if(b.dim==='count'&&a.dim!=='count')b={...b,k:a.k,dim:a.dim};
    const lo=a.v*a.k,hi=b.v*b.k;return a.dim===b.dim&&lo<=hi?{lo,hi,dim:a.dim,range:true}:null; }
  const MULT={million:1e6,thousand:1e3,billion:1e9,'مليون':1e6,'ألف':1e3};
  const loose=(t)=>{const m=digits(t).replace(/^(?:(?:about|approximately|approx\.?|nearly|around|حوالي|نحو|تقريبًا)\s+|[~≈]\s*)/i,'').match(/^([+-]?\d+(?:\.\d+)?)\s*(?:(million|thousand|billion|مليون|ألف)\s*)?([^\d\s][^\d]{0,20})?$/i);
    return m?{v:+m[1]*(MULT[(m[2]||'').toLowerCase()]||1),u:(m[3]||'').trim().toLowerCase()}:null;};
  function numericOrder(texts){if(!Array.isArray(texts)||texts.length!==4)return null;let p=texts.map(parse);
    if(p.some(x=>!x)){const L=texts.map(loose);if(L.every(Boolean)&&new Set(L.map(x=>x.u)).size===1)return L.map((_,i)=>i).sort((a,b)=>L[a].v-L[b].v||a-b);      // (one unit, unknown to the parser: «500 mg/dl»…)// The identical verbal frame may be stripped, never four unrelated phrases.
      const split=texts.map(t=>digits(t).match(/^([\p{L}][\p{L}\s]{1,45}?)\s+(?=[+\-.\d])(.+)$/u));
      if(!split.every(Boolean)||new Set(split.map(m=>m[1].toLowerCase())).size!==1)return null;p=split.map(m=>parse(m[2]));}
    if(!p.every(x=>x&&x.dim===p[0].dim&&x.range===p[0].range))return null;
    return p.map((_,i)=>i).sort((a,b)=>p[a].lo-p[b].lo||p[a].hi-p[b].hi||a-b);}
  function shuffle(xs,rnd=Math.random){const a=xs.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  function positions(pinned,rnd=Math.random){const n=[0,0,0,0],out=pinned.slice();pinned.forEach(i=>{if(i!=null)n[i]++;});
    const target=n.slice();for(const pin of pinned)if(pin==null){const k=shuffle([0,1,2,3],rnd).sort((a,b)=>target[a]-target[b])[0];target[k]++;}
    for(let i=0;i<out.length;i++){if(out[i]!=null)continue; const rank=k=>((out[i-2]===k&&out[i-1]===k)||(out[i-1]===k&&out[i+1]===k)||(out[i+1]===k&&out[i+2]===k)?1:0);
      const k=shuffle([0,1,2,3],rnd).filter(k=>n[k]<target[k]).sort((a,b)=>rank(a)-rank(b)||(target[b]-n[b])-(target[a]-n[a]))[0];out[i]=k;n[k]++;}return out;}
  function attemptLayout(qs,mix,rnd=Math.random){const orders=qs.map(q=>numericOrder(q.options.map(o=>o.text)));const pins=qs.map((q,i)=>orders[i]?orders[i].indexOf(q.options.findIndex(o=>o.id===q.correct_option_id)):null);
    const pos=positions(pins,rnd),out={};qs.forEach((q,i)=>{const ids=q.options.map(o=>o.id);if(!mix||!ids.includes(q.correct_option_id)){out[q.id]=ids;return;}
      if(orders[i])out[q.id]=orders[i].map(j=>ids[j]);else{const a=shuffle(ids.filter(v=>v!==q.correct_option_id),rnd);a.splice(pos[i],0,q.correct_option_id);out[q.id]=a;}});return out;}
  // A FILE NAME AS A QUIZ TITLE: only a name carrying clear noise - a date, a Hijri year («1448H»), «Combined», «Handouts» - between dashes is cleaned, and then
  // only those parts and a course code go; any other name stays as given («7-CVS 2», «Microbiology MIC 201 lecture 5», «Intro to COVID 19»)
  function shortTitle(input){const raw=String(input||'').trim(),base=raw.replace(/\.(?:pdf|pptx?|ppt|docx?)$/i,'').replace(/_/g,' ').replace(/\s+/g,' ').trim();
    const NOISE=/^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{2,6}|\d{1,4}\s*h|\d{5,}|combined(?:[- ]handouts?)?|handouts?|final|v\d+|copy)$/i, CODE=/^[A-Z]{2,5}\s?\d{3}[A-Z]?$/;
    const segs=base.split(/\s*[-–—]\s*/).filter(Boolean); if(segs.length<2||!segs.some(x=>NOISE.test(x)))return (base||raw).slice(0,120);
    const t=segs.filter(x=>!NOISE.test(x)&&!CODE.test(x)).join(' - ').trim();return (t.replace(/[^\p{L}]/gu,'').length>=4?t:base).slice(0,120);}
  function viewerDiagnostics(q){const r=q.report||{},t=r.timing||{},st=r.stats||{},g=r.run_diagnostics||{};
    const n=v=>Number.isFinite(v)?v:null;return {schema:1,release:'quizzy-repair-1',requested:n(r.requested),delivered:n(r.delivered),quota:!!r.quota,
      timing_ms:{analysis:n(t.analysis_ms),reading:n(t.reading_ms),generation:n(t.generation_ms),total:n(t.total_ms),hidden:n(t.hidden_ms)},
      stages:g.stages||{},stop:g.stop||null,drafts:n(st.drafted),early_retries:n(st.early_retries),topups:n(st.topup_rounds),rejections:Object.fromEntries(Object.entries(st).filter(([k,v])=>/^(?:rej_[a-z_]+|rejected_[a-z_]+|unwritable)$/.test(k)&&Number.isFinite(v))),
      ...(Array.isArray(g.history)?{previous_runs:g.history}:{}),...(g.slot_events?{slot_events:g.slot_events}:{}),coverage:r.section_coverage?{covered:n(r.section_coverage.covered),total:n(r.section_coverage.total),basis:r.section_coverage.basis||'legacy'}:null};}
  return {parse,numericOrder,shuffle,positions,attemptLayout,shortTitle,viewerDiagnostics};
})();

function validateQ(q, ctx) {
  const out = [], stem = (q.stem || '').trim(), opts = (q.options || []).map((o) => String(o).trim()), ci = q.correct_index;
  if (stem.length < 15) out.push(iss('stem_short', 'نص السؤال قصير جدًا.'));
  if (opts.length !== 4 || opts.some((o) => !o)) { out.push(iss('options_count', 'يجب 4 خيارات غير فارغة.')); return out; }
  if (!Number.isInteger(ci) || ci < 0 || ci > 3) { out.push(iss('key_invalid', 'مفتاح غير صالح.')); return out; }
  if (!ctx.local) {
    if (/\b(?:planned discussion|(?:will be|are|is) (?:discussed|covered) in (?:this|the) (?:section|lecture)|part of the (?:planned )?(?:discussion|outline|lecture plan))\b|\b(?:match(?:es)?|consistent with|as (?:described|stated) in)\s+(?:the|this)\s+(?:source|lecture|slides?)\b|(?:يطابق|تطابق|كما ورد في)\s+(?:المصدر|المحاضرة|الشرائح)/iu.test(stem)) out.push(iss('source_meta','اسأل عن الفكرة مباشرة دون الإشارة إلى المصدر.'));
    const wc=x=>(x.match(/[\p{L}\p{N}]+/gu)||[]).length;
    if(wc(stem)>(['scenarios','critical_thinking','application','sequence'].includes(q.qtype)?70:38)||opts.some(o=>wc(o)>19))out.push(iss('wordy','اختصر معطيات لا يحتاجها الحل مع إبقاء المعطيات الفارقة.','minor'));
    const starts=opts.map(o=>norm(o).split(' ').slice(0,2).join(' '));
    if(new Set(starts).size===3 && starts.filter(t=>t===starts[ci]).length===2 && wc(starts[ci])===2)out.push(iss('shared_prefix','راجع البادئة المشتركة لخيارين؛ قد تجعل التخمين أسهل.','minor'));
    const abs=opts.filter((o,i)=>i!==ci&&(ABS_W.test(o)||/(?:حصرا|حصرًا|بالضرورة|لا يمكن أبدا)/u.test(o))).length;
    if(!ABS_W.test(opts[ci])&&abs===2)out.push(iss('absolute_pair','راجع الكلمات المطلقة في مشتتين.','minor'));
    const kc=repairV1.parse(opts[ci]), named=(stem.match(/[٠-٩۰-۹\d]+(?:[.٫][٠-٩۰-۹\d]+)?/gu)||[]).map(x=>repairV1.parse(x));
    if(kc && kc.dim==='count' && !kc.range && named.some(x=>x&&x.lo===kc.lo))out.push(iss('number_echo','قيمة المفتاح ظاهرة في السؤال؛ تحقق أنها معطى مطلوب وليست الحل.','minor'));
  }
  const n = opts.map(optKey); if (new Set(n).size < 4) out.push(iss('options_duplicate', 'خياران متطابقان.'));
  { // THE KEY ALONE ECHOES THE STEM'S TERM IN ANOTHER FORM («The glomerulus … is best described as» - «The glomerular capillary tuft»: a real quiz): the one option
    // that sounds like the question is picked without knowing it. (The same word repeated is not counted: «hormone» in a stem and in «parathyroid hormone». Claude's questions:
    // the local generator's definitions name their term on purpose.)
    const W = (t) => toks(t).filter((w) => w.length >= 7 && !/^\d/.test(w) && !QWORDS.has(w)), sw = W(stem), root = (w) => w.slice(0, 6);
    const echo = (o) => W(o).filter((w) => sw.some((x) => x !== w && root(x) === root(w)));
    if (!ctx.local && opts.length === 4 && !negated({ qtype: q.qtype, stem }) && echo(opts[ci]).length && opts.every((o, i) => i === ci || !W(o).some((w) => sw.some((x) => root(x) === root(w)))))
      out.push(iss('testwise_cue', `The key alone echoes the stem's term («${echo(opts[ci])[0]}»): word the stem or the options so that no option is picked by its sound.`)); }
  if (keyInStem(stem, opts, ci)) out.push(iss('key_in_stem', `نص السؤال يكشف الإجابة: كلمات الخيار الصحيح «${opts[ci].slice(0, 60)}» (أو مشتقاتها) مذكورة في السؤال نفسه. صِف المفهوم دون أن تذكر اسمه أو كلمات الإجابة.`));
  if (opts.some((o) => ALLNONE.test(o))) out.push(iss('all_none_above', 'خيارات «كل ما سبق/لا شيء» غير مسموحة.'));
  if (opts.some((o) => META_OPT.test(o))) out.push(iss('meta_options', 'خيار يصف السؤال أو العبارة بدل أن يكون من محتوى المحاضرة: اكتب الخيارات مصطلحات أو قيمًا أو عبارات من مادة هذا القسم.'));
  // THE LONGEST OPTION IS THE KEY: a student who knows nothing picks it (a real quiz: the key 95 characters, the others 38-50). Glaring (1.8 times the longest other, 60+
  // characters): written again; merely longer: a remark only
  const lens = opts.map((o) => o.length), oth = lens.filter((_, i) => i !== ci); if (lens[ci] > 1.6 * Math.max(...oth) && lens[ci] > 40) out.push(iss('length_cue', 'الإجابة الصحيحة أطول بكثير من بقية الخيارات (قرينة شكلية تكشفها): اجعل الخيارات متقاربة الطول، أو اختصر الإجابة.', lens[ci] >= 1.8 * Math.max(...oth) && lens[ci] >= 60 ? 'decisive' : 'minor'));
  // THE PAIR THAT POINTS TO THE KEY: in a pairing question, two options open with the same label and the key is one of them, every other label alone («Psychrophiles:
  // …» twice, «Mesophiles: …», «Thermophiles: …» once each - a real quiz): a student who knows nothing picks between the two. Every label once, or every label twice.
  const lab = opts.map((o) => { const m = o.match(/^([^:–—]{2,60}?)\s*(?::|\s[–—-]\s)/); return m ? norm(m[1]) : null; });
  if (lab.every(Boolean)) { const cnt = {}; lab.forEach((l) => (cnt[l] = (cnt[l] || 0) + 1)); const twice = Object.keys(cnt).filter((l) => cnt[l] === 2);
    if (twice.length === 1 && Object.keys(cnt).length === 3 && lab[ci] === twice[0]) out.push(iss('convergence_cue', `خياران يبدآن بالتسمية نفسها «${opts[ci].split(/[:–—]/)[0].trim().slice(0, 40)}» والإجابة أحدهما، وبقية التسميات مرة واحدة: الطالب يخمّن بينهما دون معرفة. اجعل لكل خيار تسمية مختلفة، أو كرّر كل تسمية مرتين.`)); }
  // THE PAIR THAT COUNTS ITSELF: options of two items each («Scapula and clavicle»), and the key's two items are the ones the options repeat most - a student who knows
  // nothing adds up the counts and picks it (a real exam: scapula three times, clavicle twice). Each item as often as the others, or the key not alone on top.
  const two = opts.map((o) => o.replace(/\.+$/, '').split(/\s+(?:and|&)\s+|\s+و(?=ال)/i).map(optKey).filter(Boolean));
  if (two.every((x) => x.length === 2 && x[0] !== x[1])) { const cnt = {}; two.flat().forEach((x) => (cnt[x] = (cnt[x] || 0) + 1)); const sum = two.map((x) => cnt[x[0]] + cnt[x[1]]);
    if (sum.filter((v) => v === Math.max(...sum)).length === 1 && sum[ci] === Math.max(...sum)) out.push(iss('convergence_cue', 'الخيارات أزواج، وعنصرا الإجابة هما الأكثر تكرارًا بين الخيارات: الطالب يعدّ ويختار دون معرفة. اجعل كل عنصر يتكرر مرتين بالضبط (أربعة عناصر، كل واحد في خيارين).')); }
  // THE STEM ANSWERS HALF OF A TWO-PART OPTION: «An ECG … records the heart's electrical activity … Which pair gives what it records and the waves …?» with «Pressure …;
  // waves …» twice and «Sum of electrical activity …; waves …» twice (a real quiz): the stem alone rules two options out. No value of a part may be named by the stem.
  const halves = opts.map((o) => { const p = o.split(/\s*[;؛]\s*/); return p.length === 2 ? p : (o.match(/^([^:;]{2,80}):\s+(.+)$/) || []).slice(1); });
  if (halves.every((p) => p.length === 2 && p[0] && p[1])) { const st = new Set(famToks(stem));
    for (const k of [0, 1]) { const vals = halves.map((p) => p[k]), kv = optKey(vals[ci]), other = vals.filter((v) => optKey(v) !== kv); if (!other.length) continue;
      const common = new Set(famToks(vals[ci]).filter((t) => other.every((v) => famToks(v).includes(t))));      // what every value says tells nothing
      const named = (v) => new Set(famToks(v).filter((t) => st.has(t) && !common.has(t) && t.length >= 4 && !FUNC_W.has(t) && !DIR_W.has(t))).size;      // (a direction - «increased sympathetic activity» - says nothing of which findings go with it)
      if (named(vals[ci]) >= 2 && !other.some(named)) { out.push(iss('key_in_stem', `نص السؤال يذكر نصف الإجابة («${vals[ci].slice(0, 50)}»): الخيارات التي فيها غيره تسقط دون معرفة. لا تذكر في السؤال ما يميّز أي جزء من الخيارات.`)); break; } } }
  // THE KEY IN THE MIDDLE: every distractor is the key with ONE part changed («anterior» for «posterior pituitary», «inhibited by hypervolemia» for «stimulated by
  // dehydration», «excretion and vasodilation» for «reabsorption and vasoconstriction» - a real quiz): the key shares the most with the others, and a student who knows
  // nothing picks the one in the middle. A balanced set (every changed part in two options, a 2x2 grid; four values of one part) has no middle: all are equally far apart.
  const W = opts.map(toks);
  if (W.every((w) => w.length >= 4)) { const lcs = (a, b) => { let pr = new Array(b.length + 1).fill(0); for (let i = 1; i <= a.length; i++) { const cu = [0]; for (let j = 1; j <= b.length; j++) cu[j] = a[i - 1] === b[j - 1] ? pr[j - 1] + 1 : Math.max(pr[j], cu[j - 1]); pr = cu; } return pr[b.length]; };
    const L = W.map((a) => W.map((b) => lcs(a, b))), far = (i, j) => (W[i].length + W[j].length - 2 * L[i][j]) / 2;
    const tot = W.map((_, i) => W.reduce((sm, _w, j) => sm + (i === j ? 0 : far(i, j)), 0)), rest = Math.min(...tot.filter((_, i) => i !== ci));
    if (W.every((w, j) => j === ci || L[ci][j] >= 0.6 * Math.max(W[ci].length, w.length)) && tot[ci] < rest - 0.25) out.push(iss('convergence_cue', 'كل خيار خاطئ هو الإجابة نفسها مع تغيير جزء واحد منها، فالإجابة تشترك مع الخيارات أكثر من غيرها: الطالب يختار «الخيار الوسط» دون معرفة. اجعل كل قيمة متغيرة في خيارين بالضبط (شبكة ٢×٢)، أو غيّر في كل خيار خاطئ أكثر من جزء.')); }
  // THE ODD ONE OUT: three options open with one direction («Decreased H+ …», «Decreased PCO2 …», «Decreased temperature …») and the key alone with another («Increased
  // 2,3-DPG …» - a real quiz): a student who knows nothing picks the odd one. Two and two, or the key among the others.
  const lead = opts.map((o) => { const w = toks(o)[0]; return w && DIR_W.has(stemW(w)) ? stemW(w) : null; }), rest3 = lead.filter((_, i) => i !== ci);
  if (lead.every(Boolean) && rest3.every((x) => x === rest3[0]) && lead[ci] !== rest3[0]) out.push(iss('convergence_cue', 'الإجابة هي الخيار الوحيد باتجاهه (زيادة بين ثلاثة نقصان أو العكس): الطالب يختار المختلف دون معرفة. اجعل الاتجاهين مناصفة، أو اجعل الإجابة بين خيارات من اتجاهها.'));
  // «X ONLY» AND «Y ONLY» BESIDE «X AND Y»: two distractors each with one half of the key and «only» (a real quiz: «the medulla only, without the pons», «the pons only,
  // without the medulla», key «the entire length of the medulla and pons») - the key is the one that takes both, guessed without knowing
  const onl = opts.map((o, i) => i).filter((i) => i !== ci && /\bonly\b|فقط/i.test(opts[i]));
  if (onl.length >= 2 && !/\bonly\b|فقط/i.test(opts[ci])) { const kt = new Set(famToks(opts[ci])), body = (o) => famToks(o).filter((t) => !['only', 'without', 'alone', 'فقط', 'دون', 'بدون'].includes(t));
    if (onl.every((i) => body(opts[i]).length && body(opts[i]).every((t) => kt.has(t)))) out.push(iss('convergence_cue', 'خياران كل منهما «جزء فقط» والإجابة تجمع الجزأين: الطالب يختار الجامع دون معرفة. اجعل الخيارات الخاطئة من مواضع أو عناصر أخرى من المحاضرة.')); }
  // A PAIR OF OPPOSITES HOLDING THE KEY: two options the same but for one opposite word («It increases the surface tension …» / «It reduces the surface tension …»), the
  // key one of them and the other two options no such pair (a real quiz): the student keeps the pair and guesses between two. Two pairs (a 2x2 grid) or none: nothing told.
  // (the five checks below are for the questions an AI writes: the local generator's own forms set a sentence against its reverse on purpose - its quizzes keep their form)
  if (!ctx.local) {
  const T = opts.map((o) => toks(o).map(stemW)), opp = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { if (T[i].length !== T[j].length) continue; const d = T[i].map((t, x) => (t !== T[j][x] ? x : -1)).filter((x) => x >= 0); if (d.length === 1 && ANT.has(T[i][d[0]] + '|' + T[j][d[0]])) opp.push([i, j]); }
  if (opp.length === 1 && opp[0].includes(ci)) out.push(iss('convergence_cue', 'خياران متطابقان إلا كلمة معاكسة (يزيد/يقلل…) والإجابة أحدهما، ولا زوج غيرهما: الطالب يحصر بينهما دون معرفة. اجعل الخيارات زوجين متعاكسين (شبكة ٢×٢)، أو بلا أزواج.'));
  // ABSOLUTE WORDS ONLY IN THE DISTRACTORS («always», «never», «only», «all») and none in the key: a student strikes them without knowing (the item-writing guides' classic)
  const absN = opts.map((o) => ABS_W.test(o)); if (!absN[ci] && absN.filter((v, i) => v && i !== ci).length === 3) out.push(iss('convergence_cue', 'كل الخيارات الخاطئة فيها كلمة مطلقة (دائمًا، أبدًا، فقط، كل…) والإجابة بلا واحدة: الطالب يستبعدها دون معرفة. لا تجعل الإطلاق علامة على الخطأ.'));
  // GRAMMAR: a stem ending in «a» / «an» that only the key follows («… is an:» with the key alone opening with a vowel)
  const art = (stem.match(/\b(an?)\s*(?:_{2,}|…|\.\.\.)?\s*[:?]?\s*$/i) || [])[1];
  if (art) { const vow = opts.map((o) => /^[aeiou]/i.test(o.replace(/^[\s"'«(]+/, ''))), fit = (v) => (art.toLowerCase() === 'an' ? v : !v);
    if (fit(vow[ci]) && vow.filter((v, i) => i !== ci && !fit(v)).length >= 2) out.push(iss('convergence_cue', `السؤال ينتهي بـ «${art}» ولا يناسبها نحويًا إلا الإجابة: اجعل الخيارات كلها تناسب نهاية السؤال، أو احذف أداة التنكير منه.`)); }
  // OVERLAPPING RANGES: «60 to 140 ml» the key and «50 to 100 ml» a distractor - a value both hold makes two answers defensible
  const rr=opts.map(repairV1.parse),kr=rr[ci];
  if(kr&&rr.some((r,i)=>i!==ci&&r&&r.dim===kr.dim&&r.lo===kr.lo&&r.hi===kr.hi))out.push(iss('options_duplicate','خياران متكافئان بعد توحيد الوحدات.'));
  if(kr&&kr.range&&rr.some((r,i)=>i!==ci&&r&&r.range&&r.dim===kr.dim&&(r.lo!==kr.lo||r.hi!==kr.hi)&&Math.max(r.lo,kr.lo)<Math.min(r.hi,kr.hi)))out.push(iss('ambiguous_range','تتداخل المديات بعد توحيد وحداتها.'));
  // THE KEY ALONE IN ITS FORM: the only option with a semicolon or a gloss in brackets («… quiet inspiration; the VRG is silent …» among three «…, while …» - a real
  // quiz): more complete or shaped apart, it is picked for its look
  for (const re of [/[;؛]/, /\([^)]{2,}\)/]) { const h = opts.map((o) => re.test(o)); if (h[ci] && h.filter(Boolean).length === 1) { out.push(iss('convergence_cue', 'الإجابة وحدها بشكل مختلف (فاصلة منقوطة أو شرح بين قوسين) فتُختار لشكلها: اكتب الخيارات كلها بالبناء نفسه.')); break; } }
  }
  const ev = q.evidence || []; if (!ev.length) out.push(iss('no_evidence', 'لا يوجد دليل من المصدر.'));
  let ok = 0; for (const e of ev) { if (!ctx.pages[e.page]) { out.push(iss('evidence_out_of_scope', `الدليل يشير إلى صفحة خارج النطاق (${e.page}).`)); continue; }
    if (quoteIn(e.quote, ctx.pages[e.page])) ok++; else out.push(iss('evidence_not_found', `الاقتباس غير موجود حرفيًا في ${e.page}.`)); }
  if (ev.length && !ok && !(q.uses_external && ctx.allowExternal)) out.push(iss('unsupported', 'لا يوجد دليل نصي متحقق منه.'));
  if (q.uses_external && !ctx.allowExternal) out.push(iss('external_not_allowed', 'يستعين بمعلومة خارج المصدر.'));
  if ((q.explanation || '').trim().length < 25) out.push(iss('explanation_missing', 'التفسير مفقود أو قصير.'));
  if (q.qtype === 'not_except' && !NOTRX.test(stem)) out.push(iss('not_marker_missing', 'سؤال NOT/EXCEPT بلا صيغة نفي واضحة.'));
  if (q.qtype === 'sequence') { const sets = opts.map((o) => [...new Set(o.toLowerCase().replace(/[→>\-,،;]|\bthen\b/g, ' ').match(/\d+|[A-Za-z؀-ۿ]+/g) || [])].sort().join('|'));
    if (new Set(sets).size !== 1 || sets[0].split('|').length < 3) out.push(iss('sequence_options_invalid', 'خيارات الترتيب يجب أن تكون ترتيبات كاملة لنفس العناصر.'));
    const chains = opts.every((o) => /\p{L}{2}/u.test(o) && o.split(/\s*(?:→|->|=>|>|;|,|،|\bthen\b)\s*/i).filter((x) => /\p{L}/u.test(x)).length >= 3);      // the options ARE the orders of named steps («Lag → Log → …»): nothing to number in the stem
    if (!chains && !/(?:^|\n)\s*[(\[]?\d+[)\].:]/.test(stem) && (stem.match(/(?:^|[\s(\[])\d{1,2}[)\].:]\s*\p{L}/gu) || []).length < 3) out.push(iss('sequence_items_missing', 'عناصر الترتيب غير مرقمة في السؤال.')); }
  if (ctx.field !== 'health') { const src = Object.values(ctx.pages).join(' '); const m = (stem + ' ' + opts.join(' ')).match(CLIN); if (m && !new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(src)) out.push(iss('cross_field_import', `مصطلح طبي «${m[0]}» غير موجود في المصدر.`)); }
  const ar = arRatio(stem), wantAr = ctx.language === 'ar' || (ctx.language === 'source' && ctx.sourceAr), wantEn = ctx.language === 'en' || (ctx.language === 'source' && !ctx.sourceAr);
  if (wantAr && ar < .3) out.push(iss('language_mismatch', 'السؤال ليس بالعربية كما طُلب.')); if (wantEn && ar > .15) out.push(iss('language_mismatch', 'السؤال ليس بالإنجليزية كما طُلب.'));
  return out;
}
const decisive = (l) => l.some((i) => i.severity === 'decisive');
/** `relaxed` = a REINFORCEMENT question: it may touch the same material as an accepted one (another direction, another detail), it may not be a copy of it. */
function dupOf(c, acc, relaxed, lineCap = true) {      // lineCap false: the rules generator, which asks each ITEM of one list line on purpose
  const cs = toks(c.stem), cp = toks(c.purpose || ''), ck = norm(c.options[c.correct_index]); const cev = new Set((c.evidence || []).map((e) => norm(e.quote).slice(0, 80)));
  let onLine = 0;      // accepted questions already built on the same quoted line
  for (const a of acc) { const s = jac(cs, toks(a.stem)), p = cp.length ? jac(cp, toks(a.purpose || '')) : 0, same = ck === norm(a.options[a.correct_index]) && ck.length > 3;
    const shared = (a.evidence || []).some((e) => cev.has(norm(e.quote).slice(0, 80))), sameEv = shared && c.qtype === a.qtype;
    if (shared && same && lineCap) return a.slot;      // (Claude's questions) one line of the lecture, the same answer: the same fact asked again, whatever the form (a real quiz asked «the patient dies if not treated» twice)
    if (relaxed) { if ((same && s >= .5) || s >= .95 || (shared && lineCap && ++onLine >= 2)) return a.slot; continue; }      // (a third question on ONE line of the lecture is the same fact asked again - a real CVS quiz asked «ventricles above atria, below the arteries» four times)      // a reinforcement question asks another word/fact/direction: the same answer to a similar stem is a copy, and so is the SAME QUESTION TEXT asked again (another item / combination of one list under one stem is padding)
    if (s >= .62 || p >= .6 || (same && s >= .35) || sameEv) return a.slot; } return null; }
/* the stem `s` names `k` (another question's short answer, as a whole word) and the two stems are mostly the same words: the answer is given away - even a word the lecture
   uses everywhere (that rule is for naming it in passing, not for the very sentence it completes) */
function clozePair(s, k, other) { if (!k || k.length < 4 || k.split(' ').length > 3) return false; const at = s.indexOf(k); if (at < 0) return false;
  const edge = (ch) => !ch || !/[\p{L}\p{N}]/u.test(ch); if (!edge(s[at - 1]) || !edge(s[at + k.length])) return false; return jac(toks(s), toks(other)) >= .4; }
/* THE ANSWER GIVEN BY ANOTHER QUESTION. What a question presents as TRUE - its stem, its key read with its stem, and in a NOT/EXCEPT question every other option - must
 * not already state another question's answer. A real quiz (microbiology, 50 questions) asked «which sugar is in DNA and which in RNA» after a NOT question whose true
 * options read «The sugar of RNA is ribose» and «The sugar of DNA is deoxyribose»; «RNA … its base ___ replaces thymine» after «In RNA, the base uracil is found instead
 * of thymine»; «the interval … is called the ___ period» beside «the length of the incubation period depends on …»; «why do the two strands stay together» after
 * «strands held together by hydrogen bonds between A and T». Words of the answer that its own stem already holds are not counted; an answer made only of words the
 * lecture uses everywhere gives nothing away by being named. */
const QWORDS = new Set('which following statement statements true correct correctly best describes describe described lecture according term called refers refer type kind can may does do most likely has have had their them they also only into'.split(' '));
const ctoks = (s) => [...new Set(toks(s).filter((w) => !QWORDS.has(w)).map(stemW))];      // (the question's own words dropped before the stemming: «lecture» -> «lectur» was still counted)
const negated = (q) => q.qtype === 'not_except' || /\b(?:NOT|EXCEPT|LEAST)\b/.test(q.stem || '') || /\b(?:false|incorrect|not (?:true|correct))\b|ما عدا|غير صحيح|خاطئ/i.test(q.stem || '');      // (a NOT question - not «… except that its base …» in plain prose)
const trueTexts = (a) => { const o = a.options || [], k = a.correct_index, st = String(a.stem || '').replace(/_{2,}/g, ' ');
  return negated(a) ? [st, ...o.filter((_, i) => i !== k)] : [st + ' ' + (o[k] || '')]; };
function answeredBy(c, a, common) {
  if (negated(c)) return false;      // (its key is the false statement)
  const key = (c.options || [])[c.correct_index]; if (!key) return false;
  const st = ctoks(String(c.stem || '').replace(/_{2,}/g, ' ')), inStem = new Set(st);
  const K = ctoks(key).filter((w) => !inStem.has(w)); if (!K.length || K.length > 14) return false;
  const rare = (w) => !(common && common(w)); const texts = trueTexts(a);
  // three words of the answer in a row in the other question, said in passing («… lack the secreted substance that reduces surface tension. Which pair of components …»
  // beside «Why does the fluid lining the alveolus contain surfactant?» - «It reduces the surface tension of the alveolar fluid»: a real quiz)
  const seq = toks(key).filter((w) => !QWORDS.has(w)).map((w) => [stemW(w), w]).filter(([t]) => !inStem.has(t));
  if (seq.length >= 3) { const other = ' ' + texts.map((t) => toks(t).filter((w) => !QWORDS.has(w)).map(stemW).join(' ')).join(' | ') + ' ';
    for (let i = 0; i + 3 <= seq.length; i++) { const ph = seq.slice(i, i + 3); if (rare(ph.map(([, w]) => w).join(' ')) && other.includes(' ' + ph.map(([t]) => t).join(' ') + ' ')) return true; } }      // (the phrase as a whole: «surface tension» may be everywhere in the lecture, «reduces surface tension» is not)
  // Even a false EXCEPT option may *visibly print* the whole answer to another item.
  // Require an exact coordinated answer plus a relation marker or two shared topic words.
  if (negated(a) && /(?:\band\b|\bor\b|،| و)/iu.test(key)) {
    const words = x=>(norm(x).match(/[\p{L}\p{N}]+/gu)||[]).join(' '), phrase=words(key);
    const opt=(a.options||[])[a.correct_index]||'';
    const match=(' '+words(opt)+' ').includes(' '+phrase+' ');
    const relation=/\b(?:except|excluding|other than|apart from)\b|باستثناء|عدا|باستثنا/iu.test(opt);
    if(match && new Set(ctoks(key)).size>=3 && (relation||st.filter(w=>ctoks(a.stem).includes(w)&&!FUNC_W.has(w)&&!DIR_W.has(w)).length>=2))return true;
  }
  if (!K.some(rare)) return false;
  const U = new Set(texts.flatMap(ctoks));
  const cov = K.filter((w) => U.has(w)).length / K.length;
  if (K.length >= 4 && cov >= 0.8) return true;      // most of a long answer, stated as true elsewhere
  if (cov < (K.length <= 2 ? 1 : 0.75)) return false;
  if (st.filter((w) => U.has(w) && rare(w)).length >= 3) return true;      // ...and about the same thing
  const m = String(c.stem || '').match(/(\S+)?\s*_{2,}\s*(\S+)?/);      // a blank's own phrase («the ___ period» -> «incubation period») said by the other
  if (m && K.length <= 2) { const all = ' ' + toks(texts.join(' ')).join(' ') + ' ', k = toks(key).join(' ');
    for (const ph of [m[1] && toks(m[1])[0] && toks(m[1])[0] + ' ' + k, m[2] && toks(m[2])[0] && k + ' ' + toks(m[2])[0]]) if (ph && k && all.includes(' ' + ph + ' ')) return true; }
  return false; }
/* ABBREVIATIONS THE LECTURE DEFINES («renal blood flow (RBF)», «GFR (glomerular filtration rate)»): a question that names one way gives the answer to a question that
 * names it the other way just the same (a real quiz: «… RBF …» beside an answer «renal blood flow»). Each abbreviation is read as its words before the comparison. */
function abbrExpander(texts) { const map = new Map(), W = '[A-Za-z][A-Za-z-]*';
  const fits = (ab, words) => { const a = ab.toLowerCase().replace(/[^a-z]/g, ''); for (let k = 1; k <= Math.min(6, words.length); k++) { const ws = words.slice(-k);
      if (ws[0][0].toLowerCase() !== a[0]) continue; let j = 0; for (const ch of ws.join(' ').toLowerCase()) if (ch === a[j]) j++; if (j === a.length) return ws.join(' '); } return null; };
  for (const t of texts) { const x = String(t || '');
    for (const m of x.matchAll(new RegExp(`(${W}(?:\\s+${W}){0,5})\\s*\\(([A-Z][A-Za-z]{0,5}[A-Z])\\)`, 'g'))) { const ph = fits(m[2], m[1].split(/\s+/)); if (ph && !map.has(m[2])) map.set(m[2], ph); }
    for (const m of x.matchAll(new RegExp(`\\b([A-Z][A-Za-z]{0,5}[A-Z])\\s*\\((${W}(?:\\s+${W}){1,5})\\)`, 'g'))) { const ph = fits(m[1], m[2].split(/\s+/)); if (ph && ph === m[2] && !map.has(m[1])) map.set(m[1], ph); } }
  if (!map.size) return null; const re = new RegExp('\\b(' + [...map.keys()].sort((a, b) => b.length - a.length).join('|') + ')s?\\b', 'g');
  return (t) => String(t || '').replace(re, (_, ab) => map.get(ab)); }
// common(phrase): the lecture uses it on many pages - naming such a phrase gives nothing away
function leaks(c, acc, relaxed, common, giveOK) { const cs = norm(c.stem), ck = norm(c.options[c.correct_index]); const cev = new Set((c.evidence || []).map((e) => norm(e.quote).slice(0, 80)));
  const E = common && common.expand, ex = (q) => (E ? { ...q, stem: E(q.stem), options: (q.options || []).map(E) } : q), cx = ex(c);
  for (const a of acc) { if (common && !giveOK && (answeredBy(cx, ex(a), common) || answeredBy(ex(a), cx, common))) return a.slot;      // (Claude's questions - each is written again; the local generator, which asks the items of one list on purpose, passes no `common`)
    if (relaxed && (a.evidence || []).some((e) => cev.has(norm(e.quote).slice(0, 80)))) continue;      // two questions about the same sentence necessarily share its words
    const ak = norm(a.options[a.correct_index]), as = norm(a.stem);
    if (clozePair(cs, ak, as) || clozePair(as, ck, cs)) return a.slot;      // one sentence asked twice, a different word blanked: each stem holds the other's answer («relaxation called diastole … contraction called ___»)
    if (ak.split(' ').length >= 3 && ak.length >= 14 && cs.includes(ak) && !(common && common(ak))) return a.slot; if (ck.split(' ').length >= 3 && ck.length >= 14 && as.includes(ck) && !(common && common(ck))) return a.slot; } return null; }

// ---------- prompts (same content as backend/app/services/prompts.py)
const RULES = `You write exam-grade multiple-choice questions for university students from THEIR OWN lecture material.
Quality beats quantity: never invent content. But a slot is a request for a good question on its pages, not a fixed recipe: adapt its form or type to what the pages support (see the slot instructions) before you return it as unwritable.
Hard rules
1. Source only (unless supplement is allowed): every fact needed for the key AND the explanation must be stated in the cited pages. No imported knowledge from other fields (no clinical framing outside health content).
2. Exactly 4 options, exactly 1 correct. THE OPTIONS ARE LECTURE CONTENT: every option is a term, value, finding, mechanism or statement of the SAME KIND as the key (a hormone among hormones, a value among plausible values, a structure among its sibling structures, a phase among phases), taken from this lecture - the same section or a neighbouring one - so that only a student who knows the lecture can rule each one out. Each distractor is a near-miss that is wrong for a reason the lecture itself gives (a sibling concept, a reversed direction, a swapped pair, a neighbouring value); never absurd, never off-topic, never true as well. Options are parallel in grammar, length and specificity. NEVER an option about the question or the statement itself ("it negates the statement", "it swaps two things", "nothing is wrong", "the lecture does not say"), never "all/none of the above", "both", "neither", "only A".
3. Stem self-contained and unambiguous; never say "according to the slide"; never refer to other questions; do not leak other answers; do not put the answer's distinctive words in the stem.
4. Evidence: for each cited page copy ONE VERBATIM quote - the sentence that proves the key (<=220 chars), a line of content, never a heading or a bare label («Astrocytes:»). Quotes are machine-checked; paraphrases fail.
5. Explanation: two or three sentences (<=70 words): why the key is right and why the tempting distractors are wrong, using the source. Name an option by its own words, never by its place or letter («the first option», «option C»): the options are shown in another order to every student.
6. purpose = a short phrase (<=12 words) naming exactly what this question measures. Questions must not share purpose or reasoning route — no renamed copies.
7. Technical terms stay in their original language when writing Arabic; LaTeX in $...$ only for real formulas.
Difficulty: easy = one step from a statement; medium = 1-2 linked statements; hard = multi-step/close alternatives, still fully answerable from the source.`;
// THE GENERAL RULES AT THE COLLEGE-EXAM LEVEL (the full prompt): rule 2 asked every distractor to be a «near-miss», rule 5 two or three sentences of explanation,
// the Difficulty line «hard = multi-step / close alternatives» - each against the owner's exams (rule 8), so the writer read two levels at once. The compact prompt keeps RULES.
const RULES_EXAM = RULES
  .replace('Each distractor is a near-miss that is wrong for a reason the lecture itself gives (a sibling concept, a reversed direction, a swapped pair, a neighbouring value); never absurd',
    'Each distractor is a sibling of the key from the same list or section of the lecture (a sibling stage, level, type, role, structure, function or value) - clearly wrong to a student who studied, never a near-miss that differs from the key in one small detail; never absurd')
  .replace('5. Explanation: two or three sentences (<=70 words): why the key is right and why the tempting distractors are wrong, using the source.',
    '5. Explanation: one or two sentences (<=45 words): why the key is right, from the slide, and - only when one is tempting - why that distractor is wrong.')
  .replace('6. purpose = a short phrase (<=12 words) naming exactly', '6. purpose = a short phrase (<=8 words) naming exactly')
  .replace('Difficulty: easy = one step from a statement; medium = 1-2 linked statements; hard = multi-step/close alternatives, still fully answerable from the source.',
    'Difficulty: at the level of the owner\'s college exams - see rule 8.');
// «نظرة المنسق» (the student's setting): the writer is the coordinator who sets the exam, and each slot's focus point is the point the coordinator most likely asks
const COORD_RULE = '\n10. Coordinator\'s view (the student turned it on): you are the course coordinator setting the real exam on these slides. A slot\'s «Focus on this source point» is the point of its pages a coordinator most likely asks - ask THAT point, as the slide states it: its definition, its members, its function or purpose, its stage or level, its number. Never a side detail, a small detail of an example, a caption or anything about the course. Write it as the coordinator writes the exam: the slide\'s sentence made into the stem, the options its siblings from the same slide list, the key the slide\'s own term. A student who studied the main points of this lecture answers every question.';
// the owner's real exams (docs/EXAM-CALIBRATION.md): the full prompt only - the compact prompt of a small provider keeps its size
const EXAM_RULE = '\n8. Exam-like - the owner\'s college exams: clear and direct, nothing between the lines - a student who studied the slide answers at once, one who did not cannot guess. Build each stem from ONE statement of the cited pages - its definition, function, purpose, role, feature or example - kept close to the slide\'s own wording (the key\'s own words never in the stem). Typical shapes: the slide\'s definition or description, then «is called:» / «is known as:» (the key is the term); «Which <stage / level / type / role / framework> <feature the slide gives>?»; «The purpose of <X> is:»; a short case of one or two sentences whose ONE key detail is an example the lecture gives -> which category, stage, level or principle it shows. A short context sentence may come first, as the real exams do («<X> is essential in … Therefore, which …»). Options: short - a term or a short phrase (about five words at most); a sentence only when the stem asks for a purpose, role or description, then about 12 words at most -, parallel, and taken from the SAME list of the lecture as the key (its sibling stages, levels, roles, types, frameworks, functions), each clearly wrong to a student who studied. No near-misses that differ from the key in one small detail, no key reworded to defeat recognising the slide, no chains of reasoning, no double negatives, no tricks; one point per question. Difficulty at this exam\'s level (it replaces the Difficulty line above): easy = the slide\'s statement asked directly; medium = the same asked through its sibling list or a one-line example; hard = a short case whose one key detail must be recognised - never multi-step, never two close answers. Never name the lecture, the slides or the source in the stem («in the lecture», «does the lecture support», «matches the lecture»): ask it as a real exam does. Vary how stems open, as the real exams do: a statement to complete that ends with a colon («The outermost layer of the kidney is:», about one stem in four), a short case first, What / Where / How / In which …; at most one stem in three opens with «Which» (in Arabic: «أيّ»).'
  + '\n9. Options only knowledge separates: the stem never states, paraphrases or rules out an option or any part of one (an ECG that «records electrical activity» leaves no «pressure» option standing; «during inspiration» already says «air flowing in»); the key is never the odd one out (the only «increased» among three «decreased», the only option shaped differently) nor the one that joins two «X only» / «Y only» options, nor one of the only pair of opposites; no absolute words («always», «never», «only») that mark the distractors; every option fits the grammar of the stem; numeric ranges never overlap; no two options mean the same (a term and its synonym or other name - «primary (essential)» and «idiopathic» - or two wordings of one state); every distractor is of the kind the stem asks for (asked for an electrolyte: four electrolytes) and possible (no fraction above 100%); in options of several parts never make each distractor by changing ONE part of the key - the key then shares the most with the others and is picked without knowing: let every part value appear in exactly two options (a 2x2 grid) or change more than one part.';
// how many of the stems already written open with «Which» (the real exams: about a third; a real quiz of ours before this: 25 of 30)
const WHICH = /^(?:which\b|أيّ?\s)/i;      // («\b» does not see Arabic letters: «أيّ» / «أي» then a space; «أين» is not one)
// what slips through anyway: «in / according to the lecture» taken out of a stem (the sentence reads the same without it; «does the lecture …» is left to the rule above)
const SRC_PHRASE = /\s*,?\s*\b(?:according to|in)\s+(?:the|this)\s+(?:lecture|slides?|presentation)\b(?=\s*(?:[?.,:;]|$|(?:to|as|for|with|when|that|which|is|are|was|were|and|of|on|because|than|does|do|can|correct|true)\b))\s*,?/gi;
const SRC_PHRASE_AR = /\s*،?\s*(?:بحسب|حسب|وفقًا ل|وفق|كما ورد في|كما في|في)\s+(?:المحاضرة|الشريحة|الشرائح)(?=$|[\s،.؟?])/g;
const cleanStem = (s) => { const t = String(s || ''); const out = t.replace(SRC_PHRASE, ' ').replace(SRC_PHRASE_AR, ' ').replace(/\s+([?.,:;؟،])/g, '$1').replace(/\s{2,}/g, ' ').replace(/^[\s،,]+/, '').trim();
  return out.length >= 15 ? out.charAt(0).toUpperCase() + out.slice(1) : t; };
const stripDoc = (s) => s;
// how the blind solver judges the options (a reviewer's taste is a remark, see judge())
const AUDIT_TEXT = "\nweak_options: judge every option as a teacher would; most good questions have none. List an option only when it is clearly weak: about_question = it talks about the question or the statement itself (\"it negates the statement\", \"nothing is wrong\") instead of naming something from the subject - an option that states a fact, a term or a pairing is NOT this; off_topic = nothing to do with this lecture's subject at all (an option from another part of the lecture, which you are not shown, is NOT off_topic); absurd = no student who read the lecture at all would choose it, or a value that cannot exist (a fraction above 100%); not_parallel = clearly a different kind from the other options, or not of the kind the stem asks for (asked for an electrolyte, a hormone); also_correct = it is also defensible from the source; same_as_other = it means the same as another option (a synonym or other name of it - «primary (essential)» and «idiopathic» -, or the same state in other words): list BOTH options. [] when the options are fine.";
const CUE_TEXT = "\ncue_guess: BEFORE solving, read the question as a student who has never studied this lecture. If its wording alone points to one option - the stem states or implies it (\"during inspiration\" already says \"air flowing in\"), it is the odd one out (the only \"increased\" among three \"decreased\", the only one shaped differently), it sits in the only pair of opposites, it is the most complete or specific, only it fits the grammar, it shares the most with the other options, the others carry absolute words, or it joins two \"X only\" options - give its index and that cue; otherwise null. Most good questions: null.";
const P = {
  profile(pages, field) { return ['You profile lecture material for a quiz generator. For EACH quiz type decide how many DISTINCT, fully answerable questions of that type the pages can sustain. Be conservative and literal: count only what the text itself supports (never outside knowledge), and give 0 when the pages give no real basis. Pages are labelled by ref (e.g. d1p5). Never invent content.',
    `Quiz types:\n${ORDER.map((k) => `- "${k}": ${QT[k][1]}`).join('\n')}\nSubject guess: ${field || 'other'}.\nReturn JSON: {"types":{${ORDER.map((k) => `"${k}":{"capacity":<integer 0-40>,"pages":["d1p3"]}`).join(',')}}}\nPAGES:\n${JSON.stringify(pages)}`]; },
  analyze(pages, field, supplement, compact) { return [`You analyse lecture material to plan a quiz. Be conservative: only claim a task is supported if the pages contain the material. Pages are labelled by ref (e.g. d1p5). Never invent content.`,
    `Task: split the pages into learning OBJECTIVES (each a distinct teachable unit, 1-6 pages), and decide which quiz types the pages genuinely support.\nQuiz types:\n${ORDER.map((k) => `- "${k}": ${QT[k][1]}`).join('\n')}\nExternal knowledge allowed: ${supplement ? 'yes (flag it)' : 'NO'}.\nReturn JSON: {"lecture_character":"<2 sentences>","discipline_guess":"<one of ${Object.keys(FIELD_CUES).join('|')}|other>","objectives":[{"id":"o1","statement":"<in the source language>","pages":["d1p3"],"key_terms":["..."],"capacity":<int 1-4 distinct non-duplicative questions>,${compact ? '' : '"exam_odds":<1-5>,"exam_points":["<statement>"],'}"supports":{"basic_recall":{"pages":["d1p3"]},"mechanisms":{"pages":["d1p3"],"task":null}}}],"gaps":["<important topic mentioned but not explained enough>"]}\nUse the page refs EXACTLY as written in PAGES (e.g. d1p3), never "page 3" or "3". The keys under supports must be exactly: ${ORDER.join(', ')}.\nOnly list a type under supports if the cited pages contain what it needs (sequence only if an explicit order exists; scenarios only if a correct case can be written).${compact ? '' : '\nexam_odds = how likely the course coordinator, setting the real exam on these slides, asks about this objective: 5 = what coordinators nearly always ask - a definition the slide gives, the members of a list or classification, the function / purpose / role / feature of a named item, a stage or level and what marks it, a key number, a point the slides stress (a title, a bold or boxed line, a summary, a point the learning objectives name); 3 = a supporting explanation or an example; 1 = a side remark, an example\'s small detail, a picture\'s caption. exam_points = the one to three statements of the cited pages the coordinator would most likely turn into questions, most likely first, each close to the slide\'s own words (at most 25 words) - never the lecturer, the course, a date or the objectives slide itself.'}\nPAGES:\n${JSON.stringify(pages.map((p) => ({ ref: p.ref, text: p.text.slice(0, 6000) })))}`]; },
  generate(slots, pages, st, existing, fb, compact, alongside) { const O = ownerRules(); const guides = O ? `\n\nCATEGORY GUIDES (the owner's quiz_engine; vary the reasoning, not just the opening words):\n${JSON.stringify(Object.fromEntries([...new Set(slots.map((s) => O.TYPE_TO_STYLE[s.type || s.qtype]).filter(Boolean))].map((k) => [k, O.STYLES[k]])))}\nMETHOD:\n${O.METHOD}\n${O.ASSESSMENT_RULES}` : ''; const lang = { source: 'Write in the language of the source pages.', ar: 'Write the question text in Arabic (keep technical terms in English).', en: 'Write in English.' }[st.language || 'source'];
    return [`${compact ? RULES : RULES_EXAM + EXAM_RULE + (st.coordinator ? COORD_RULE : '')}\n\n${lang}\nScenario guidance: ${st.field === 'health' ? FIELD_GUIDE.health : FIELD_GUIDE.other}${guides}`,
      `Write one question per slot using ONLY the cited pages. External knowledge: ${st.external_mode === 'supplement' ? 'allowed but set uses_external=true' : 'NOT allowed'}.\nAlready accepted or being checked (do NOT repeat their purpose/fact/route; do not leak answers${existing.some((e) => e.key) ? ' - each shows its key: your stem and your TRUE options must not state the key of any of these, even in other words, and do not ask a fact that one of their stems or keys already states' : ''}):\n${JSON.stringify(existing.slice(-60))}\n${alongside && alongside.length ? `Written AT THE SAME TIME by other writers, one question each (you do not see them: do not ask the point of any of these - take another fact of your pages):\n${JSON.stringify(alongside.slice(0, 40))}\n` : ''}${slots.some((s) => s.extra) ? '\nSlots that carry "reinforcement" are EXTRA questions on material that may already have been asked. The topic may overlap with an accepted question, but ask a DIFFERENT specific fact or take the direction named by "angle" (reverse: start from the answer\'s side; other_fact: another fact stated on the pages; not_true: which statement is NOT true; apply: a short applied example of the same facts; compare: contrast two items from the pages; detail: a specific term, number or step) - never a reworded copy of an accepted question. Every other rule still holds: verbatim evidence from the cited pages, one correct option, source only. Do not return such a slot as unwritable just because the topic was covered: vary the angle.' : ''}${slots.some((s) => s.shape) ? '\nA slot\'s "shape" is the SUGGESTED question form, chosen so that the quiz does not repeat one form: use it when the cited pages support it; otherwise use another form of the same type from FORMS that they do support. Name the form you used in "form" (' + (compact ? 'its text, as given' : 'its code from FORMS, e.g. "basic_recall.4"') + '). Slots with the same "section" are about one part of the lecture: give each of them a different form AND a different opening (never two stems of one section that start with the same words or differ only in wording), and make each ask about a different point of that section. ' + (compact ? '"material" lists what on those pages supports deep reasoning (states and their findings, phases / groups and their features, statements that can be checked as claims): build scenario and critical-thinking questions on it, so the student has to reason (infer, predict, evaluate a claim), not recall a sentence.' : '"material" lists what on those pages can carry a short case (states and their findings, phases / groups and their features): use it for the short cases - one key detail each -, never to make a question longer or less direct.') : ''}${!compact && existing.length >= 3 ? (() => { const w = existing.filter((e) => WHICH.test(String(e.stem || '').trim())).length; return `\nOPENINGS: ${w} of the ${existing.length} stems above open with «Which»${w * 3 > existing.length ? ' - more than one in three: open yours another way (a statement ending with a colon, a short case, What / Where / How / In which), unless a form truly needs «Which»' : ''}.`; })() : ''}${!compact && slots.some((s) => s.step) ? '\nLEVEL: a slot without "step" is written at the level of a real university exam - direct and clear. A slot with "step" is ONE STEP DEEPER than that exam: it adds exactly the one thing its step names, and stays answerable from the cited pages in one line of reasoning (never a trick, never two hidden demands):\n' + [...new Set(slots.flatMap((s) => (s.step === 'reverse' || s.step === 'indirect_cue' ? [s.step, 'reword'] : [s.step])).filter(Boolean))].map((k) => `- ${k}: ${STEP_TEXT[k]}`).join('\n') : ''}${slots.some((s) => s.form_tip) ? '\nA slot\'s "form_tip" is a reminder for its form, drawn from what failed before with that form in lectures like this one: follow it.' : ''}${slots.some((s) => s.shape) && !compact ? `\nFORMS (by type, code: form):\n${JSON.stringify(Object.fromEntries([...new Set(slots.map((s) => s.qtype))].filter((t) => AI_FORMS[t]).map((t) => [t, Object.fromEntries(examIdx(t).map((i) => [formCode(t, AI_FORMS[t][i]), AI_FORMS[t][i]]))])))}` : ''}${compact ? '\nIf a slot\'s form or type does not fit its pages, adapt it (another form, or another type named in "type"); unwritable only when nothing is assessable.' : '\nNever return a slot as unwritable only because its suggested form, its type or its difficulty does not fit the pages: take another form of the same type; if no form of that type fits, write the best question of ANOTHER type those pages support and name it in "type". The facts of a slot are on its "pages"; PAGES may also hold the other pages of its section, which you may use too. Quote a slot\'s evidence from those pages only: a page of another slot belongs to that slot (each slot asks about its own part of the lecture). Return unwritable only when there is nothing assessable at all.\nBefore you return a question, solve it yourself from the cited pages only, as a careful student who has not seen your key: if a second option is also defensible, or the key needs a fact that is not on the pages, fix the question first - an independent reviewer will do exactly this. Fix it too when the key gives itself away: when it is clearly longer or more detailed than the other options, or when it is the only option that repeats a word of the stem.'}${Object.values(pages).some((t) => String(t).includes('\u27e6context\u27e7')) ? '\nA line of PAGES that begins with \u27e6context\u27e7 is a heading or a label, not a taught statement: read it to know what the slide is about, but never quote it as evidence (quote a taught sentence of the page instead), and never copy the mark.' : ''}\nSLOTS:\n${JSON.stringify(slots.map((s) => ({ slot: s.slot, type: s.qtype, format: (!compact && QT_EXAM[s.qtype]) || QT[s.qtype][1], difficulty: s.difficulty, objective: s.objective, pages: s.pages, reinforcement: s.extra ? { variant: s.variant, angle: s.angle } : undefined, shape: s.shape ? (compact ? s.shape : formCode(s.qtype, s.shape)) : undefined, step: (!compact && s.step) || undefined, form_tip: s.form_tip || undefined, section: s.section || undefined, material: s.material || undefined, retry_feedback: fb[s.slot] || null })))}\nPAGES:\n${JSON.stringify(pages)}\nReturn JSON (these fields only): {"questions":[{"slot":<int>,"stem":"...","options":["...","...","...","..."],"correct_index":<0-3>,"explanation":"...","key_point":"<one clean sentence, <=22 words: the lecture fact making the key right (vs a close option if any); no list numbers>","purpose":"...","type":"<the type you wrote>","form":"${compact ? '<the form used>' : '<its code>'}","evidence":[{"page":"d1p3","quote":"<verbatim>"}]${st.external_mode === 'supplement' ? ',"uses_external":<bool>' : ''}}]}\nIf a slot cannot be written correctly: {"slot":n,"unwritable_reason":"<why>"}.`]; },
  verify(q, pages) { return ['You are a strict, independent exam reviewer and test-taker. You see only the source pages and one question WITHOUT its key. Solve it using only the source, then audit it. Be skeptical.',
    `SOURCE PAGES:\n${JSON.stringify(pages)}\nQUESTION type=${q.qtype}:\n${q.stem}\n${JSON.stringify(q.options)}\nReturn JSON: {"chosen_index":<0-3 or null if undecidable from the source>,"answerable_from_source":<bool>,"single_best_answer":<bool: exactly one defensible option>,"sufficient_data":<bool>,"needs_outside_knowledge":<bool>,"flaws":["<concrete defects>"],"severity":"none"|"minor"|"decisive"}`]; },
  explain(q, pages) { return ['You check whether an explanation is correct and supported by the source pages only.', `SOURCE PAGES:\n${JSON.stringify(pages)}\nQUESTION: ${q.stem}\nKEY: ${q.options[q.correct_index]}\nEXPLANATION: ${q.explanation}\nReturn JSON: {"explanation_supported":<bool>,"contradicts_source":<bool>,"notes":"<short>"}`]; },
  verifyBatch(items, pages, compact) { return ['You are a strict, independent exam reviewer and test-taker. You see only the source pages and several questions WITHOUT their keys. For EACH question: solve it using only the source, then audit it. Be skeptical; judge each question independently.' + (ownerRules() ? '\n' + ownerRules().REVIEW_CRITERIA : ''),
    `SOURCE PAGES:\n${JSON.stringify(pages)}\nQUESTIONS:\n${JSON.stringify(items.map((x) => ({ id: x.id, type: x.c.qtype, stem: x.c.stem, options: x.c.options })))}\nReturn JSON: {"results":[{"id":<same id>,"chosen_index":<0-3 or null if undecidable from the source>,"answerable_from_source":<bool>,"single_best_answer":<bool>,"sufficient_data":<bool>,"needs_outside_knowledge":<bool>,"flaws":["<concrete defects>"],"severity":"none"|"minor"|"decisive","weak_options":[{"index":<0-3>,"why":"about_question"|"off_topic"|"absurd"|"not_parallel"|"also_correct"|"same_as_other"}]${compact ? '' : ',"cue_support":<short verbatim revealing phrase or null>,"cue_guess":<0-3 or null>,"cue":"stem_implies"|"odd_one_out"|"opposite_pair"|"most_complete"|"grammar"|"shares_most"|"absolute_terms"|"joins_others"|null'}}]}${compact ? '\nweak_options: only clearly weak options ([] when fine).' : AUDIT_TEXT + CUE_TEXT}`]; },
  explainBatch(items, pages, accepted = []) { return ['You check whether each explanation is correct and supported by the source pages only. An explanation naming an option by its place («the first option», «option C») is NOT supported (options are shuffled per student): correct it with the option\'s words.' + (accepted.length || items.length > 1 ? ' Also find REPETITION: an item that asks the same fact as an ALREADY ACCEPTED question, or as an earlier item, only in other words (a trivial rewording, the same fact from the other side) - name it in duplicate_of. A different fact about the same topic is NOT a duplicate.'
      + ' Also find GIVEAWAYS between questions (they are solved in one sitting): an item whose answer a student can read off another question - an accepted one or an earlier item - because that question\'s stem, its key, or (in a NOT/EXCEPT question) one of its TRUE options states it, even in other words; or an item whose own stem, key or true option states another question\'s answer. This includes: a true statement that shows which option of a NOT/EXCEPT question is the false one (one question says «trans-placental transfer is direct transmission» while another asks which statement is NOT true and its key is «trans-placental is indirect»); a stem, key or true option that holds the missing word of another question\'s blank («… an adaptor between information and protein» beside «… messenger molecules transfer information from DNA to ___» = protein); and a stem that describes, in passing, what another question asks for («… the alveoli lack the secreted substance that reduces surface tension …» beside «Why does the fluid lining the alveolus contain surfactant?» = it reduces surface tension). Name that other question in reveals. Merely naming the same terms, or a false distractor, is NOT a giveaway.' : ''),
    `SOURCE PAGES:\n${JSON.stringify(pages)}${accepted.length ? `\nALREADY ACCEPTED:\n${JSON.stringify(accepted)}` : ''}\nITEMS:\n${JSON.stringify(items.map((x) => ({ id: x.id, question: x.c.stem, options: x.c.options, key: x.c.options[x.c.correct_index], explanation: x.c.explanation, ...(x.c.key_point ? { key_point: x.c.key_point } : {}), ...(placeRef(x.c.explanation) ? { note: 'names an option by its place' } : {}) })))}\nReturn JSON: {"results":[{"id":<same id>,"explanation_supported":<bool>,"contradicts_source":<bool>,"key_point_supported":<bool: its key_point, if it has one, says only what the source pages say>,"corrected_explanation":<null, or - when the explanation is unsupported but the key itself is right by the source - a corrected explanation of two or three sentences from the source only>,"duplicate_of":<null, or the accepted number / earlier item id it repeats>,"reveals":<null, or the accepted number / earlier item id whose answer this item gives away or that gives this item's answer away>,"notes":"<short, ONLY when something above is wrong - otherwise leave notes out>"}]}`]; },
  correction(c, fb) { return [`You are a warm, sharp Arabic-speaking tutor. A student got a multiple-choice question from THEIR OWN lecture wrong (or left it blank). Write the correction so that it sticks: clear, vivid, friendly Modern Standard Arabic.
Rules
1. Faithful: use ONLY what the lecture sentence and the lecture's explanation below say. Add no fact, number, example, cause or definition that is not in them. Creativity lives in the phrasing and in at most ONE short memory hook (a vivid image, a contrast or a tiny mnemonic) built only from the words and ideas of that sentence.
2. Keep the ORIGINAL: the correct answer and every technical term stay in their original language and spelling, exactly as in the lecture, each next to its Arabic meaning, for example: الكهربائية (electrical).
3. Name the correction first: begin with «الصواب: » followed by the correct answer exactly as given.
4. Diagnose the slip: say in one clause what the student's choice really is in the lecture (where the pages name it) and why it does not answer THIS question - the confusion behind it, not a vague "it is wrong". Only if the pages show it; otherwise skip it.
5. 2-4 short sentences. Plain text only: no markdown, no lists, no emojis, no greeting, no phrases like "according to the text". Encouraging, never mocking.`,
    `QUESTION: ${c.stem}\nOPTIONS: ${JSON.stringify(c.options)}\nTHE STUDENT ${c.chosen ? 'CHOSE (wrong): ' + c.chosen : 'LEFT IT BLANK'}\nCORRECT ANSWER: ${c.correct}\nTHE LECTURE'S EXPLANATION: ${c.explanation}\nLECTURE SENTENCE (verbatim): ${c.quote || '-'}\n${c.pages && Object.keys(c.pages).length ? 'LECTURE PAGES (the only other source you may use):\n' + JSON.stringify(c.pages) + '\n' : ''}${fb && fb.length ? 'YOUR PREVIOUS ATTEMPT WAS REJECTED: ' + fb.join(' ') + '\n' : ''}Return JSON: {"ar":"<the correction in Arabic>"}`]; },
  // THE TUTOR AFTER A QUESTION: the student asks about ONE question of their own lecture (why their choice is wrong, a simpler explanation, anything about it) and is
  // answered from that lecture's pages only - an answer the pages do not hold is said to be absent, never supplied from elsewhere
  tutor(c, ask, history, fb) { return [`You are a warm, sharp Arabic-speaking tutor. A student is reviewing ONE multiple-choice question from THEIR OWN lecture and asks you about it.
Rules
1. Use ONLY the lecture pages, the question and its explanation below. Add no fact, number, example, cause or definition that is not in them. If the pages do not answer what the student asks, say so plainly in one sentence and point to what the pages do say on it.
2. Keep every technical term in its original language and spelling, next to its Arabic meaning where useful, for example: الكهربائية (electrical).
3. Answer exactly what was asked, like a good teacher: concrete, step by step when it helps, at most ONE short memory hook built from the lecture's own words.
4. 2-5 short sentences of clear Modern Standard Arabic. Plain text only: no markdown, no lists, no emojis, no greeting. Encouraging, never mocking.`,
    `QUESTION: ${c.stem}\nOPTIONS: ${JSON.stringify(c.options)}\nCORRECT ANSWER: ${c.correct}\nTHE STUDENT ${c.chosen ? (c.chosen === c.correct ? 'CHOSE (correct): ' : 'CHOSE (wrong): ') + c.chosen : 'LEFT IT BLANK'}\nTHE LECTURE'S EXPLANATION: ${c.explanation}\nLECTURE SENTENCE (verbatim): ${c.quote || '-'}\nLECTURE PAGES:\n${JSON.stringify(c.pages || {})}\n${(history || []).length ? 'THE CONVERSATION SO FAR:\n' + history.map((t) => `STUDENT: ${t.q}\nTUTOR: ${t.a}`).join('\n') + '\n' : ''}STUDENT ASKS: ${ask}\n${fb && fb.length ? 'YOUR PREVIOUS ANSWER WAS REJECTED: ' + fb.join(' ') + '\n' : ''}Return JSON: {"ar":"<your answer in Arabic>"}`]; },
  // A SIMILAR QUESTION TO CHECK ONESELF: the same idea from another angle, from the same pages, answered on the spot
  similar(c, fb) { return [`You write ONE new multiple-choice question for a student who has just studied a question from THEIR OWN lecture. It checks the SAME idea from a DIFFERENT angle (another direction, another related fact of the same point, a short case) - never a rewording of the original, never the same answer asked the same way.
Rules: ONLY from the lecture pages below; exactly 4 options, one clearly correct; the 3 wrong options are close, plausible terms or ideas from the same lecture (no "all/none of the above", no jokes); the question in the SAME language as the original question; "quote": copy, word for word, the line of the pages that proves the answer; "page": that page's key; "explanation": 1-2 sentences in Arabic, technical terms in their original language.`,
    `ORIGINAL QUESTION: ${c.stem}\nORIGINAL OPTIONS: ${JSON.stringify(c.options)}\nORIGINAL ANSWER: ${c.correct}\nLECTURE PAGES:\n${JSON.stringify(c.pages || {})}\n${fb && fb.length ? 'YOUR PREVIOUS QUESTION WAS REJECTED: ' + fb.join(' ') + '\n' : ''}Return JSON: {"stem":"...","options":["...","...","...","..."],"correct_index":0,"explanation":"...","quote":"...","page":"<page key>"}`]; },
  cards(pages, n, lang) { return [`You create spaced-repetition flashcards from lecture pages. Each card tests ONE atomic idea; front is a clear self-contained question/concept prompt (no yes/no, no "what does the slide say"); back is a short precise answer (1-3 lines). Only use the pages. No duplicates, no trivia.`,
    `Write up to ${n} cards (fewer if the pages don't support ${n} distinct good ones). Language: ${{ source: 'same as the source', ar: 'Arabic (technical terms in English)', en: 'English' }[lang || 'source']}.\nReturn JSON: {"cards":[{"front":"...","back":"...","page":"d1p3","quote":"<verbatim from that page>"}]}\nPAGES:\n${JSON.stringify(pages)}`]; },
};

// ---------- the ARABIC CORRECTION of a wrong answer: made on demand (never during generation, so a quiz costs nothing more), kept with the attempt.
// The model is free in its phrasing, never in its facts: what comes back is CHECKED - it must be Arabic, it must keep the ORIGINAL (the correct answer, verbatim, when it is short; otherwise one of its key terms),
// and it may not bring a number the lecture does not contain.
const asciiDigits = (s) => String(s || '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
const numbersIn = (s) => (asciiDigits(s).match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(',', '.'));
const spaced = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const cleanFix = (s) => String(s == null ? '' : s).replace(/\*\*|__|`+/g, '').replace(/^\s*[-*•]\s+/gm, '').replace(/\s*\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim();
const SHORT_ANSWER = 60;
/** is this explanation written in Arabic? What it QUOTES from the lecture does not count (the same rule as frontend/js/fix.js and services/correction.py) */
const isArabicText = (t) => { const raw = String(t == null ? '' : t), un = raw.replace(/«[^»]*»/g, ' ').replace(/"[^"]*"/g, ' ').replace(/“[^”]*”/g, ' '); return arRatio(/\p{L}/u.test(un) ? un : raw) > .5; };
const knownNumbers = (c) => new Set(numbersIn([c.stem, ...(c.options || []), c.explanation, c.quote, ...Object.values(c.pages || {})].join(' ')));      // what the lecture itself contains
function checkCorrection(ar, c) {
  const out = [], t = String(ar || '').trim(), low = spaced(t), correct = String(c.correct || '').trim();
  if (t.length < 30 || t.length > 900) out.push('length');
  if ([...t].filter((ch) => /[؀-ۿ]/.test(ch)).length < 15) out.push('not_arabic');
  if (/[A-Za-z]/.test(correct)) {
    if (correct.length <= SHORT_ANSWER) { if (!low.includes(spaced(correct))) out.push('original_missing'); }
    else { const keys = correct.match(/[A-Za-z][A-Za-z0-9'-]{3,}/g) || []; if (keys.length && !keys.some((k) => low.includes(k.toLowerCase()))) out.push('original_missing'); }
  }
  const known = knownNumbers(c); if (numbersIn(t).some((n) => !known.has(n))) out.push('invented_number');
  return out;
}
const CORRECTION_FEEDBACK = { length: 'Keep it between 30 and 900 characters.', not_arabic: 'Write it in Arabic.', original_missing: 'It must contain the correct answer EXACTLY as written in the lecture (original spelling), e.g. after «الصواب: ».', invented_number: 'It contains a number that the lecture sentence and explanation do not contain - remove it.' };
/** the correction in Arabic, or null when the model cannot give one that passes the checks (the page then keeps the plain slip). Errors of the provider are thrown to the caller. */
async function makeCorrection(llm, c) {
  let fb = null, last = null;
  for (let k = 0; k < 2; k++) {
    const [sys, pr] = P.correction(c, fb); let r; try { r = await llm.json('correction', sys, pr); } catch (e) { if (k === 0) throw e; break; }
    const ar = cleanFix(r && typeof r === 'object' ? (r.ar != null ? r.ar : (r.arabic != null ? r.arabic : r.correction)) : r); const bad = checkCorrection(ar, c);
    if (!bad.length) return ar; last = { ar, bad }; fb = bad.map((b) => CORRECTION_FEEDBACK[b]).filter(Boolean);
  }
  if (last && last.bad.length === 1 && last.bad[0] === 'original_missing' && String(c.correct || '').trim().length <= SHORT_ANSWER) { const right = String(c.correct).trim(), lead = /^الصواب\s*[:：]\s*/, fixed = lead.test(last.ar) ? `الصواب: «${right}» — ${last.ar.replace(lead, '')}` : `الصواب: «${right}». ${last.ar}`; if (!checkCorrection(fixed, c).length) return fixed; }      // only the original was forgotten: name it first
  return null;
}

// ---------- THE TUTOR and THE SIMILAR QUESTION after any question: asked on demand (never during generation), checked like the correction - Arabic, no number the
// lecture does not contain; the similar question must quote its pages word for word and be a new question, not the original reworded.
function checkTutor(ar, c) { const out = [], t = String(ar || '').trim(); if (t.length < 20 || t.length > 1200) out.push('length'); if ([...t].filter((ch) => /[؀-ۿ]/.test(ch)).length < 15) out.push('not_arabic');
  const known = knownNumbers(c); if (numbersIn(t).some((n) => !known.has(n))) out.push('invented_number'); return out; }
const TUTOR_FEEDBACK = { length: 'Keep it between 20 and 1200 characters.', not_arabic: 'Write it in Arabic.', invented_number: 'It contains a number that the lecture pages do not contain - remove it.' };
async function makeTutorReply(llm, c, ask, history) {
  let fb = null; const hist = (history || []).slice(-4).map((t) => ({ q: String(t.q || '').slice(0, 300), a: String(t.a || '').slice(0, 600) })); const q = String(ask || '').trim().slice(0, 300); if (!q) return null;
  for (let k = 0; k < 2; k++) { const [sys, pr] = P.tutor(c, q, hist, fb); let r; try { r = await llm.json('tutor', sys, pr); } catch (e) { if (k === 0) throw e; break; }
    const ar = cleanFix(r && typeof r === 'object' ? (r.ar != null ? r.ar : r.answer) : r); const bad = checkTutor(ar, c); if (!bad.length) return ar; fb = bad.map((b) => TUTOR_FEEDBACK[b]).filter(Boolean); }
  return null;
}
// ---------- THE FIGURE READER (reading a lecture): Claude SEES a slide that carries a large picture and judges, with great care, whether the picture holds lecture
// information the slide's text does not (a labelled diagram, a table, a chart, a flowchart, text set in an image) - and then copies ONLY what is written in it.
// Two independent looks: the reader, then a checker that confirms every line is really written in the image; the code then drops credits, links, logos and what
// the slide's text already says. Nothing from Claude's own knowledge: an unlabelled part stays unnamed. Precision before recall: in any doubt, nothing is added.
const FIG = { MIN_CONF: 0.75, MAX_LINES: 16, MAX_LEN: 160 };
const FIG_SKIP_KIND = new Set(['decorative', 'logo']);
const FIG_CREDIT = /©|\bcopyright\b|\ball rights reserved\b|\bsource\s*:|\badapted from\b|\bcourtesy of\b|\breprinted\b|https?:\/\/|www\.|\.(com|org|net|edu)\b|\bshutterstock\b|\bgetty images\b|\bwikimedia\b|\bpearson\b|\bmcgraw|\belsevier\b|\bwiley\b/i;
const FIG_SYS = `You are the figure reader of a quiz app for university lectures. You SEE one slide (page) of a lecture as an image, with the text already extracted from it.
Decide, with extreme care, whether a figure on this slide (a labelled diagram or drawing, a table, a chart, a flowchart, a photo with labels, text set inside a picture) carries lecture information that the extracted text does NOT already contain and that belongs to this lecture's subject - and transcribe exactly that information.
Rules:
- Transcribe ONLY words and numbers you can actually read in the image: labels, callouts, table cells, axis titles, legends, steps of a flowchart. Copy them exactly as written, in the image's language and spelling.
- NEVER name or describe anything from your own knowledge: a part with no label stays unnamed; do not explain the figure; add no fact; do not guess a label that is blurred, cut off or hidden - leave it out.
- Leave out: what the extracted text already says, logos, institution or lecturer names, slide numbers, watermarks, copyright lines, source credits, decorative pictures, and anything unrelated to this lecture's subject.
- Keep the figure's own structure: one line per label; a table row by row, its cells joined with " — "; a flowchart step by step in its order, joined with " → "; a chart as its written title and its categories with their written values.
- "important" is true only when the written content of the figure teaches something of this slide's topic (parts, names, steps, values, comparisons) that the text lacks. A picture with no readable lecture text, a decoration, or one that only repeats the slide's text is NOT important.
Return JSON: {"important": true|false, "kind": "labelled_diagram|table|chart|flowchart|text_image|photo|decorative|logo|other", "title": "the figure's own title only if it is written in the figure, else null", "lines": ["..."], "confidence": 0.0-1.0, "reason": "one short sentence"}`;
const FIG_CHECK_SYS = `You check, strictly, another reader's transcription of a figure in a lecture slide (the slide is attached as an image).
For each numbered candidate line answer: "written" - is this text (the same words; small differences of spacing, case or punctuation allowed) actually written in the image and clearly legible? and "lecture" - is it lecture content (not a logo, credit, watermark, slide number or decoration)?
If you cannot clearly read it in the image, "written" is false. Do not judge whether it is true - only whether it is written there.
Return JSON: {"checks": [{"i": 0, "written": true|false, "lecture": true|false}]}`;
// THE LAYOUT READING (same reader, another task): a slide whose text the PDF gave back in scattered pieces - a diagram of text boxes, a table, two columns - says
// what it says by its ARRANGEMENT (which cause goes with which disorder, the order of a flow). Claude, seeing the slide, writes that arrangement back in lines made
// ONLY of the slide's own words; the code refuses any line with a word the slide does not carry, and the second look confirms each pairing / order on the image.
const LAYOUT_SYS = `You are the layout reader of a quiz app for university lectures. You SEE one slide of a lecture as an image. Its text was extracted from the file in scattered pieces (given below), because the slide is a diagram of text boxes, a table, or text in columns - so the pieces lose what the arrangement says.
Write the slide's content back as the arrangement shows it, with extreme care:
- Use ONLY words written on the slide (the extracted pieces are those words). Add no word of your own, no explanation, no fact from your own knowledge.
- A table: one line per row, its cells joined with " — " (e.g. "Respiratory Acidosis — inadequate ventilation"), the header row first if there is one.
- A diagram or flowchart: one line per relation it draws, parts joined with " → " in the order of the arrows, or "A: B, C" for a box and what it contains.
- Text in columns or beside a figure: each column's sentence or point whole, as one line.
- Leave out logos, slide numbers, credits, and any piece you cannot place with certainty.
"important" is true only when the arrangement says something the scattered pieces alone do not (pairings, order, grouping). If the slide is a plain list or plain sentences, it is false.
Return JSON: {"important": true|false, "kind": "table|diagram|flowchart|columns|other", "title": null, "lines": ["..."], "confidence": 0.0-1.0, "reason": "one short sentence"}`;
const FIG_CHECK_LAYOUT = `\nThese lines RESTATE the slide's own words in its arrangement: "written" is true only when every word of the line is on the slide AND the pairing, grouping or order the line states is exactly what the slide shows (the same row, the same box, the same arrow).`;
const figPrompt = (c) => [`LECTURE: ${String(c.title || '').slice(0, 160)}`, `SLIDE ${c.page_no} - ITS EXTRACTED TEXT:\n${String(c.text || '(none)').slice(0, 2500)}`,
  c.before ? `PREVIOUS SLIDE TEXT:\n${String(c.before).slice(0, 1200)}` : '', c.after ? `NEXT SLIDE TEXT:\n${String(c.after).slice(0, 1200)}` : '', `The image of slide ${c.page_no} is attached.`].filter(Boolean).join('\n\n');
/** what of a figure reading may be added to its slide: the lines that pass the code's own checks (never what the slide says already, never a credit) - [] when nothing.
 *  layout: the slide's own words re-arranged - every word of a line must be on the slide, and a line that is just one of its extracted lines adds nothing */
function checkFigure(r, c, layout) {
  if (!r || typeof r !== 'object' || r.important !== true || FIG_SKIP_KIND.has(String(r.kind || '').toLowerCase())) return [];
  const conf = Number(r.confidence); if (!(conf >= FIG.MIN_CONF)) return [];
  const have = norm(c.text || ''), haveT = new Set(toks(c.text || '')); const seen = new Set(), out = [];
  for (const raw of [r.title, ...(Array.isArray(r.lines) ? r.lines : [])]) {
    const t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim(); if (!t || t.length > (layout ? 2 * FIG.MAX_LEN : FIG.MAX_LEN) || !/\p{L}{2}/u.test(t) || FIG_CREDIT.test(t)) continue;
    const n = norm(t); if (!n || seen.has(n)) continue; const tt = toks(t);
    if (layout) { const own = new Set((String(c.text || '').split('\n')).map(norm)); if (own.has(n) || !tt.length || tt.some((w) => !haveT.has(w)) || tt.length < 2) continue; }      // only the slide's words, and more than one of its pieces
    else { if (have.includes(n)) continue; if (tt.length && tt.every((w) => haveT.has(w))) continue; }      // every word of it is on the slide already: nothing new
    seen.add(n); out.push(t); if (out.length >= FIG.MAX_LINES) break; }
  return out;
}
/** read the figure of one slide (images: the slide's picture), then have every line confirmed by a second look; resolves the lines to add ([] when nothing) */
async function readFigure(llm, c, images, mode) { const layout = mode === 'layout';
  const r = await llm.json('figure', layout ? LAYOUT_SYS : FIG_SYS, figPrompt(c), { images }); const lines = checkFigure(r, c, layout); if (!lines.length) return { lines: [], kind: r && r.kind, reason: (r && r.reason) || '' };
  let v; try { v = await llm.json('figure_check', FIG_CHECK_SYS + (layout ? FIG_CHECK_LAYOUT : ''), `SLIDE ${c.page_no} TEXT:\n${String(c.text || '(none)').slice(0, 1500)}\n\nCANDIDATE LINES:\n${lines.map((l, i) => `${i}. ${l}`).join('\n')}`, { images }); }
  catch (e) { return { lines: [], kind: r.kind, reason: 'not confirmed' }; }      // no second look: nothing is added (precision before recall)
  const ok = new Set(((v && v.checks) || []).filter((x) => x && x.written === true && x.lecture !== false).map((x) => Number(x.i)));
  return { lines: lines.filter((_, i) => ok.has(i)), kind: r.kind, reason: r.reason || '' };
}
// ---------- THE LECTURE EXPLAINED, SLIDE BY SLIDE (on demand): a good teacher's explanation of ONE slide, in Arabic with every technical term kept in English -
// its big idea, its points each tied to the slide line it explains, the terms, what to remember for the exam, and one quick question to check oneself (retrieval
// is what fixes understanding). Free in its words, never in its facts: every point quotes its slide, no number the slides do not hold, nothing from outside.
// THE SMART EXPLANATION: a point gives its line's meaning in Arabic (translating it is fine, as the start) and then gets it ACROSS the way the best teacher
// would - what needs clarifying (an unclear term or abbreviation, a compressed phrase), why it is so or how it works, what it leads to, how it ties to the other
// lines, how not to confuse it - only where it truly helps. Clarifying is not adding: no number, list item or claim beyond the slides (the slide wins where they
// differ). A slide whose points only translate its lines is asked again once (shallow).
const EXPLAIN_LEVEL = {
  simple: 'LEVEL: SIMPLE - for a student meeting this for the first time: plain words, short sentences, one idea at a time; the clarification in the simplest words, with an everyday comparison inside a point only when it truly helps (marked as a comparison, and never adding a fact).',
  deep: 'LEVEL: DEEP - for a student who wants to understand WHY: the clarification goes into the mechanism and the relations between the points (cause -> effect, structure -> function, step -> next step).',
  exam: 'LEVEL: EXAM - for a student revising before an exam: crisp, high-yield; the clarification aims at what is examined - the distinctions, numbers and lists that are typically asked, how not to confuse look-alike terms.' };
const EXPLAIN_SHAPE = `{"idea": "the slide's big idea in one Arabic sentence", "points": [{"ar": "...", "quote": "...", "from_picture": false}], "terms": [{"en": "...", "ar": "..."}], "remember": ["..."], "questions": [{"stem": "...", "options": ["...", "...", "...", "..."], "correct_index": 0, "quote": "...", "why": "..."}]}`;
P.explain = (c, level, fb) => [`You are an outstanding university teacher who explains a lecture SLIDE BY SLIDE to an Arabic-speaking student, the way the best tutors do: clear, warm, precise, engaging.
You explain ONE slide (its text below; the slides before and after are given only so the explanation connects).
Rules
1. The slide is the authority: explain what IT says (its neighbouring slides only for connection). Never add a new fact: no number, no extra item to a list, no new claim, example or clinical detail beyond the slides. Clarifying is not adding - what a good teacher says so a line is UNDERSTOOD is wanted: the meaning of a term or an abbreviation as the field uses it, why the slide's statement is so or how it works, what it implies, how it ties to the other lines - only when it is standard, certain textbook knowledge, said briefly, never contradicting the slide (where they differ, the slide wins). If the slide is only a title, say what part of the lecture it opens.
2. Write the explanation in clear Modern Standard Arabic, keeping EVERY technical term in its original English spelling, with its Arabic meaning next to it where helpful, e.g. الترشيح (filtration).
3. "points": THE SMART EXPLANATION - in teaching order, covering EVERY line of the slide below its title (a title in capitals may run over two lines - «WHAT TO AVOID DURING ADMISSION» / «PROCESS»: its second line is the title, not a line to explain) - no line left unexplained, a one-word line («Confusion») included. Each point takes one line (or a few lines that say one thing together): its meaning in Arabic first (translating it is fine, as the start), then the explanation that gets it ACROSS the way the best teacher would - what needs clarifying in it (an unclear term or abbreviation, a compressed phrase), why it is so or how it works, what it implies or leads to, how it ties to the other lines, how not to confuse it - choosing for each line what truly helps it be understood and remembered. Clarify only where there is something to clarify: a line that is already plain gets its meaning in one clear sentence, without filler; but a point that only translates a line that needs explaining is not enough. Each point gives "quote": that line copied EXACTLY from the slide text (a whole line or an exact part of it); for a point on several lines, put each line in "quote" joined with " | ". At most 12 points.
   For example, the line «GFR is the volume of fluid filtered into Bowman's capsule per unit time» - a translation only (NOT enough): «معدل الترشيح الكبيبي هو حجم السائل المرشَّح إلى محفظة بومان في وحدة الزمن.» - the smart explanation (THIS): «GFR (معدل الترشيح الكبيبي) هو حجم السائل المرشَّح إلى Bowman's capsule في وحدة الزمن؛ أي كمية السائل التي تعبر من دم الكبيبة إلى بداية النفرون كل دقيقة، فهو مقياس لمقدار ما تصفّيه الكلى من الدم: كلما ارتفع صفّت أكثر، ولهذا يُستعمل لتقييم عمل الكلى.»
4. "terms": the slide's key English terms (copied exactly as on the slide) with a short Arabic meaning.
5. "remember": 1-2 short Arabic sentences - what a student must remember from this slide for the exam.
6. "questions": THE SLIDE'S QUESTIONS - as many multiple-choice questions as the slide has distinct facts worth asking (1 for a short slide, up to 4 for a rich one; [] for a title slide), each on a DIFFERENT fact, WRITTEN IN THE SLIDE'S LANGUAGE - an English slide gets English questions and English options (the student is examined in English), never Arabic ones; only "why" is Arabic - 4 options, one clearly correct from the slide, the other three plausible; "quote" = the exact slide line that answers it; "why" = one Arabic sentence.
7. Plain text inside the fields: no markdown, no emojis.
8. PICTURES. ${c.images && c.images.length ? `The slide itself is attached as an image. Judge its pictures: where a picture carries WRITTEN lecture content (labels, a table, values, the steps of a diagram), explain that content as part of the slide - such a point has "from_picture": true and "quote": the words as written in the picture. Ignore decorative pictures, photos without labels, logos and credits. Never describe what a picture shows beyond what is written in it. When the slide is a TABLE or a DIAGRAM of boxes and arrows, its text below may be out of order or broken into pieces: take the arrangement from the picture - which cell goes with which heading, the order the arrows give, what leads to what - and explain it in that order, as one whole idea, never piece by piece.` : `You do not see the slide's pictures: never describe, explain or refer to a picture, figure, diagram or image of the slide, even if its text mentions one.`}
9. Every question must be answerable from the slide's TEXT${c.images && c.images.length ? ' and the words written in its pictures' : ''} - never a question that needs looking at a picture (no "in the figure", "the image shows", "which structure is labelled", "what does the arrow point to").
${EXPLAIN_LEVEL[level] || EXPLAIN_LEVEL.simple}`,
  `LECTURE: ${String(c.title || '').slice(0, 160)}\nSLIDE ${c.page_no}${c.total ? ' OF ' + c.total : ''}:\n${String(c.text || '').slice(0, 3500)}${c.before ? `\n\nPREVIOUS SLIDE (for connection only):\n${String(c.before).slice(0, 900)}` : ''}${c.after ? `\n\nNEXT SLIDE (for connection only):\n${String(c.after).slice(0, 900)}` : ''}${fb ? `\n\nYOUR PREVIOUS ANSWER WAS REFUSED: ${fb}` : ''}
Return JSON: ${EXPLAIN_SHAPE}`];
const inSlide = (q, text) => { const parts = String(q || '').split(' | ').map(plainWords).filter(Boolean); if (!parts.length) return false; const all = plainWords(text), lines = String(text || '').split('\n').map(plainWords);
  return parts.every((a) => (a.split(' ').filter(Boolean).length >= 2 || lines.includes(a)) && all.includes(a)); };      // (several lines joined with « | »; a one-word line counts when it is a whole line: «Confusion»)
/* THE SLIDE'S CONTENT LINES (its title, page numbers and copyright lines left out) not explained by any point: a real slide of six lines came back with four
   points and «Psychological and emotional changes» and «Confusion» left out - the student lost them */
/* A TITLE ON TWO LINES («WHAT TO AVOID DURING ADMISSION» / «PROCESS», a real slide): its second line is the title too, not a line to explain - Claude was made to
   write a point on «PROCESS» alone. The leading lines in capitals (no small letter, at most eight words each, the first two at most) are the title. */
const titleLines = (ls) => { let n = 1; const caps = (l) => /\p{Lu}/u.test(l) && !/\p{Ll}/u.test(l) && (l.match(/\p{L}+/gu) || []).length <= 8; if (ls.length > 1 && caps(ls[0]) && caps(ls[1]) && !/^[•▪◦●‣\-–*]/.test(ls[1])) n = 2; return n; };
function unexplained(points, text) { const ls = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean); const body = ls.slice(titleLines(ls)).filter((l) => /\p{L}/u.test(l) && !/copyright|©|all rights reserved/i.test(l) && plainWords(l).length >= 3);
  const qs = points.flatMap((p) => String(p.quote || '').split(' | ').map(plainWords)).filter(Boolean);
  return body.filter((l) => { const w = plainWords(l); return !qs.some((q) => q.includes(w) || (w.includes(q) && q.length >= 0.5 * w.length)); }); }
// a check question the student could answer only by looking at a picture (the explanation page shows the slide's text; a picture may be missing on their device)
const PICTURE_Q = /\b(figure|fig\.|image|picture|photo|diagram|illustration|shown|labell?ed|label|arrow|the drawing|micrograph|this graph)\b|الصورة|الشكل|الرسم|المخطط|السهم|الموضح|المبين/i;
/** a slide's explanation, checked: what is wrong is listed (sent back once), what is merely unusable (a term not on the slide) is dropped. Returns {x, bad} */
function checkExplain(r, c) {
  const bad = []; const known = knownNumbers({ pages: { a: c.text, b: c.before || '', d: c.after || '' } }); const invented = (t) => numbersIn(t).some((n) => !known.has(n));
  const clean = (t) => String(t == null ? '' : t).replace(/[*#`_]{1,3}/g, '').replace(/\s+/g, ' ').trim();
  if (!r || typeof r !== 'object') return { x: null, bad: ['shape'] };
  const idea = clean(r.idea); if (idea.length < 8 || !isArabicText(idea) || invented(idea)) bad.push('idea');
  const thin = (String(c.text || '').match(/\p{L}+/gu) || []).length < 8;
  const pic = !!(c.images && c.images.length);      // the slide was seen as an image: a point may explain what is WRITTEN in its picture (no number the slides' text does not hold)
  const points = (Array.isArray(r.points) ? r.points : []).map((p) => ({ ar: clean(p && p.ar), quote: clean(p && p.quote), ...(pic && p && p.from_picture === true ? { pic: true } : {}) })).filter((p) => p.ar);
  const okPoints = points.filter((p) => pointOk(p, c, invented));
  if (!thin && okPoints.length < Math.min(2, points.length || 2)) bad.push(points.some((p) => !inSlide(p.quote, c.text)) ? 'quote' : points.some((p) => invented(p.ar)) ? 'number' : 'points');
  const terms = (Array.isArray(r.terms) ? r.terms : []).map((t) => ({ en: clean(t && t.en), ar: clean(t && t.ar) })).filter((t) => t.en && t.ar && t.en.length <= 80 && plainWords(c.text).includes(plainWords(t.en)) && !invented(t.ar)).slice(0, 10);
  const remember = (Array.isArray(r.remember) ? r.remember : [r.remember]).map(clean).filter((t) => t && isArabicText(t) && !invented(t)).slice(0, 2);
  // THE SLIDE'S QUESTIONS: each answerable from the slide's own text (its quote on the slide), never about a picture, four different options, a valid key, no two alike
  const questions = []; const stems = new Set(); const slideAr = arRatio(String(c.text || '')) > .3; let wrongLang = false;
  for (const k of [...(Array.isArray(r.questions) ? r.questions : []), ...(r.check ? [r.check] : [])]) { if (!k || typeof k !== 'object' || questions.length >= 4) continue;
    const o = (Array.isArray(k.options) ? k.options : []).map(clean); const ci = Number(k.correct_index); const stem = clean(k.stem);
    if ((arRatio([stem, ...o].join(' ')) > .3) !== slideAr) { wrongLang = true; continue; }      // a question in another language than the slide's (Arabic questions on an English slide): asked again in the slide's
    if (stem.length >= 8 && !PICTURE_Q.test(stem) && !stems.has(plainWords(stem)) && o.length === 4 && o.every(Boolean) && new Set(o.map(plainWords)).size === 4 && Number.isInteger(ci) && ci >= 0 && ci <= 3 && inSlide(k.quote, c.text) && !invented([stem, o[ci]].join(' '))) {      /* (a wrong option may carry a wrong number: that is what makes it wrong) */
      stems.add(plainWords(stem)); questions.push({ stem, options: o, correct_index: ci, quote: clean(k.quote), why: isArabicText(clean(k.why)) && !invented(clean(k.why)) ? clean(k.why) : '' }); } }
  if (wrongLang) bad.push('qlang');
  // SHALLOW: the points only translate their lines (each about as long as the line it quotes) - asked again once to explain them
  const sized = okPoints.filter((p) => !p.pic && p.quote.length >= 25); if (!thin && sized.length >= 3 && sized.filter((p) => p.ar.length <= 1.1 * p.quote.length).length >= 0.75 * sized.length) bad.push('shallow');
  const missing = thin ? [] : unexplained(okPoints, c.text); if (missing.length) bad.push('cover');
  return { x: { idea, points: okPoints.slice(0, 12), terms, remember, questions, smart: 2 }, bad, missing };      // (smart: written by the smart explanation's rules - one kept before is written again)
}
// one point of an explanation, checked on its own (the same rule whole or while it is being written): Arabic, no number the slides do not hold, its quote on the slide
// (or, the slide seen as an image, the words written in its picture)
const explainNums = (c) => { const known = knownNumbers({ pages: { a: c.text, b: c.before || '', d: c.after || '' } }); return (t) => numbersIn(t).some((n) => !known.has(n)); };
function pointOk(p, c, invented = explainNums(c)) { return !!p && p.ar.length >= 12 && p.ar.length <= 600 && isArabicText(p.ar) && !invented(p.ar) && (p.pic ? p.quote.length >= 2 && !invented(p.quote) : inSlide(p.quote, c.text)); }
/** what an explanation being written already holds, sound: its idea once its string is closed, and each point once its object is closed and passes its check -
 *  shown to the student while the rest is still being written (nothing unchecked is ever shown) */
function partialExplain(text, c) { const t = String(text || ''); const out = { idea: '', points: [] }; const pic = !!(c.images && c.images.length);
  const m = t.match(/"idea"\s*:\s*"((?:[^"\\]|\\.)*)"/); if (m) { try { const idea = JSON.parse('"' + m[1] + '"').replace(/\s+/g, ' ').trim(); if (idea.length >= 8 && isArabicText(idea)) out.idea = idea; } catch (_) { /* not yet */ } }
  const at = t.search(/"points"\s*:\s*\[/); if (at < 0) return out; const inv = explainNums(c);
  let i = t.indexOf('[', at) + 1, depth = 0, start = -1, str = false;
  for (; i < t.length; i++) { const ch = t[i]; if (str) { if (ch === '\\') i++; else if (ch === '"') str = false; continue; } if (ch === '"') { str = true; continue; }
    if (ch === '{') { if (!depth) start = i; depth++; } else if (ch === '}') { depth--; if (!depth && start >= 0) { try { const o = JSON.parse(t.slice(start, i + 1)); const p = { ar: String(o.ar || '').replace(/\s+/g, ' ').trim(), quote: String(o.quote || '').replace(/\s+/g, ' ').trim(), ...(pic && o.from_picture === true ? { pic: true } : {}) }; if (pointOk(p, c, inv)) out.points.push(p); } catch (_) { /* skip */ } start = -1; } }
    else if (ch === ']' && !depth) break; }
  return out; }
const EXPLAIN_FEEDBACK = { shape: 'Return the JSON object asked for.', idea: 'Give the big idea as one Arabic sentence, with no number the slide does not hold.', quote: 'Every point must quote a line copied EXACTLY from the slide text.', number: 'A point contains a number the slide does not hold - remove it.', points: 'Give 2-6 Arabic points, each explaining a line of the slide and quoting it exactly.', cover: 'Explain EVERY line of the slide below its title, each in a point quoting it.', qlang: 'Write the questions and their options in the slide\'s own language (English for an English slide), not in Arabic; only "why" is Arabic.', shallow: 'Your points only translate the slide\'s lines: keep each line\'s meaning, then explain it the way a good teacher gets it across - what needs clarifying (an unclear term or abbreviation, a compressed phrase), why it is so or how it works, how it ties to the other lines.' };
/** the explanation of one slide at one level (one retry with the reason); null when no sound explanation came */
async function makeExplain(llm, c, level, onPartial) {
  let fb = null, last = null;
  for (let k = 0; k < 2; k++) { const [sys, pr] = P.explain(c, level, fb); let r;
    const opts = { ...(c.images && c.images.length ? { images: c.images } : {}), ...(onPartial && k === 0 ? { onText: (t) => { try { onPartial(partialExplain(t, c)); } catch (_) { /* display only */ } } } : {}) };      // (the first try is shown as it is written)
    try { r = await llm.json('explain_slide', sys, pr, opts); } catch (e) { if (k === 0) throw e; break; }
    const { x, bad, missing } = checkExplain(r, c); if (x && !bad.length) return x; if (x && x.idea && !bad.includes('idea') && (!last || x.points.length >= last.points.length)) last = x;
    fb = bad.map((b) => EXPLAIN_FEEDBACK[b] || '').join(' ') + (missing && missing.length ? ' These lines of the slide are not explained yet - explain each of them too: ' + missing.map((l) => '«' + l + '»').join(' ') : ''); }
  return last && (last.points.length || (String(c.text || '').match(/\p{L}+/gu) || []).length < 8) ? last : null;      // the second try still short: what passed is kept (never a point that failed its check)
}
/* THE WHOLE LECTURE PREPARED: several slides explained in ONE request (the same rules, each slide checked on its own as if alone), side by side with others -
 * a 40-slide lecture in about a minute instead of one slide at a time. A slide that does not come back sound is simply explained alone when the student reaches it. */
P.slideBatch = (cs, level) => { let n = 0; const anyPic = cs.some((c) => c.images && c.images.length); return [P.explain({ ...cs[0], images: anyPic ? [1] : null }, level)[0].replace('The slide itself is attached as an image.', 'Only the slides marked «its image is attached» are attached as images (in that order); for the other slides you do not see their pictures - never describe or refer to them.').replace('You explain ONE slide (its text below; the slides before and after are given only so the explanation connects).', 'You explain SEVERAL slides, each on its own (their texts below; each slide\'s neighbours are given only so its explanation connects). Explain every slide given.'),
  `LECTURE: ${String(cs[0].title || '').slice(0, 160)}\n\n` + cs.map((c) => `=== SLIDE ${c.page_no}${c.total ? ' OF ' + c.total : ''}${c.images && c.images.length ? ` (its image is attached: image #${++n})` : ''}:\n${String(c.text || '').slice(0, 3000)}${c.before ? `\n--- previous slide (connection only): ${String(c.before).slice(0, 500)}` : ''}${c.after ? `\n--- next slide (connection only): ${String(c.after).slice(0, 500)}` : ''}`).join('\n\n')
  + `\n\nReturn JSON: {"slides": [{"page": <the slide number>, ...each slide as ${EXPLAIN_SHAPE}}]}`]; };
/** explanations of several slides at once: { page -> explanation } for each slide that came back sound (none retried here) */
async function makeExplainBatch(llm, cs, level) {
  const [sys, pr] = P.slideBatch(cs, level); const images = cs.flatMap((c) => c.images || []);
  const r = await llm.json('explain_slides', sys, pr, images.length ? { images } : undefined); const out = {};
  for (const x of (r && Array.isArray(r.slides) ? r.slides : [])) { const c = cs.find((y) => y.page_no === Number(x && x.page)); if (!c || out[c.page_no]) continue; const { x: v, bad } = checkExplain(x, c);
    if (v && !bad.length && (v.points.length || (String(c.text || '').match(/\p{L}+/gu) || []).length < 8)) out[c.page_no] = v; }
  return out;
}
/** a student's question about a slide (or a phrase they selected on it): the tutor's answer, from that slide and its neighbours only */
P.slideAsk = (c, ask, history, sel) => [`You are a warm, sharp Arabic-speaking tutor. A student is studying ONE slide of THEIR OWN lecture and asks you about it${sel ? ', about a phrase they selected on it' : ''}.
Rules
1. Use ONLY the slide and its neighbouring slides below. Add no fact, number, example, cause or definition that is not in them. If they do not answer it, say so plainly in one sentence and point to what the slide does say.
2. Keep every technical term in its original language and spelling, next to its Arabic meaning where useful.
3. Answer exactly what was asked, like a good teacher: concrete, step by step when it helps.
4. 2-5 short sentences of clear Modern Standard Arabic. Plain text only: no markdown, no lists, no emojis, no greeting.`,
  `SLIDE ${c.page_no}:\n${String(c.text || '').slice(0, 3500)}${c.before ? `\n\nPREVIOUS SLIDE:\n${String(c.before).slice(0, 900)}` : ''}${c.after ? `\n\nNEXT SLIDE:\n${String(c.after).slice(0, 900)}` : ''}
${(history || []).map((t) => `STUDENT: ${t.q}\nTUTOR: ${t.a}`).join('\n')}${sel ? `\nSELECTED ON THE SLIDE: «${sel}»` : ''}\nSTUDENT ASKS: ${ask}\nReturn JSON: {"ar": "..."}`];
async function makeSlideAnswer(llm, c, ask, history, sel) {
  const q = String(ask || '').trim().slice(0, 300), s = String(sel || '').trim().slice(0, 300); if (!q && !s) return null;
  const hist = (history || []).slice(-4).map((t) => ({ q: String(t.q || '').slice(0, 300), a: String(t.a || '').slice(0, 600) })); const ctx = { pages: { a: c.text, b: c.before || '', d: c.after || '' } };
  let fb = null;
  for (let k = 0; k < 2; k++) { const [sys, pr0] = P.slideAsk(c, q || 'اشرح لي هذا', hist, s); const pr = fb ? pr0 + `\n\nYOUR PREVIOUS ANSWER WAS REFUSED: ${fb}` : pr0; let r; try { r = await llm.json('slide_ask', sys, pr); } catch (e) { if (k === 0) throw e; break; }
    const ar = cleanFix(r && typeof r === 'object' ? (r.ar != null ? r.ar : r.answer) : r); const bad = checkTutor(ar, ctx); if (!bad.length) return ar; fb = bad.map((b) => TUTOR_FEEDBACK[b]).filter(Boolean).join(' '); }
  return null;
}
const plainWords = (s) => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function checkSimilar(x, c) {
  const out = []; if (!x || typeof x.stem !== 'string' || x.stem.trim().length < 10) return ['stem'];
  const o = Array.isArray(x.options) ? x.options.map((v) => String(v == null ? '' : v).trim()) : []; if (o.length !== 4 || o.some((v) => !v) || new Set(o.map(plainWords)).size !== 4) out.push('options');
  const k = Number(x.correct_index); if (!(Number.isInteger(k) && k >= 0 && k <= 3)) out.push('key');
  const a = new Set(plainWords(x.stem).split(' ')), b = new Set(plainWords(c.stem).split(' ')); let same = 0; a.forEach((w) => b.has(w) && same++);
  if (same / Math.max(1, Math.min(a.size, b.size)) > 0.8 && plainWords(o[k] || '') === plainWords(c.correct)) out.push('same_question');
  const nq = plainWords(x.quote); const pages = c.pages || {}; const hit = Object.entries(pages).find(([, t]) => nq.split(' ').length >= 4 && plainWords(t).includes(nq));
  if (!hit) out.push('quote'); else x.page = hit[0];
  if (!String(x.explanation || '').trim()) out.push('explanation');
  const known = knownNumbers(c); if (numbersIn([x.stem, ...o, x.explanation].join(' ')).some((n) => !known.has(n))) out.push('invented_number');
  if (!out.length) { x.options = o; x.correct_index = k; } return out;
}
const SIMILAR_FEEDBACK = { stem: 'Write a real question stem.', options: 'Give exactly 4 different, non-empty options.', key: 'correct_index must be 0-3.', same_question: 'That is the original question reworded: check the same idea from another angle.',
  quote: 'The quote must be copied word for word from one of the lecture pages (at least 4 words).', explanation: 'Add the explanation.', invented_number: 'It contains a number the lecture pages do not contain.' };
async function makeSimilar(llm, c) {
  let fb = null;
  for (let k = 0; k < 2; k++) { const [sys, pr] = P.similar(c, fb); let r; try { r = await llm.json('similar', sys, pr); } catch (e) { if (k === 0) throw e; break; }
    const x = r && typeof r === 'object' ? (r.question || r) : null; const bad = checkSimilar(x, c);
    if (!bad.length) return { stem: String(x.stem).trim(), options: x.options, correct_index: x.correct_index, explanation: cleanFix(x.explanation), quote: String(x.quote).trim(), page: x.page };
    fb = bad.map((b) => SIMILAR_FEEDBACK[b]).filter(Boolean); }
  return null;
}

// ---------- pipeline
async function mapLimit(items, n, fn) { const res = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k], k); } })); return res; }
/* Pages in lecture order, in as FEW parts as the size limit allows - and those parts EVEN (a 57-page lecture: two parts of ~28 pages, not 45 + 12), because the parts are
 * read side by side and the reading ends with its longest part. Same limit, same number of parts as filling each to the brim. */
// minPage: a short slide still weighs something (on a slide deck each slide is often a topic of its own, and an objective in the answer)
function chunkPages(pages, max = 18000, minPage = 0, secOf = null) { const len = (p) => Math.max(minPage, Math.min(p.text.length, 6000)); const total = pages.reduce((n, p) => n + len(p), 0); const parts = Math.max(1, Math.ceil(total / max)); const target = total / parts;
  const out = []; let cur = [], n = 0, before = 0;
  for (const p of pages) { const L = len(p); const same = !!(secOf && cur.length && secOf(p.ref) && secOf(p.ref) === secOf(cur[cur.length - 1].ref));      // the next page continues the lecture's section: keep it in this part
    if (cur.length && (n + L > max * (same ? 1.6 : 1) || (!same && out.length < parts - 1 && before + n + L / 2 > target * (out.length + 1)))) { out.push(cur); before += n; cur = []; n = 0; } cur.push(p); n += L; }
  if (cur.length) out.push(cur); return out; }
// ---- tolerant parsing of model output: small/free models drift from the exact format (refs like "p3", "D1P3", 3; types like "Recall")
const TYPE_ALIASES = { recall: 'basic_recall', basic: 'basic_recall', 'basic recall': 'basic_recall', concept: 'understanding', concepts: 'understanding', mechanism: 'mechanisms', 'mechanisms detail': 'mechanisms', detail: 'mechanisms', details: 'mechanisms', apply: 'application', 'application of knowledge': 'application',
  critical: 'critical_thinking', 'critical thinking': 'critical_thinking', clinical: 'scenarios', 'clinical scenarios': 'scenarios', 'clinical scenario': 'scenarios', scenario: 'scenarios', case: 'scenarios', 'case study': 'scenarios', compare: 'compare_contrast', 'compare contrast': 'compare_contrast', comparison: 'compare_contrast',
  best: 'best_answer', 'best answer': 'best_answer', 'most correct': 'best_answer', 'most correct best answer': 'best_answer', not: 'not_except', except: 'not_except', 'not except': 'not_except', ordering: 'sequence', order: 'sequence', 'sequence ordering': 'sequence', steps: 'sequence' };
function normType(t) {
  const raw = String(t == null ? '' : t).trim().toLowerCase(); const k = raw.replace(/[\s\-/&]+/g, '_'); if (QT[k]) return k;
  const sp = raw.replace(/[_\-/&]+/g, ' ').replace(/\s+/g, ' ').trim(); return TYPE_ALIASES[sp] || null;
}
/** accept d1p3 / D1P3 / p3 / page 3 / slide 3 / 3 / "3-5" and keep only refs that exist in `pagesList` */
function normRefs(list, pagesList) {
  const have = new Set(pagesList.map((p) => p.ref)); const docs = [...new Set(pagesList.map((p) => p.ref.match(/^d(\d+)p/)[1]))]; const out = [];
  const add = (doc, no) => { if (doc || docs.length === 1) { const r = `d${doc || docs[0]}p${no}`; if (have.has(r)) out.push(r); } else docs.forEach((dd) => { const r = `d${dd}p${no}`; if (have.has(r)) out.push(r); }); };
  const arr = Array.isArray(list) ? list : list == null ? [] : [list];
  for (const x of arr) {
    const t = String(x).trim().toLowerCase(); let m;
    if ((m = t.match(/^d(\d+)\s*[-_ ]?\s*p(?:age)?\s*[-_ ]?(\d+)$/))) add(m[1], +m[2]);
    else if ((m = t.match(/^(?:p|page|slide|pg|ص|صفحة|شريحة)?\s*[-_.:]?\s*(\d+)\s*[-–—]\s*(?:p|page|slide|pg)?\s*(\d+)$/)) && +m[2] >= +m[1] && +m[2] - +m[1] < 60) { for (let n = +m[1]; n <= +m[2]; n++) add(null, n); }
    else if ((m = t.match(/^(?:p|page|slide|pg|ص|صفحة|شريحة)?\s*[-_.:]?\s*(\d+)$/))) add(null, +m[1]);
    else if (have.has(t)) out.push(t);
  }
  return [...new Set(out)];
}
const E_toks = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter((t) => !STOP.has(t));
/** objectives with usable pages + supports from whatever the model returned; supports may be an object, an array of names, or an array of {type,pages} */
// «نظرة المنسق»: how likely the coordinator asks an objective (1-5) and its most likely points, as the analysis gave them (absent in an analysis made before)
function examOddsOf(ob) { const v = parseInt(ob && ob.exam_odds, 10); const pts = (Array.isArray(ob && ob.exam_points) ? ob.exam_points : []).map((x) => String(x || '').replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 8).slice(0, 3).map((x) => x.slice(0, 220));
  return { ...(v >= 1 && v <= 5 ? { exam_odds: v } : {}), ...(pts.length ? { exam_points: pts } : {}) }; }
function normObjectives(r, chunk) {
  const raw = Array.isArray(r) ? r : (r && (r.objectives || r.learning_objectives || r.units)) || []; const out = [];
  (Array.isArray(raw) ? raw : Object.values(raw)).forEach((ob) => {
    if (!ob || typeof ob !== 'object') return;
    let pg = normRefs(ob.pages || ob.page || ob.refs || ob.page_refs, chunk);
    if (!pg.length && chunk.length <= 3) pg = chunk.map((p) => p.ref);                      // the model named no valid page: a short chunk is unambiguous
    if (!pg.length) { const kt = E_toks([ob.statement, ...(ob.key_terms || [])].join(' ')); if (kt.length) { const best = chunk.map((p) => [p.ref, kt.filter((t) => p.text.toLowerCase().includes(t)).length]).sort((a, b) => b[1] - a[1])[0]; if (best && best[1] >= 2) pg = [best[0]]; } }
    if (!pg.length) return;
    const sup = {}; const put = (type, v) => { const t = normType(type); if (!t) return; const vp = normRefs(v && (v.pages || v.page || v.refs), chunk); sup[t] = { pages: vp.length ? vp : pg, task: (v && v.task) || null }; };
    const sp = ob.supports || ob.support || ob.types || ob.supported_types;
    if (Array.isArray(sp)) sp.forEach((x) => (typeof x === 'string' ? put(x, null) : x && put(x.type || x.name || x.key, x))); else if (sp && typeof sp === 'object') Object.entries(sp).forEach(([k, v]) => { if (v !== false && v !== null) put(k, v && typeof v === 'object' ? v : null); });
    if (!Object.keys(sup).length) { sup.basic_recall = { pages: pg, task: null }; sup.understanding = { pages: pg, task: null }; }    // a unit the model found but did not classify: the generator + validators still decide per question
    out.push({ id: '', statement: String(ob.statement || ob.title || ob.objective || '').trim().slice(0, 300) || chunk.find((p) => p.ref === pg[0]).text.split('\n')[0].slice(0, 120), pages: pg, key_terms: (ob.key_terms || []).slice(0, 10),
      capacity: Math.max(1, Math.min(4, parseInt(ob.capacity, 10) || 1)), supports: sup, ...examOddsOf(ob) });
  });
  return out;
}
/** deterministic units when the model produced nothing usable: one objective per page that has real text */
function fallbackObjectives(pagesList, st) {
  return pagesList.filter((p) => p.text.trim().length >= 40).map((p) => {
    const h = support([p.text], st.field); const sup = { basic_recall: { pages: [p.ref], task: null }, understanding: { pages: [p.ref], task: null } };
    ORDER.forEach((t) => { if (!sup[t] && h[t].level !== 'none') sup[t] = { pages: [p.ref], task: null }; });
    return { id: '', statement: p.text.split('\n').find((l) => l.trim()).trim().slice(0, 120), pages: [p.ref], key_terms: [], capacity: Math.max(1, Math.min(3, Math.round(p.text.length / 450))), supports: sup };
  });
}
/* Size control. Providers differ a lot in what one request may carry (a paid Claude: a lot; Groq's free tier: a few thousand tokens per MINUTE). The pool reports how much of a
 * full-size request the next endpoint can take (`llm.scale()`, 0-1) and answers `too_large` when a request was too big for the provider; the engine builds smaller pieces up front
 * and, when a piece is still refused, splits it (batches in halves, then shorter pages) instead of failing. A llm without scale() is simply "full size". */
const scaleOf = (llm) => { try { const k = llm && typeof llm.scale === 'function' ? +llm.scale() : 1; return k > 0 && k <= 1 ? k : 1; } catch (_) { return 1; } };
const isTooLarge = (e) => !!e && e.code === 'too_large';
const shrinkPages = (pages) => { let any = false; const out = {}; for (const [r, t] of Object.entries(pages)) { if (t.length > 1500) { out[r] = t.slice(0, Math.ceil(t.length / 2)); any = true; } else out[r] = t; } return any ? out : null; };
/* ---------- the lecture PROFILER (an internal agent; the learner never sees it)
 * Which of the ten question types does THIS lecture support, and how many distinct questions of each can it sustain? Two readings are merged: a deterministic one of the lecture's
 * structure (QZE.rules.profile: definitions, numbered steps, lists, numbers, contrasts...) and - when an AI is connected - a dedicated model call that reads the pages and counts
 * what each type can sustain. The planner distributes the questions from this profile (not from a fixed recipe), and the objectives that the profile says support a type carry it. */
const levelOf = (n) => (n <= 0 ? 'none' : n <= 2 ? 'limited' : n <= 5 ? 'good' : 'strong');
const STRUCT_BOUND = new Set(['sequence', 'application', 'not_except']);      // types that need visible structure: a model cannot claim many of them where the text shows none
function normProfile(r, chunk) {
  const raw = r && (r.types || r.profile || r.supported_types || r.capacities); if (!raw || typeof raw !== 'object') return null; const out = {};
  const put = (k, v) => { const t = normType(k); if (!t) return; const o = v && typeof v === 'object' ? v : { capacity: v };
    const n = o.capacity != null ? o.capacity : o.count != null ? o.count : o.n != null ? o.n : o.questions != null ? o.questions : (v === true ? 1 : 0);
    out[t] = { capacity: Math.max(0, Math.min(40, Math.round(+n) || 0)), pages: normRefs(o.pages || o.page || o.refs, chunk) }; };
  if (Array.isArray(raw)) raw.forEach((x) => x && typeof x === 'object' && put(x.type || x.name || x.key, x)); else Object.entries(raw).forEach(([k, v]) => put(k, v));
  return Object.keys(out).length >= 3 ? out : null;      // fewer than three of the ten types named: that is not a profile
}
function mergeAgentProfiles(list) {
  const out = {}; for (const p of list) { if (!p) continue; for (const [t, v] of Object.entries(p)) { const a = out[t] || (out[t] = { capacity: 0, pages: [] }); a.capacity += v.capacity; a.pages.push(...v.pages); } }
  for (const t in out) { out[t].capacity = Math.min(60, out[t].capacity); out[t].pages = [...new Set(out[t].pages)]; }
  return Object.keys(out).length ? out : null;
}
/** structural (deterministic) + agent (model) -> the profile the planner uses. Neither side is trusted blindly: structure-bearing types are bounded by what the text visibly shows,
 *  a strong structural signal is not erased by a model's zero, and no type can sustain more questions than the lecture has words for. */
function reconcileProfile(structural, agent, words) {
  const maxCap = Math.max(2, Math.ceil((words || 0) / 70)); const types = {};
  for (const c of ORDER) {
    const sv = structural && structural.types && structural.types[c], av = agent && agent[c]; let cap = av ? av.capacity : sv ? sv.capacity : 0;
    if (av && sv && STRUCT_BOUND.has(c)) cap = Math.min(cap, sv.capacity * 3 + 3);
    if (av && sv && cap === 0 && sv.capacity >= 6) cap = 2;
    if ((c === 'basic_recall' || c === 'understanding') && words >= 60) cap = Math.max(cap, 1);
    cap = Math.min(cap, maxCap); types[c] = { capacity: cap, level: levelOf(cap), by: av ? 'agent' : 'rules', pages: av && av.pages.length ? av.pages : sv ? (sv.pages || []) : [] };
  }
  return { types, source: agent ? 'agent' : 'rules' };
}
/** "adds what is supported": objectives overlapping the pages the profile names for a type carry that type (enough of them to match its capacity); a type the profile found nothing for is
 *  taken off every objective (when the AI agent, which read the pages, says so), so the planner never builds on it. */
function attachSupports(objectives, profile) {
  for (const c of ORDER) { const t = profile.types[c]; if (!t) continue;
    if (t.capacity <= 0) { if (t.by === 'agent') objectives.forEach((o) => { delete o.supports[c]; }); continue; }      // only the agent's explicit zero takes a type away (keyword cues alone never do)
    const need = Math.min(t.capacity, objectives.length) - objectives.filter((o) => o.supports[c]).length; if (need <= 0 || !(t.pages || []).length) continue; const ps = new Set(t.pages);
    objectives.map((o) => [o, o.pages.filter((p) => ps.has(p))]).filter(([o, ov]) => ov.length && !o.supports[c]).sort((a, b) => b[1].length - a[1].length).slice(0, need).forEach(([o, ov]) => { o.supports[c] = { pages: ov, task: null }; });
  }
  objectives.forEach((o) => { if (!Object.keys(o.supports).length) { o.supports.basic_recall = { pages: o.pages, task: null }; o.supports.understanding = { pages: o.pages, task: null }; } });
}
async function profileChunk(llm, chunk, st, depth = 0) {
  const pg = Object.fromEntries(chunk.map((p) => [p.ref, p.text.slice(0, 1100)])); const [sys, pr] = P.profile(pg, st.field);
  try { return [normProfile(await llm.json('profile', sys, pr), chunk)]; }
  catch (e) {
    if (isTooLarge(e) && depth < 3 && chunk.length > 1) { const mid = Math.ceil(chunk.length / 2); return [...(await profileChunk(llm, chunk.slice(0, mid), st, depth + 1)), ...(await profileChunk(llm, chunk.slice(mid), st, depth + 1))]; }
    return [null];      // the agent only refines: when it fails the structural reading stands (the objective analysis reports real service failures itself)
  }
}
async function profileAgent(llm, pages, st, opts = {}) {
  const k = scaleOf(llm);      // few, large pieces = few requests - but never larger than the provider can take (a provider that did not say is learned from its refusals, as in the analysis)
  const chunks = chunkPages(pages.map((p) => ({ ...p, text: p.text.slice(0, 1100) })), k >= 0.99 ? 30000 : Math.max(2500, Math.round(14000 * k)));
  const parts = await mapLimit(chunks, Math.max(1, opts.concurrency || 1), (chunk) => profileChunk(llm, chunk, st));
  return mergeAgentProfiles(parts.flat());
}
async function analyseChunk(llm, chunk, st, depth = 0) {
  const [sys, pr] = P.analyze(chunk, st.field, st.external_mode === 'supplement', scaleOf(llm) < 0.6);      // (a small provider: without the coordinator's odds, as before)
  try { return [{ r: await llm.json('analyze', sys, pr), chunk }]; }
  catch (e) {
    if (!isTooLarge(e) || depth >= 4) throw e;
    if (chunk.length > 1) { const mid = Math.ceil(chunk.length / 2); return [...(await analyseChunk(llm, chunk.slice(0, mid), st, depth + 1)), ...(await analyseChunk(llm, chunk.slice(mid), st, depth + 1))]; }
    const p = chunk[0]; if (p.text.length < 1200) throw e; return analyseChunk(llm, [{ ...p, text: p.text.slice(0, Math.ceil(p.text.length / 2)) }], st, depth + 1);
  }
}
async function analyse(llm, pages, st, opts = {}) {
  const width = Math.max(1, opts.concurrency || 1); const objectives = [], gaps = [], chars = [], disc = []; let degraded = false;
  const words = pages.reduce((n, p) => n + (p.text.match(/\S+/g) || []).length, 0);
  const agentP = profileAgent(llm, pages, st, opts).catch(() => null);       // runs beside the objective analysis: no extra waiting
  const chunks = opts.chunkChars ? chunkPages(pages, Math.max(1500, Math.round(opts.chunkChars * scaleOf(llm))), 400, opts.sectionOf) : chunkPages(pages, Math.max(3000, Math.round(18000 * scaleOf(llm))), 0, opts.sectionOf);      // a host with many lanes asks for smaller parts: read side by side, each answered sooner
  // the parts of the lecture are independent: they are analysed IN PARALLEL (up to `width` at once) and merged in lecture order, so the result is the same as one after the other
  const done = await mapLimit(chunks, width, async (chunk) => {
    // The model answered, but never with a usable JSON (a thinking model out of room, prose, a cut reply — the pool has already asked again and tried the other providers): this part is split
    // by page instead of failing the whole quiz. Every question still has to pass the same evidence checks. Real service failures (network, keys, credit) are NOT hidden: they propagate.
    try { return { parts: await analyseChunk(llm, chunk, st), chunk }; } catch (e) { if (!e || e.code !== 'bad_json') throw e;
      if (opts.aiOnly && chunk.length > 1) { const mid = Math.ceil(chunk.length / 2);      // Claude only: the part is asked again in two halves - never a stand-in made by rules
        const halves = await Promise.all([chunk.slice(0, mid), chunk.slice(mid)].map((c) => analyseChunk(llm, c, st).catch(() => []))); return { parts: halves.flat(), chunk }; }
      return { degraded: true, chunk }; }
  });
  for (const d of done) {
    if (d.degraded) { degraded = true; if (!opts.aiOnly) objectives.push(...fallbackObjectives(d.chunk, st)); continue; }
    for (const { r, chunk: c } of d.parts) {
      objectives.push(...normObjectives(r, c));
      gaps.push(...((r && r.gaps) || []).slice(0, 5)); if (r && r.lecture_character) chars.push(r.lecture_character); if (r && r.discipline_guess) disc.push(r.discipline_guess); } }
  let fallback = degraded && !opts.aiOnly;
  if (!objectives.length) { if (!opts.aiOnly) { objectives.push(...fallbackObjectives(pages, st)); fallback = objectives.length > 0; } }      // Claude only: no objectives = nothing to plan (the job says so)
  else {      // THE WHOLE LECTURE: the content pages no objective cites (the model skipped them) are given to the model once more, on their own: it names their objectives
    const cited = new Set(objectives.flatMap((o) => o.pages || [])), wc = (p) => (p.text.match(/\S+/g) || []).length;
    // ...and the pages of a lecture SECTION none of whose pages is cited, however short its slides: a section of a few short slides (each under the 25 words a page
    // needs on its own) was neither asked nor reported - nothing of it reached the plan
    const secOf = opts.sectionOf || null, citedSec = new Set(secOf ? [...cited].map(secOf).filter(Boolean) : []), secWords = {};
    if (secOf) pages.forEach((p) => { const k = secOf(p.ref); if (k) secWords[k] = (secWords[k] || 0) + wc(p); });
    const bareSec = (p) => { const k = secOf ? secOf(p.ref) : ''; return !!k && !citedSec.has(k) && secWords[k] >= 15 && wc(p) >= 3; };
    const left = pages.filter((p) => !cited.has(p.ref) && (wc(p) >= 25 || bareSec(p)));
    let add = [];      // (or none, when those pages hold nothing to assess); only if that call fails, and only outside the Claude-only edition, a page-based stand-in
    if (left.length) { try { const parts = await mapLimit(chunkPages(left, Math.max(1500, Math.round((opts.chunkChars || 18000) * scaleOf(llm))), 400), width, (c) => analyseChunk(llm, c, st));
        add = parts.flat().flatMap(({ r, chunk: c }) => normObjectives(r, c)).map((o) => ({ ...o, gapfill: true })); }
      catch (_) { if (!opts.aiOnly) add = fallbackObjectives(left, st).map((o) => ({ ...o, gapfill: true, supports: { basic_recall: { pages: o.pages, task: null }, understanding: { pages: o.pages, task: null } } })); } }
    if (add.length) { const first = (o) => Math.min(...((o.pages || []).length ? o.pages.map(pn) : [9999]));
      for (const g of add) { const at = objectives.findIndex((o) => !o.gapfill && first(o) > first(g)); objectives.splice(at < 0 ? objectives.length : at, 0, g); } } }      // the model's own objectives keep their order
  objectives.forEach((o, i) => (o.id = 'o' + (i + 1)));
  const agent = await agentP; const R = !opts.aiOnly && window.QZE && window.QZE.rules; const structural = R && R.profile ? R.profile(pages, st.field, { semantic: true }) : null;      // Claude only: Claude's own profile, no rules
  const profile = opts.aiOnly && !agent ? null : reconcileProfile(structural, agent, words); if (profile) attachSupports(objectives, profile);      // no profile from Claude: the types Claude named per objective are the plan's
  return { objectives, gaps: gaps.slice(0, 10), lecture_character: fallback ? 'تعذّر على النموذج تقسيم المحاضرة إلى أهداف بصيغة مفهومة، فقُسّمت تلقائيًا بحسب الصفحات؛ تُطبَّق نفس فحوص الدليل والتحقق على كل سؤال.' : chars.slice(0, 2).join(' '),
    discipline_guess: disc.sort((a, b) => disc.filter((x) => x === b).length - disc.filter((x) => x === a).length)[0] || null, fallback, profile };
}
// THE ANSWER READ FROM THE WORDING: the blind reviewer first looks at the question as a student who never studied the lecture; when the wording alone (the stem saying or
// implying it - «During a quiet inspiration …» and «air flowing in», a real quiz -, an odd option out, a pair of opposites, the most complete option, grammar, the option
// sharing most with the others, absolute words, the option joining two others) points to the key it names, the question tests nothing: written again
const TW_CUES = { stem_implies: 'السؤال يدل عليها', odd_one_out: 'الخيار المختلف', opposite_pair: 'زوج متعاكس', most_complete: 'الأكمل أو الأدق', grammar: 'النحو', shares_most: 'الأكثر اشتراكًا مع البقية', absolute_terms: 'كلمات مطلقة في غيرها', joins_others: 'تجمع خيارين' };
// A REVIEW WITHOUT ITS VERDICT IS NOT A VERDICT: the blind solver must say which option it chose (or null), whether the source answers it and whether one option is best.
// The two other flags are read only when given (absent = no objection, as before); a flag of the wrong kind makes the review incomplete - it is asked once more, then fails closed.
const optBool = (v) => v === undefined || typeof v === 'boolean';
function reviewValid(r) { return !!r && (r.chosen_index === null || (Number.isInteger(r.chosen_index) && r.chosen_index >= 0 && r.chosen_index < 4)) && typeof r.answerable_from_source === 'boolean' && typeof r.single_best_answer === 'boolean' && optBool(r.sufficient_data) && optBool(r.needs_outside_knowledge); }
// A KEY READ FROM A BROKEN SENTENCE IS NOT A KEY: a reviewer found the source sentence garbled (a list of ordinals read as «the 5 … nerves», then «9, 10»
// apart), called it minor since «five» was written - and the question went out with a wrong count as its key. A flaw that says the source text is garbled,
// scrambled or broken decides: the question is written again (and asks what the page says whole).
const GARBLED = /\b(?:source|text|page|slide|lecture|sentence|wording)\b[^.;]{0,40}\b(?:garbled|corrupt(?:ed)?|scrambled|jumbled|mangled|fragmented|broken up)\b|\b(?:garbled|corrupt(?:ed)?|scrambled|jumbled|mangled|fragmented)\b[^.;]{0,30}\b(?:source|text|page|slide|lecture|sentence)\b/i;
function judge(r, c, st) {
  const out = [];
  if (!reviewValid(r)) return [iss('review_incomplete','بيانات التدقيق غير مكتملة؛ لم يُحكم على صحة السؤال.')];
  if (Number.isInteger(r.cue_guess) && r.cue_guess === c.correct_index && TW_CUES[r.cue]) out.push(iss('testwise_cue', `الإجابة تُعرف من صياغة السؤال وحدها (${TW_CUES[r.cue]}) دون فهم المحاضرة: اكتب السؤال والخيارات بحيث لا يدل على الإجابة إلا العلم بها.`, r.cue_support && String(r.cue_support).trim().length>=12 && norm(c.stem+" "+c.options.join(" ")).includes(norm(r.cue_support)) ? "decisive" : "minor"));
  if (r.chosen_index !== c.correct_index) out.push(iss('solver_disagrees', 'المحلل المستقل اختار إجابة مختلفة أو لم يحسم من المصدر.'));
  if (!r.answerable_from_source && !(c.uses_external && st.external_mode === 'supplement')) out.push(iss('not_answerable', 'لا يُجاب من المصدر وحده.'));
  if (!r.single_best_answer) out.push(iss('ambiguous_key', 'أكثر من إجابة مقبولة أو لا إجابة أرجح بوضوح.'));
  if (r.sufficient_data === false) out.push(iss('insufficient_data', 'المعطيات غير كافية.'));
  if (r.needs_outside_knowledge && st.external_mode !== 'supplement') out.push(iss('outside_knowledge', 'يحتاج معلومة من خارج المصدر.'));
  (r.flaws || []).slice(0, 3).forEach((f) => out.push(iss('verifier_flaw', String(f).slice(0, 200), r.severity === 'decisive' || GARBLED.test(String(f)) ? 'decisive' : 'minor')));
  // the options: one generic, also-correct or repeated option, or two weak ones, and the question is written again (with this feedback); one weak one is a remark
  const weak = (Array.isArray(r.weak_options) ? r.weak_options : []).filter((w) => w && Number.isInteger(+w.index) && +w.index >= 0 && +w.index <= 3 && +w.index !== c.correct_index);
  // a reviewer's taste must not empty the quiz: an option that is ALSO right (two answers), or two plainly junk distractors, and the question is written again;
  // anything else is a remark (the deterministic check already refuses options that talk about the question instead of the subject)
  // two distractors that say the same thing (the reviewer names both: «…dorsal roots» / «…dorsal roots of the spinal cord») leave three real options: written again too
  // «off topic» is not decisive: the reviewer sees only the question's own pages, and an option taken from a neighbouring section looks foreign to it (a real quiz lost
  // three sound questions whose options were the thalamus, the hypothalamus and the brain stem - all of them in the lecture)
  const also = weak.filter((w) => w.why === 'also_correct'), junk = weak.filter((w) => w.why === 'absurd'), same = weak.filter((w) => w.why === 'same_as_other');
  const reportedPair = new Set((r.weak_options||[]).filter(x=>x&&x.why==='same_as_other'&&Number.isInteger(x.index)&&x.index>=0&&x.index<=3).map(x=>x.index)).size>=2;
  // ONE option named as of another kind or impossible (Kf among pressures, «EF 142%») is a real defect and decides - it is replaced alone (repair_options); a review
  // that marks several options in one breath (its taste: «about the question» + «not parallel») stays a remark, as two absurd ones still decide
  const singleBad = weak.length === 1 && (weak[0].why === 'absurd' || weak[0].why === 'not_parallel');
  const WHY = { about_question: 'يتكلم عن السؤال لا المادة', generic: 'يتكلم عن السؤال لا المادة', off_topic: 'خارج مادة المحاضرة', absurd: 'لا يختاره أحد', not_parallel: 'من نوع مختلف', also_correct: 'صحيح أيضًا', same_as_other: 'مكرر لخيار آخر' };
  if (weak.length) { const what = weak.map((w) => `«${String(c.options[+w.index] || '').slice(0, 40)}» (${WHY[w.why] || w.why})`).join('، ');
    out.push(Object.assign(iss('weak_options', `خيارات ضعيفة: ${what}. اجعل كل خيار خاطئ من نوع الإجابة نفسه ومن مادة هذا القسم، قريبًا ومقنعًا، وخطؤه مبيَّن في المحاضرة.`, also.length || singleBad || reportedPair || junk.length >= 2 ? 'decisive' : 'minor'),
      { kind: also.length ? 'also' : reportedPair ? 'same' : 'junk' })); }      // why it was decisive (the development track files the failure by it)
  return out;
}
/* A SOUND QUESTION WHOSE OPTIONS ARE ITS ONLY DEFECT is not written again whole: its three wrong options (and the explanation that names them) are, in one small
 * request for several questions, and the result goes through every check again - the static ones, then a fresh blind solve and explanation check. A real Renal quiz
 * wrote 146 drafts for 50 questions; a third of the refusals were about the options alone (a pair of opposites holding the key, the only longer option, a weak or
 * test-wise option) - each cost a whole question written again, its checks, and a round of waiting. */
const OPT_FIX = new Set(['convergence_cue', 'length_cue', 'options_duplicate', 'meta_options', 'all_none_above', 'ambiguous_range']);      // (static checks about the options only)
const OPT_CUES = new Set(['odd_one_out', 'opposite_pair', 'most_complete', 'grammar', 'shares_most', 'absolute_terms', 'joins_others']);      // (test-wise cues that sit in the options; «the stem implies it» is the stem's)
const FIX_TEXT = { convergence_cue: 'the options form a pattern that points to the key (the key in the only pair of opposites, alone in its form or label, joining two "X only" options, or the only one fitting the grammar)', length_cue: 'the key is much longer than the other options', options_duplicate: 'two options are the same', meta_options: 'an option talks about the question instead of naming lecture content', all_none_above: '"all / none of the above" is not allowed', ambiguous_range: 'numeric ranges overlap', weak_options: 'weak wrong options (of another kind, impossible, also correct, or the same as another)', testwise_cue: 'a student who never studied picks the key from the wording of the options alone' };
const REWRITE_SYS = 'You repair the WRONG options of exam questions written from these lecture pages. For each item keep the stem and the key exactly as they are, and write THREE NEW wrong options that fix the listed problems: each of the same kind as the key (a term among terms, a value among values, a mechanism among mechanisms), taken from these pages, plausible to a student who has not studied, and wrong for a reason the pages state; the four options parallel in form and similar in length; no pair of opposites that holds the key, no option the stem rules out, no absolute words, no two options meaning the same, none also correct. Then rewrite the explanation for the new options: two or three sentences (<=70 words), why the key is right and why the tempting wrong options are wrong, from the pages, naming each option by its own words (never «the first option» or «option C»: the options are shown in another order to every student). Keep the language of the item. Return JSON {"results":[{"id":"...","distractors":["...","...","..."],"explanation":"..."}]}.';
async function rewriteOptions(llm, list, pages) {      // list: [{ id, c, problems: [[code, message]] }] -> the repaired copies (null where the answer is unusable)
  const refs = [...new Set(list.flatMap(({ c }) => (c.evidence || []).map((e) => e.page)))]; const pg = Object.fromEntries(refs.filter((r) => pages[r]).map((r) => [r, String(pages[r]).slice(0, 4000)]));
  const items = list.map(({ id, c, problems }) => ({ id, rewrite: true, stem: c.stem, key: c.options[c.correct_index], options: c.options, problems: problems.map(([code, msg]) => (FIX_TEXT[code] || code) + (msg ? ' - ' + String(msg).slice(0, 160) : '')) }));
  const r = await llm.json('repair_options', REWRITE_SYS, JSON.stringify({ pages: pg, items }));
  const by = Object.create(null); for (const x of (r && Array.isArray(r.results) ? r.results : [])) if (x && typeof x.id === 'string') by[x.id] = x;
  return list.map(({ id, c }) => { const x = by[id]; const d = x && Array.isArray(x.distractors) ? x.distractors.map((t) => String(t || '').trim()) : []; const key = c.options[c.correct_index];
    if (d.length !== 3 || d.some((t) => !t || t.length > 220) || new Set([key, ...d].map(norm)).size !== 4) return null;
    const options = []; let j = 0; for (let i = 0; i < 4; i++) options.push(i === c.correct_index ? key : d[j++]);
    return { ...c, options, explanation: typeof x.explanation === 'string' && x.explanation.trim().length >= 25 ? x.explanation.trim().slice(0, 700) : c.explanation }; }); }
/* Blind solve + explanation audit for a GROUP of questions in 2 LLM calls total (instead of 2 per question). A group the provider finds too large is split in halves
 * (then its source pages shortened) rather than failed. */
/** The blind solve (verify) and the explanation check run AT THE SAME TIME (two separate requests: the blind solver never sees the key or the explanation),
 *  so a batch costs two model round-trips in a row instead of three. The explanation verdict is applied only to questions the blind solve did not already reject. */
/* (recheck) A QUESTION WHOSE OPTIONS WERE REPAIRED is checked again - blind solve and explanation, never repaired a second time - in the engine's own check line, with the
 * next questions, instead of in a request of its own: a real 20-question quiz sent seven such requests of one or two questions, and each request has its own fixed
 * part (a real account: about 1 s for the blind solve, 3.5 s for the explanation check, whatever they hold) - the same checks, fewer requests. */
const tabHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';      // (see check in generate)
async function llmCheckBatch(llm, items, pages, st, accepted = [], allowRepair = true, recheck = null) {
  const res=items.map(()=>[]), exp=items.map(()=>[]);
  const byId=r=>{const d=Object.create(null);for(const value of (Array.isArray(r?.results)?r.results:[])){if(!value||typeof value.id!=='string')continue;d[value.id]=Object.hasOwn(d,value.id)?null:value;}return d;};
  const expValid = (r) => !!r && typeof r.explanation_supported === 'boolean' && optBool(r.contradicts_source);      // (contradicts_source absent: no contradiction, as before)
  // AN EXPLANATION VERDICT LEFT OUT is asked once more - only for the questions the blind solver did not already reject (after both answers are in); still missing: not accepted
  const again = new Set();
  const explain = async (list, pg, last = false) => {
    try { const [s, p] = P.explainBatch(list.map(([it]) => it), pg, accepted); const e = byId(await llm.json('verify_explanation', s, p));
      // A GIVEAWAY BETWEEN TWO ITEMS OF THIS REQUEST rejects only the LATER of the two (a real quiz lost both of a pair: slot 25 «gives away 64» and 64 «gives away 25» -
      // each was rejected for the other, and neither was asked); a giveaway of an ALREADY ACCEPTED question rejects the item, as before
      const at = new Map(list.map(([it], i) => [String(it.id), i])), later = new Map();
      // the reviewer names an earlier item by its number as often as by its id («1» for «q1»): an accepted number first, then the item; a name that is neither is ignored
      const refOf = (x) => { const v = String(x); if (accepted.some((a) => String(a.n) === v) || at.has(v)) return v; return at.has('q' + v) ? 'q' + v : v; };
      list.forEach(([it]) => { const r = e[it.id]; if (!r) return; if (r.duplicate_of != null && r.duplicate_of !== '' && r.duplicate_of !== false) r.duplicate_of = refOf(r.duplicate_of); if (r.reveals != null && r.reveals !== '' && r.reveals !== false) r.reveals = refOf(r.reveals); });
      list.forEach(([it], i) => { const r = e[it.id]; const o = r && r.reveals != null ? String(r.reveals) : ''; if (!at.has(o) || o === String(it.id)) return; const j = at.get(o); const lo = Math.max(i, j); if (!later.has(lo)) later.set(lo, String(list[Math.min(i, j)][0].id)); });
      list.forEach(([it, k], i) => { const r = e[it.id]; if (!expValid(r)) { if (last) exp[k].push(iss('review_incomplete', 'لم يكتمل تدقيق التفسير.')); else again.add(k); return; } if (r.key_point_supported === false) it.c.key_point = '';      // (the printed key's sentence not supported: the sheet falls back to the explanation)
        let fix = r && typeof r.corrected_explanation === 'string' && r.corrected_explanation.trim().length >= 25 ? metaFree(placeRefs(r.corrected_explanation.trim(), it.c.options, it.c.qtype)).slice(0, 700) : null; if (fix && fix.length < 25) fix = null;
        if (r && (r.contradicts_source || r.explanation_supported === false)) exp[k].push(fix ? Object.assign(iss('explanation_fixed', 'صُحِّح التفسير من المصدر.', 'minor'), { fix }) : iss('explanation_unsupported', 'التفسير غير مدعوم بالمصدر: ' + String(r.notes || '').slice(0, 150)));      // the question is sound: its explanation is repaired, not the question thrown away
        if (r && r.duplicate_of != null && r.duplicate_of !== '' && r.duplicate_of !== false && String(r.duplicate_of) !== it.id) {
          const prev = accepted.find((x) => String(x.n) === String(r.duplicate_of)) || ((list.find(([y]) => y.id === String(r.duplicate_of)) || [])[0] || {}).c;
          // Reusing a question type is allowed; reusing the very same fact is not.      // a reinforcement question asking it through another kind of thinking
          if (!prev) return; if(at.has(String(r.duplicate_of)) && at.get(String(r.duplicate_of))>i){const laterIdx=list[at.get(String(r.duplicate_of))][1]; exp[laterIdx].push(iss('semantic_duplicate','السؤالان يختبران الحقيقة نفسها.'));return;} exp[k].push(iss('semantic_duplicate', 'يكرر سؤالًا سابقًا بصياغة أخرى (' + String(r.duplicate_of).slice(0, 20) + '): اسأل حقيقة أخرى أو بطريقة تفكير أخرى.', 'decisive')); }
        else if ((r && r.reveals != null && r.reveals !== '' && r.reveals !== false && String(r.reveals) !== it.id && !at.has(String(r.reveals)) && accepted.some(x=>String(x.n)===String(r.reveals))) || later.has(i)) {      // (a real quiz: «hypotonic solutions let water enter the cell and may cause lysis» in one question's key, «which conclusion: water moves in, the cell may burst» the next)
          const other = later.has(i) ? later.get(i) : String(r.reveals);
          exp[k].push(iss('cross_giveaway', 'إجابته يكشفها سؤال آخر أو يكشف إجابة سؤال آخر (' + other.slice(0, 20) + '): اسأل حقيقة أخرى من صفحته، ولا تكتب في نصه أو خياراته الصحيحة ما يجيب سؤالًا آخر.', it.giveOK ? 'minor' : 'decisive')); } }); }
    catch (err) {
      if (isTooLarge(err)) { if (list.length > 1) { const mid = Math.ceil(list.length / 2); await explain(list.slice(0, mid), pg, last); await explain(list.slice(mid), pg, last); return; } const small = shrinkPages(pg); if (small) return explain(list, small, last); }
      list.forEach(([, k]) => exp[k].push(iss('verifier_error', 'تعذر تدقيق التفسير.'))); }
  };
  const verify = async () => {
    try { const [s, p] = P.verifyBatch(items, pages, scaleOf(llm) < 0.6); const v=byId(await llm.json('verify',s,p));const missing=items.filter(it=>!reviewValid(v[it.id]));
      if(missing.length){const [s2,p2]=P.verifyBatch(missing,pages,scaleOf(llm)<0.6);let fix={};try{fix=byId(await llm.json('verify',s2,p2));}catch(_){}for(const it of missing)v[it.id]=fix[it.id];}
      return {v}; }
    catch (e) {
      if (isTooLarge(e)) {
        if (items.length > 1) { const mid = Math.ceil(items.length / 2); const [a, b] = await Promise.all([llmCheckBatch(llm, items.slice(0, mid), pages, st, accepted,allowRepair,recheck), llmCheckBatch(llm, items.slice(mid), pages, st, accepted,allowRepair,recheck)]); return { done: a.concat(b) }; }
        const small = shrinkPages(pages); if (small) return { done: await llmCheckBatch(llm, items, small, st, accepted,allowRepair,recheck) };
      }
      return { err: e };
    }
  };
  const [vr] = await Promise.all([verify(), explain(items.map((it, k) => [it, k]), pages)]);
  if (vr.done) return vr.done;                       // the request was too large: the halves were checked (verify and explanation) on their own
  if (vr.err) return items.map(() => [iss('verifier_error', 'فشل التحقق الآلي: ' + (vr.err.message || vr.err))]);
  items.forEach((it, k) => { res[k] = vr.v[it.id] ? judge(vr.v[it.id], it.c, st) : [iss('verifier_error', 'لم يُرجع المدقق نتيجة لهذا السؤال.')]; });
  { const retry = items.map((it, k) => [it, k]).filter(([, k]) => again.has(k) && !decisive(res[k])); if (retry.length) await explain(retry, pages, true); }
  // A PICKY REVIEWER IS NOT A VERDICT: an option of another kind or an impossible one decides (it is replaced, or the question written again) - but a reviewer that
  // finds such an option in most questions of a batch is judging its taste (a test reviewer marked one in every question and the quiz ended empty): there it stays a remark
  { const picky = res.filter((r) => r.some((i) => i.code === 'weak_options' && i.kind === 'junk' && i.severity === 'decisive')); if (picky.length >= 3 && picky.length > items.length / 2) picky.forEach((r) => r.forEach((i) => { if (i.code === 'weak_options') i.severity = 'minor'; })); }
  // a reviewer that reads most of a batch «from the wording alone» is judging the keys, not the cues: its guesses stay remarks, the batch is not emptied
  // Each cue is assessed on its own supporting phrase; other questions cannot change its severity.
  items.forEach((it, k) => { if (!decisive(res[k])) res[k].push(...exp[k]); });
  // Edit just one demonstrably weak distractor. The key, stem, order and evidence are immutable.
  // A fresh blind solution AND explanation check must pass; never patch a second time recursively.
  if(allowRepair && llm.repairWeakOptions){
    const todo=[];items.forEach((it,k)=>{const r=vr.v[it.id], hard=res[k].filter(x=>x.severity==='decisive');
      if(it.noRepair||!r||hard.length!==1||hard[0].code!=='weak_options'||decisive(exp[k]))return;
      const w=(r.weak_options||[]).filter(w=>w&&Number.isInteger(w.index)&&w.index!==it.c.correct_index&&w.index>=0&&w.index<4);
      if(w.length===1&&['not_parallel','absurd'].includes(w[0].why))todo.push({it,k,index:w[0].index,why:w[0].why});});
    for(let off=0;off<todo.length;off+=4){const batch=todo.slice(off,off+4);try{
      const req=batch.map(({it,index,why})=>({id:it.id,stem:it.c.stem,options:it.c.options,index,why}));
      const rr=byId(await llm.json('repair_options','Replace only the indicated wrong option with a plausible but incorrect option of the same semantic class. Never edit the key. Keep the language. Return JSON {results:[{id,index,text}]}.', JSON.stringify({pages,items:req})));
      const changed=[];for(const row of batch){const {it,index}=row, patch=rr[it.id];
        if(!patch||patch.index!==index||typeof patch.text!=='string'||!patch.text.trim()||patch.text.length>220)continue;
        const c={...it.c,options:it.c.options.slice()};c.options[index]=patch.text.trim();
        const safety=validateQ(c,{pages,field:st.field,language:st.language,sourceAr:arRatio(Object.values(pages).join(' '))>.4,allowExternal:st.external_mode==='supplement'});
        if(!decisive(safety))changed.push({row,item:{...it,c},safety});}
      if(changed.length){const repaired=new Set(changed.map(v=>v.item.id)),rest=items.filter(it=>!repaired.has(it.id)).map((it,i)=>({n:'peer_'+i,purpose:it.c.purpose,stem:it.c.stem,type:it.c.qtype,key:it.c.options[it.c.correct_index],options:it.c.options}));const review=recheck?await recheck(changed.map(v=>({...v.item,noRepair:true})),pages,accepted.concat(rest)):await llmCheckBatch(llm,changed.map(v=>v.item),pages,st,accepted.concat(rest),false);
        changed.forEach(({row,item,safety},i)=>{if(decisive(review[i]))return;row.it.c.options=item.c.options;row.it.c.key_point=item.c.key_point;res[row.k]=[...safety,...review[i],iss('option_repaired','استُبدل مشتت وأُعيد التدقيق.','minor')];});}
    }catch(_){/* keep the original rejection */}}
    // ...and a question refused ONLY for its options (several weak ones, or a test-wise cue that sits in them): its three wrong options are written again, then checked
    const all3=[];items.forEach((it,k)=>{const r=vr.v[it.id],hard=res[k].filter(x=>x.severity==='decisive');if(it.noRepair||!r||!hard.length||decisive(exp[k])||todo.some(t=>t.k===k)||res[k].some(x=>x.code==='option_repaired'))return;
      if(hard.every(x=>x.code==='weak_options'||(x.code==='testwise_cue'&&OPT_CUES.has(String(r.cue||'')))))all3.push({it,k,problems:hard.map(x=>[x.code,x.message])});});
    for(let off=0;off<all3.length;off+=6){const batch=all3.slice(off,off+6);try{
      const fixed=await rewriteOptions(llm,batch.map(({it,problems})=>({id:it.id,c:it.c,problems})),pages);const changed=[];
      batch.forEach((row,j)=>{const c=fixed[j];if(!c)return;const safety=validateQ(c,{pages,field:st.field,language:st.language,sourceAr:arRatio(Object.values(pages).join(' '))>.4,allowExternal:st.external_mode==='supplement'});if(!decisive(safety))changed.push({row,item:{...row.it,c},safety});});
      if(changed.length){const repaired=new Set(changed.map(v=>v.item.id)),rest=items.filter(it=>!repaired.has(it.id)).map((it,i)=>({n:'peer_'+i,purpose:it.c.purpose,stem:it.c.stem,type:it.c.qtype,key:it.c.options[it.c.correct_index],options:it.c.options}));const review=recheck?await recheck(changed.map(v=>({...v.item,noRepair:true})),pages,accepted.concat(rest)):await llmCheckBatch(llm,changed.map(v=>v.item),pages,st,accepted.concat(rest),false);
        changed.forEach(({row,item,safety},i)=>{if(decisive(review[i]))return;row.it.c.options=item.c.options;row.it.c.explanation=item.c.explanation;res[row.k]=[...safety,...review[i],iss('option_repaired','كُتبت المشتتات من جديد وأُعيد التدقيق.','minor')];});}
    }catch(_){/* keep the original rejection */}}
  }
  return res;
}
/* Pipelined generation (same design as backend/app/services/generator.py): each wave runs up to `concurrency` batches IN
 * PARALLEL (draft -> static validation -> batched blind verification); the merge — duplicate/leak checks against what is
 * already accepted — is sequential, so acceptance order is deterministic. Rejected slots get one retry round. */
async function generate(llm, plan, pagesList, st, progress, opts = {}) {
  const width = Math.max(1, opts.concurrency || 1); const base = opts.base || [];       // base = questions already accepted by earlier rounds (context for duplicates, never returned)
  const pagePositions = new Map(pagesList.map((p,i) => [p.ref, i + 1]));
  const multipleDocuments = new Set(pagesList.map(p => String(p.ref).replace(/p\d+$/i, ''))).size > 1;
  const pages = Object.fromEntries(pagesList.map((p) => [p.ref, p.text])); const ctx = { pages, field: st.field, language: st.language, allowExternal: st.external_mode === 'supplement', sourceAr: arRatio(pagesList.slice(0, 10).map((p) => p.text).join(' ')) > .4 };
  const acc = [], dropped = [], stats = { drafted: 0, rejected_validation: 0, rejected_verifier: 0, rejected_duplicate: 0, rejected_leak: 0, unwritable: 0, retries: 0 }, fb = {};
  // the last draft of each slot that was refused, short (the owner's review reads what was refused and why, not only the reason)
  const drafts = {}, stemOf = (slot) => { const x = base.concat(acc).find((y) => y.slot === slot) || checking.get(slot); return x ? String(x.stem || '').slice(0, 200) : null; };
  const brief = (c, codes) => ({ stem: String(c.stem || '').slice(0, 400), options: (c.options || []).map((o) => String(o).slice(0, 160)), key: c.correct_index, codes: (codes || []).slice(0, 6),
    quote: String(((c.evidence || [])[0] || {}).quote || '').slice(0, 220), page: ((c.evidence || [])[0] || {}).page || null, explanation: String(c.explanation || '').slice(0, 300),
    ...(c._partner != null ? { partner: c._partner, partner_stem: stemOf(c._partner) } : {}) });      // (partner: the question it repeats or whose answer it gives away)
  let pending = plan.slots.slice();
  const tries = {}, early = new Set(); let okSeen = 0;
  // (the development track) how each suggested form fared on its FIRST attempt: written as suggested and passed every check, or failed - and why. A retry (with its
  // feedback), a reinforcement slot (its angle steers the form) and a failure of the checking service itself say nothing about the form, and are not recorded.
  const outcomes = [], seenOut = new Set(), why = {};      /* why: what refused each slot last - the checks' own codes, or 'unfit' when Claude declined to write it (the caller tells unusable text from a fixable miss) */
  const outcome = (s, c, ok, fams) => { if(opts.event)opts.event(s.slot,ok?'accepted':((fams||[])[0]||'rejected')); if (ok) delete why[s.slot]; else why[s.slot] = (fams || []).filter(Boolean); if (seenOut.has(s.slot)) return; seenOut.add(s.slot); const f = (AI_FORMS[s.qtype] || []).indexOf(s.shape); if (s.extra || f < 0) return;
    if (c && c.switched) { ok = false; fams = ['unfit']; }      // Claude wrote another form or type: the suggested one did not fit these pages
    const fm = [...new Set((fams || []).filter(Boolean))]; if (!ok && !fm.length) return; outcomes.push({ type: s.qtype, form: f, ok: !!ok, fams: ok ? [] : fm }); };
  const pagesN = Object.values(pages).map(norm); const commonCache = new Map();
  const common = (k) => { if (!commonCache.has(k)) commonCache.set(k, pagesN.filter((t) => t.includes(k)).length >= Math.max(3, Math.ceil(pagesN.length * 0.15))); return commonCache.get(k); }; common.expand = abbrExpander(Object.values(pages));      // (pipeline) how often each slot was sent back, which were sent back early, how many passed so far
  const merge = (batch, a, b) => ({ batch, error: null, errBatches: [...(a.errBatches || []), ...(b.errBatches || [])], unwritable: [...a.unwritable, ...b.unwritable], rejected: [...a.rejected, ...b.rejected], survivors: [...a.survivors, ...b.survivors], checks: { ...a.checks, ...b.checks } });
  // CHECKS OF NEIGHBOURING BATCHES TOGETHER: batches written side by side finish together; their questions are checked in one blind-solve request and one explanation
  // request (the same checks, the same rules - only fewer, slightly longer requests), so the checks of a whole round fit the lanes at once instead of queueing behind each other.
  let genActive = 0; let CHECK_MIN = 8; let queue = []; let timer = null; let coalesce = false;      // only when the round's checks would not fit the lanes at once
  // ...but never one long request for a whole round: a shared check takes at most CHECK_MAX questions (a real-time run checked 22 in one request - 33 s, the round's
  // slowest part); what was queued is sent as several requests side by side
  // AN ACCOUNT THAT ANSWERS FEW AT ONCE (opts.served, measured by the host: 2 on the real account) is busy all the time: what costs there is each request's own
  // fixed part (reading its pages, starting its answer - about 4 s of a writing request in the real timings, whatever it writes), not how long one request
  // takes. So there, fewer and fuller requests: up to 8 questions written in one request (each batch sized so that the round is about `served` requests deep)
  // and up to 16 checked in one - the same prompts, the same checks.
  const few = opts.served > 0 && opts.served <= 3, BS_MAX = few ? 8 : 5;
  const CHECK_MAX = few ? 16 : 10;
  // ...and in a BIG round (30 questions or more) a check waits for its neighbours longer - up to 12 questions, 10 s - while something is still being written: each
  // check request has its own fixed part, and with that much to write the account is busy anyway (measured: a 50-question quiz 8% sooner). A smaller round keeps 8 and
  // the caller's wait - there the account has room and the wait would only delay the next round (a 20-question quiz was 5% slower with it); the last checks go at once.
  const bigRound = few && (opts.want || plan.slots.length) >= 30; if (bigRound) CHECK_MIN = 12; const checkWait = bigRound ? Math.max(10000, opts.checkWaitMs || 0) : (opts.checkWaitMs || 2500);
  const send = (groups) => { const items = groups.flatMap((g) => g.items); const pgs = {}; const ct0 = Date.now(), rechecked = items.filter((it) => it.noRepair).length;      // (rechecked: questions whose options were repaired, checked again here)
    for (const g of groups) for (const [r, t] of Object.entries(g.pgs)) if (!pgs[r]) pgs[r] = t; else if(!pgs[r].includes(t))pgs[r]+='\n…\n'+t;      // every page of every group (check() keeps a shared request within MERGED_PAGES)
    llmCheckBatch(llm, items, pgs, st, [...new Map(groups.flatMap(g=>g.accepted).map(x=>[x.stem+'|'+x.key,x])).values()].slice(-60).map((x,i)=>({...x,n:i+1})), true, few ? (its, pg, acc) => check(its, pg, acc, 1) : null).finally(() => { if (opts.onRequest) try { opts.onRequest({ k: 'c', n: items.length, rechecked, t0: ct0, t1: Date.now() }); } catch (_) { /* diagnostics only */ } }).then((checks) => { let i = 0; for (const g of groups) { g.done(checks.slice(i, i + g.items.length)); i += g.items.length; } },
      (e) => groups.forEach((g) => g.fail(e))); };
  const flush = () => { if (timer) { clearTimeout(timer); timer = null; } if (!queue.length) return; const groups = queue; queue = [];
    let pack = [], n = 0; for (const g of groups) { if (pack.length && n + g.items.length > CHECK_MAX) { send(pack); pack = []; n = 0; } pack.push(g); n += g.items.length; } if (pack.length) send(pack); };
  const MERGED_PAGES = few ? 20 : 14;      // a shared check request carries the source pages of all its questions - never fewer: a group that would not fit is checked on its own
  const check = (items, pgs, accepted, sc) => new Promise((done, fail) => { if (queue.length) { const u = new Set(queue.flatMap((g) => Object.keys(g.pgs))); Object.keys(pgs).forEach((r) => u.add(r)); if (u.size > MERGED_PAGES) flush(); }
    queue.push({ items, pgs, accepted, sc, done, fail });
    // (A PAGE IN THE BACKGROUND: a browser holds its timers - Chrome runs them once a minute in a hidden tab. A real 50-question quiz made in a hidden tab began 19 of its
    // 37 checks 10-37 s after their questions were written, waiting for this short wait. Hidden, a check goes at once.)
    const n = queue.reduce((x, g) => x + g.items.length, 0); if (!coalesce || n >= CHECK_MIN || genActive === 0 || tabHidden()) flush(); else if (!timer) timer = setTimeout(flush, checkWait); });      // checkWaitMs: an account that answers two at once loses nothing by waiting for the next batch (see api-core)
  const genEnded = () => { genActive--; if (genActive === 0) Promise.resolve().then(flush); };      // (deferred - the batch that just ended joins first - but by no timer: see tabHidden)      // deferred: the batch that just ended joins the group first (its own check is queued right after)
  let roundSlots = [];      // the slots of the round being written (see alongside)
  const reservation=new Map();
  // ONE FACT PER SLOT (the repair kit's «fact card»): each slot of this round is pointed at a sentence of its pages no other slot of the round holds - and, in a
  // later round, not a sentence an accepted question already quotes (a top-up slot sent back to the first sentence of its slide met the same fact again)
  if(opts.aiOnly){const taken=new Set();const askedQ=base.flatMap(c=>(c.evidence||[]).map(e=>norm(e.quote||''))).filter(q=>q.length>=12);
    const asked=t=>{const n=norm(t);return askedQ.some(q=>n.includes(q.slice(0,40))||q.includes(n.slice(0,40)));};
    const askedPt=p=>{const ws=[...new Set(norm(p).split(/\s+/).filter(w=>w.length>=4))];if(ws.length<2)return false;return base.some(c=>{const t=norm([c.stem,(c.options||[])[c.correct_index],...(c.evidence||[]).map(e=>e.quote)].join(' '));return ws.filter(w=>t.includes(w)).length>=Math.ceil(ws.length*0.6);});};
    for(const s of plan.slots){const choices=(s.pages||[]).flatMap(r=>String(pages[r]||'').split(/\n+|(?<=[.!?؟])\s+/u).slice(1).filter(t=>t.trim().split(/\s+/).length>=5&&t.length<=220).map(t=>t.trim()));
      const pt=st.coordinator?(s.points||[]).find(t=>!taken.has(norm(t))&&!askedPt(t)):null;      // («نظرة المنسق»: the point the coordinator most likely asks)
      const t=pt||choices.find(t=>!taken.has(norm(t))&&!asked(t));if(t){taken.add(norm(t));reservation.set(s.slot,t);}}}
  // THE BAR WHILE THE QUESTIONS ARE WRITTEN (the caller keeps it from going back - see jobSet in api-core): the share of the WORK done - the drafts written, those
  // being written by the time their request has taken against how long this quiz's writing requests take (before the first answer: 20 s) - against the drafts the
  // quiz will need: what is still missing, divided by the share of drafts the checks pass (this quiz's own once it has 8 drafts; before, a third - 11 real quizzes:
  // 2-4 drafts a question). A quiz's time follows its drafts (a real account is busy the whole time), so the bar moves with the time, from the first second; and it
  // reaches its end only with the questions accepted (what is being written fills at most 90% of what is missing).
  // (a draft's check is its other part of the work: about 0.7 of its writing on a real account - a blind solve and an explanation check, 2 s a question against ~2.5 s
  // written in a full request - counted by the time it has taken against how long this quiz's checks take, before the first one: 12 s)
  const writing = new Set(); let wAvg = 0, cAvg = 0; const CK = 0.7;
  const madeShare = () => { const now = Date.now(), ew = wAvg || 20000, ec = cAvg || 12000, need = Math.max(1, want || plan.slots.length);
    let w = 0; for (const x of writing) w += x.n * Math.min(0.95, (now - x.t0) / ew);
    let ck = 0; for (const c of checking.values()) ck += 1 + CK * Math.min(0.95, c._ckAt ? (now - c._ckAt) / ec : 0);
    const got = Math.min(acc.length, need), drafts = stats.drafted, pass = drafts >= 8 && got > 0 ? Math.max(0.15, got / drafts) : 1 / 3;
    const toDo = Math.max(0, need - got - (checking.size + w) * pass) / pass, made = drafts * (1 + CK) + w + ck, fa = got / need;
    return Math.max(fa, Math.min(made / Math.max(1e-9, made + toDo * (1 + CK)), fa + 0.9 * (1 - fa))); };
  const checking = new Map();      // slot -> a draft that passed the static checks and is being checked (the writers of the next batches see it; see ctxOf)
  const work = async (batch, known, k = 1) => {
    const sc = Math.min(k, scaleOf(llm));                       // how much of a full-size request the endpoint that will serve this can take
    const res = { batch, error: null, errBatches: [], unwritable: [], rejected: [], survivors: [], checks: {} };
    const budget = Math.max(2500, Math.round(8000 * Math.max(3, batch.length) * sc)), per = Math.max(1200, Math.round(6000 * sc));      // room for every slot's pages, also in a batch of 5
    const wt = (r) => (opts.writerText && opts.writerText(r)) || pages[r];      // the writer's copy: headings and labels marked (never quoted - see readForAI in api-core)
    const pg = {}; let used = 0; batch.forEach((s) => s.pages.forEach((r) => { if (pages[r] && !pg[r] && used + Math.min(per, pages[r].length) <= budget) { pg[r] = wt(r).slice(0, per); used += pg[r].length; } }));
    if (opts.sectionPages) batch.forEach((s) => (opts.sectionPages[s.section_key] || []).forEach((r) => { if (pages[r] && !pg[r] && used + Math.min(per, pages[r].length) <= budget) { pg[r] = wt(r).slice(0, per); used += pg[r].length; } }));      // then the rest of each slot's section
    // CROSS-REQUEST REPEATS: the requests of a round are written side by side and blind to one another - a real quiz lost 7 of its 47 drafts to the reviewer as
    // repeats of each other. Each request is told what the others are asking (section, type, objective): another writer takes those points
    const alongside = sc >= 1 ? (roundSlots || []).filter((x) => !batch.includes(x)).map((x) => ({ section: x.section || undefined, type: x.qtype, objective: String(x.objective || '').slice(0, 120) })) : [];      // (a provider that takes only small requests: left out, the request keeps its size)
    // WHAT THE OTHERS ASKED, WITH THEIR KEYS: a real quiz lost 32 of its 112 drafts (CVS1: 125 of 208) to «gives away another question's answer» or «repeats another
    // question» - each lost draft cost a write, two checks and a retry, the biggest waste of the quiz. The writer saw the stems of the accepted questions only, never their
    // keys, and nothing of the questions written just before it and still being checked; it now sees both (stem + key), and keeps its stems and true options off them
    const ctxOf = (a) => ({ purpose: a.purpose, stem: String(a.stem).slice(0, 160), type: a.qtype, ...(sc >= 0.6 && a.options && a.options[a.correct_index] ? { key: String(a.options[a.correct_index]).slice(0, 100) } : {}) });
    const inCheck = sc >= 0.6 ? [...checking.values()].filter((c) => !batch.some((s) => s.slot === c.slot)).slice(-20).map(ctxOf) : [];
    const plannedBatch=batch.map(slot=>reservation.has(slot.slot)?{...slot,objective:String(slot.objective||'')+' | Focus on this source point: '+reservation.get(slot.slot)}:slot);
    let history=nearFirst(known,Math.max(6,Math.round(40*sc)),new Set(batch.flatMap((x)=>x.pages||[])),new Set(batch.map((x)=>x.section_key).filter(Boolean))).map(ctxOf).concat(inCheck),near=alongside;
    let [sys,pr]=P.generate(plannedBatch,pg,st,history,fb,sc<0.6,near);
    if(sc<0.6){while(sys.length+pr.length+48>8800&&(history.length||near.length)){if(near.length)near=near.slice(0,Math.floor(near.length/2));else history=history.slice(Math.max(1,Math.ceil(history.length/2)));[sys,pr]=P.generate(plannedBatch,pg,st,history,fb,true,near);}} let resp;      // a small provider: the compact prompt
    genActive++; const wk = { n: batch.length, t0: Date.now() }; writing.add(wk);
    // (the owner's diagnostics: every writing request - how many questions, written for the first time or again - see opts.onRequest)
    const said = (ok) => { if (opts.onRequest) try { opts.onRequest({ k: 'w', n: batch.length, again: !!batch.retry || batch.some((x) => (tries[x.slot] || 0) > 0), t0: wk.t0, t1: Date.now(), ok }); } catch (_) { /* diagnostics only */ } };
    try { resp = await llm.json('generate', sys, pr); writing.delete(wk); said(true); const took = Date.now() - wk.t0; wAvg = wAvg ? 0.7 * wAvg + 0.3 * took : took; genEnded(); }
    catch (e) { writing.delete(wk); said(false); genEnded();
      if (isTooLarge(e)) {                                       // the provider refused this size: two smaller batches, or (one slot) shorter pages
        if (batch.length > 1) { const mid = Math.ceil(batch.length / 2); const a = await work(batch.slice(0, mid), known, sc), b = await work(batch.slice(mid), known, sc); return merge(batch, a, b); }
        if (sc > 0.15) return work(batch, known, sc / 2);
      }
      res.errBatches.push({ batch, error: e }); return res; }
    const bySlot = Object.fromEntries((resp.questions || []).map((q) => [q.slot, q])); const fixList = [];
    for (const s of batch) { const raw = bySlot[s.slot];
      if (!raw || raw.unwritable_reason) { res.unwritable.push([s, raw ? 'المولّد رفض كتابة السؤال: ' + raw.unwritable_reason : 'لم يُرجع المولّد سؤالًا لهذه الخانة.']); continue; }
      const c = { slot: s.slot, qtype: ORDER.includes(raw.type) ? raw.type : s.qtype, task: s.task,      /* the type the model actually wrote (it may adapt it to the pages) */ objective: s.objective, objective_id: s.objective_id, section_key: s.section_key || '', ai_form: String(formText(ORDER.includes(raw.type) ? raw.type : s.qtype, raw.form) || s.shape || '').slice(0, 160), difficulty: s.difficulty, stem: cleanStem(raw.stem), options: (raw.options || []).map((o) => String(o).trim()),
        correct_index: Number.isInteger(raw.correct_index) ? raw.correct_index : -1, explanation: String(raw.explanation || '').trim(), key_point: String(raw.key_point || '').replace(/\s+/g, ' ').trim().slice(0, 240), purpose: String(raw.purpose || '').trim(), reasoning_pattern: raw.reasoning_pattern || '',
        evidence: (raw.evidence || []).map((e) => ({ page: e.page, quote: String(e.quote || '').trim() })), uses_external: !!raw.uses_external, extra: !!s.extra, variant: s.variant || 0, angle: s.angle || null, pk: pageKey(s.pages) };
      { const was = c.explanation; c.explanation = placeRefs(was, c.options, c.qtype); if (c.explanation !== was) stats.place_named = (stats.place_named || 0) + 1; const mf = metaFree(c.explanation); if (mf !== c.explanation && mf.length >= 25) { c.explanation = mf; stats.meta_cut = (stats.meta_cut || 0) + 1; } }      // an option named by its place: its own words instead (see placeRefs)
      if(c.evidence.length){const refs=c.evidence.map(e=>e.page).filter(ref=>pagePositions.has(ref));if(refs.length)c.pk=multipleDocuments?Math.min(...refs.map(ref=>pagePositions.get(ref))):pageKey(refs);}
      const fi = (AI_FORMS[s.qtype] || []).indexOf(s.shape), used = c.qtype === s.qtype ? formIndex(c.qtype, raw.form) : -1;      // (the development track) the suggested form, and the one Claude says it wrote
      c.switched = fi >= 0 && (c.qtype !== s.qtype || (used >= 0 && used !== fi));
      const v = validateQ(c, ctx);const firstWords=t=>norm(t).split(' ').slice(0,4).join(' ');if(opts.aiOnly&&/^(?:a student claims|a student states|يدعي طالب|يزعم طالب)/u.test(norm(c.stem))&&known.some(x=>firstWords(x.stem)===firstWords(c.stem)))v.push(iss('repeated_frame','أسلوب الادعاء نفسه تكرر؛ غيّر زاوية السؤال.','minor'));
      // ITS OWN SLIDE: the plan aims each question at a slide, but the writer sees every page of the batch and wrote from the richest (a real quiz put eight
      // questions on one slide of disease phases, three of them twice the same fact) - a question that quotes none of its slot's pages is written again there
      // ...unless its page is in the slot's own section and not yet asked twice: the question is sound and the section is still the one planned (written again it cost
      // a whole question for nothing - 7 of 146 drafts of a real quiz); a page already asked twice, or another section, is written again as before
      if (s.pages && s.pages.length && c.evidence.length && !c.evidence.some((e) => s.pages.includes(e.page))) { const ps = opts.pageSection || {}, sk = s.section_key || '', others = known.concat([...checking.values()]);
        const load = (r) => others.filter((x) => (x.evidence || []).some((e) => e.page === r)).length;
        if (sk && c.evidence.every((e) => ps[e.page] === sk && load(e.page) < 2)) stats.off_slot_kept = (stats.off_slot_kept || 0) + 1; else v.push(iss('evidence_off_slot', `Write this question from its own cited page(s) only: ${s.pages.join(', ')}.`)); }
      if (opts.evidenceCheck) { let why = opts.evidenceCheck(c);
        // A QUOTE THAT STRAYS out of the approved part of its slide (a heading or a label run into the sentence - 22 of 146 drafts of a real quiz were written again
        // for it alone) is moved onto the approved sentence it was taken from, when one holds most of it; the question itself is unchanged and checked as any other
        if (why && opts.evidenceFix) { const was = c.evidence.map((e) => ({ ...e })); if (opts.evidenceFix(c) && c.evidence.every((e) => quoteIn(e.quote, pages[e.page]))) why = opts.evidenceCheck(c); if (why) c.evidence = was; else stats.evidence_fixed = (stats.evidence_fixed || 0) + 1; }
        if (why) v.push(iss('owner_evidence', why)); } let d;
      if (decisive(v) && llm.repairWeakOptions && v.filter((i) => i.severity === 'decisive').every((i) => OPT_FIX.has(i.code))) fixList.push([s, c, v]);      // (its options only: written again below)
      else if (decisive(v)) { v.filter(i=>i.severity==='decisive').forEach(i=>{stats['rej_'+i.code]=(stats['rej_'+i.code]||0)+1;}); const dv = v.filter((i) => i.severity === 'decisive'); res.rejected.push([s, 'rejected_validation', dv.map((i) => i.message), dv.map(famOf), c, dv.map((i) => i.code)]); }
      else if ((d = dupOf(c, known, c.extra)) != null && ((c._partner = d), true)) res.rejected.push([s, 'rejected_duplicate', [`مكرر للسؤال ${d}: ${c.extra ? 'غيّر الحقيقة المسؤول عنها أو اتجاه السؤال (لا نسخة بصياغة أخرى).' : 'غيّر الحقيقة المقيسة وطريقة الاستدلال.'}`], ['repeat'], c]);
      else if ((d = leaks(c, known, c.extra, common, opts.giveOK)) != null && ((c._partner = d), true)) res.rejected.push([s, 'rejected_leak', [`يكشف إجابة سؤال آخر (${d}). أعد الصياغة.`], ['repeat'], c]);
      else res.survivors.push([s, c, v]); }
    if (fixList.length) { let fixed = []; try { fixed = await rewriteOptions(llm, fixList.map(([s, c, v]) => ({ id: 'q' + s.slot, c, problems: v.filter((i) => i.severity === 'decisive').map((i) => [i.code, i.message]) })), pages); } catch (_) { fixed = []; }
      fixList.forEach(([s, c, v], j) => { const dv = v.filter((i) => i.severity === 'decisive'), c2 = fixed[j]; const v2 = c2 ? validateQ(c2, ctx).concat(v.filter((i) => i.code === 'evidence_off_slot' || i.code === 'owner_evidence')) : null;      // (the evidence is unchanged: its own findings stand)
        if (c2 && !decisive(v2) && dupOf(c2, known, c2.extra) == null && leaks(c2, known, c2.extra, common, opts.giveOK) == null) { stats.options_rewritten = (stats.options_rewritten || 0) + 1; res.survivors.push([s, c2, v2.concat(iss('option_repaired', 'كُتبت المشتتات من جديد وأُعيد التدقيق.', 'minor'))]); }
        else { dv.forEach((i) => { stats['rej_' + i.code] = (stats['rej_' + i.code] || 0) + 1; }); res.rejected.push([s, 'rejected_validation', dv.map((i) => i.message), dv.map(famOf), c, dv.map((i) => i.code)]); } }); }
    res.survivors.forEach(([s, c]) => { c._ckAt = Date.now(); checking.set(s.slot, c); });      // (seen by the writers of the next batches while it is checked)
    if (res.survivors.length) {
      const items = res.survivors.map(([s, c]) => ({ id: 'q' + s.slot, c, s, giveOK: !!opts.giveOK })); const pgs = {};
      const limit=Math.max(1500,Math.round(5000*sc)), refsMax=Math.max(2,Math.round(10*sc));
      const quotes=new Map();for(const it of items)for(const e of it.c.evidence){if(pages[e.page]){if(!quotes.has(e.page))quotes.set(e.page,new Set());quotes.get(e.page).add(e.quote);}}
      for(const [ref,qs] of quotes){const text=pages[ref];if(text.length<=limit){pgs[ref]=text;continue;}
        const snippets=[];for(const quote of qs){const at=text.indexOf(quote);if(at>=0)snippets.push(text.slice(Math.max(0,at-160),at+quote.length+160));else {const terms=[...new Set(toks(quote))].filter(x=>x.length>=4),low=text.toLowerCase();let best=null,bestScore=0;
            for(const term of terms.slice(0,12)){let at=low.indexOf(term),n=0;while(at>=0&&n++<6){const start=Math.max(0,at-180),slice=text.slice(start,start+Math.max(520,quote.length+360)),score=terms.filter(t=>norm(slice).includes(t)).length;
              if(score>bestScore){best=slice;bestScore=score;}at=low.indexOf(term,at+term.length);}}if(best)snippets.push(best);}}
        pgs[ref]=snippets.length?snippets.join(' … '):text.slice(0,limit);}
      for(const it of items)for(const r of it.s.pages){if(pages[r]&&!pgs[r]&&Object.keys(pgs).length<refsMax)pgs[r]=pages[r].slice(0,limit);}
      if(sc>=0.6){const terms=[...new Set(items.flatMap(it=>it.c.options.filter((o,i)=>i!==it.c.correct_index&&o.length>=6&&o.length<=80)).map(norm))];
        let extras=0;for(const [r,t] of Object.entries(pages)){if(extras===2||Object.keys(pgs).length>=refsMax)break;if(pgs[r])continue;
          const low=t.toLowerCase();const found=terms.find(v=>low.includes(v));if(found){const at=low.indexOf(found);pgs[r]=t.slice(Math.max(0,at-150),at+found.length+150);extras++;}}
        subjectPages(items,pages,pgs,Math.max(2,Math.round(4*sc)));}
      const accepted = nearFirst(known, sc >= 1 ? 40 : Math.max(6, Math.round(40 * sc)), new Set(items.flatMap((it) => (it.c.evidence || []).map((e) => e.page).concat(it.s.pages || []))), new Set(items.map((it) => it.s.section_key || it.c.section_key).filter(Boolean))).map((a, i) => ({ n: i + 1, purpose: a.purpose, stem: String(a.stem).slice(0, 160), type: a.qtype, key: String(a.options[a.correct_index] || '').slice(0, 120), ...(sc >= 0.6 ? { options: a.options.map((o) => String(o).slice(0, 90)) } : {}) }));      // (a provider that takes small requests: fewer accepted questions, their keys without the options - as its pages are shortened)      // (its key and options: the check finds an answer another question gives away)
      const checks = await check(items, pgs, accepted, sc); items.forEach((it, k) => (res.checks[it.id] = checks[k]));
    }
    return res;
  };
  const want = opts.want || 0;
  let tAttempt = Date.now();
  for (let attempt = 1; attempt <= (opts.oneRound ? 1 : 2) && pending.length; attempt++) {      // oneRound: the development track measures first attempts only
    tAttempt = Date.now();
    if (attempt === 2 && want) {                     // the count is already met (the round asked for a few more than needed): no second round; otherwise retry only what is missing (+ a margin), planned slots first
      // ...unless a section of the plan is still without a question: the quiz covers the whole lecture, so its slots are retried, or replaced IN that section
      const miss = opts.uncovered ? opts.uncovered(acc) : new Set(); const inMiss = (x) => miss.has(x.section_key || '');
      const dl = typeof opts.deadline === 'function' ? opts.deadline() : opts.deadline, hard = typeof opts.hardDeadline === 'function' ? opts.hardDeadline() : opts.hardDeadline;
      // THE COUNT IS NEVER CUT BY THE CLOCK (Claude only): a real 50-question quiz on a slow day ended at 21 because its first round ran past 100 s and this retry round
      // (33 slots) was skipped. Past the time, a round runs only for questions still missing - a section still uncovered waits for no one - and never past the hard limit
      if ((acc.length >= want && (!miss.size || (!opts.aiOnly && dl && Date.now() > dl))) || (dl && Date.now() > dl && !opts.aiOnly) || (hard && Date.now() > hard)) break;      // (Claude only: a section with text still unasked is retried whatever the time; the web edition finishes a short count locally)
      if(opts.aiOnly && acc.length>=want && dl && Date.now()>=dl) break;
      // A PART ALREADY ASKED OUT (see generateToCount: three of its drafts refused only for asking what accepted questions ask) is not written a third time in this
      // round: its slots go, and the refill below gives the round other parts of the lecture - a section still without a question keeps its slots
      if (opts.askedOut) { const out = pending.filter((x) => !inMiss(x) && opts.askedOut(x.objective_id)); if (out.length) { out.forEach((x) => dropped.push({ slot: x.slot, qtype: x.qtype, reasons: fb[x.slot] || ['فشل التحقق'], final: true })); pending = pending.filter((x) => !out.includes(x)); stats.asked_out_slots = (stats.asked_out_slots || 0) + out.length; } }
      const need = Math.max(0, want - acc.length), keep = need ? Math.max(need + Math.min(4, Math.ceil(need * .3)), Math.min(width, 2 * need + 1)) : 0;      // one question per request, side by side: asking a few more costs no time and spares a third round
      const drop = (list) => list.forEach((x) => dropped.push({ slot: x.slot, qtype: x.qtype, reasons: fb[x.slot] || ['فشل التحقق'], final: true }));
      if (!need) { drop(pending.filter((x) => !inMiss(x))); pending = pending.filter(inMiss); }
      if (opts.refill && (pending.length < keep || miss.size)) { const add = opts.refill(Math.max(0, keep - pending.length), acc, pending); pending.push(...add); }      // what round 1 could not write is replaced IN this round (not in a third one after it)
      const cap = keep + pending.filter(inMiss).length;
      if (pending.length > cap) { const order = pending.slice().sort((a, b) => (inMiss(a) ? 0 : 1) - (inMiss(b) ? 0 : 1) || (a.extra ? 1 : 0) - (b.extra ? 1 : 0) || a.slot - b.slot); const skip = new Set(order.slice(cap)); pending = pending.filter((x) => !skip.has(x)); drop([...skip]); }
    }
    // batch size: the SMALLEST that lets the whole round be written at once by the lanes (3-5 slots; a model's answer time grows with what it writes in one request);
    // the retry round, small by design, one question per request while the lanes allow it, so that it ends quickly
    if (attempt === 2) pending.forEach((x) => { tries[x.slot] = (tries[x.slot] || 0) + 1; });
    const bs = Math.max(1, Math.round(Math.min(BS_MAX, Math.max(attempt === 1 ? 3 : 1, Math.ceil(pending.length / (few ? Math.min(width, opts.served) : width)))) * scaleOf(llm))); const batches = packBySection(pending, bs); roundSlots = batches.flat(); pending = []; coalesce = scaleOf(llm) >= 1 && (few || 2 * batches.length > width);      /* (an account that answers few at once is always busy: a check request saved is worth the short wait - retries included) */      /* a provider that takes full-size requests only (a small one gets its checks as before) */ CHECK_MIN = Math.min(CHECK_MAX, Math.max(6, Math.ceil(batches.reduce((n, b) => n + b.length, 0) / Math.max(1, Math.floor(width / 2)))));      // one verify + one explanation request per group: the round's checks fit the lanes at once
    // A ROLLING pool: as soon as one of the `width` lanes finishes a batch it takes the next one (a wave used to wait for its slowest batch). Results are merged strictly in batch order
    // (a finished batch waits until the ones before it have been merged), so the questions accepted - and their order - do not depend on which call happened to be quicker.
    const results = new Array(batches.length); let next = 0, merged = 0, inflight = 0; const waiters = []; const wake = () => { while (waiters.length) waiters.shift()(); }; let pool = [];      // (what was sent back, waiting to be written again - see toQueue)
    const pipe = !!opts.pipeline && attempt === 1;
    // a slot already sent back early is not queued again at merge time; a slot rejected a second time is final (attempt 2 handles the rest, as before)
    let fromRetry = false;      // set while the result of a batch that was itself sent back is merged
    const repeated = (s, fams) => { if (opts.onRepeat && fams && fams.length && fams.every((f) => f === 'repeat')) try { opts.onRepeat(s.objective_id, s.qtype); } catch (_) { /* guidance only */ } };      // a draft refused only for asking what accepted questions ask (see generateToCount)
    const requeue = (s, atMerge) => { if (pipe && early.has(s.slot) && !atMerge && !fromRetry) return; if (tries[s.slot] >= 2) { dropped.push({ slot: s.slot, qtype: s.qtype, reasons: fb[s.slot] || ['فشل التحقق'], final: true }); return; } pending.push(s); };
    const mergeOne = (res) => { fromRetry = !!(res.batch && res.batch.retry); (res.survivors || []).forEach(([s]) => { const c = checking.get(s.slot); if (c && c._ckAt) { const took = Date.now() - c._ckAt; cAvg = cAvg ? 0.7 * cAvg + 0.3 * took : took; delete c._ckAt; } checking.delete(s.slot); });
      for (const eb of res.errBatches || []) eb.batch.forEach((s) => { seenOut.add(s.slot); dropped.push({ slot: s.slot, qtype: s.qtype, reasons: ['خطأ في خدمة التوليد: ' + (eb.error.message || eb.error)], final: true }); });
      stats.drafted += res.survivors.length + res.rejected.length;
      for (const [s, reason] of res.unwritable) { stats.unwritable++; outcome(s, null, false, ['unfit']); if (opts.onRefused && !res.refusalsNoted) opts.onRefused(s.objective_id, s.qtype, reason); if (!early.has(s.slot)) dropped.push({ slot: s.slot, qtype: s.qtype, final: true, reasons: [reason] }); else dropped.push({ slot: s.slot, qtype: s.qtype, final: true, replaced: true, reasons: [reason] }); }
      for (const [s, key, msgs, fams, c, codes] of res.rejected) { stats[key]++; outcome(s, c, false, fams); why[s.slot] = codes || [key]; fb[s.slot] = msgs; if (c) drafts[s.slot] = brief(c, codes || [key]); repeated(s, fams);
        // AN ORDERING THAT FAILED ITS FORMAT is written as another type (the same slot was written again and again as an ordering: 11 of 146 drafts in a real quiz) - once
        // its first attempt is recorded, so what the forms learn still reads «sequence»
        if (c && c.qtype === 'sequence' && (codes || []).some((x) => /^sequence_/.test(x))) { s.qtype = 'mechanisms'; s.shape = (AI_FORMS.mechanisms || [])[0]; delete s.form_tip; fb[s.slot] = msgs.concat('Write this slot as a mechanisms question (cause and effect, a step and its purpose), not an ordering.'); stats.sequence_switched = (stats.sequence_switched || 0) + 1; }
        requeue(s); }
      for (const [s, c, v] of res.survivors) { const vi = res.checks['q' + s.slot] || [];
        if (decisive(vi)) { stats.rejected_verifier++; const dv = vi.filter((x) => x.severity === 'decisive'); dv.forEach((x) => { stats['rej_' + x.code] = (stats['rej_' + x.code] || 0) + 1; }); outcome(s, c, false, dv.map(famOf)); repeated(s, dv.map(famOf)); why[s.slot] = dv.map((x) => x.code); drafts[s.slot] = brief(c, why[s.slot]); fb[s.slot] = dv.map((x) => x.message); requeue(s); }
        else if ((c._partner = dupOf(c, base.concat(acc), c.extra) ?? leaks(c, base.concat(acc), c.extra, common, opts.giveOK)) != null) { stats.rejected_duplicate++; outcome(s, c, false, ['repeat']); repeated(s, ['repeat']); drafts[s.slot] = brief(c, ['repeat']); fb[s.slot] = ['تعارض مع سؤال معتمد في الدفعة نفسها.']; requeue(s, true); }
        else { const fx = vi.find((x) => x.fix); if (fx) c.explanation = fx.fix; c.issues = v.concat(vi).map((x) => (x.fix ? { code: x.code, message: x.message, severity: x.severity } : x)); if (placeRef(c.explanation)) { c.issues.push(iss('explanation_place', 'التفسير يسمّي خيارًا بموضعه، والخيارات تُعرض بترتيب آخر لكل طالب.', 'minor')); stats.place_left = (stats.place_left || 0) + 1; } outcome(s, c, true, []); acc.push(c); if (opts.onAccept) opts.onAccept(c); } }
    };
    const drain = () => { while (merged < batches.length && results[merged]) { mergeOne(results[merged]); results[merged] = null; merged++; progress(attempt === 1 ? 'drafting' : 'retrying', Math.min(100, Math.round(100 * acc.length / Math.max(1, want || plan.slots.length)))); } };
    progress(attempt === 1 ? 'drafting' : 'retrying', Math.min(100, Math.round(100 * acc.length / Math.max(1, want || plan.slots.length))));
    const sendBack = (res) => {      // (pipeline) what this batch's own checks refused goes back at once - only while the round still needs questions
      if (!pipe || res.batch?.retry || (opts.stopReason && opts.stopReason())) return; const ok = res.survivors.filter(([s]) => !decisive(res.checks['q' + s.slot] || [])).length; okSeen += ok; if (want && okSeen >= want + 2) return;
      const again = []; const note = (s, msgs) => { if ((tries[s.slot] || 0) >= 1 || early.has(s.slot)) return; tries[s.slot] = 1; early.add(s.slot); fb[s.slot] = msgs; again.push(s); };
      for (const [s, , msgs] of res.rejected) note(s, msgs);
      for (const [s] of res.survivors) { const vi = res.checks['q' + s.slot] || []; if (decisive(vi)) note(s, vi.filter((x) => x.severity === 'decisive').map((x) => x.message)); }
      if(res.unwritable.length && opts.onRefused){res.unwritable.forEach(([s,reason])=>opts.onRefused(s.objective_id,s.qtype,reason));res.refusalsNoted=true;}
      if (res.unwritable.length && opts.refill && (!want || okSeen + again.length < want + 2)) { const add = opts.refill(res.unwritable.length, acc, again, false); add.forEach((x) => { tries[x.slot] = 1; early.add(x.slot); }); again.push(...add); res.unwritable.forEach(([s]) => early.add(s.slot)); }
      if (again.length && few) { pool.push(...again); stats.early_retries = (stats.early_retries || 0) + again.length; if (pool.length >= BS_MAX) toQueue(false); wake(); }      // (see `pool`)
      else if (again.length) { const nb = packBySection(again, Math.max(1, Math.min(3, Math.ceil(again.length / width)))); nb.forEach((b) => { b.retry = true; }); batches.push(...nb); results.length = batches.length; stats.early_retries = (stats.early_retries || 0) + again.length; wake(); } };
    /* WHAT THE CHECKS SENT BACK IS WRITTEN AGAIN IN FULL REQUESTS (an account that answers few at once). Each batch's refusals used to go out at once as their own request
     * - one to three questions each: 74 writing requests for 208 drafts in a real 50-question quiz, and a writing request costs about 8 s whatever it writes (11 real
     * quizzes: 8.4 s + about 1 s a question), so most of the writing time was that fixed part, paid again and again. They now wait together in a pool that goes out
     * as one request when it is full (BS_MAX), or the moment a writer has nothing else to write - when they would have been written anyway (they went to the back of
     * the line): nothing waits longer, there are only fewer requests. The same prompt, the same feedback for each question, the same checks. */
    const toQueue = (all) => { const take = all ? pool.splice(0) : pool.splice(0, BS_MAX); if (!take.length) return; const nb = packBySection(take, Math.min(BS_MAX, take.length)); nb.forEach((b) => { b.retry = true; }); batches.push(...nb); results.length = batches.length; };
    const lane = async () => { while (true) {
      if(opts.stopReason && opts.stopReason()){stats.stop_admission=1;break;}
      if (next < batches.length) { const k = next++; inflight++; const res = await work(batches[k], base.concat(acc)); inflight--; results[k] = res; sendBack(res); drain(); wake(); continue; }
      if (pool.length) { toQueue(true); continue; }      // nothing else to write: what was sent back goes now, together
      if (!pipe || inflight === 0) break; await new Promise((r) => waiters.push(r)); } };
    const tick = typeof setInterval === 'function' ? setInterval(() => progress(attempt === 1 ? 'drafting' : 'retrying', Math.min(99, Math.round(100 * madeShare()))), 1000) : null;      // (see `madeShare`; an engine run without timers - a test's sandbox - reports at merges only)
    try { await Promise.all(Array.from({ length: Math.min(width, batches.length) }, lane)); } finally { if (tick) clearInterval(tick); } wake();
    if (pool.length) { pending.push(...pool); pool = []; }      // (a round stopped with some still waiting: the next round writes them)
    stats['round' + attempt + '_ms'] = Date.now() - tAttempt;
    if (pending.length) stats.retries += pending.length;
  }
  pending.forEach((s) => dropped.push({ slot: s.slot, qtype: s.qtype, reasons: fb[s.slot] || ['فشل التحقق'], final: true }));
  stats.last_round_ms = Date.now() - tAttempt;      // how long its last round took (a top-up round of small requests takes about as long)
  dropped.forEach((d) => { if (!d.draft && drafts[d.slot]) d.draft = drafts[d.slot]; });
  return { accepted: acc, dropped, stats, outcomes, why };
}
/* ONE STEP DEEPER than the owner's real exams (docs/EXAM-CALIBRATION.md): about DEEP of the questions add exactly one of these; the others are at the exam's level.
 * A look-alike option is always one of a balanced set (a 2x2 grid), so that no pair of twins points to the key. */
const DEEP = 0;      // was 0.4 (one step deeper on ~40%): the owner's choice since - every question at the exam's own level, clear and direct
const STEPS = { basic_recall: ['reword', 'reverse'], understanding: ['reword', 'reverse'], mechanisms: ['reword', 'reverse'], compare_contrast: ['reword', 'reverse'], best_answer: ['reword', 'reverse'],
  application: ['indirect_cue'], scenarios: ['indirect_cue'], sequence: ['near_order'] };      // (critical thinking and NOT/EXCEPT are already a step above the exam)
const STEP_TEXT = {
  reword: 'write the correct option in your own words with exactly the meaning of the lecture sentence (not copied from the slide), and word the three distractors in the same style, so that recognising the slide\'s wording is not enough. The evidence quote stays verbatim.',
  reverse: 'if the point turns on a direction, side, position, end of an order or a change (left/right, superior/inferior, anterior/posterior, outer/inner, proximal/distal, first/last, increase/decrease), make the options a balanced grid of it: the key, the key with that word reversed, and a sibling with and without the reversal (e.g. the four combinations of two direction pairs) - every option has a look-alike, so no pair points to the key. If the stem asks for one end (outermost, first, largest), one distractor is the item at the other end. If the point has no such detail, apply reword instead.',
  indirect_cue: 'the one decisive cue of the situation is described by what the lecture says it is or does, not named with the category\'s own words, so the student has to recognise it; exactly one cue decides and nothing in the situation points to another option. If the question has no situation, apply reword instead.',
  near_order: 'with four or more steps, the four options are the four combinations of two independent swaps of ADJACENT steps (the correct order; one adjacent pair swapped; a second, non-overlapping adjacent pair swapped; both swapped), so every option is one swap from two others and none stands out. With fewer than four steps, write the usual orders.' };
/* QUESTION FORMS for the AI path: for each type, its fixed forms (four, and since the calibration on the owner's real exams - docs/EXAM-CALIBRATION.md - a few more,
 * always APPENDED: the development track counts each form by its place in its list) whose options are lecture content (never descriptions of the question). Each slot is given one as a
 * SUGGESTION, rotated inside its section so a section is asked in several forms; the model reads the pages and, where a form does not fit them, takes another
 * form of the same type. Nothing here reads the lecture: the planning is Claude's (its analysis) and the lecture's own sections. */
const AI_FORMS = {
  basic_recall: ['term from its meaning (options: four terms of the same kind from this lecture)', 'complete a key statement with one decisive term blanked (options: four terms of the same kind)',
    'which item belongs to a group the lecture lists (options: one member and three items from other groups of the lecture)', 'what a named structure / item does, as stated (options: four functions named in this lecture)',
    'a member of a list the lecture gives (stages, types, roles, layers) from its distinguishing feature in other words (options: four members of that list)',
    'which two items together answer it (options: four pairs of four lecture items, each item in exactly two options)',
    'where a named structure lies / which part contains it (options: four locations or parts of this lecture)'],
  understanding: ['meaning in other words (options: four paraphrases, three of them wrong in one detail)', 'which statement about this section is true (options: four statements, three altered in one detail)',
    'what an abbreviation used in the pages stands for (options: four expansions)', 'why: which explanation of a stated point is correct (options: four explanations)',
    'what a named concept means (options: four definitions or descriptions, each of a sibling concept of this lecture)'],
  mechanisms: ['cause -> effect (options: four effects)', 'effect -> cause (options: four causes)', 'purpose of a step / structure (options: four purposes)', 'what follows when a stated step / factor is absent, only as the lecture states it (options: four outcomes)'],
  application: ['classify a new example into the lecture\'s categories (options: four categories of the lecture)', 'apply a value / range from the lecture (options: four values or ranges)',
    'which member of a family fits a description (options: four members)', 'which finding is expected in a described example (options: four findings)',
    'what a concept means in one sentence (other words, no name, no key words), then «Therefore, which action / example reflects it?» (options: four, each fitting a sibling concept)'],
  critical_thinking: ['inference: two findings from the pages; which state / group / conclusion follows (options: four states or conclusions from this lecture)',
    'prediction: a stated condition; which combination of findings follows (options: four combinations; wrong ones reverse or swap one element)',
    'identify the decisive condition that makes a conclusion valid (options: four plausible conditions; one supported)',
    'best-supported conclusion from the lecture\'s evidence (options: four conclusions; wrong ones over-reach, reverse or misattribute)'],
  scenarios: ['vignette: a short case through two findings from the pages; which state / phase / category explains them (options: four sibling states)', 'prediction in a case: which further finding is expected (options: four findings)',
    'decision in context: the interpretation the lecture supports (options: four interpretations)', 'two cases: which pairing of states / groups is correct (options: four pairings of named states)',
    'a one- or two-sentence situation with ONE decisive cue from the lecture\'s examples -> which category / mode / stage it shows (options: four sibling categories)'],
  compare_contrast: ['difference between two items (options: four contrasts)', 'match items to their groups (options: four pairings of named items)', 'which feature distinguishes A from B (options: four features)', 'which feature is shared by both (options: four features)'],
  best_answer: ['best description (options: four descriptions)', 'most accurate statement (options: four statements)', 'best example (options: four examples)', 'best justification for a stated point (options: four justifications)'],
  not_except: ['all of the following EXCEPT (options: three true items of one list and one item from elsewhere in the lecture)', 'which is NOT true (options: three true statements and one altered)', 'which is LEAST related (options: four items)', 'which pairing is INCORRECT (options: four pairings)'],
  sequence: ['correct order (options: four orders of the same steps)', 'what comes next (options: four steps)', 'what comes first (options: four steps)', 'which step is missing from the sequence (options: four steps)'] };
/* THE FORMS AT THE EXAM'S LEVEL (the owner's college exams): the slots are given only these - by their place in AI_FORMS, most exam-like first; the others
 * (paraphrases wrong in one detail, pairs of items, combinations, predictions) stay in the list for the development track but are no longer suggested */
const EXAM_FORMS = { basic_recall: [0, 3, 1, 2, 6], understanding: [4, 3, 2], mechanisms: [2, 0, 1], application: [0, 4, 2, 1], critical_thinking: [3],
  scenarios: [4, 2, 0], compare_contrast: [2, 0, 3], best_answer: [0, 2, 1], not_except: [0], sequence: [0, 2, 1] };
const examIdx = (t) => (EXAM_FORMS[t] || (AI_FORMS[t] || []).map((_, i) => i)).filter((i) => (AI_FORMS[t] || [])[i] != null);
const examForms = (t) => examIdx(t).map((i) => AI_FORMS[t][i]);
/** give each slot a suggested form: inside its section the forms of its type rotate (least used there first, then least used in the quiz); `prior` = slots of earlier
 *  rounds, so the rotation continues. Also the section's name for the writer (the lecture's own heading when known).
 *  `guide` (the development track, formGuide()): what the quizzes so far taught about each form in lectures like this one - a form that rarely works costs a little
 *  more (at most FL.W, below one use inside the section: the rotation and the four forms stay), and a form with a recurring failure carries its fixed reminder. */
function assignForms(slots, prior, guide) {
  const label = (s) => s.section_label || String(s.objective || '').replace(/\s*\((?:cont(?:inued)?[^)]*)\)\s*$/i, '').slice(0, 80);
  const global = {}, inSec = {}; const count = (s) => { if (!s.shape) return; const k = secKey(s); global[s.shape] = (global[s.shape] || 0) + 1; ((inSec[k] ||= {})[s.shape] = (inSec[k][s.shape] || 0) + 1); };
  (prior || []).forEach(count);
  // ONE STEP DEEPER (docs/EXAM-CALIBRATION.md): of the slots whose type can take a step, about DEEP of them get one, spread evenly (the rest are at the exam's own level);
  // the count runs on across rounds (prior), and a type with two steps takes them in turn
  let e = 0, d = 0, alt = 0; for (const s of prior || []) if (STEPS[s.qtype]) { e++; if (s.step) { d++; if (STEPS[s.qtype].length > 1) alt++; } }
  for (const s of slots || []) { const st = STEPS[s.qtype]; if (!st) { delete s.step; continue; } e++;
    if (d < Math.round(e * DEEP)) { s.step = st.length > 1 ? st[alt++ % st.length] : st[0]; d++; } else delete s.step; }
  for (const s of slots || []) { const list = AI_FORMS[s.qtype]; s.section = label(s); if (!list) continue; const here = inSec[secKey(s)] || {};
    const cost = (i) => (guide ? Math.min(FL.W, Math.max(0, guide.cost(s.qtype, i))) : 0);
    const [f, , i] = examIdx(s.qtype).map((i, k) => [list[i], 10 * (here[list[i]] || 0) + (global[list[i]] || 0) + cost(i) + k * 0.01, i]).reduce((b, c) => (c[1] < b[1] ? c : b));
    s.shape = f; const tip = guide ? guide.tip(s.qtype, i) : null; if (tip) s.form_tip = tip; else delete s.form_tip; count(s); }
  return slots;
}
/* ---------------------------------------------------------------- THE DEVELOPMENT TRACK: the forms learn from many quizzes
 * Every AI quiz tells how each suggested form fared on its FIRST attempt (generate(): written as suggested and passed every check, or failed - and why, in the checks'
 * own codes, grouped below). The record is kept per type x form x lecture density (a heavy, a medium or a light lecture - they carry different forms):
 * 10 types x 4 forms x 3 densities. What it may change, and only this - so the track never leaves the forms plan or the options rules:
 *  - which of a type's FOUR FIXED forms (AI_FORMS) a slot is given: a form that rarely works in such lectures costs a little more (at most FL.W = 3, below the
 *    rotation inside a section, 10 - a section is still asked in different forms, and no form is ever removed or rewritten);
 *  - ONE reminder for that form, taken from a FIXED catalogue (FORM_TIPS: each restates a rule the checks already enforce), when one failure keeps coming back.
 * Bounded: a cell stops counting at FL.MAX = 30 first attempts (it is settled: no later run of odd quizzes can move it); it is LEARNED at FL.READY = 4. The track is
 * READY when all 120 cells are learned or shown unfit (Claude refused that form three times on such lectures and never wrote it) - beyond that nothing is left to learn. */
const FL = { READY: 4, MAX: 30, W: 3, DENS: ['heavy', 'medium', 'light'], STEP: 12, MAX_STEPS: 120 };
const FAM = { key_in_stem: 'giveaway', length_cue: 'giveaway', convergence_cue: 'giveaway', testwise_cue: 'giveaway', ambiguous_range: 'ambiguous', options_duplicate: 'options_same', meta_options: 'options_meta', all_none_above: 'options_meta',
  ambiguous_key: 'ambiguous', solver_disagrees: 'ambiguous', insufficient_data: 'ambiguous', verifier_flaw: 'ambiguous',
  not_answerable: 'evidence', outside_knowledge: 'evidence', unsupported: 'evidence', evidence_not_found: 'evidence', evidence_out_of_scope: 'evidence', no_evidence: 'evidence', owner_evidence: 'evidence', explanation_unsupported: 'evidence', external_not_allowed: 'evidence', cross_field_import: 'evidence',
  not_marker_missing: 'negation', sequence_options_invalid: 'order', sequence_items_missing: 'order', semantic_duplicate: 'repeat', cross_giveaway: 'repeat',
  stem_short: 'format', options_count: 'format', key_invalid: 'format', explanation_missing: 'format', language_mismatch: 'format' };
// a decisive weak_options has one of three causes: an option also correct (two answers), two options alike, two plainly junk (judge() says which)
const famOf = (i) => (!i ? null : i.code === 'weak_options' ? ({ also: 'ambiguous', same: 'options_same', junk: 'options_weak' })[i.kind] || 'options_weak' : FAM[i.code] || null);
// THE FIXED REMINDERS - each one a rule the prompt and the checks already hold (RULES 1-4, the options rules, the type formats), said where that form keeps failing it
const FORM_TIPS = {
  giveaway: 'Name the concept by what the lecture says about it, never by its own words: no word of the key (nor a form of it) may appear in the stem.',
  options_same: 'Four options that are four different things of one kind: no two may mean the same (a term and its abbreviation, a reworded copy).',
  options_meta: 'Every option is lecture content of the key\'s kind (a term, value, finding or statement) - never a sentence about the question, the statement or the lecture.',
  options_weak: 'Each distractor is a near-miss of the key\'s kind from this section or a neighbouring one, wrong for a reason the lecture gives - never absurd, never also true.',
  ambiguous: 'Put in the stem every condition the key depends on, so that exactly one option follows from the pages; rule out each distractor from the pages before you return it.',
  evidence: 'Build the key on one content sentence of the cited pages and quote that sentence verbatim (not a heading or a label); nothing beyond the pages.',
  negation: 'Write the negation in capitals in the stem (NOT / EXCEPT / LEAST); the three true options are stated facts of one list.',
  order: 'Number the items in the stem (1-4, shuffled) and make every option a complete order of the same numbers.',
  repeat: 'Ask a point of this section that no accepted question asks, and keep their answers out of the stem.',
  format: 'A full stem, four non-empty options, one key (0-3) and an explanation of two or three sentences, in the language of the pages.' };
const FORM_IDS = {"term from its meaning (options: four terms of the same kind from this lecture)": "basic_recall.1", "complete a key statement with one decisive term blanked (options: four terms of the same kind)": "basic_recall.2", "which item belongs to a group the lecture lists (options: one member and three items from other groups of the lecture)": "basic_recall.3", "what a named structure / item does, as stated (options: four functions named in this lecture)": "basic_recall.4", "a member of a list the lecture gives (stages, types, roles, layers) from its distinguishing feature in other words (options: four members of that list)": "basic_recall.5", "which two items together answer it (options: four pairs of four lecture items, each item in exactly two options)": "basic_recall.6", "where a named structure lies / which part contains it (options: four locations or parts of this lecture)": "basic_recall.7", "meaning in other words (options: four paraphrases, three of them wrong in one detail)": "understanding.1", "which statement about this section is true (options: four statements, three altered in one detail)": "understanding.2", "what an abbreviation used in the pages stands for (options: four expansions)": "understanding.3", "why: which explanation of a stated point is correct (options: four explanations)": "understanding.4", "cause -> effect (options: four effects)": "mechanisms.1", "effect -> cause (options: four causes)": "mechanisms.2", "purpose of a step / structure (options: four purposes)": "mechanisms.3", "what follows when a stated step / factor is absent, only as the lecture states it (options: four outcomes)": "mechanisms.4", "classify a new example into the lecture's categories (options: four categories of the lecture)": "application.1", "apply a value / range from the lecture (options: four values or ranges)": "application.2", "which member of a family fits a description (options: four members)": "application.3", "which finding is expected in a described example (options: four findings)": "application.4", "what a concept means in one sentence (other words, no name, no key words), then «Therefore, which action / example reflects it?» (options: four, each fitting a sibling concept)": "application.5", "inference: two findings from the pages; which state / group / conclusion follows (options: four states or conclusions from this lecture)": "critical_thinking.1", "prediction: a stated condition; which combination of findings follows (options: four combinations; wrong ones reverse or swap one element)": "critical_thinking.2", "identify the decisive condition that makes a conclusion valid (options: four plausible conditions; one supported)": "critical_thinking.condition", "best-supported conclusion from the lecture's evidence (options: four conclusions; wrong ones over-reach, reverse or misattribute)": "critical_thinking.4", "vignette: a short case through two findings from the pages; which state / phase / category explains them (options: four sibling states)": "scenarios.1", "prediction in a case: which further finding is expected (options: four findings)": "scenarios.2", "decision in context: the interpretation the lecture supports (options: four interpretations)": "scenarios.3", "two cases: which pairing of states / groups is correct (options: four pairings of named states)": "scenarios.4", "a one- or two-sentence situation with ONE decisive cue from the lecture's examples -> which category / mode / stage it shows (options: four sibling categories)": "scenarios.5", "difference between two items (options: four contrasts)": "compare_contrast.1", "match items to their groups (options: four pairings of named items)": "compare_contrast.2", "which feature distinguishes A from B (options: four features)": "compare_contrast.3", "which feature is shared by both (options: four features)": "compare_contrast.4", "best description (options: four descriptions)": "best_answer.1", "most accurate statement (options: four statements)": "best_answer.2", "best example (options: four examples)": "best_answer.3", "best justification for a stated point (options: four justifications)": "best_answer.4", "all of the following EXCEPT (options: three true items of one list and one item from elsewhere in the lecture)": "not_except.1", "which is NOT true (options: three true statements and one altered)": "not_except.2", "which is LEAST related (options: four items)": "not_except.3", "which pairing is INCORRECT (options: four pairings)": "not_except.4", "correct order (options: four orders of the same steps)": "sequence.1", "what comes next (options: four steps)": "sequence.2", "what comes first (options: four steps)": "sequence.3", "which step is missing from the sequence (options: four steps)": "sequence.4", "what a named concept means (options: four definitions or descriptions, each of a sibling concept of this lecture)": "understanding.5"};
const LEGACY_FORM_IDS={"basic_recall": ["basic_recall.1", "basic_recall.2", "basic_recall.3", "basic_recall.4", "basic_recall.5", "basic_recall.6", "basic_recall.7"], "understanding": ["understanding.1", "understanding.2", "understanding.3", "understanding.4"], "mechanisms": ["mechanisms.1", "mechanisms.2", "mechanisms.3", "mechanisms.4"], "application": ["application.1", "application.2", "application.3", "application.4", "application.5"], "critical_thinking": ["critical_thinking.1", "critical_thinking.2", "critical_thinking.3", "critical_thinking.4"], "scenarios": ["scenarios.1", "scenarios.2", "scenarios.3", "scenarios.4", "scenarios.5"], "compare_contrast": ["compare_contrast.1", "compare_contrast.2", "compare_contrast.3", "compare_contrast.4"], "best_answer": ["best_answer.1", "best_answer.2", "best_answer.3", "best_answer.4"], "not_except": ["not_except.1", "not_except.2", "not_except.3", "not_except.4"], "sequence": ["sequence.1", "sequence.2", "sequence.3", "sequence.4"]};
const cellKey=(t,f,d)=>t+'|'+(FORM_IDS[(AI_FORMS[t]||[])[f]]||('text:'+String((AI_FORMS[t]||[])[f])))+'|'+d;
function migrateCells(p){if(!p||!p.cells||p.v>=2)return p;const cells={};for(const [k,c] of Object.entries(p.cells)){const [t,f,d]=k.split('|');const id=/^\d+$/.test(f)?(LEGACY_FORM_IDS[t]||[])[+f]:f;if(id)cells[t+'|'+id+'|'+d]=c;}p.cells=cells;p.v=2;return p;}
const formHead = (f) => norm(String(f).split(' (options:')[0]);
/** which of the type's forms the writer's «form» names (its text, its head, or close enough; word order breaks a tie - «cause -> effect» / «effect -> cause»); -1: cannot tell */
// a form's code: its type and its number from 1, as the development track names its cells (basic_recall.1 = the first form)
const formCode = (type, text) => { const i = (AI_FORMS[type] || []).indexOf(text); return FORM_IDS[text] || (i >= 0 ? type + '.' + (i + 1) : text); };
const formByCode = (v) => { const k = String(v || '').trim(); if (!/^[a-z_]+\.[a-z0-9_]+$/.test(k)) return null; for (const [t, id] of Object.entries(FORM_IDS)) if (id === k) return t; return null; };
const formText = (type, v) => formByCode(v) || String(v || '');
function formIndex(type, text) { const list = AI_FORMS[type]; { const f = formByCode(text); if (f) return list ? list.indexOf(f) : -1; if (/^\s*[a-z_]+\.[a-z0-9_]+\s*$/.test(String(text || ''))) return -1; } const t = norm(text || ''); if (!list || t.length < 4) return -1;
  let i = list.findIndex((f) => norm(f) === t || formHead(f) === t); if (i >= 0) return i;
  i = list.findIndex((f) => t.startsWith(formHead(f)) || (t.length >= 6 && formHead(f).startsWith(t))); if (i >= 0) return i;
  const tt = toks(t); let best = -1, bs = 0; list.forEach((f, k) => { const ft = toks(formHead(f)); const s = jac(tt, ft) + (tt[0] && tt[0] === ft[0] ? 0.05 : 0); if (s > bs) { bs = s; best = k; } });
  return bs >= 0.34 ? best : -1; }
/** how much a lecture says: the words of the pages a quiz is written from (heavy >= 500, medium >= 200, light below) */
/* a lecture's density is how much text its slides carry (the words of a page with text, on average), not its length: by the total, every real lecture
 * (30 slides and more) was «heavy», and the medium and light columns of the track never learned from a quiz. Calibrated on the study files (heavy 47-61 words
 * a page, medium 37-47, light 18-25). */
const densityOf = (pages) => { const ws = (pages || []).map((p) => (String(p.text || '').match(/\p{L}[\p{L}\p{N}'’-]*/gu) || []).length).filter((w) => w >= 8); if (!ws.length) return 'light';
  const avg = ws.reduce((a, b) => a + b, 0) / ws.length; return avg >= 45 ? 'heavy' : avg >= 30 ? 'medium' : 'light'; };
const blankProfile = () => ({ v: 2, cells: {}, quizzes: 0 });
/** add a quiz's first attempts to a profile (in place): a cell that reached FL.MAX no longer moves */
function learnForms(profile, outcomes, dens) { const p = profile && profile.cells ? migrateCells(profile) : Object.assign(profile || {}, blankProfile()); if (!FL.DENS.includes(dens)) return p; let n = 0;
  for (const o of outcomes || []) { const list = AI_FORMS[o && o.type]; if (!list || !(o.form >= 0 && o.form < list.length)) continue;
    const c = (p.cells[cellKey(o.type, o.form, dens)] ||= { n: 0, ok: 0, f: {} }); if (c.n >= FL.MAX) continue;
    c.n++; n++; if (o.ok) c.ok++; else (o.fams && o.fams.length ? o.fams : ['other']).forEach((x) => { c.f[x] = (c.f[x] || 0) + 1; }); }
  if (n) p.quizzes = (p.quizzes || 0) + 1; return p; }
/** profiles added together (the one shipped with the app + this account's own), each cell scaled back to FL.MAX */
function mergeProfiles(...ps) { const out = blankProfile();
  for (const p of ps) for (const [k, c] of Object.entries((migrateCells(p)?.cells) || {})) { const o = (out.cells[k] ||= { n: 0, ok: 0, f: {} }); o.n += +c.n || 0; o.ok += +c.ok || 0; for (const [x, v] of Object.entries(c.f || {})) o.f[x] = (o.f[x] || 0) + (+v || 0); }
  for (const c of Object.values(out.cells)) if (c.n > FL.MAX) { const s = FL.MAX / c.n; c.n = FL.MAX; c.ok = Math.round(c.ok * s); for (const x in c.f) c.f[x] = Math.round(c.f[x] * s); }
  return out; }
const isUnfit = (c) => !!c && (c.f && c.f.unfit || 0) >= 3 && !c.ok;
const topFail = (c) => { const e = Object.entries((c && c.f) || {}).sort((a, b) => b[1] - a[1])[0]; return e ? { fam: e[0], n: e[1] } : null; };
/** what a profile says for one density, as assignForms() reads it: cost(type, form) in [0, FL.W] (Laplace: an untried form sits in the middle; a cell with little data of
 *  its own borrows half of the other densities'), tip(type, form) = the reminder of its recurring failure (at least twice, a quarter of its attempts) or null */
function formGuide(profile, dens) { const cells = (migrateCells(profile)?.cells) || {};
  const stat = (t, i) => { const c = cells[cellKey(t, i, dens)] || { n: 0, ok: 0 }; if (c.n >= FL.READY) return c; let n = 0, ok = 0;
    FL.DENS.filter((d) => d !== dens).forEach((d) => { const x = cells[cellKey(t, i, d)]; if (x) { n += x.n; ok += x.ok; } }); return { n: c.n + n / 2, ok: c.ok + ok / 2 }; };
  return { cost: (t, i) => { const c = stat(t, i); return FL.W * (1 - (c.ok + 1) / (c.n + 2)); },
    tip: (t, i) => { const c = cells[cellKey(t, i, dens)]; const top = c && topFail({ f: Object.fromEntries(Object.entries(c.f || {}).filter(([k]) => FORM_TIPS[k])) });
      return top && top.n >= 2 && top.n >= 0.25 * c.n ? FORM_TIPS[top.fam] : null; } }; }
/** how far the track is: ALL TEN TYPES x four forms x each density (`dens`, default the three) - a type the lectures do not seem to support is still a cell: it is
 *  tried, and only Claude's own refusals can settle it (unfit). Each cell: new / learning / learned (FL.READY) / settled (FL.MAX) / unfit (refused three times,
 *  never passed); pct counts a cell in learning by its share of FL.READY. Ready = every one of them learned or unfit. */
function formsProgress(profile, dens) { const cells = (migrateCells(profile)?.cells) || {}; const rows = []; let need = 0, got = 0; const ds = (dens && dens.length ? dens : FL.DENS).filter((d) => FL.DENS.includes(d));
  const guides = Object.fromEntries(ds.map((x) => [x, formGuide(profile, x)]));
  for (const d of ds) for (const t of ORDER) AI_FORMS[t].forEach((form, i) => {
    const c = cells[cellKey(t, i, d)] || { n: 0, ok: 0, f: {} }; const st = c.n >= FL.MAX ? 'settled' : c.n >= FL.READY ? 'learned' : isUnfit(c) ? 'unfit' : c.n ? 'learning' : 'new';
    need++; got += st === 'new' || st === 'learning' ? c.n / FL.READY : 1; rows.push({ type: t, form: i, dens: d, n: c.n, ok: c.ok, status: st, top: topFail(c), tip: !!guides[d].tip(t, i) }); });
  return { cells: rows, need, pct: need ? Math.floor(100 * got / need) : 0, ready: need > 0 && got >= need }; }
/** the slots of ONE step of the track on one lecture: the cells of its density with the fewest first attempts (form 1 of every type first, then form 2...), each on
 *  an objective of the lecture whose type it is (spread over the sections: at most `perSec` in one), at most n. A type no objective here supports is asked only when
 *  it is in opts.force (no lecture of this density supports it): then on the objective used least - Claude writes it if the pages carry it, or refuses, and three
 *  refusals settle the cell as unfit. Only the four fixed forms; nothing new. */
function exploreSlots(pool, profile, dens, n, opts = {}) { const cells = (migrateCells(profile)?.cells) || {}, perSec = opts.perSec || 3, force = new Set(opts.force || []);
  const has = (t) => (pool || []).some((o) => o.types && o.types[t]);
  const want = []; ORDER.filter((t) => has(t) || force.has(t)).forEach((t) => AI_FORMS[t].forEach((f, i) => { const c = cells[cellKey(t, i, dens)];
    if (!c || (c.n < FL.READY && !isUnfit(c))) want.push({ t, i, n: c ? c.n : 0 }); }));
  want.sort((a, b) => a.n - b.n || a.i - b.i || ORDER.indexOf(a.t) - ORDER.indexOf(b.t));
  const out = [], inSec = {}, useObj = {}; const sk = (o) => o.section || o.id;
  for (const w of want) { if (out.length >= n) break; const natural = has(w.t);
    const o = (pool || []).filter((x) => (!natural || (x.types && x.types[w.t])) && (inSec[sk(x)] || 0) < perSec && !out.some((s) => s.objective_id === x.id && s.qtype === w.t))
      .sort((a, b) => (inSec[sk(a)] || 0) - (inSec[sk(b)] || 0) || (useObj[a.id] || 0) - (useObj[b.id] || 0) || pageKey(a.pages) - pageKey(b.pages))[0]; if (!o) continue;
    const sup = (o.types && o.types[w.t]) || {}; inSec[sk(o)] = (inSec[sk(o)] || 0) + 1; useObj[o.id] = (useObj[o.id] || 0) + 1;
    out.push({ qtype: w.t, objective_id: o.id, objective: o.statement, pages: sup.pages || o.pages, task: sup.task || null, section_key: o.section || '', section_label: o.section_label || '', shape: AI_FORMS[w.t][w.i], section: String(o.section_label || o.statement || '').slice(0, 80), ...(natural ? {} : { forced: true }) }); }
  out.forEach((s, k) => { s.slot = k + 1; }); return out; }
/* BATCHES BY SECTION. The batches of a round are written at the same moment, each blind to the others: two questions on one part of the lecture written in two batches
 * easily ask the same thing (and one is then rejected and written again - a whole extra round). So the slots of one section are written in ONE request, where the model
 * sees them side by side and gives each a different point and form. Same number of requests (the same batch count); a section larger than a batch is cut into pieces. */
const secKey = (s) => s.section_key || String(s.objective || s.objective_id || '').toLowerCase().replace(/\s*\((?:cont(?:inued)?[^)]*)\)\s*$/i, '').trim() || 'p' + pageKey(s.pages);
function packBySection(slots, bs) {
  if (slots.length <= bs) return slots.length ? [slots.slice()] : [];
  const B = Math.ceil(slots.length / bs); const groups = new Map(); slots.forEach((s) => { const k = secKey(s); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
  const pieces = []; for (const g of groups.values()) for (let i = 0; i < g.length; i += bs) pieces.push(g.slice(i, i + bs));
  pieces.sort((a, b) => b.length - a.length || pageKey(a[0].pages) - pageKey(b[0].pages));
  const bins = Array.from({ length: B }, () => []);
  for (const pc of pieces) {
    const fit = bins.filter((b) => b.length + pc.length <= bs).sort((a, b) => b.length - a.length)[0];      // the fullest batch it still fits (keeps the batch count)
    if (fit) { fit.push(...pc); continue; }
    let rest = pc.slice(); for (const b of bins.slice().sort((a, c) => a.length - c.length)) { while (rest.length && b.length < bs) b.push(rest.shift()); if (!rest.length) break; }      // no room for it whole: spread it
    if (rest.length) bins.push(rest);
  }
  const first = (b) => Math.min(...b.map((s) => pageKey(s.pages)));
  return bins.filter((b) => b.length).map((b) => b.sort((x, y) => pageKey(x.pages) - pageKey(y.pages) || x.slot - y.slot)).sort((a, b) => first(a) - first(b));
}
/** Lecture order (by page), but within a page the questions about DIFFERENT sentences come first and a second/third question about the same sentence only after them, so a
 *  reinforcement question never sits right next to the question it echoes. */
function orderQuestions(list) {
  const key = (c) => norm(((c.evidence || [])[0] || {}).quote || c.stem).slice(0, 60); const pages = [...new Set(list.map((c) => c.pk))].sort((a, b) => a - b); const out = [];
  for (const pk of pages) { const g = list.filter((c) => c.pk === pk).sort((a, b) => ORDER.indexOf(a.qtype) - ORDER.indexOf(b.qtype) || a.slot - b.slot); const by = new Map(); g.forEach((c) => { const k = key(c); if (!by.has(k)) by.set(k, []); by.get(k).push(c); });
    const lanes = [...by.values()]; for (let r = 0; lanes.some((l) => l.length > r); r++) lanes.forEach((l) => { if (l[r]) out.push(l[r]); }); }
  return out;
}
/** Deliver the REQUESTED count. The planned slots first; then, for whatever was rejected or unwritable, a top-up round of reinforcement slots (another angle, another fact,
 *  another direction on the least-covered parts of the lecture), each question verified like any other. It stops as soon as the count is met, when a round brings nothing, or when the
 *  service itself keeps failing (no calls wasted); the caller finishes locally if it is still short. */
/* How many spare questions the FIRST round asks for, written side by side with the planned ones: what the checks reject is replaced at once from the spares, instead of by
 * a second and a third round written one after the other (each round = write + check, the slow part). The spares that are not needed are dropped, reinforcement
 * questions first, so the quiz keeps its planned questions; a spare is checked exactly like any other question. */
const EXTRA_SHARE = 0.15;
const TOPUP_ROUNDS = 1;
/** the slides whose own text is their title and whose picture gave only short labels (no line of five words): a diagram, nothing a question can be asked from
 *  without the picture - not chased by the quiz, and not counted among the lecture's sections in its coverage */
// THE LECTURE'S OWN QUESTIONS (a «Clicker Question», a quiz slide): the lecturer's question with its options A-D on a slide, and its answer on the same slide or on
// the next one («Correct Answer: B. …» and why). A real lecture had two; the plan gave the question slide and the answer slide a slot each, Claude refused the
// question slide every time («the page states no answer»: 12 refusals) and wrote the answer's fact twice. The lecturer's question is the closest thing to the exam:
// it is taken as it is - its stem, its options, its key from the answer slide, the answer slide's reason as its explanation, both slides as its evidence.
const LQ_HEAD = /^(?:clicker|(?:pop\s+)?quiz|questions?|check(?:point)?|check your understanding|knowledge check|test yourself|self[- ]?(?:check|assessment)|practice|review questions?|سؤال|اختبر نفسك)\b/i;
const LQ_OPT = /^(?:[•◦▪‣]\s+)?\(?(?:([A-Ea-e])(?:[.)]|\s?[-–])\s+|([أبجتثده])\s?[.)\-–]\s*)(\S.*)$/u; const lqOpt = (x) => { const m = LQ_OPT.exec(x); return m ? { letter: (m[1] || m[2]).toUpperCase(), text: m[3].trim() } : null; };      // (a deck's own numbering of a sub-level: «• A. Granite»; Arabic «أ) … ب) …» / «أ- …»)
const LQ_ORDERS = ['ABCDE', 'أبجده', 'أبتثج'];      // (Arabic options by the abjad order - أ ب ج د - or the alphabet's - أ ب ت ث, as a deck numbers them)
const LQ_AHEAD = /^(?:answers?|correct answer|rationale|الإجابة|الجواب)\b[^.?!]{0,25}$/i;      // the answer slide's own heading («Answer (continued)»)
const lqAnswer = (line) => { const m = /^(?:the\s+)?(?:correct\s+)?answer(?:\s+is)?\s*[:：\-–]?\s*\(?|^(?:الإجابة|الجواب)(?:\s+الصحيحة)?\s*[:：\-–]?\s*\(?/i.exec(line); if (!m) return null;
  const r = line.slice(m[0].length), x = /^([A-E]|[أبجتثده])(?![\p{L}\p{N}])[.)\-–]?\s*(.*)$/u.exec(r); return x ? { letter: x[1], named: x[2].trim() } : null; };      // (the letter in capitals: «answer is a …» is a sentence)
function lectureQuestions(pagesList) {
  const lines = (p) => String((p && p.text) || '').split('\n').map((x) => x.trim()).filter(Boolean), same = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
  const out = [];
  for (let i = 0; i < (pagesList || []).length; i++) { const L = lines(pagesList[i]); const k = L.findIndex((x) => { const m = lqOpt(x); return m && (m.letter === 'A' || m.letter === 'أ'); }); if (k < 1) continue;
    const seq = []; for (let x = k; x < L.length; x++) { const m = lqOpt(L[x]); if (!m) break; seq.push([m.letter, m.text]); }
    let order = LQ_ORDERS[0], n = 0; for (const o of LQ_ORDERS) { let c = 0; while (c < seq.length && c < o.length && seq[c][0] === o[c]) c++; if (c > n) { n = c; order = o; } }      // (the letters as the slide runs them)
    const opts = seq.slice(0, n).map((x) => x[1]), j = k + n; if (opts.length < 4 || opts.length > 5) continue;
    const titled = (x) => { const w = x.match(/\p{L}+/gu) || []; return w.length >= 1 && w.length <= 6 && !/[.?!:؟]$/.test(x) && w.every((y) => y.length < 4 || /^\p{Lu}/u.test(y)); };      // («Case Study 2»: the slide's title, not the question)
    const head = L.slice(0, k), stemL = head.length > 1 && (LQ_HEAD.test(head[0]) || titled(head[0])) ? head.slice(1) : head, stem = stemL.join(' ').replace(/\s+/g, ' ').trim(); if (stem.length < 15) continue;
    let ans = null; const look = [[i, L.slice(j)]]; if (i + 1 < pagesList.length) look.push([i + 1, lines(pagesList[i + 1])]);
    for (const [pi, LL] of look) { for (let a = 0; a < LL.length; a++) { const m = lqAnswer(LL[a]); if (!m) continue; const idx = order.indexOf(m.letter); if (idx < 0 || idx >= opts.length || (m.named && !same(m.named, opts[idx]))) break;
        const why = LL.slice(a + 1).filter((x) => !LQ_AHEAD.test(x) && !LQ_OPT.test(x)); ans = { page: pagesList[pi].ref, idx, line: LL[a], why }; break; }
      if (ans) break; }
    if (!ans) continue;
    let options = opts.slice(), ci = ans.idx; if (options.length === 5) { const drop = ci === 4 ? 3 : 4; options.splice(drop, 1); if (drop < ci) ci--; }      // (four options in a quiz: a fifth distractor is left out)
    const why = ans.why.join(' ').replace(/\s+/g, ' ').trim(), ar = arRatio(stem) > .3;
    const said = ar ? `إجابة المحاضرة: ${options[ci]}.` : `The lecture's answer: ${options[ci]}.`, explanation = why.length >= 20 ? `${said} ${/[.!?؟]$/.test(why) ? why : why + '.'}` : (ar ? `هذا سؤال المحاضرة نفسها، وجوابها فيه: ${options[ci]}.` : `The lecture gives the answer to its own question: ${options[ci]}.`);      // (the answer slide's reason does not always name the answer)
    const evidence = [{ page: pagesList[i].ref, quote: stem }, { page: ans.page, quote: why.length >= 20 ? ans.why[0] : ans.line }];      // (the whole stem: a question the slide wrapped onto two lines is quoted whole)
    // (a slide's question without its mark: a question asks «?», an unfinished sentence - «… would likely prefer to learn by» - is completed by its options: «:»)
    const asks = /^(?:which|what|who|whom|whose|when|where|why|how|is|are|was|were|do|does|did|can|could|should|would|will|has|have|ما|ماذا|من|متى|أين|لماذا|كيف|هل|أي|كم)(?=[\s,،]|$)/iu.test(stem);
    out.push({ q_page: pagesList[i].ref, a_page: ans.page, stem: /[.?!:؟…_]$/.test(stem) ? stem : stem + (asks ? (ar ? '؟' : '?') : ':'), options, correct_index: ci, explanation, evidence }); }
  return out;
}
function labelOnlyPages(pagesList) { const words = (l) => (String(l || '').match(/\p{L}+/gu) || []).length;
  return new Set((pagesList || []).filter((p) => { const fig = Array.isArray(p.fig) ? p.fig.map((x) => String(x).trim()).filter(Boolean) : []; if (!fig.length) return false; const fs = new Set(fig);
    const own = String(p.text || '').split('\n').map((x) => x.trim()).filter((x) => x && !fs.has(x)).slice(1); return !own.some((l) => words(l) >= 3) && fig.every((l) => words(l) < 5); }).map((p) => p.ref)); }
// Claude's refusal of a slot because the facts of its slide are all asked already (a real quiz: 39 of 57 refusals said «Every distinct fact on d1p8 is already
// covered by accepted questions», and the next rounds aimed there again): that objective takes no more extra questions
const EXHAUSTED = /\baccepted (?:question|item)s?\b(?:,? (?:on|about) [^.;,]{1,40},?)? (?:already |also )?(?:cover|ask|use|test|keys?\b)|already (?:been )?(?:cover(?:s|ed)?|ask(?:s|ed)?|test(?:s|ed)?|accepted|used|the key)\b|\b(?:covered|asked|tested) by (?:an? |the |other |two )?(?:accepted |other )?questions?\b|\bwould (?:only |just )?(?:repeat|duplicate) (?:an? |the )?(?:accepted|that fact|this fact|the same (?:fact|point|answer))|every (?:distinct |other |remaining )?(?:fact|statement|point)|no (?:other|further|new|remaining|additional|untested|unasked) (?:fact|statement|detail|point)s?|all (?:the )?(?:facts|statements|details|points)\b.{0,40}\b(?:covered|asked|used|tested)/i;     // one bounded AI round for what was rejected (a little over-asked); anything still missing is finished locally, so the wait and the cost stay bounded
async function generateToCount(llm, plan, pagesList, st, progress, opts = {}) {
  const want = plan.requested || plan.slots.length; const tries = {};
  // RESUMING A QUIZ (its page was closed or reloaded while it was being made - a phone does that to a page left in the background): the questions the interrupted run
  // had already written and checked are kept, their slots are not written again, and only what is still missing is asked
  const okC = (c) => c && c.stem && Array.isArray(c.options) && Array.isArray(c.evidence), resumed = (opts.resume || []).filter(okC);
  // THE LECTURE'S OWN QUESTIONS (opts.seed, see lectureQuestions) are taken like questions already written: their slots are not written again, the new drafts are
  // checked against them (a draft asking the same is a duplicate), and they are kept first. A resumed run already has them.
  const seeds = (opts.seed || []).filter(okC).filter((c) => !resumed.some((r) => norm(r.stem) === norm(c.stem)));
  const prior = resumed.concat(seeds); const plan0 = plan;      // plan0: the whole plan (what the coverage is measured on)
  if (prior.length) { const done = new Set(prior.map((c) => c.slot)); plan = { ...plan, slots: plan.slots.filter((s) => !done.has(s.slot)) }; }
  // ...and only as many of its slots as the missing questions need (a margin for what the checks refuse), the sections the kept questions do not reach first: a
  // real quiz resumed with 47 of 50 wrote 40 drafts - every slot of the plan still open - for its last 3 questions
  if (prior.length && opts.aiOnly) { const need = Math.max(0, (plan.requested || plan0.slots.length) - prior.length), keepN = Math.max(need + 2, Math.ceil(need * 1.6));
    if (plan.slots.length > keepN) { const have = new Set(prior.map((c) => c.section_key || '')); const order = plan.slots.slice().sort((a, b) => (have.has(a.section_key || '') ? 1 : 0) - (have.has(b.section_key || '') ? 1 : 0) || a.slot - b.slot);
      plan = { ...plan, slots: order.slice(0, keepN) }; } }
  let lastNo = Math.max(0, ...plan0.slots.map((s) => s.slot), ...prior.map((c) => +c.slot || 0)); const left = Math.max(0, want - prior.length);
  // ask a few more than requested IN THE FIRST ROUND (other angles on the least-covered parts): what the checks reject is usually made up at once, without a second and a third
  // round of requests one after the other (each round = write + check, the slowest part of a quiz). The surplus is dropped below, reinforcement questions first.
  const planned = {}; plan.slots.forEach((s) => { planned[s.objective_id] = (planned[s.objective_id] || 0) + 1; });
  const lanes = Math.max(1, opts.extraLanes || opts.concurrency || 1), bsz = Math.min(5, Math.max(3, Math.ceil(plan.slots.length / lanes))); const room = lanes * bsz - plan.slots.length;      // extraLanes: how many the account TAKES at once (the spares are counted as before; the writers may be fewer, see GEN_LANES in host.js)      // what the lanes can write in ONE wave
  // spares that fit the same wave cost no time and spare a second round. Claude only: up to 40% more (a real quiz lost 26 of 68 drafts) - but only as many as fit
  // the waves the round needs anyway: a spare that opens one more wave costs a whole wave of waiting (30 questions on 7 lanes: 48 s became 86 s). Pipelined
  // retries make up a rejected slot as soon as its batch is checked: they keep the spares of one wave.
  const fit = Math.min(opts.aiOnly ? 24 : 20, Math.ceil(left * (opts.aiOnly ? 0.4 : 0.25)), Math.max(Math.ceil(left * EXTRA_SHARE), room));
  const wave = lanes * 5, waveRoom = Math.max(1, Math.ceil(plan.slots.length / wave)) * wave - plan.slots.length;      // (a batch writes at most 5)
  const fewAcc = opts.served > 0 && opts.served <= 3;      // an account that answers few at once is busy all the time: a spare written for nothing is time lost (what is rejected is written again at once, or its options repaired)
  const nExtra = opts.aiOnly && opts.pipeline ? Math.min(fit, Math.ceil(left * (fewAcc ? +(opts.spareShare ?? 0.05) : .15))) : opts.aiOnly && !opts.pipeline ? Math.max(fit, Math.min(24, Math.ceil(left * 0.4), waveRoom)) : fit;
  const wordsOf = Object.fromEntries(pagesList.map((p) => [p.ref, (String(p.text || '').match(/\p{L}{2,}/gu) || []).length]));
  let extra = [];      // (the spares are chosen below, once the slides that cannot carry a question are known)
  // THE WHOLE LECTURE, NOT ONLY THE COUNT: every section the plan gave a slot must end with a question (a real quiz of 20 for 20 sections had 4 slots refused or
  // rejected, and their replacements went to sections that already had one - 16/20). A question covers the section of its objective and the sections of the
  // pages it quotes; a slot that fails is replaced in ITS section first (another objective of it, the easiest type Claude has not refused there).
  const pool = plan.pool || [], secOfObj = {}; pool.forEach((o) => { secOfObj[o.id] = o.section || ''; }); const pageSec = opts.pageSection || {};
  // A DIAGRAM'S LABELS ONLY (a real cardiology quiz, 50 asked: «FUNCTIONAL ANATOMY OF THE HEART» and «PULMONARY AND SYSTEMIC CIRCULATION» are a title over a labelled
  // heart - the picture's labels were read, «Aorta», «Mitral Valve», no sentence): Claude refused every question on them («only bare labels with no stated function»),
  // and the rounds chased them eight times each, ten minutes for 48 questions. A slide whose own text is its title and whose picture gave only short labels (no line
  // of five words) carries no question that can be answered without the picture: its objectives are not chased and no extra question is aimed at it. A slide of
  // short bullet points of its OWN text (a list of parts) is not concerned: the rule is on lines read from a picture.
  const labelOnly = labelOnlyPages(pagesList);
  const skip = new Set(pool.filter((o) => (o.pages || []).length && o.pages.every((r) => labelOnly.has(r))).map((o) => o.id));
  // the slides of the lecture's own questions are asked by them: what is aimed at those slides only is not asked again (the question slide alone was refused 12 times
  // in a real quiz - «no answer on this page» - and its answer slide gave two more questions on the same fact)
  { const sp = new Set(prior.filter((c) => c.from_lecture).flatMap((c) => c.seed_pages || (c.evidence || []).map((e) => e.page))); if (sp.size) pool.forEach((o) => { if ((o.pages || []).length && o.pages.every((r) => sp.has(r))) skip.add(o.id); }); }
  const diagramSec = new Set([...new Set(pool.map((o) => o.section || '').filter(Boolean))].filter((k) => pool.filter((o) => (o.section || '') === k).every((o) => skip.has(o.id))));
  const target = new Set(plan0.slots.map((s) => s.section_key || secOfObj[s.objective_id] || '').filter((k) => k && !diagramSec.has(k)));
  // A SECTION IS COVERED BY A QUESTION THAT QUOTES IT: the sections of the pages a question quotes - where its fact really is - not the section it was asked for (a
  // question written for one section can quote a page of another one; it covered that other one). The objective's section counts only when its quotes name none.
  const secsOf = (c) => { const out = new Set(); (c.evidence || []).forEach((e) => { const x = pageSec[e.page]; if (x) out.add(x); });
    if (!out.size) { const k = c.section_key || secOfObj[c.objective_id]; if (k) out.add(k); } return out; };
  const covered = (list) => { const k = new Set(); list.forEach((c) => secsOf(c).forEach((x) => k.add(x))); return k; };
  const refusedT = {}, coverTries = {};
  // WHAT EARLIER RUNS OF THIS QUIZ LEARNT (the runs after one stopped at its time limit, «complete the missing questions»): the types a part of the lecture refused (a page
  // with one item asked to compare two, no abbreviation to expand) and the parts found asked out (every fact already in an accepted question). A real 50-question quiz of a
  // 550-word lecture ran three times and asked the same impossible things in each (67, 62, 39 refusals): they are not asked again. (opts.refusedPrior: {types:{oid:[type]}, exhausted:[oid]})
  { const p0 = opts.refusedPrior || {}; Object.entries(p0.types || {}).forEach(([oid, ts]) => { if (Array.isArray(ts) && ts.length) { refusedT[oid] = new Set(ts); tries[oid] = (tries[oid] || 0) + 3 * ts.length; } }); (p0.exhausted || []).forEach((oid) => skip.add(oid)); }
  const refusedBefore = (s) => !!(refusedT[s.objective_id] && refusedT[s.objective_id].has(s.qtype));
  // the planned slots aimed at a diagram's labels only go to other parts of the lecture at once (refused, they cost a retry and a round)
  const lost = plan.slots.filter((s) => skip.has(s.objective_id) || refusedBefore(s));      // (and a slot an earlier run of this quiz saw refused)
  if (lost.length && lost.length < plan.slots.length) { const repl = reinforcementSlots(pool, planned, lost.length, tries, { easy: !!opts.aiOnly, refused: refusedT, pageUse: pageUseOf(prior, plan.slots.filter((s) => !skip.has(s.objective_id) && !refusedBefore(s))), words: wordsOf, skip });
    repl.forEach((x, i) => { x.slot = lost[i].slot; x.difficulty = lost[i].difficulty; tries[x.objective_id] = (tries[x.objective_id] || 0) + 1; });
    plan = { ...plan, slots: plan.slots.filter((s) => !skip.has(s.objective_id) && !refusedBefore(s)).concat(repl) }; }
  extra = left >= 5 ? reinforcementSlots(pool, planned, nExtra, tries, { easy: !!opts.aiOnly, pageUse: pageUseOf(prior, plan.slots), words: wordsOf, skip }) : [];
  extra.forEach((s) => { s.slot = ++lastNo; s.difficulty = difficultyFor(st, s.qtype); tries[s.objective_id] = (tries[s.objective_id] || 0) + 1; });
  // a section still without a question is asked again in up to COVER_TRIES tries in all (each a slot of its own), then reported. The tries left for it go out
  // SIDE BY SIDE in the next top-up round: four rounds of two, one after the other, cost a 50-question quiz a minute at its end for one section; the same
  // eight tries in one round cost the same requests (at most) and a quarter of that time
  const COVER_TRIES = 8, COVER_AT_ONCE = opts.aiOnly ? 2 : COVER_TRIES;
  // (a part is asked again only in a type it has not refused - none left, it is not asked; and a section whose every part an earlier run of this quiz found refused or
  // asked out is not chased: it cannot carry a question - see refusedPrior)
  const askable = (o) => !skip.has(o.id) && Object.keys(o.types || { basic_recall: 1 }).some((t) => !(refusedT[o.id] && refusedT[o.id].has(t)));
  if (opts.refusedPrior) for (const k of target) { const os = pool.filter((o) => (o.section || '') === k); if (os.length && !os.some(askable)) coverTries[k] = COVER_TRIES; }
  const EASY = ['basic_recall', 'understanding', 'mechanisms', 'compare_contrast', 'not_except', 'best_answer', 'application', 'scenarios', 'critical_thinking', 'sequence'];
  const coverSlots = (secs, per) => { const out = [];
    for (const sec of secs) { if(opts.aiOnly&&out.length>=Math.min(24,Math.max(4,left)))break;const objs = pool.filter((o) => (o.section || '') === sec && askable(o)); const n = Math.min(per, COVER_TRIES - (coverTries[sec] || 0), opts.aiOnly ? (Math.min(24,Math.max(4,left))-out.length) : Infinity); if (!objs.length || n <= 0) continue; coverTries[sec] = (coverTries[sec] || 0) + n;
      const ranked = objs.slice().sort((a, b) => (tries[a.id] || 0) - (tries[b.id] || 0) || pageKey(a.pages) - pageKey(b.pages));
      for (let j = 0; j < n; j++) { const o = ranked[j % ranked.length]; const types = Object.keys(o.types || {}); const avail = (types.length ? types : ['basic_recall']).filter((t) => !(refusedT[o.id] && refusedT[o.id].has(t)));
        const t = EASY.find((x) => avail.includes(x) && !out.some((y) => y.objective_id === o.id && y.qtype === x)) || avail[0] || 'basic_recall'; const sup = (o.types || {})[t] || {};
        out.push({ qtype: t, objective_id: o.id, objective: o.statement, pages: sup.pages || o.pages, task: sup.task || null, variant: 1, section_key: sec, section_label: o.section_label || '', cover: true });
        tries[o.id] = (tries[o.id] || 0) + 1; } }
    return out; };
  // A SECTION WHOSE TEXT CANNOT CARRY A QUESTION IS NOT CHASED: when its tries fail because the line they quote is not teaching text (a heading, a fragment the
  // reading set aside), more tries meet the same answer - a real 30-question quiz spent two minutes on eight such tries at one section ("Its divided into 4
  // parts"), round after round, and never covered it. After two such failures, and no more failures of another kind, the section is reported as not covered and
  // the rounds stop chasing it. A section that fails otherwise (Claude declining a type, a wrong option, a duplicate) keeps all its tries, as before.
  const slotSec = {}, secBad = {}, secOther = {}; const UNUSABLE = new Set(['owner_evidence']);      /* the quoted line is not teaching text (Claude declining a type is not: another type can still be written - a hard section once took six tries) */
  const noteSlots = (list) => (list || []).forEach((x) => { const k = x.section_key || secOfObj[x.objective_id] || ''; if (k) slotSec[x.slot] = k; });
  const judge = (r) => { const have = covered(base0.concat(r.accepted || [])); const failed = new Set((r.dropped || []).map((d) => d.slot));
    for (const [slot, fams] of Object.entries(r.why || {})) { const k = slotSec[slot]; if (!k || !failed.has(+slot) || have.has(k) || !target.has(k)) continue;
      if (fams.length && fams.every((f) => UNUSABLE.has(f))) secBad[k] = (secBad[k] || 0) + 1; else secOther[k] = (secOther[k] || 0) + 1; }
    for (const k of target) if (!have.has(k) && (secBad[k] || 0) >= 2 && (secBad[k] || 0) >= (secOther[k] || 0) && (coverTries[k] || 0) < COVER_TRIES) { coverTries[k] = COVER_TRIES; (judge.gaveUp ||= []).push(k); } };
  noteSlots(plan.slots);
  let base0 = prior.slice();      // what earlier rounds accepted (the sections they cover count) - an interrupted run's questions too
  const kept = prior.slice();      // every question accepted so far, also by an interrupted run: the caller keeps it as a checkpoint (opts.checkpoint)
  // A PART OF THE LECTURE ALREADY ASKED OUT BY THE QUESTIONS ACCEPTED (a real «7-CVS 2» quiz: 2,055 words for 50 questions - slides of one or two facts, each asked by
  // an accepted question, were written again and again, every draft refused as «repeats / gives away question N»: 49 of 152 drafts, and 15 of the 31 drafts of the run
  // that completed it went back to the same slides): after three drafts of one part refused only for that - its section already has a question, and an accepted question
  // asks it or quotes its slide - it is not asked
  // again while other parts can be - in this run (its open slots are replaced, the refills go elsewhere; asked again only when nothing else is left, see
  // reinforcementSlots) and in the next run of this quiz (refused_memo.exhausted). A section still without a question keeps all its tries.
  const repeats = {}; let askedOut = 0; const REPEAT_OUT = 3;
  const onRepeat = (oid, qtype) => { if (!oid) return; repeats[oid] = (repeats[oid] || 0) + 1; tries[oid] = (tries[oid] || 0) + 1;
    if (repeats[oid] < REPEAT_OUT || skip.has(oid)) return; const k = secOfObj[oid] || ''; if (k && target.has(k) && !covered(kept).has(k)) return;
    const o = pool.find((x) => x.id === oid), ps = (o && o.pages) || []; if (!kept.some((c) => c.objective_id === oid || (c.evidence || []).some((e) => ps.includes(e.page)))) return;      // (and an accepted question asks it or quotes its slide)
    skip.add(oid); askedOut++; if (opts.onRefusedNote) try { opts.onRefusedNote(oid, null, true); } catch (_) { /* kept for the next run only */ } };
  opts = { ...opts, onRepeat, askedOut: (oid) => skip.has(oid), onAccept: (c) => { kept.push(c); if (opts.checkpoint) opts.checkpoint(kept); }, onRefused: (oid, qtype, reason) => { if (oid) { tries[oid] = (tries[oid] || 0) + 3; (refusedT[oid] ||= new Set()).add(qtype); const out = EXHAUSTED.test(String(reason || '')); if (out) skip.add(oid); if (opts.onRefusedNote) try { opts.onRefusedNote(oid, qtype, out); } catch (_) { /* kept for the next run only */ } } },      // a refused part of the lecture is asked again only after the others (for the count)
    uncovered: (acc) => { const have = covered(base0.concat(acc)); return new Set([...target].filter((k) => !have.has(k) && (coverTries[k] || 0) < COVER_TRIES)); } };
  const shapeUp = (slots, prior) => { if (opts.shape && slots.length) try { opts.shape(slots, prior); } catch (_) { /* guidance only */ } };      // the composer gives the new slots their forms, continuing each section's rotation
  shapeUp(extra, plan.slots); noteSlots(extra);
  // (mid-round, while other batches are still out, `cover` is false: a section whose slot is still being written is not missing)
  const refill = (n, acc, pending, cover = true) => { const busy = new Set((pending || []).map((x) => x.section_key || secOfObj[x.objective_id] || '')); const have = covered(base0.concat(acc));
    const cov = cover ? coverSlots([...target].filter((k) => !have.has(k) && !busy.has(k)), COVER_AT_ONCE) : [];      /* the retry round of a round: all the tries left for a section still without a question, at once (not one per round) */ const counts = {}; base0.concat(acc).forEach((c) => { counts[c.objective_id] = (counts[c.objective_id] || 0) + 1; });
    const rest = n > cov.length ? reinforcementSlots(pool, counts, n - cov.length, tries, { easy: !!opts.aiOnly, refused: refusedT, pageUse: pageUseOf(base0.concat(acc), (pending || []).concat(cov)), words: wordsOf, skip }) : []; rest.forEach((x) => { tries[x.objective_id] = (tries[x.objective_id] || 0) + 1; });
    const slots = cov.concat(rest); slots.forEach((x) => { x.slot = ++lastNo; x.difficulty = difficultyFor(st, x.qtype); }); noteSlots(slots); shapeUp(slots, plan.slots.concat(extra)); return slots; };
  const tRound = Date.now();
  const until = () => (opts.until ? opts.until() : opts.budgetMs ? tRound + opts.budgetMs : 0);      // the quiz's own deadline (Claude only: 100 s, the hidden time not counted), else a budget from now
  const hardUntil = () => (opts.hardUntil ? opts.hardUntil() : 0);      // never past this (Claude only): a quiz that cannot finish is delivered as it is, never left waiting
  const first = await generate(llm, extra.length ? { ...plan, slots: plan.slots.concat(extra) } : plan, pagesList, st, progress, { ...opts, want: left, base: prior, refill, pipeline: !!opts.pipeline, deadline: until, hardDeadline: hardUntil });
  const roundMs = Date.now() - tRound; const budget = opts.budgetMs || 0;      // a further AI round only when it still fits the time the student is promised; otherwise the rest is finished locally
  const all = { accepted: prior.concat(first.accepted), dropped: first.dropped.slice(), stats: { ...first.stats, topup_rounds: 0, asked_extra: extra.length, ...(resumed.length ? { resumed_with: resumed.length } : {}), ...(seeds.length ? { lecture_questions: seeds.length } : {}) }, outcomes: (first.outcomes || []).slice() };
  const down = (r) => r.dropped.length > 0 && r.accepted.length === 0 && r.dropped.every((d) => (d.reasons || []).some((x) => /^خطأ في خدمة التوليد/.test(x)));
  if (down(first) || (left > 0 && !first.accepted.length)) return all;               // the service failed, or nothing the model wrote was usable: more rounds would only repeat that (the caller finishes locally)
  judge(first); base0 = all.accepted;
  // A LECTURE ASKED FOR MORE THAN IT HOLDS (a real one: 1,200 words for 50 hard questions - its first run got 26 in ten minutes): when most of what the checks
  // refuse is «gives away another question's answer», the rounds only meet that again; the count asked comes first, so that rule becomes a remark on the question
  // (every other check unchanged) and the report says so - instead of after an empty round, ten minutes later
  const saturated = (st) => { const gave = (st.rej_cross_giveaway || 0) + (st.rejected_leak || 0), refused = (st.rejected_validation || 0) + (st.rejected_verifier || 0) + (st.rejected_duplicate || 0) + (st.rejected_leak || 0); return gave >= 4 && gave >= 0.4 * refused; };
  const ease = () => { if (opts.aiOnly && !opts.giveOK && all.accepted.length < want && saturated(all.stats)) { opts = { ...opts, giveOK: true }; all.stats.giveaway_eased = 1; } };
  ease();
  for (let round = 1; round <= (opts.topupRounds || TOPUP_ROUNDS) && (all.accepted.length < want || opts.uncovered([]).size); round++) {      // (Claude only: up to four rounds - nothing is finished locally there)
    const est = first.stats.last_round_ms && first.stats.last_round_ms < roundMs ? first.stats.last_round_ms : roundMs / 2;      // a top-up of small requests lasts about as long as the retry round did
    // THE COUNT AND THE WHOLE LECTURE ARE NEVER CUT BY THE CLOCK (Claude only): on a slow day (answers of 26 s, up to 52 s) a real 50-question quiz reached 206 s
    // after two rounds, and the round that would have finished it was skipped for a 240 s limit - it ended at 42. A round for questions still missing, or a section
    // with text still unasked, runs whatever the time; only a safety ceiling (10 minutes) stops one. (The web edition finishes a short count locally, as before.)
    if(opts.stopReason && opts.stopReason()){all.stats.stop_admission=1;break;}
    if(opts.aiOnly && all.accepted.length>=want && until() && Date.now()>=until()){all.stats.soft_coverage_stop=1;break;}
    if (opts.aiOnly ? (hardUntil() && Date.now() > hardUntil()) : (until() && Date.now() + est > until())) { all.stats.topup_skipped_for_time = 1; break; }
    const deficit = Math.max(0, want - all.accepted.length), n = deficit ? Math.min(40, deficit + (opts.aiOnly ? Math.max(4, Math.ceil(deficit * .8)) : Math.min(5, Math.ceil(deficit * .3)))) : 0;     // ask more than is missing: some will be rejected (Claude only: nothing is filled locally, so more)
    const cov = coverSlots([...opts.uncovered([])], COVER_AT_ONCE); cov.forEach((x) => { x.slot = ++lastNo; x.difficulty = difficultyFor(st, x.qtype); });      // the tries for a section still without a question, side by side (they cost no extra time)
    const counts = {}; all.accepted.forEach((c) => { counts[c.objective_id] = (counts[c.objective_id] || 0) + 1; });
    const more = n > cov.length ? reinforcementSlots(pool, counts, n - cov.length, tries, { easy: !!opts.aiOnly, refused: refusedT, pageUse: pageUseOf(all.accepted, cov), words: wordsOf, skip }) : [];
    more.sort((a, b) => pageKey(a.pages) - pageKey(b.pages) || ORDER.indexOf(a.qtype) - ORDER.indexOf(b.qtype));
    more.forEach((s) => { s.slot = ++lastNo; s.difficulty = difficultyFor(st, s.qtype); tries[s.objective_id] = (tries[s.objective_id] || 0) + 1; });
    const slots = cov.concat(more); if (!slots.length) break; noteSlots(slots); all.stats.cover_slots = (all.stats.cover_slots || 0) + cov.length;
    shapeUp(slots, plan.slots.concat(extra));
    const sub = (stage, pct) => progress('retrying', Math.min(99, Math.round(100 * (all.accepted.length + (pct / 100) * deficit) / want)));
    const r = await generate(llm, { ...plan, slots, requested: want }, pagesList, st, sub, { ...opts, base: all.accepted, want: deficit, pipeline: !!opts.pipeline, deadline: until, hardDeadline: hardUntil });
    all.accepted.push(...r.accepted); all.dropped.push(...r.dropped); all.outcomes.push(...(r.outcomes || [])); for (const k in r.stats) all.stats[k] = (all.stats[k] || 0) + r.stats[k]; all.stats.topup_rounds = round;
    judge({ ...r, accepted: all.accepted }); ease();
    // nothing usable from a round for the count: more would only repeat that. A round that only tried a section still without a question goes on (once the count
    // was met, one failed try used to end the rounds and leave that section out with tries to spare); its tries are counted, so it still ends
    if (down(r)) break;
    // THE COUNT BEFORE A GIVEAWAY, ONCE: a round that brought nothing while questions are still missing, its questions refused only for giving another's answer away
    // (a lecture of few short slides, many questions asked of each), is run once more with that rule eased - every other check unchanged - and the report says so
    if (!r.accepted.length && more.length) { const gave = (r.dropped || []).some((d) => /يكشف إجابة سؤال آخر|إجابته يكشفها سؤال آخر/.test((d.reasons || []).join(' ')));
      // (Claude only) a round that brought nothing is tried ONCE more on fresh facts (its slots point at sentences no accepted question quotes) - the giveaway rule
      // is never eased to fill the count; a second empty round ends the rounds, and the quiz says what is missing («أكمل الأسئلة الناقصة»)
      if(opts.aiOnly && !all.stats.empty_round_retry && !(opts.stopReason&&opts.stopReason()) && [...pool].some(o=>!skip.has(o.id))){all.stats.empty_round_retry=1;continue;}
      // ...then, the count before a giveaway, as a last resort: a round still empty for questions refused only for giving another's answer away is run once more with that
      // rule eased (it becomes a remark on the question; every other check unchanged) - the count asked is delivered
      if (gave && !opts.giveOK && all.accepted.length < want) { opts = { ...opts, giveOK: true }; all.stats.giveaway_eased = 1; continue; } break; }
  }
  if (judge.gaveUp) all.stats.cover_unaskable = judge.gaveUp.length;
  if (askedOut) all.stats.asked_out = askedOut;
  if (all.accepted.length > want) {            // exactly the count asked for: the surplus (from asking a little more) goes first among reinforcement questions that carry remarks, then the latest
    const old = new Set(prior), was = { has: (c) => old.has(c) || !!(opts.pinned && opts.pinned(c)) };      // a question an interrupted run had already written and checked is kept first (it is paid for) - and one a student is already solving (a live quiz)
    const rank = (c) => (was.has(c) ? -1 : c.extra ? ((c.issues || []).some((i) => i.severity === 'minor') ? 2 : 1) : 0); const secOf = (c) => c.section_key || String(c.objective || c.objective_id || '').toLowerCase().replace(/\s*\((?:cont(?:inued)?[^)]*)\)\s*$/i, '');
    all.accepted.sort((a, b) => rank(a) - rank(b) || a.slot - b.slot);
    // drop from the end, but never a section's only question (the quiz keeps covering the whole lecture) - first where the objective too keeps a question, then
    // where only the section does; then, if still over, the plain order
    const keep = all.accepted.slice(); const n = {}, m = {}; const ks = (c) => { const k = [...secsOf(c)]; return k.length ? k : [secOf(c)]; };
    keep.forEach((c) => { ks(c).forEach((k) => { n[k] = (n[k] || 0) + 1; }); m[c.objective_id] = (m[c.objective_id] || 0) + 1; });
    for (const strict of [true, false]) for (let i = keep.length - 1; i >= 0 && keep.length > want; i--) { const c = keep[i];
      if (!was.has(c) && ks(c).every((k) => n[k] > 1) && (!strict || m[c.objective_id] > 1)) { ks(c).forEach((k) => { n[k]--; }); m[c.objective_id]--; keep.splice(i, 1); } }
    all.accepted = keep.slice(0, want);
  }
  return all;
}
/* ---------------------------------------------------------------- reading a PDF page back into sentences
 * A PDF stores VISUAL lines: a sentence of a handout, a paper or a long bullet is cut at every line end ("are pop-" / "ular"), and the question builder - which reads line by
 * line, the way slides are written - then made questions out of half sentences. reflowLines() puts the visual lines of one page back into paragraphs:
 *  - a line that is cut by a hyphen and continues in lower case is joined without the hyphen ("activ-" + "ities" -> "activities"; "self-" + "aware" keeps its hyphen)
 *  - a line that is as wide as the text column, does not end a sentence and is followed by a lower-case (or digit) start is joined with a space
 *  - never joined: a bullet or a numbered item, a change of font size (a heading), a paragraph gap, and a short line (a slide title, a short bullet)
 *  lines: [{ text, x0, x1, y, h }] in reading order (y grows upwards, as in PDF space). Returns the page text, one paragraph per line. */
const LINE_BULLET = /^[\s ]*(?:[•●▪◦○■□▫‣⁃·*]|[-–—]\s|\(?\d{1,2}[.)]\s|\(?[a-zA-Z][.)]\s|[٠-٩]{1,2}[.)]\s)/;
const KEEP_HYPHEN = /(?:^|[\s(])(self|non|well|multi|co|pre|post|anti|semi|cross|long|short|high|low|full|half|two|three|four|five|first|second|third|real|time|state|trans|inter|intra|extra|over|under|ill|all|x|t|e)-$/i;
const pct = (arr, q) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))] : 0; };
function reflowLines(lines) {
  const L = lines.map((l) => ({ ...l, text: String(l.text || '').replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
  // a bullet glyph alone on its line (Keynote/PowerPoint export) belongs to the line after it
  for (let i = 0; i < L.length - 1; i++) if (/^[•●▪◦○■□▫‣⁃·*–-]$/.test(L[i].text)) { L[i + 1] = { ...L[i + 1], text: L[i].text + ' ' + L[i + 1].text, x0: Math.min(L[i].x0, L[i + 1].x0) }; L.splice(i, 1); i--; }
  // the slide TITLE (the biggest type on the page) comes first, wherever the export put it: Keynote writes it LAST, and the questions then did not know what the slide is about
  const hs = L.map((l) => l.h).filter((x) => x > 0).sort((a, b) => a - b); const med = hs.length >= 3 ? hs[Math.floor(hs.length / 2)] : 0;
  if (med) { const maxH = Math.max(...L.map((l) => l.h || 0)); const big = L.filter((l) => l.h >= med * 1.12 && l.h >= maxH * 0.97 && l.text.split(/\s+/).length <= 12); const at = big.length ? L.indexOf(big[0]) : -1;      // (Keynote titles are only ~15% bigger than the text)
    // (and only a title AT THE TOP of the slide: a big word in its middle - «… DISSOLVED SALTS OF THE SOURCE / EXCEPT / SUSPENDED SAND …», as a real slide had it -
    // is the sentence's own, and moved first it broke the sentence and named the slide's section «EXCEPT»)
    const rest = L.filter((l) => !big.includes(l)), top = (l) => l.y + (l.h || 0), placed = L.every((l) => Number.isFinite(l.y));
    if (big.length && big.length <= 3 && at > 0 && at >= L.length - 3 && (!placed || Math.min(...big.map(top)) >= Math.max(...rest.map(top)) - 0.5 * big[0].h)) { L.length = 0; L.push(...big, ...rest); } }
  if (L.length < 2) return L.map((l) => l.text).join('\n');
  const wide = L.filter((l) => l.text.length >= 25).map((l) => l.x1 - l.x0); const ref = wide.length >= 4 ? pct(wide, 0.85) : 0, maxW = wide.length ? Math.max(...wide) : 0;
  const gaps = []; for (let i = 1; i < L.length; i++) { const g = L[i - 1].y - L[i].y; if (g > 0) gaps.push(g); } const gap = pct(gaps, 0.5) || 0;
  const out = [L[0].text]; let prev = L[0];
  for (let i = 1; i < L.length; i++) {
    const l = L[i], t = out[out.length - 1]; let join = null;
    const sameSize = !prev.h || !l.h || Math.abs(prev.h - l.h) <= Math.max(prev.h, l.h) * 0.15;
    // a line that reaches the edge of the text column: judged against the page's usual line width; on a page of only a few lines (a slide, a short note) only a LONG line
    // that reaches the widest line counts - a short bullet ("filtration of blood plasma") is not a wrapped sentence
    const wPrev = prev.x1 - prev.x0, full = prev.text.length >= 25 && ((ref > 0 && wPrev >= ref * 0.72) || (prev.text.length >= 55 && maxW > 0 && wPrev >= maxW * 0.85));
    const g = prev.y - l.y, paraGap = gap > 0 && g > gap * 1.7, colJump = g < -2;      // a paragraph gap / the next column (or a figure above)
    const ends = /[.!?؟:;؛]["”’)\]]?$/.test(t), lower = /^[a-z]/.test(l.text), latinTail = /[A-Za-z0-9%)\]'’"”,]$/.test(t) && /[A-Za-z]/.test(t.slice(-30));
    if (sameSize && !LINE_BULLET.test(l.text) && !ends) {
      if (/[A-Za-z]{2}-$/.test(t) && lower && (full || !paraGap)) join = KEEP_HYPHEN.test(t) ? '' : 'dehyphen';
      else if (latinTail && (lower || /^[0-9(]/.test(l.text)) && full && !paraGap && (!colJump || lower)) join = ' ';
      else if (/,$/.test(t) && lower && !paraGap && !colJump) join = ' ';
      else if (!/[A-Za-z]/.test(t.slice(-12)) && /[؀-ۿ]/.test(t) && /[؀-ۿ]/.test(l.text.slice(0, 3)) && full && !paraGap && !colJump && l.text.length >= 2) join = ' ';      // Arabic has no case: a full-width line that does not end a sentence continues
    }
    if (join === null) out.push(l.text);
    else out[out.length - 1] = join === 'dehyphen' ? t.slice(0, -1) + l.text : t + join + l.text;
    prev = l;
  }
  return out.join('\n');
}

window.QZE = { _lab: { plainWords, numbersIn, inSlide, unexplained, titleLines, PICTURE_Q }, repairV1, STEPS, STEP_TEXT, DEEP, CALIB, EXAM_MIX, EXAM_FORMS, examForms, QT_EXAM, EXAM_RULE, RULES_EXAM, COORD_RULE, COORD_PEN, formCode, formText, cleanStem, WHICH, _EXHAUSTED: EXHAUSTED, _placeRefs: placeRefs, _placeRef: placeRef, _nearFirst: nearFirst, _subjectPages: subjectPages, _metaFree: metaFree, _GARBLED: GARBLED, labelOnlyPages, lectureQuestions, _titleLines: titleLines, makeExplain, makeExplainBatch, checkExplain, partialExplain, makeSlideAnswer, readFigure, checkFigure, FIG, makeTutorReply, makeSimilar, checkTutor, anchorKey, checkSimilar, assignForms, AI_FORMS, FL, FORM_TIPS, formIndex, densityOf, learnForms, mergeProfiles, formGuide, formsProgress, exploreSlots, famOf, META_OPT, _judge: judge, KEEP_HYPHEN, reflowLines, checkCorrection, makeCorrection, cleanFix, isArabicText, normRefs, normType, normObjectives, fallbackObjectives, normProfile, mergeAgentProfiles, reconcileProfile, attachSupports, profileAgent, levelOf, STOP, llmCheckBatch, QT, ORDER, detectField, support, buildPlan, analyse, generate, generateToCount, reinforcementSlots, difficultyFor, pageKey, orderQuestions, validateQ, quoteIn, norm, toks, jac, P, mapLimit, arRatio, pn, dupOf, leaks, _answeredBy: answeredBy, _ctoks: ctoks, _trueTexts: trueTexts };
})();
