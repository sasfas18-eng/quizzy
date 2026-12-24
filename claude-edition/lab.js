/* Quizzy · THE INTERACTIVE SUMMARY («الملخص التفاعلي») — engine. Pure logic, no DOM/db: it receives an `llm.json(task, system, prompt, opts)` function, like engine.js.
 * THE AGENT. Claude reads the whole lecture (and sees its slides, where their pictures are kept), JUDGES it as a teacher would - its idea, how hard it is, what is most
 * worth knowing, what students mix up - and decides, part by part, whether an idea is best SEEN, READ or both (makeLabPlan). Then for every STATION it writes the
 * content as data (what it IS: an order, a comparison, opposite effects, values…) and, where there is something to see, it DRAWS the picture, looks at its own drawing
 * and corrects it (makeLabDrawing). The app lays all of it out (frontend/js/lab_core.js, lab_board.js): Claude never writes the page.
 * NOTHING UNCHECKED IS SHOWN. A station goes through: (1) the checks here - every entry quotes a line of its slide, no number the slides do not hold, terms and table
 * cells in the slides' own words, a rise drawn as a rise; (2) a SECOND READER that sees only the slides and the finished station, lists what the slides do not
 * support and answers the question without being told the key; (3) what is refused is written again, and what is still refused is left out. A line of the slides that
 * no entry covers is kept as it is written on the slide, so nothing the lecturer taught is lost. */
(() => {
const E = window.QZE; if (!E || !E._lab) return;
const { plainWords, numbersIn: rawNumbers, inSlide, unexplained, titleLines, PICTURE_Q } = E._lab; const { isArabicText, arRatio } = E;
const clean = (t) => String(t == null ? '' : t).replace(/[*#`_]{1,3}(?=\S)|(?<=\S)[*#`]{1,3}/g, '').replace(/\s+/g, ' ').trim();
const LAB_V = 2;      // 1: no evaluation, no drawings (still opened by the page)
const numbersIn = (t) => rawNumbers(String(t == null ? '' : t).replace(/(\d)\s*\.\s+(?=\d)/g, '$1.'));      // «0. 033 sec» is 0.033 (a real slide)
/* a slide with nothing under its title (its picture only, or the opening of a part): nothing to write from - it made filler («this slide is about the valves») */
const COVER_RX = /prepared by|presentation|lecture|chapter|\b(?:dr|prof)\b|ph\.?\s?d|copyright|المحاضرة|إعداد/i;
const bare = (s, first) => { if (first && wordsOf(s.text) < 26 && COVER_RX.test(s.text) && !/[•:]/.test(s.text)) return true;      // (the cover: the title, who prepared it)
  const ls = String(s.text || '').split('\n').map((l) => l.trim()).filter((l) => /\p{L}/u.test(l)); return !ls.slice(ls.length ? titleLines(ls) : 0).some((l) => plainWords(l).length >= 3); };
// an Arabic sentence, whatever English terms it keeps («تصل النبضة إلى AV node عبر internodal pathways»: half its letters are English, and it is Arabic)
const arabicText = (t) => isArabicText(t) || ((String(t).match(/[\u0621-\u064A]{2,}/g) || []).length >= 3 && arRatio(t) >= .2);
// what each shape holds: the list of its entries (`list`), how few and how many, and whether their ORDER is part of what it says
const SHAPES = {
  steps: { list: 'steps', min: 3, max: 10, ordered: true }, curve: { list: 'steps', min: 3, max: 9, ordered: true }, phases: { list: 'steps', min: 3, max: 12, ordered: true },
  compare: { list: 'rows', min: 2, max: 14 }, switch: { list: 'states', min: 2, max: 3 }, numbers: { list: 'items', min: 3, max: 14 },
  tree: { list: 'branches', min: 2, max: 8 }, cards: { list: 'cards', min: 2, max: 12 } };
const THEMES = { heart: 'the heart, blood and vessels', lungs: 'breathing and the lungs', kidney: 'the kidney, urine, body fluids', gut: 'digestion, the liver, nutrition', nerves: 'the nervous system, senses, mind', microbes: 'microbes, infection, immunity', hormones: 'hormones and glands', bones: 'bones, joints, muscles', skin: 'the skin', repro: 'reproduction, pregnancy, growth', care: 'nursing care, health, ethics, communication', general: 'anything else' };
const THEME_RX = [['heart', /\b(heart|cardiac|cardio|atri(?:a|um|al)|ventric|ecg|blood vessel|haemat|hemat)/gi], ['lungs', /\b(lung|respirat|alveol|bronch|ventilat|pulmon)/gi], ['kidney', /\b(renal|kidney|nephr|glomerul|urin|tubul)/gi], ['gut', /\b(gastr|intestin|digest|liver|bile|stomach|colon|nutrit)/gi],
  ['nerves', /\b(neuro|nervous|brain|synap|spinal|psych|stress|coping)/gi], ['microbes', /\b(bacteri|virus|viral|microb|fung|infect|pathogen|antibiot|immun)/gi], ['hormones', /\b(hormone|endocrin|thyroid|insulin|pituitar|adrenal)/gi], ['bones', /\b(bone|skelet|joint|muscle|osteo|cartilage)/gi],
  ['skin', /\b(skin|epiderm|dermis|dermat|melan)/gi], ['repro', /\b(reproduct|ovar|uter|testi|pregnan|fetal|fertil)/gi], ['care', /\b(nurs|patient|client|care|ethic|health|teaching|admission)/gi]];
/** the theme by the lecture's own words (Claude named none, or one that does not exist) */
const themeOf = (text) => { let best = 'general', n = 3; for (const [k, rx] of THEME_RX) { const c = (String(text).match(rx) || []).length; if (c > n) { best = k; n = c; } } return best; };

/* THE DRAWN MODELS: a figure the app has (drawn by hand, checked once), whose named parts a station lights up. Only the heart so far; a model is one entry here and
 * its drawing in lab_core.js. */
const FIGURES = { heart: { rx: /\b(heart|cardiac|atri(?:a|um|al)|ventric|valve|sa node|s a node|av node|a v node|purkinje|aort)/i,
  parts: { RA: 'right atrium', LA: 'left atrium', RV: 'right ventricle', LV: 'left ventricle', SEPTUM: 'septum', AORTA: 'aorta', PA: 'pulmonary artery / trunk', PV: 'pulmonary veins', VC: 'venae cavae (superior or inferior)', TRICUSPID: 'tricuspid valve', MITRAL: 'mitral (bicuspid) valve', PULMONIC: 'pulmonary valve', AORTIC: 'aortic valve',
    SA: 'SA node', INTERNODAL: 'inter-nodal pathways', AV: 'AV node', BUNDLE: 'AV bundle (bundle of His)', BRANCHES: 'right and left bundle branches', PURKINJE: 'Purkinje fibers' } } };

/** the picture whose parts a station's entries light up: the app's own model, or the one drawn for this station. { name, parts: { ID: name } } or null */
const figOf = (st) => (st.figure && FIGURES[st.figure] ? { name: st.figure, parts: FIGURES[st.figure].parts } : st.draw ? { name: '', parts: Object.fromEntries(st.draw.parts.map((p) => [p.id, p.name])) } : null);

/** the JSON object of an answer whose brackets were closed once too often (measured: about one long station in fifteen; «…]}}, \"note\": …» closes the object before its end). A closer that matches nothing, or that would end the object while its next field follows, is dropped; anything else wrong throws as before */
function mendJson(text) { const t = String(text || '').replace(/```(?:json)?/g, ''); const a = t.indexOf('{'); if (a < 0) throw new SyntaxError('no JSON'); let out = '', str = false; const st = [];
  for (let i = a; i < t.length; i++) { const ch = t[i]; if (str) { out += ch; if (ch === '\\') out += t[++i] || ''; else if (ch === '"') str = false; continue; }
    if (ch === '"') { str = true; out += ch; continue; } if (ch === '{' || ch === '[') { st.push(ch); out += ch; continue; }
    if (ch === '}' || ch === ']') { if (!st.length || st[st.length - 1] !== (ch === '}' ? '{' : '[')) continue; if (st.length === 1 && /^[\s}\]]*,\s*"/.test(t.slice(i + 1))) continue; st.pop(); out += ch; if (!st.length) break; continue; }
    out += ch; }
  return JSON.parse(out); }

// ---------------------------------------------------------------- 1) THE PLAN: the lecture divided into stations
const want = (n) => { const mid = Math.max(3, Math.round(n / 4)); return [Math.max(2, Math.min(3, n), Math.round(mid * 0.7)), Math.max(3, Math.min(16, Math.round(mid * 1.4)))]; };
const P = {};
const MODES = ['visual', 'mixed', 'text']; const DRAWN_MAX = 8;      // pictures drawn for one lecture: each costs Claude about as much as writing a station, and they are for what must be seen
const drawnMax = (n) => Math.max(2, Math.min(DRAWN_MAX, Math.round(n / 4)));
P.plan = (slides, title, fb, eyes) => { const [lo, hi] = want(slides.length); const cap = Math.max(260, Math.floor(60000 / Math.max(1, slides.length)));
  return [`You are the AGENT that turns a university lecture into an interactive summary for an Arabic-speaking student. First you JUDGE the lecture as an experienced teacher would; then you decide, part by part, how each idea is best understood: seen, read, or both. Nobody tells you the form: you choose it from what the content is and from what a student finds hard in it. The content itself is written later.
YOUR JUDGEMENT ("eval")
- "core": the whole lecture in one Arabic sentence (at most 110 characters) that says its idea, not its topic.
- "nature": what kind of lecture this is and how it is best studied, one Arabic sentence.
- "hard": 1 (easy), 2 or 3 (hard); "hard_why": one short Arabic sentence, what makes it so.
- "must": the 3 to 5 things most worth knowing for an exam, each {"ar": one short Arabic sentence, "q": the slide line that says it, copied EXACTLY, "p": its slide number}.
- "confuse": 1 to 3 things students mix up here, each told apart in one Arabic sentence, same fields; [] when the slides give none.
- "approach": one or two short Arabic sentences to the student: how you chose to present this lecture, and why.
Everything you state about the subject is on the slides; the judgement of how hard it is and how to study it is yours.
THE STATIONS. A station is one screen that gets ONE idea across.
1. Slides that teach one idea together make one station, in the lecture's own order. One process told over many slides (each phase on its own slide) is ONE station, not one per phase. Two different ideas are two stations even when they are on neighbouring slides. For this lecture: ${lo} to ${hi} stations.
2. EVERY slide that teaches something belongs to exactly one station (give the slide numbers). Only a cover, objectives, an outline, references, a closing or a pure repetition goes to "skip".
3. "name": 1 to 3 Arabic words, at most 22 characters. "weight": 1 to 3, how much this station matters in the lecture.
4. "mode": "visual" - the idea is a thing, a place, a movement or a change: seeing it IS understanding it, few words are needed. "mixed" - the picture carries half and the words the other half (causes, conditions, meanings). "text" - the idea is made of words (a definition, a principle, an attitude, a policy): a picture would only decorate it.
5. "shape" is what the content IS - never chosen for looks:
   "steps" - the slides state an ORDER: a pathway, a process, a procedure, a cascade, a cycle.
   "curve" - an ordered process in which the slides state, for every stage, how ONE measured quantity changes (rises / falls / stays): a potential, a pressure, a hormone's level.
   "phases" - ordered stages, and the slides give the DURATION of every stage in numbers.
   "compare" - two to four things described on the same points (a comparison table, "A versus B").
   "switch" - two or three opposite conditions or agents and what EACH does to the same parts (stimulation / inhibition, excess / deficiency).
   "numbers" - three or more values, ranges or normal limits to know.
   "tree" - a classification: kinds, and what belongs under each.
   "cards" - separate facts, definitions, functions or a list with no order. Use it when nothing above truly fits; a bulleted list is NOT an order.
6. "draw": the picture to be drawn for the station, or null. An illustrator draws it from your words alone as one flat textbook picture, and its parts light up one by one while the student reads. Give it when the station is about something that has a form: an organ, a tissue, a cell, a vessel, a joint, a device, a position, a path through the body, a movement. {"scene": "what is drawn, from which side or in which section, what lies next to what - in English, one to three sentences", "parts": [{"id": "MANDIBLE", "name": "Mandible"}], "flow": "what moves along the picture and from where to where, or null"${eyes ? ', "like": the number of the slide whose figure shows this (the illustrator will follow it), or null' : ''}}. "parts": 2 to 9 things the slides NAME and this station teaches, "name" as the slides spell it, each clearly visible as its own area in that one picture. Never a drawing of text, a table, a chart, a list of icons or objects, manners, an abstract idea or a person thinking: when the idea is understood just as well without the picture, "draw" is null. At most ${drawnMax(slides.length)} pictures for this lecture: the stations where seeing matters most.
7. "figure": the app has its own moving model of the HEART (chambers, valves, vessels and conducting system light up; it contracts, its valves open). Give "figure": "heart" to a station about the heart's cycle, conduction or chambers, and then "draw" is null; otherwise "figure" is null.
8. "why": one short Arabic sentence to the student: why this idea is shown this way. It speaks of the form only and states nothing about the subject.
9. "theme": the subject the lecture is about - one of: ${Object.entries(THEMES).map(([k, v]) => `"${k}" (${v})`).join(', ')}. "title": the subject as a short Arabic title (at most 40 characters), technical terms may stay in English.${eyes ? `
YOU ALSO SEE THE SLIDES: the attached sheets show the slides that carry a figure, each under its number. Use them to judge what the lecture shows rather than says, and which slide's figure a drawing should follow.` : ''}`,
  `LECTURE FILE: ${String(title || '').slice(0, 160)}\n${slides.length} SLIDES:\n\n${slides.map((s) => `=== SLIDE ${s.page_no}\n${String(s.text || '').slice(0, cap)}`).join('\n\n')}${fb ? `\n\nYOUR PREVIOUS PLAN WAS REFUSED: ${fb}` : ''}
Return JSON: {"title": "...", "theme": "...", "eval": {"core": "...", "nature": "...", "hard": 2, "hard_why": "...", "must": [{"ar": "...", "q": "...", "p": 4}], "confuse": [], "approach": "..."}, "stations": [{"name": "...", "slides": [4, 5], "weight": 2, "mode": "visual", "shape": "...", "figure": null, "draw": null, "why": "..."}], "skip": [{"slide": 1, "why": "cover"}]}`]; };
const SKIP_RX = /take home|objective|outline|reference|thank|summary|agenda|contents|learning outcome|questions\s*\?|الأهداف|المراجع|شكر/i;
const wordsOf = (t) => (String(t || '').match(/[\p{L}\p{N}]+/gu) || []).length;
const skippable = (s) => wordsOf(s.text) < 14 || SKIP_RX.test(String(s.text || '').split('\n').slice(0, 2).join(' '));
const MAX_CHARS = 7000;
/** what Claude planned, made whole: every slide in exactly one station (a slide left out goes to the station it follows), known shapes only. { plan, bad: what to say when it is asked again } */
function checkPlan(r, slides, title) {
  const bad = []; const by = new Map(slides.map((s) => [s.page_no, s])), used = new Set(); const names = new Set(); const all = slides.map((s) => s.text).join('\n');
  let stations = (r && Array.isArray(r.stations) ? r.stations : []).map((x) => { if (!x || typeof x !== 'object') return null;
    const pages = [...new Set((Array.isArray(x.slides) ? x.slides : []).map(Number))].filter((p) => by.has(p) && !used.has(p)).sort((a, b) => a - b); if (!pages.length) return null; pages.forEach((p) => used.add(p));
    let name = clean(x.name).slice(0, 30); if (!name || names.has(name)) name = ''; if (name) names.add(name); const shape = SHAPES[x.shape] ? x.shape : 'cards'; const text = pages.map((p) => by.get(p).text).join('\n');
    const figure = FIGURES[x.figure] && FIGURES[x.figure].rx.test(text) ? x.figure : null; const draw = figure || x.mode === 'text' ? null : checkDraw(x.draw, pages.map((p) => by.get(p)), by); const why = clean(x.why);
    return { name, shape, figure, slides: pages, weight: [1, 2, 3].includes(Number(x.weight)) ? Number(x.weight) : 2, mode: draw || figure ? (x.mode === 'visual' ? 'visual' : 'mixed') : MODES.includes(x.mode) && !['cards', 'tree', 'steps'].includes(shape) ? x.mode : 'text', draw, why: arabicText(why) && why.length <= 170 && !/\d/.test(why) ? why : '' }; }).filter(Boolean);
  { const l = stations.filter((x) => x.draw).sort((a, b) => b.weight - a.weight || (a.mode === 'visual' ? 0 : 1) - (b.mode === 'visual' ? 0 : 1)); l.slice(drawnMax(slides.length) + 1).forEach((x) => { x.draw = null; if (['cards', 'tree', 'steps'].includes(x.shape)) x.mode = 'text'; }); }
  const skip = new Set((r && Array.isArray(r.skip) ? r.skip : []).map((x) => Number(x && typeof x === 'object' ? x.slide : x)).filter((p) => by.has(p) && !used.has(p) && skippable(by.get(p))));
  const lost = slides.filter((s) => !used.has(s.page_no) && !skip.has(s.page_no)); const [, hi] = want(slides.length);
  if (!stations.length) bad.push('Give the stations asked for.');
  if (lost.length) bad.push(`These slides teach something and are in no station: ${lost.map((s) => s.page_no).join(', ')}. Put each in the station it belongs to, or make one for them.`);
  if (stations.length > hi + 3) bad.push(`Too many stations (${stations.length}): join those that teach one idea, at most ${hi}.`);
  if (!stations.length) return { plan: null, bad };
  for (const s of lost) { const at = stations.filter((x) => x.slides[0] < s.page_no).sort((a, b) => Math.max(...b.slides.filter((p) => p < s.page_no)) - Math.max(...a.slides.filter((p) => p < s.page_no)))[0] || stations[0]; at.slides.push(s.page_no); at.slides.sort((a, b) => a - b); }
  // a station that holds more than one request reads well is cut in two, in order
  stations = stations.flatMap((x) => { const parts = [[]]; let n = 0; for (const p of x.slides) { const l = by.get(p).text.length; if (n && n + l > MAX_CHARS) { parts.push([]); n = 0; } parts[parts.length - 1].push(p); n += l; } return parts.map((slidesOf, i) => ({ ...x, ...(i ? { draw: null, mode: x.figure ? x.mode : 'text' } : {}), name: i && x.name ? `${x.name} ${i + 1}` : x.name, slides: slidesOf })); });
  stations.forEach((x, i) => { if (!x.name) x.name = 'المحطة ' + (i + 1); });
  const t = clean(r.title).slice(0, 60);
  return { plan: { v: LAB_V, title: t || clean(title), theme: THEMES[r.theme] && r.theme !== 'general' ? r.theme : themeOf(all), stations }, bad };
}
/** the picture a station asks for: named parts its own slides speak of (2 to 9), or null */
function checkDraw(d, own, by) { if (!d || typeof d !== 'object' || !Array.isArray(d.parts)) return null; const scene = clean(d.scene).slice(0, 700); if (scene.length < 20) return null; const R = readerOf({ slides: own }), all = readerOf({ slides: [...by.values()] }); const seen = new Set();
  const parts = d.parts.map((p) => ({ id: String((p && p.id) || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24), name: clean(p && p.name) })).filter((p) => /^[A-Z]/.test(p.id) && !['BASE', 'FLOW'].includes(p.id) && p.name && p.name.length <= 40 && (R.said(p.name) || all.said(p.name)) && R.known(p.name) && !seen.has(p.id) && seen.add(p.id)).slice(0, DRAW_MAX);
  const flow = clean(d.flow); const like = Number(d.like); return parts.length < 2 ? null : { scene, parts, flow: flow && !/^(?:null|none|no)$/i.test(flow) ? flow.slice(0, 220) : null, ...(by.has(like) ? { like } : {}) }; }
/** the agent's judgement of the lecture, as far as it stands on the slides: every «must» and «confuse» quotes its line, no number the slides do not hold */
function checkEval(v, slides) { if (!v || typeof v !== 'object') return null; const R = readerOf({ slides }); const line = (t, max) => { t = clean(t); return arabicText(t) && t.length >= 10 && t.length <= max && R.known(t) ? t : ''; };
  const items = (l, k) => (Array.isArray(l) ? l : []).slice(0, 6).map((o) => { const ar = line(o && o.ar, 260), w = placeQuote(o && o.q, o && o.p, R); return ar && w ? { ar, ...w } : null; }).filter(Boolean).map((o, i) => ({ id: k + i, ...o }));
  const e = { core: line(v.core, 170), nature: line(v.nature, 260), hard: [1, 2, 3].includes(Number(v.hard)) ? Number(v.hard) : 0, hard_why: line(v.hard_why, 200), must: items(v.must, 'm').slice(0, 5), confuse: items(v.confuse, 'c').slice(0, 3), approach: line(v.approach, 320) };
  return e.core || e.must.length ? e : null; }
P.judge = (slides, e) => { const cap = Math.max(260, Math.floor(60000 / Math.max(1, slides.length))); return [`You check what a teacher wrote about a lecture before students read it. You see the lecture's slides and the teacher's statements. Find every statement that says something about the SUBJECT which the slides do not support: it contradicts them, adds a fact, a cause or a number, or gives to one thing what the slides say of another. The usual meaning of a term, the slides' content in other (Arabic) words, and an opinion on how hard the lecture is or how to study it are fine. Do not report style or something left out.`,
  `${slides.map((s) => `=== SLIDE ${s.page_no}\n${String(s.text || '').slice(0, cap)}`).join('\n\n')}\n\nSTATEMENTS:\n${judged(e).map(([id, t]) => `${id}. ${t}`).join('\n')}\nReturn JSON: {"wrong": [{"id": "m1", "why": "what the slides say instead"}]}`]; };
const judged = (e) => [['core', e.core], ['nature', e.nature], ['hard_why', e.hard_why], ...e.must.map((x) => [x.id, x.ar]), ...e.confuse.map((x) => [x.id, x.ar]), ['approach', e.approach]].filter(([, t]) => t);
/** the judgement once a second reader has been through it: what the slides do not support is gone. null: nothing left (or it was not read: it is not shown) */
async function checkLabEval(llm, all, e) { const slides = all.filter((s, i) => !bare(s, i === 0)); if (!e || !slides.length) return null; const [sys, pr] = P.judge(slides, e); let v = null;
  for (let k = 0; k < 2 && !v; k++) { const r = await llm.json('lab_review', sys, pr, { mend: mendJson }); if (r && Array.isArray(r.wrong)) v = r; } if (!v) return null;
  const no = new Set(v.wrong.map((w) => String((w && w.id) || ''))); const t = (k) => (no.has(k) ? '' : e[k]); const out = { ...e, core: t('core'), nature: t('nature'), hard_why: t('hard_why'), approach: t('approach'), must: e.must.filter((x) => !no.has(x.id)), confuse: e.confuse.filter((x) => !no.has(x.id)) };
  return out.core || out.must.length ? out : null; }
/** no plan came back sound: the lecture in its own order, a few slides a station (its content is still written and checked like any other) */
function plainPlan(slides, title) { const [, hi] = want(slides.length); const per = Math.max(2, Math.ceil(slides.length / hi)); const stations = []; for (let i = 0; i < slides.length; i += per) stations.push({ name: 'المحطة ' + (stations.length + 1), shape: 'cards', figure: null, slides: slides.slice(i, i + per).map((s) => s.page_no) });
  return checkPlan({ stations }, slides, title).plan; }
/** the agent reads (and, when `eyes.sheets` are given, sees) the lecture: its judgement and its plan. eval is still to be checked (checkLabEval) */
async function makeLabPlan(llm, all, title, eyes = null) {
  const slides = all.filter((s, i) => !bare(s, i === 0)); if (!slides.length) return null;
  let fb = null, last = null;
  for (let k = 0; k < 2; k++) { const pics = eyes && eyes.sheets && eyes.sheets.length ? { images: eyes.sheets } : null; const [sys, pr] = P.plan(slides, title, fb, pics); let r;
    try { r = await llm.json('lab_plan', sys, pr, { mend: mendJson, ...(pics || {}) }); } catch (e) { if (pics && ['image_rejected', 'images_unavailable', 'too_large'].includes(e && e.code)) { eyes = null; k--; continue; } if (e && e.code === 'invalid_json' && k === 0) { fb = 'it was not one valid JSON object: check its brackets and quotes.'; continue; } if (k === 0 || (e && e.code === 'quota')) throw e; break; }
    const { plan, bad } = checkPlan(r, slides, title); if (plan) { plan.eval = checkEval(r.eval, slides) || (last && last.eval) || null; last = plan; } if (plan && !bad.length) return plan; fb = bad.join(' '); }
  return last || plainPlan(slides, title);
}

// ---------------------------------------------------------------- 2) A STATION: its content, written as data
const ENTRY = '{"t": "...", "ar": "...", "q": "...", "p": 4}';
const SPEC = {
  steps: (f) => `"steps": the stages in the order the slides STATE (3 to 10), each ${ENTRY.replace('}', f + '}')}. "loop": true only when the slides say the last stage leads back to the first. "tracks" (optional, at most 4): things whose STATE the slides give at EVERY stage (a valve open / closed, a level high / low) - {"name": "AV valves", "vals": [one short value per stage, the same state always spelled the same]}; leave it out when the slides do not give a state for every stage.
Fields: "steps": [...], "loop": false, "tracks": []`,
  curve: (f) => `"measure": the one quantity the curve shows, as the slides name it. "start": its level before the first stage (0 lowest to 10 highest). "steps": the stages in order (3 to 9), each ${ENTRY.replace('}', ', "dir": "up|down|flat", "level": 7' + f + '}')} - "dir": how the quantity changes in that stage according to the slides, "level": where it is when the stage ends (up: higher than before; down: lower; flat: the same). The levels only show rises and falls, they are not values.
Fields: "measure": "...", "start": 1, "steps": [...]`,
  phases: (f) => `"unit": the unit of the durations as on the slides. "steps": the stages in order (3 to 12), each ${ENTRY.replace('}', ', "dur": 0.05, "group": "..."' + f + '}')} - "dur": its duration, the number written on the slides; "group": the larger period it belongs to as the slides name it (e.g. Systole), or "". "loop": true when the slides call it a cycle. "tracks" (optional, at most 4): things whose STATE the slides give at every stage - {"name": "AV valves", "vals": [one short value per stage, the same state always spelled the same]}.
Fields: "unit": "sec", "loop": true, "steps": [...], "tracks": []`,
  compare: (f) => `"cols": the two to four things compared, as the slides name them. "rows": the points they are compared on (2 to 14), each {"label": "the point, 1 to 4 words", "cells": [one per column, in the slides' words, at most 8 words; "—" when the slides do not say], "q": "...", "p": 11}. Cells that say the same thing must be spelled the same.
Fields: "cols": ["...", "..."], ${f ? '"on": [["ID"], ["ID"]], ' : ''}"rows": [...]`,
  switch: (f) => `"states": the two or three opposite conditions, each {"t": "its name", "ar": "what it does overall, one short sentence", "effects": [{"part": "the part it acts on, as the slides name it", "dir": "up|down|none|change", "ar": "what happens there, 2 to 8 words", "q": "...", "p": 15${f}}]} - "up": increased / faster / stronger, "down": decreased / slower / weaker, "none": the slides say there is no effect, "change": another kind of effect. The same parts, spelled the same, in every state the slides give them for (2 to 8 parts).
Fields: "states": [...]`,
  numbers: (f) => `"items": the values to know (3 to 14), each {"t": "what is measured", "v": "the value exactly as written on the slide, with its unit", "lo": 6, "hi": 8, "unit": "mm Hg", "ar": "...", "q": "...", "p": 20${f}} - "lo" and "hi": the ends of the range as numbers (the same number twice for a single value; null for the end the slides leave open, as in "more than 25").
Fields: "items": [...]`,
  tree: (f) => `"root": what is classified, 1 to 5 words. "branches": its kinds (2 to 8), each {"t": "...", "ar": "...", "q": "...", "p": 6, "leaves": [${ENTRY.replace('}', f + '}')}]${f}} - "leaves": what the slides put under that kind (0 to 10).
Fields: "root": "...", "branches": [...]`,
  cards: (f) => `"cards": the separate facts (2 to 12), each ${ENTRY.replace('}', f + '}')}.
Fields: "cards": [...]` };
const FIG_SPEC = (st, shape) => { const f = figOf(st); return (!f ? '' : `\n9. THE DRAWING: ${f.name ? `this station is shown on a drawn model of the ${f.name}.` : `a picture is drawn for this station: ${st.draw.scene} While the student reads an entry, the parts it speaks of light up in the picture; so the entries follow the picture, part by part, wherever the slides allow it.`} ${shape === 'compare' ? '"on" is a list for each column of "cols", in the same order:' : shape === 'switch' ? 'Each effect gives "on":' : shape === 'tree' ? 'Each branch and leaf gives "on":' : 'Each entry gives "on":'} the parts it is about, from this list only: ${Object.entries(f.parts).map(([k, v]) => `${k} (${v})`).join(', ')}; [] when it is about none of them.${f.name && (shape === 'steps' || shape === 'phases') ? ' When the slides tell the heart valves\' state or the contraction at every stage, each stage also gives "av": "open|closed" (the tricuspid and mitral valves), "sl": "open|closed" (the aortic and pulmonary valves) and "squeeze": "atria|ventricles|none" (which chambers are contracting); otherwise leave these three out of every stage.' : ''}`); };
const LONG = { visual: 130, mixed: 210, text: 240 };      // an entry's words: few beside a picture that says it, a real explanation where there is only text
P.station = (c, st, fb) => { const fg = figOf(st), f = fg ? `, "on": ["${Object.keys(fg.parts)[0]}"]` : ''; const spec = SPEC[st.shape](f); const pics = c.images && c.images.length;
  return [`You write ONE STATION of the interactive summary of a university lecture, for an Arabic-speaking student who is examined in the lecture's own language. A station is one screen: one idea, one visual, few words. You write its content as JSON; the app draws it.
Rules
1. THE SLIDES ARE THE ONLY SOURCE. Everything you write is said on the slides below. Never add a fact, number, cause, example or item that is not there, never correct or complete them from your own knowledge, and never count things yourself ("6 stages"). Items listed under a heading, in a column or beside an arrow whose two ends are clear belong to it, and are taught: say them. But a LOOSE label of a drawing (an ion, H2O, a name that belongs to no heading, list or sentence) does not say that the thing moves, passes or is absorbed there: write nothing from it. "It" in a line is the thing the slide is speaking about there: name the right one. Saying in passing what a term or an abbreviation means is fine. Say the content itself, never talk about the slides: no «الشريحة تذكر», «المذكورة», «حسب السلايد», «عنوان المخطط».
2. WORDS: clear, simple Arabic that a tired student reads once and understands: short direct sentences, no filler, no address to the student, no markdown, no emojis. Every technical term stays in English, spelled as on the slides, with its Arabic meaning beside it where it helps.
3. AN ENTRY: "t" - its short name in the slides' own words (at most 5 words); "ar" - ${st.mode === 'text' ? 'the explanation itself, as a good teacher says it: what it is, how it works, and why when the slides say why, in two or three short connected Arabic sentences' : 'what it is or what happens, and why when the slides say why, in one or two short Arabic sentences'} (at most ${LONG[st.mode] || 170} characters); "q" - the slide line that says so, copied EXACTLY (a whole line or an exact part of it; several lines joined with " | "); "p" - that slide's number.
4. "idea": the station's one idea as a single Arabic sentence of at most 90 characters that SAYS the idea itself - not what the station is about («التأخير عند AV node يعطي البطينين وقتًا للامتلاء», never «سنتعرف على نظام التوصيل»).
5. "note": {"ar", "q", "p"} - the one thing on these slides most worth remembering for the exam (a distinction, an exception, a cause), one short Arabic sentence that is not a repetition of "idea".
6. "more": every other thing these slides teach that the visual does not show - entries {"ar", "q", "p", "of"}, short. "of": the place (0 for the first) of the entry of the visual that this adds a detail to, or null. EVERY line of the slides that teaches something must be quoted by an entry of the visual, by the note or by "more"; nothing taught is lost. A heading, a caption, who prepared the lecture, the options of a quiz question put in the slides, or a line that only repeats what is already said needs no entry.
7. "question": one multiple-choice question on the station's main idea, IN THE SLIDES' LANGUAGE, clear and direct as a college exam words it: 4 short options of similar length in the same language, exactly one right according to the slides and the other three clearly wrong, "correct_index", "q" (the slide line that answers it), "p", and "why" (one short Arabic sentence that explains the right answer, naming no option by its place or letter). Never about a picture.
8. ${pics ? `PICTURES: slides ${c.images.map((x) => x.page).join(', ')} are attached as images, in that order. When a slide is a table or a diagram, its text below may be out of order: take from the image which cell goes with which heading and where the arrows lead. An entry may quote words written only in an image; it then has "pic": true. Never describe what a picture merely shows.` : 'You do not see the slides\' pictures: never describe or mention one.'}${FIG_SPEC(st, st.shape)}
THE VISUAL is "${st.shape}":
${spec}
If the slides do not truly give what this visual needs (no stated order, no two sides, no durations…), do not force it: answer with "shape": "cards" and ${SPEC.cards(f)} instead of the fields above.`,
  `LECTURE: ${String(c.title || '').slice(0, 160)}\nSTATION: ${st.name}\n\n${c.slides.map((s) => `=== SLIDE ${s.page_no}\n${s.text}`).join('\n\n')}${fb ? `\n\nYOUR PREVIOUS ANSWER:\n${fb.prev}\nIT WAS REFUSED:\n${fb.why}\nReturn the whole station again with these things put right and everything else kept as it was.` : ''}
Return ONE flat JSON object: {"shape": "${st.shape}", "idea": "...", <the fields of the visual, as given above>, "note": {"ar": "...", "q": "...", "p": 4}, "more": [{"ar": "...", "q": "...", "p": 5, "of": null}], "question": {"stem": "...", "options": ["...", "...", "...", "..."], "correct_index": 0, "q": "...", "p": 4, "why": "..."}}`]; };

// words a name may use though the slides do not (a label, not a fact)
const PLAIN = new Set('about after also amount and anti before being best between both cause causes caused change changes clinical common comparison condition course definition degree difference different duration during each effect effects example examples extra feature features first form from function functions general group high higher increase increased decrease decreased into into it its kind kinds last less level levels list location long longer lower main major many meaning minor more most name names need none normal note number only onset order other overall part parts phase place point points position process rate reason result results role same second short shorter side sign signs site size small source stage start state step steps strength structure than that their then these thing third this time timing total type types under upper value values versus what when where which while with within without work'.split(' '));
/** the slides of a station as the checks read them */
function readerOf(c) { const all = c.slides.map((s) => s.text).join('\n'); const words = new Set(plainWords(all).split(' ')), stems = new Set([...words].filter((w) => w.length >= 5).map((w) => w.slice(0, 5)));
  const nums = new Set(numbersIn([all, c.title, ...(c.around || [])].join('\n')).flatMap((n) => [n, String(+n)]));
  return { all, by: new Map(c.slides.map((s) => [s.page_no, s.text])), pics: new Set((c.images || []).map((x) => x.page)), words, stems, ar: arRatio(all) > .3,
    known: (t) => numbersIn(t).every((n) => nums.has(n) || nums.has(String(+n))),
    /** every content word of a name is on the slides (by its first letters: pump / pumping) */
    said: (t) => plainWords(t).split(' ').filter((w) => w.length >= 4 && !PLAIN.has(w)).every((w) => words.has(w) || (w.length >= 5 && stems.has(w.slice(0, 5))) || [...words].some((x) => x.length >= 4 && (w.startsWith(x) || x.startsWith(w)))) }; }
/** a quote and its slide: found on the slide named, or on another slide of the station (then that one is its slide). null: on none of them */
function placeQuote(q, p, R, pic) { q = clean(q); if (!q) return null; const page = Number(p); const parts = q.split(' | ');
  if (R.by.has(page) && inSlide(q, R.by.get(page))) return { q, p: page }; for (const [n, text] of R.by) if (inSlide(q, text)) return { q, p: n };
  if (parts.length > 1) { const hit = parts.map((x) => [x, [...R.by].find(([, t]) => inSlide(x, t))]).filter(([, h]) => h); if (hit.length === parts.length) return { q, p: hit[0][1][0] }; }      // lines of two neighbouring slides joined
  if (pic === true && R.pics.has(page) && R.known(q)) return { q, p: page, pic: true };      // written in the picture only (the second reader sees it)
  return null; }
const LIM = { ar: [6, 300], idea: [10, 150], cell: 90, t: 70 };

/** a station Claude wrote, checked against its slides. { x: the station's data, bad: [{ id, why }] (what is refused, by entry), missing: slide lines nothing covers } */
function checkStation(r, c, st) {
  const R = c.reader || (c.reader = readerOf(c)); const bad = []; const no = (id, why) => { bad.push({ id, why }); return true; };
  if (!r || typeof r !== 'object') return { x: null, bad: [{ id: 'all', why: 'Return the JSON object asked for.' }], missing: [] };
  const shape = r.shape === 'cards' ? 'cards' : SHAPES[st.shape] ? st.shape : 'cards'; const S = SHAPES[shape]; const d = r.data && typeof r.data === 'object' ? r.data : r; const fig = figOf(st);
  const arabic = (t, id, what, [lo, hi] = LIM.ar) => { t = clean(t); if (!arabicText(t) && !(hi <= 120 && /[\u0621-\u064A]{2,}/.test(t))) no(id, `its "${what}" must be written in Arabic (the technical terms stay in English)`); else if (t.length < lo || t.length > hi) no(id, `its "${what}" must be shorter (${t.length} characters: at most ${hi === 300 ? 170 : hi})`); else if (!R.known(t)) no(id, `its "${what}" has a number the slides do not hold (${numbersIn(t).filter((n) => !R.known(n)).join(', ')})`); return t; };
  const quote = (o, id) => { const w = placeQuote(o && o.q, o && o.p, R, o && o.pic); if (!w) no(id, `its "q" is not a line copied exactly from these slides («${clean(o && o.q).slice(0, 90)}»)`); return w || { q: '', p: Number(o && o.p) || c.slides[0].page_no }; };
  const name = (t, id, max = LIM.t) => { t = clean(t); if (!t || t.length > max) no(id, `its name must be short (at most ${max} characters)`); else if (!R.known(t)) no(id, `its name has a number the slides do not hold («${t}»)`); else if (!R.said(t)) no(id, `its name is not in the slides' own words («${t}»)`); return t; };
  const label = (t, id) => { t = clean(t); return /[\u0621-\u064A]{2,}/.test(t) && t.length <= 50 && R.known(t) ? t : name(t, id, 50); };      // the point a row or a track is about: it may be named in Arabic (a label, not a fact)
  const lit = (o) => (fig ? { on: [...new Set((Array.isArray(o && o.on) ? o.on : []).map((x) => String(x).toUpperCase()))].filter((x) => fig.parts[x]) } : {});
  const entry = (o, id) => ({ id, t: name(o && o.t, id), ar: arabic(o && o.ar, id, 'ar'), ...quote(o, id), ...lit(o) });
  const raw = Array.isArray(d[S.list]) ? d[S.list] : []; if (raw.length < S.min) no('all', `"${S.list}" needs at least ${S.min} entries (${raw.length} given)`); if (raw.length > S.max) no('all', `"${S.list}" may have at most ${S.max} entries (${raw.length} given): put the rest in "more"`);
  const list = raw.slice(0, S.max); const data = {};
  const tracks = () => { const out = []; (Array.isArray(d.tracks) ? d.tracks : []).slice(0, 4).forEach((k, i) => { const vals = (Array.isArray(k && k.vals) ? k.vals : []).map(clean); const id = 'k' + i; const nm = clean(k && k.name); if (!nm) return;
    if (vals.length !== list.length || vals.some((v) => !v || v.length > 34)) { no(id, `the track «${nm}» needs one short value for every stage (${list.length}), or none at all`); return; }
    if (!vals.every((v) => R.said(v) && R.known(v)) || !(R.said(nm) || /[\u0621-\u064A]{2,}/.test(nm)) || !R.known(nm)) { no(id, `the track «${nm}» is not in the slides' own words`); return; } if (new Set(vals.map(plainWords)).size > 1) out.push({ id, name: nm, vals }); }); return out; };
  const valves = (steps) => { if (!fig || !fig.name) return; const ok = (o) => /^(open|closed)$/.test(o && o.av) && /^(open|closed)$/.test(o && o.sl) && /^(atria|ventricles|none)$/.test(o && o.squeeze); if (!list.some((o) => o && (o.av || o.sl || o.squeeze))) return;
    if (!list.every(ok)) { no('v', '"av", "sl" and "squeeze" must be given for every stage, or for none'); return; } if (list.some((o) => o.av === 'open' && o.sl === 'open')) { no('v', 'the AV and the semilunar valves are never open together'); return; }
    steps.forEach((s, i) => { s.av = list[i].av; s.sl = list[i].sl; s.squeeze = list[i].squeeze; }); };
  let timed = true; if (shape === 'steps' || shape === 'phases') { data.steps = list.map((o, i) => { const e = entry(o, 's' + i); if (shape === 'phases') { const n = Number(o && o.dur); e.dur = n; const g = clean(o && o.group); e.group = g && R.said(g) && g.length <= 30 ? g : ''; if (!(n > 0) || !R.known(String(n))) { e.dur = null; timed = false; } } return e; });
    data.loop = d.loop === true; data.tracks = tracks(); valves(data.steps); if (shape === 'phases') { const u = clean(d.unit); data.unit = u && u.length <= 12 && plainWords(u) && R.said(u) ? u : ''; } }
  else if (shape === 'curve') { data.measure = name(d.measure, 'all', 40); data.start = Math.max(0, Math.min(10, Number(d.start) || 0)); let lv = data.start;
    data.steps = list.map((o, i) => { const e = entry(o, 's' + i); e.dir = ['up', 'down', 'flat'].includes(o && o.dir) ? o.dir : ''; e.level = Math.max(0, Math.min(10, Number(o && o.level))); const was = lv; lv = Number.isFinite(e.level) ? e.level : was;
      if (!e.dir || !Number.isFinite(e.level) || (e.dir === 'up' && !(e.level > was)) || (e.dir === 'down' && !(e.level < was)) || (e.dir === 'flat' && Math.abs(e.level - was) > 1)) no(e.id, `its "level" does not agree with its "dir" (it was ${was} before this stage)`); return e; }); }
  else if (shape === 'compare') { data.cols = (Array.isArray(d.cols) ? d.cols : []).slice(0, 4).map((x) => name(x, 'all', 40)); if (data.cols.length < 2 || new Set(data.cols.map(plainWords)).size !== data.cols.length) no('all', '"cols" must be two to four different things');
    if (fig && Array.isArray(d.on)) { const l = data.cols.map((_, i) => lit({ on: d.on[i] }).on); if (l.some((x) => x.length)) data.on = l; }
    data.rows = list.map((o, i) => { const id = 's' + i; const cells = (Array.isArray(o && o.cells) ? o.cells : []).map(clean).map((x) => x || '—'); if (cells.length !== data.cols.length) no(id, `it needs one cell for each of the ${data.cols.length} columns`); if (cells.every((x) => x === '—')) no(id, 'it has no cell the slides fill');
      cells.forEach((x) => { if (x === '—') return; if (x.length > LIM.cell) no(id, `the cell «${x.slice(0, 40)}…» is too long (at most 8 words)`); else if (!R.said(x) || !R.known(x)) no(id, `the cell «${x}» is not in the slides' own words`); }); return { id, label: label(o && o.label, id), cells, ...quote(o, id) }; }); }
  else if (shape === 'switch') { data.states = list.map((o, i) => { const id = 's' + i; const eff = (Array.isArray(o && o.effects) ? o.effects : []).slice(0, 10); if (eff.length < 1) no(id, 'it needs its effects');
      return { id, t: name(o && o.t, id), ar: arabic(o && o.ar, id, 'ar'), effects: eff.map((x, k) => { const e = { id: id + 'e' + k, part: name(x && x.part, id + 'e' + k, 50), dir: ['up', 'down', 'none', 'change'].includes(x && x.dir) ? x.dir : '', ar: arabic(x && x.ar, id + 'e' + k, 'ar', [3, 120]), ...quote(x, id + 'e' + k), ...lit(x) }; if (!e.dir) no(e.id, 'its "dir" must be up, down, none or change'); return e; }) }; });
    const parts = data.states.map((s) => new Set(s.effects.map((e) => plainWords(e.part)))); if (parts.length > 1 && ![...parts[0]].some((p) => parts.slice(1).some((s) => s.has(p)))) no('all', 'the states must act on the same parts, spelled the same'); }
  else if (shape === 'numbers') data.items = list.map((o, i) => { const e = entry(o, 's' + i); e.v = clean(o && o.v); e.unit = clean(o && o.unit).slice(0, 16); const end = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x)); e.lo = end(o && o.lo); e.hi = end(o && o.hi);
      const at = numbersIn(e.v).map(Number); const here = numbersIn(R.by.get(e.p) || '').map(Number); if (!e.v || !at.length || e.v.length > 40 || !at.every((n) => here.includes(n) || e.pic)) no(e.id, 'its "v" must be the value written on its slide'); else if ((e.lo == null && e.hi == null) || [e.lo, e.hi].some((n) => n != null && !at.includes(Math.abs(n))) || (e.lo != null && e.hi != null && e.lo > e.hi)) no(e.id, `its "lo" and "hi" must be the ends of «${e.v}»`); return e; });
  else if (shape === 'tree') { data.root = name(d.root, 'all', 60); data.branches = list.map((o, i) => { const e = entry(o, 's' + i); e.leaves = (Array.isArray(o && o.leaves) ? o.leaves : []).slice(0, 12).map((x, k) => entry(x, e.id + 'e' + k)); return e; }); }
  else data.cards = list.map((o, i) => entry(o, 's' + i));
  const idea = arabic(r.idea, 'idea', 'idea', LIM.idea); let note = null; if (r.note && typeof r.note === 'object') note = { id: 'note', ar: arabic(r.note.ar, 'note', 'ar'), ...quote(r.note, 'note') };
  const more = (Array.isArray(r.more) ? r.more : []).filter((o) => { const t = clean(o && o.ar); return !PICTURE_TALK.test(t) && !NO_FACT.test(t); }).slice(0, 30).map((o, i) => ({ id: 'm' + i, ar: arabic(o && o.ar, 'm' + i, 'ar'), ...quote(o, 'm' + i), ...(Number.isInteger(o && o.of) && list[o.of] && shape !== 'compare' && shape !== 'switch' ? { of: 's' + o.of } : {}) }));
  // the question: in the slides' language, four different options, its key's line on the slides, nothing about a picture
  let question = null; const k = r.question; if (k && typeof k === 'object') { const o = (Array.isArray(k.options) ? k.options : []).map(clean), ci = Number(k.correct_index), stem = clean(k.stem), n0 = bad.length;
    if (stem.length < 8 || o.length !== 4 || o.some((x) => !x) || new Set(o.map(plainWords)).size !== 4 || !(Number.isInteger(ci) && ci >= 0 && ci < 4)) no('question', 'it needs a stem, four different options and "correct_index"'); else if ((arRatio([stem, ...o].join(' ')) > .3) !== R.ar) no('question', 'it must be in the slides\' own language, its options too'); else if (PICTURE_Q.test(stem)) no('question', 'it must not need a picture'); else if (!R.known(stem + ' ' + o[ci])) no('question', 'it has a number the slides do not hold');
    const w = quote(k, 'question'); const why = clean(k.why); if (bad.length === n0) question = { id: 'question', stem, options: o, correct: ci, why: arabicText(why) && R.known(why) && !/الخيار (?:الأول|الثاني|الثالث|الرابع)|الخيار\s+[A-D]\b|\boption\b/i.test(why) ? why : '', ...w }; }
  else no('question', 'it is missing');
  // two sides on the same points with nothing that rises, falls or stays («do / avoid») is a comparison, drawn as one
  let as = shape === 'phases' && !timed ? 'steps' : shape;
  if (shape === 'switch' && !bad.length && data.states.every((s) => s.effects.every((e) => e.dir === 'change'))) { const parts = new Map(); data.states.forEach((s) => s.effects.forEach((e) => { const k = plainWords(e.part); if (!parts.has(k)) parts.set(k, e.part); }));
    const rows = [...parts].map(([k, label]) => { const es = data.states.map((s) => s.effects.filter((e) => plainWords(e.part) === k)); const all = es.flat(); return { label, cells: es.map((l) => l.map((e) => e.ar).join('، ') || '—'), q: [...new Set(all.map((e) => e.q))].join(' | '), p: all[0].p }; }).map((o, i) => ({ id: 's' + i, ...o }));
    if (rows.length >= 2) { as = 'compare'; const cols = data.states.map((s) => s.t); more.unshift(...data.states.map((s) => ({ ar: s.ar, q: s.effects[0].q, p: s.effects[0].p }))); more.forEach((m, i) => { m.id = 'm' + i; }); delete data.states; data.cols = cols; data.rows = rows; } }
  const x = { shape: as, idea, note, more, question, data, ...(fig && fig.name ? { figure: fig.name } : fig ? { parts: fig.parts } : {}) };
  return { x, bad, missing: uncovered(x, c) };
}
const entriesOf = (x) => { const d = x.data; return [...(d.steps || []), ...(d.rows || []), ...(d.items || []), ...(d.cards || []), ...(d.states || []).flatMap((s) => s.effects), ...(d.branches || []).flatMap((b) => [b, ...b.leaves]), ...(x.note ? [x.note] : []), ...x.more, ...(x.question ? [x.question] : [])]; };
const PICTURE_TALK = /(?:^|\s)(?:ال)?رسم(?=[\s.،:]|$)|(?:يعرض|يوض[ّ]?ح|يبي[ّ]?ن|يظهر في|تظهر في|المبي[ّ]?نة في|في) (?:الشكل|شكل|المخطط|الصورة)(?=[\s.،:]|$)/;      // «يظهر في الرسم…»: about the drawing, not what it teaches (its words stay as the slide's own line)
const NO_FACT = /[؟?]\s*$|^(?:و)?(?:يظهر|تظهر|يرد|ترد)\s+(?:في|مع|هنا|أيضًا)|^(?:و)?(?:سنناقش|سنتعرف|سنتحدث|سنشرح|سندرس|سوف ن)/;      // a question the lecture asks, «X appears in Y too», «we will discuss…»: nothing to learn from
const ASKS = /[?؟]\s*$|^[^\p{L}\p{N}]*(?:what (?:is|are)|how (?:is|are|do|does|much|many)|why (?:is|are|do|does))\s(?!.*(?:because|:))/iu, SOURCE_LINE = /https?:|www\.|youtu\.?be|\bet al\b|^\(\s*(?:adapted|graph|image|source|from)\b|^\(\s*[A-Z][\w-]+(?:\s*(?:&|and)\s*[A-Z][\w-]+)?(?:\s+[A-Z])?\.|,\s*\d{1,2}\s*(?:st|nd|rd|th)?\s*e(?:d|dition)?\.?\s*\)|\bed\.\s*\d{4}/i, TRAIL = /^[….]{2,}\s*(?:\S+\s*){1,3}$/;
const LABEL_LINE = /^(?:figure|fig\.?|box|table|chapter|page|slide|الشكل|جدول)\s*[\d.–-]+|\(\s*(?:continued|cont\.?)\s*\)|^\d+\.\d+\.\d+\s*:/i, ASKED = /correct answer|الإجابة الصحيحة/i, OPTION_LINE = /^\(?[A-Ea-e][.)]\s|correct answer|الإجابة الصحيحة/i;
/** (p, line) => the line is told piece by piece: a paragraph on one line whose sentences are quoted by different entries */
const toldInPieces = (es) => { const at = new Map(); es.forEach((e) => e.q && String(e.q).split(' | ').map(plainWords).filter((t) => t.split(' ').length >= 3).forEach((t) => at.set(e.p, [...(at.get(e.p) || []), t])));
  return (p, l) => { let k = ' ' + plainWords(l) + ' '; (at.get(p) || []).slice().sort((a, b) => b.length - a.length).forEach((t) => { k = k.split(' ' + t + ' ').join('  '); }); return !k.trim(); }; };
/** the slides' lines that no entry covers: [{ p, lines }]. A short line whose every word the station already says (a second title, a heading, a line repeated on the next slide), or a bare heading («Definitions:»), needs no entry of its own */
function uncovered(x, c) {
  const es = entriesOf(x).filter((e) => e.q), pts = es.map((e) => ({ quote: e.q })), root = (t) => (t.length > 4 ? t.replace(/s$/, '') : t); const told = new Set(plainWords(JSON.stringify([x.idea, x.note, x.more, x.data])).split(' ').map(root));
  const key = (l) => plainWords(l), words = (l) => key(l).split(' ').filter((t) => t.length >= 3 && !PLAIN.has(t)).map(root); const quoted = es.map((e) => new Set(key(e.q).split(' ').map(root)));
  const heads = new Map(); c.slides.forEach((s) => new Set(String(s.text || '').split('\n').map(key).filter(Boolean)).forEach((l) => heads.set(l, (heads.get(l) || 0) + 1))); const first = new Set(c.slides.map((s) => key(String(s.text || '').split('\n').find((l) => key(l)) || '')));
  const heading = (l) => { const k = key(l); return k.split(' ').length <= 8 && first.has(k) && heads.get(k) > 1; };      // the title a slide shares with the next
  const again = (l) => { const w = key(l).split(' ').map(root); return w.length >= 8 && quoted.some((q) => { const out = w.filter((t) => !q.has(t)); return out.length <= w.length / 12 && !out.some((t) => /\d|^(?:not|no|non|never|without|only|except|left|right)$/.test(t)); }); };      // the same sentence on another slide
  const timed = (x.data.steps || []).filter((e) => e.dur != null).map((e) => ({ dur: Number(e.dur), w: new Set(words(e.t + ' ' + e.q)) })); const onBar = (l) => { const n = numbersIn(l).map(Number); return n.length === 1 && key(l).split(' ').length <= 10 && timed.some((e) => e.dur === n[0] && words(l).some((t) => e.w.has(t))); };      // «Filling (0.50 sec)»: the bar shows it
  const has = (l) => { const w = words(l); return LABEL_LINE.test(l) || onBar(l) || ASKS.test(l) || SOURCE_LINE.test(l) || TRAIL.test(l) || heading(l) || again(l) || (/:\s*$/.test(l) ? w.length <= 6 : w.length <= 8 && (w.length ? w.every((t) => told.has(t)) : numbersIn(l).every((n) => told.has(n)))); };
  const pieces = toldInPieces(es);
  return c.slides.map((s) => ({ p: s.page_no, lines: wordsOf(s.text) < 8 ? [] : unexplained(pts, s.text).filter((l) => !has(l) && !pieces(s.page_no, l) && !(ASKED.test(s.text) && OPTION_LINE.test(l))) })).filter((s) => s.lines.length); }
/** two entries that say one thing: the same names and numbers, nearly the same words */
const sameSaying = (a, b) => { const w = (t) => plainWords(t).split(' ').map((x) => x.replace(/^(?:وال|بال|لل|ال|و|ب)(?=[\u0600-\u06FF]{3})/, '')).filter((x) => x.length > 1); const x = w(a), y = new Set(w(b)); const latin = x.filter((t) => /[a-z\d]/.test(t)); return x.length >= 5 && latin.every((t) => y.has(t)) && x.filter((t) => y.has(t)).length >= x.length * 0.6; };

// ---------------------------------------------------------------- 3) THE SECOND READER: sees the slides and the finished station, not how it was written
const dirWord = { up: 'increases', down: 'decreases', none: 'no effect', change: 'changes', flat: 'stays the same' };
/** the station as numbered statements: what each entry - and the drawing - tells the student */
function claimsOf(x) { const d = x.data, out = [['idea', x.idea]]; const say = (id, t) => out.push([id, t]); const f = x.figure ? FIGURES[x.figure].parts : x.parts || null; const on = (e) => (f && e.on && e.on.length ? ` [lit on the ${x.figure ? x.figure + ' ' : ''}drawing: ${e.on.map((k) => f[k]).join(', ')}]` : '');
  if (d.steps) { say('order', `${d.loop ? 'a cycle, in this order' : 'in this order'}: ${d.steps.map((s) => s.t).join(' -> ')}`); d.steps.forEach((s) => say(s.id, `${s.t}: ${s.ar}${s.dur != null ? ` [duration ${s.dur} ${d.unit || ''}${s.group ? ', part of ' + s.group : ''}]` : ''}${s.dir ? ` [${d.measure} ${s.dir === 'up' ? 'rises' : s.dir === 'down' ? 'falls' : 'stays level'}]` : ''}${s.av ? ` [AV valves ${s.av}, semilunar valves ${s.sl}, contracting: ${s.squeeze}]` : ''}${on(s)}`)); (d.tracks || []).forEach((k) => say(k.id, `${k.name}: ${d.steps.map((s, i) => `${s.t} = ${k.vals[i]}`).join('; ')}`)); }
  if (d.on) say('cols', d.cols.map((c, i) => `«${c}»${on({ on: d.on[i] }) || ' [nothing lit]'}`).join('; '));
  if (d.rows) d.rows.forEach((r) => say(r.id, `${r.label}: ${d.cols.map((c, i) => `${c} = ${r.cells[i]}`).join('; ')}`));
  if (d.states) d.states.forEach((s) => { say(s.id, `${s.t}: ${s.ar}`); s.effects.forEach((e) => say(e.id, `${s.t} on ${e.part}: ${dirWord[e.dir]} - ${e.ar}${on(e)}`)); });
  if (d.items) d.items.forEach((e) => say(e.id, `${e.t} = ${e.v}: ${e.ar}${on(e)}`));
  if (d.branches) d.branches.forEach((b) => { say(b.id, `${b.t} is a kind of / belongs under ${d.root}: ${b.ar}${on(b)}`); b.leaves.forEach((e) => say(e.id, `${e.t} belongs under ${b.t}: ${e.ar}${on(e)}`)); });
  if (d.cards) d.cards.forEach((e) => say(e.id, `${e.t}: ${e.ar}${on(e)}`));
  if (x.note) say('note', x.note.ar); x.more.forEach((e) => say(e.id, e.ar)); return out; }
P.review = (c, x) => [`You are the last reader of a study page before a student learns from it. You see the lecture's slides and the page's statements. Find every statement the slides do NOT support.
A statement is WRONG when: it contradicts the slides; it states a fact, cause, number or item the slides do not give; it puts things in an order, under a heading, or in a relation the slides do not state; it says that a thing moves, passes, is absorbed or «appears» somewhere only because its name (an ion, H2O) is a loose label of a drawing there, under no heading, list or sentence that says so; it gives to one thing what the slide says of another ("it" taken for the wrong thing, an item put under the neighbouring heading); a direction, a duration, a value or a table cell is not what the slides say; a drawing note lights up a part the statement is not about (a larger part that contains it is fine), or gives a valve or a contraction the slides do not tell or clearly imply.
A statement is FINE when it says the slides' content in other (Arabic) words, gives the usual meaning of a term or an abbreviation, or draws only what the slides plainly imply. Do not report style, wording or something left out. If the slides themselves say something unusual, the slides are right.
Then answer the QUESTION from the slides alone: "answer" is the index (0 to 3) of the one option the slides make right; -1 when none is right or more than one is.${c.images && c.images.length ? `\nSlides ${c.images.map((i) => i.page).join(', ')} are attached as images, in that order: use them for tables and diagrams.` : ''}`,
  `${c.slides.map((s) => `=== SLIDE ${s.page_no}\n${s.text}`).join('\n\n')}\n\nSTATEMENTS:\n${claimsOf(x).map(([id, t]) => `${id}. ${t}`).join('\n')}${x.question ? `\n\nQUESTION: ${x.question.stem}\n${x.question.options.map((o, i) => `${i}. ${o}`).join('\n')}` : ''}
Return JSON: {"wrong": [{"id": "s2", "why": "what the slides say instead"}], "answer": 0}`];
/** the second reader's verdict: [{ id, why }] of what is refused ('question' too when its key is not what the slides give) */
async function review(llm, c, x) {
  const [sys, pr] = P.review(c, x); const opts = { mend: mendJson, ...(c.images && c.images.length ? { images: c.images.map((i) => i.blob) } : {}) }; let v = null;
  for (let k = 0; k < 2 && !v; k++) { const r = await llm.json('lab_review', sys, pr, opts); if (r && typeof r === 'object' && Array.isArray(r.wrong)) v = r; }
  if (!v) { const e = new Error('لم تكتمل مراجعة المحطة.'); e.code = 'lab_review'; throw e; }      // a station that was not reviewed is not shown: it is asked again
  const ids = new Set(claimsOf(x).map(([id]) => id)); const out = v.wrong.map((w) => ({ id: String((w && w.id) || ''), why: clean(w && w.why).slice(0, 300) })).filter((w) => ids.has(w.id));
  if (x.question && Number(v.answer) !== x.question.correct) out.push({ id: 'question', why: Number(v.answer) >= 0 && Number(v.answer) < 4 ? `a reader who saw only the slides answered «${x.question.options[Number(v.answer)]}», not «${x.question.options[x.question.correct]}»: write a question with exactly one right option` : 'a reader who saw only the slides found no single right option: write a question with exactly one' });
  return out; }

/** the station without what is still refused: an entry goes; an ORDERED visual that lost one is shown as separate cards (an order with a hole would mislead) */
function without(x, bad, c) {
  const gone = new Set(bad.map((b) => b.id)); if (gone.has('all') || gone.has('idea')) return null; const keep = (e) => !gone.has(e.id); const d = { ...x.data }; let shape = x.shape;
  if (d.steps) { d.tracks = (d.tracks || []).filter(keep); if (gone.has('v')) d.steps = d.steps.map(({ av, sl, squeeze, ...s }) => s); if (gone.has('order') || d.steps.some((s) => gone.has(s.id))) { const cards = d.steps.filter(keep).map(({ id, t, ar, q, p, on, pic }) => ({ id, t, ar, q, p, ...(on ? { on } : {}), ...(pic ? { pic } : {}) })); shape = 'cards'; Object.keys(d).forEach((k) => delete d[k]); d.cards = cards; } }
  if (gone.has('cols')) delete d.on; if (d.rows) d.rows = d.rows.filter(keep); if (d.items) d.items = d.items.filter(keep); if (d.cards) d.cards = d.cards.filter(keep);
  if (d.states) { if (d.states.some((s) => gone.has(s.id))) return null; d.states = d.states.map((s) => ({ ...s, effects: s.effects.filter(keep) })); if (d.states.some((s) => !s.effects.length)) return null; }
  if (d.branches) d.branches = d.branches.filter(keep).map((b) => ({ ...b, leaves: b.leaves.filter(keep) }));
  if ((d[SHAPES[shape].list] || []).length < Math.min(2, SHAPES[shape].min)) return null;
  return { ...x, shape, data: d, note: x.note && keep(x.note) ? x.note : null, more: x.more.filter(keep), question: x.question && !gone.has('question') ? x.question : null }; }
/** ready to be kept: the options in an order of their own (a writer puts the right one first too often), the uncovered lines of the slides kept as they are */
function finish(x, c, seed) { let q = x.question; if (q) { let s = 7; for (const ch of String(seed) + q.stem) s = (s * 31 + ch.charCodeAt(0)) >>> 0; const ix = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); const j = ((t ^ (t >>> 14)) >>> 0) % (i + 1); [ix[i], ix[j]] = [ix[j], ix[i]]; }
    const num = q.options.map((o) => { const n = numbersIn(o); return /^\D{0,4}\d/.test(o) && n.length ? Number(n[0]) : NaN; }); if (num.every(Number.isFinite) && new Set(num).size === 4) ix.sort((a, b) => num[a] - num[b]);      // values: in their order, as an exam lists them
    else { const end = (i) => (/^(?:all|none|both|neither|any)\b|^(?:كل|جميع|لا شيء|كلاهما)/i.test(q.options[i]) ? 1 : 0); ix.sort((a, b) => end(a) - end(b)); }      // («both», «none of these» close the list)
    q = { ...q, options: ix.map((i) => q.options[i]), correct: ix.indexOf(q.correct) }; }
  return { ...x, question: q, rest: uncovered(x, c), v: LAB_V }; }
/** the slides' own lines, when no sound station came: nothing written, nothing wrong - and the page offers to try again */
const linesOnly = (c) => ({ v: LAB_V, shape: 'lines', idea: '', note: null, more: [], question: null, data: { slides: c.slides.map((s) => ({ p: s.page_no, lines: String(s.text || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 40) })) }, rest: [] });
const tell = (bad) => bad.map((b) => `- ${b.id === 'all' ? '' : `[${b.id}] `}${b.why.replace(/[.\s]+$/, '')}.`).join('\n');
/* entries are named by their place (s0 = the first of the list, s1e0 = the first effect or leaf of the second, k = tracks, m = more) */
const IDS = 'Entries are named by place: s0 is the first entry of the visual, s1e0 the first effect or leaf of its second entry, k0 the first track, m0 the first of "more", v the valves, cols the parts lit for the columns.\n';
P.more = (c, x, missing) => [`You complete a study page made from a lecture's slides, for an Arabic-speaking student. Some lines of the slides are not on the page yet. For each of them give one entry {"ar", "q", "p"}: "ar" - what the line says, in one short clear Arabic sentence (technical terms stay in English, as on the slide), nothing the slides do not say; "q" - that line copied EXACTLY (lines that say one thing together: one entry, joined with " | "); "p" - its slide number. A line that is only a heading, only a label on a drawing, or means nothing by itself, a question the lecture asks, what the lecture is going to talk about, a source or a reference: leave it out. Never write about a drawing or a slide («يظهر في الرسم»). Items listed under a heading or in a column belong to it: say so (under an organ's name, "Stores iron" says that this organ stores iron). A loose label of a drawing that belongs to no heading, list or sentence (an ion, H2O) says nothing by itself: leave it out, never «X also appears in Y».`,
  `${c.slides.filter((s) => missing.some((m) => m.p === s.page_no)).map((s) => `=== SLIDE ${s.page_no}\n${s.text}`).join('\n\n')}\n\nLINES NOT ON THE PAGE:\n${missing.map((m) => m.lines.map((l) => `(slide ${m.p}) ${l}`).join('\n')).join('\n')}\nReturn JSON: {"more": [{"ar": "...", "q": "...", "p": 4}]}`];
/** the station with the lines it left out (what comes back is checked like any entry; what does not is kept as the slide's own line) */
async function fillMore(llm, c, x, missing) { const [sys, pr] = P.more(c, x, missing); let r; try { r = await llm.json('lab_more', sys, pr, { mend: mendJson }); } catch (e) { if (e && e.code === 'quota') throw e; return x; }
  const { x: y, bad } = checkStation({ shape: 'cards', idea: '', cards: [], more: r && r.more }, c, { shape: 'cards' }); const no = new Set(bad.map((b) => b.id)); const at = new Map(); [...entriesOf({ ...x, question: null })].forEach((e) => e.q && String(e.q).split(' | ').forEach((l) => at.set(e.p + ' ' + plainWords(l), e)));
  const pieces = toldInPieces(entriesOf({ ...x, question: null }));
  const add = (y ? y.more : []).filter((e) => !no.has(e.id)).filter((e) => { const ls = String(e.q).split(' | '), left = ls.filter((l) => !at.has(e.p + ' ' + plainWords(l)) && !pieces(e.p, l)); if (!left.length) return false; const old = ls.map((l) => at.get(e.p + ' ' + plainWords(l))).find(Boolean); if (!old || !old.ar || !sameSaying(e.ar, old.ar)) return true; old.q += ' | ' + left.join(' | '); return false; });      // the other half of a line already told: joined to the entry that tells it
  return { ...x, more: [...x.more, ...add].map((e, i) => ({ ...e, id: 'm' + i })) }; }
/** one station, written, checked, read by the second reader, and put right (at most three writings). Never null: at worst the slides' own lines */
async function makeStation(llm, c, st, tries = 3) {
  const opts = { mend: mendJson, ...(c.images && c.images.length ? { images: c.images.map((i) => i.blob) } : {}) }; let fb = null, best = null;      // best: the soundest so far, with what is refused in it
  for (let k = 0; k < tries; k++) { const last = k === tries - 1; const [sys, pr] = P.station(c, st, fb); let r; try { r = await llm.json('lab_station', sys, pr, opts); } catch (e) { if (e && e.code === 'invalid_json' && !last) { fb = fb || { prev: '(not valid JSON)', why: 'It was not one valid JSON object: check its brackets and quotes.' }; continue; } if (!best || (e && e.code === 'quota')) throw e; break; }
    let { x, bad } = checkStation(r, c, st); const again = (why) => { fb = { prev: JSON.stringify(r).slice(0, 14000), why: IDS + why }; };
    if (!x) { again(tell(bad)); continue; }
    if (bad.length && bad.every((b) => /^m\d+$/.test(b.id))) { x = without(x, bad, c); bad = []; }      // only a side entry is refused: it goes, its line is asked for below
    if (bad.length && !last) { if (!best || bad.length <= best.bad.length) best = { x, bad, read: false }; again(tell(bad)); continue; }
    let y = bad.length ? without(x, bad, c) : x; if (!y) { best = best || { x, bad, read: false }; again(tell(bad)); continue; }
    const missing = uncovered(y, c); if (missing.length) y = await fillMore(llm, c, y, missing);
    const wrong = await review(llm, c, y); if (!wrong.length) return finish(y, c, st.name);
    if (wrong.every((w) => /^m\d+$/.test(w.id) || w.id === 'note')) return finish(without(y, wrong, c), c, st.name);      // a side entry the slides do not support: it goes, the station stands
    best = { x: y, bad: wrong, read: true }; again(tell(wrong)); }
  // still refused after the last writing: shown without it, once the second reader has seen what is left
  if (best) { const y = without(best.x, best.bad, c); if (y) { if (best.read && y.shape === best.x.shape) return finish(y, c, st.name); const wrong = await review(llm, c, y); const z = wrong.length ? without(y, wrong, c) : y; if (z) return finish(z, c, st.name); } }
  return linesOnly(c);
}
// ---------------------------------------------------------------- 4) THE DRAWING: drawn by Claude for this station, looked at, put right
/* Claude writes the picture as shapes grouped by part; the app rebuilds it from harmless shapes only, finds where each part really shows (`eye`: frontend/js/lab_art.js)
 * and gives Claude the picture back with a number on every part: a second pair of eyes says which numbers do not lie on what they are called, what is misplaced or
 * unrecognisable. It is drawn again with that said; a part still wrong then loses its name and never lights up, and a picture that is wrong as a whole is not shown. */
const DRAW_MAX = 9;
P.draw = (c, st, fb, ref) => [`You are a medical illustrator. You draw ONE clean teaching picture as SVG, in a calm flat cut-paper style: every part is one or a few flat shapes with a slightly darker outline of its own hue (about 3 wide), one lighter and one darker shape for depth, soft natural colours that tell neighbouring parts apart.
Rules
1. viewBox="0 0 800 600". Keep everything inside x 30..770 and y 25..575 and use that space well: the subject large, nothing important small.
2. TRUE FORM: shape, proportion, place and neighbours as an anatomy atlas shows them from the side or section asked for, so that a student recognises it at once. What is continuous in the body is drawn joined; what lies inside is drawn inside.
3. Every part asked for is exactly one <g id="ID"> that holds all its shapes (paired or repeated things too), large enough to be pointed at, and not covered by a later group. Everything else - the outline of the body or organ around, ground, what is only context - goes into <g id="base">, drawn first and paler than the parts.
4. ${st.draw.flow ? `The movement: ${st.draw.flow}. Draw its route as one to three smooth open lines in <g id="flow">, last, each written from where the movement starts to where it ends (<path fill="none" stroke="#..." stroke-width="4"/>); the app makes them run. No arrowheads.` : 'No arrows unless the scene is itself about a movement.'}
5. NO text, letters or numbers: the app writes the names. Several panels only when the scene asks for them: then evenly spaced, the same scale, never touching.
6. Only: g, path, circle, ellipse, rect, line, polyline, polygon, with the plain attributes (fill, stroke, stroke-width, stroke-linecap, stroke-linejoin, stroke-dasharray, opacity, fill-rule, transform) and hex colours. No style, class, gradient, filter, clip, mask, use, image or script. Whole numbers; at most 9000 characters.${ref ? '\n7. The attached picture is the lecture\'s own slide: follow the view, the side and the placement of the parts as its figure shows them (do not copy its writing).' : ''}
Return ONLY the <svg>…</svg>.`,
  `THE SCENE: ${st.draw.scene}\nPARTS:\n${st.draw.parts.map((p) => `${p.id} - ${p.name}`).join('\n')}\n\nWHAT THE LECTURE SAYS ABOUT IT (for what must be right; draw no text):\n${c.slides.map((s) => s.text).join('\n').slice(0, 3500)}${fb ? `\n\nYOUR PREVIOUS DRAWING:\n${fb.prev}\n\nA teacher looked at it and found:\n${fb.why}\n${fb.whole ? 'Draw the whole picture again with this put right.' : 'Put this right. Return an <svg> that holds ONLY the groups you change, each one whole and under its own id ("base" and "flow" too, if they change); every group you leave out stays as it is, in its place.'}` : ''}`];
P.see = (st, parts) => [`You are an anatomy and physiology teacher checking a picture before students learn from it. Each part carries a yellow dot with a number, and the number's name is listed. Look at the picture itself, not at what it is meant to be.
Be strict about what would TEACH SOMETHING WRONG: a dot that lies on something else than its name; a part in the wrong place, on the wrong side, joined to the wrong neighbour, missing or not recognisable; proportions so wrong that the thing is not that thing; a movement (pink arrowheads) that runs the wrong way. A simplified, stylised or flat look is intended and fine; so are a dot at the edge of its part and small details left out.
Return JSON: {"scene": true or false (would a student recognise the whole at once as what it is meant to be?), "parts": [{"n": 3, "why": "what is wrong with it and how it should be, in one sentence"}] (only the wrong ones), "flow": true or false (false when the movement runs the wrong way), "fix": "the other corrections worth making, most important first, at most three short sentences; empty when none"}`,
  `WHAT IT IS MEANT TO SHOW: ${st.draw.scene}${st.draw.flow ? `\nMOVEMENT: ${st.draw.flow}` : ''}\nNUMBERS:\n${parts.map((p, i) => `${i + 1} = ${p.name}`).join('\n')}`];
const SEEN = .0012;      // a part smaller than this share of the picture cannot be pointed at
/** st.draw drawn: { svg, parts: [{ id, name, x, y, box }], flow } or null (nothing sound came: the station is told without a picture). say(what): what is happening, for the page */
async function makeDrawing(llm, c, st, eye, { ref = null, say = () => {}, tries = 3 } = {}) {
  const ids = st.draw.parts.map((p) => p.id); let fb = null, best = null;
  for (let k = 0; k < tries; k++) { say(k ? 'redraw' : 'draw'); const [sys, pr] = P.draw(c, st, fb, ref); let raw; try { raw = await llm.json('lab_draw', sys, pr, { mend: (t) => { if (!/<svg[\s\S]*<\/svg>/.test(t)) throw new SyntaxError('no svg'); return t; }, ...(ref ? { images: [ref] } : {}) }); } catch (e) { if (e && e.code === 'invalid_json') { fb = null; continue; } if (best && !(e && e.code === 'quota')) break; throw e; }
    const svg = fb && !fb.whole ? await eye.patch(fb.svg, raw, ids) : await eye.clean(raw, ids); if (!svg) { fb = null; continue; }
    const at = await eye.look(svg, ids); const hid = st.draw.parts.filter((p) => !at[p.id] || at[p.id].share < SEEN), seen = st.draw.parts.filter((p) => !hid.includes(p)); const prev = svg.replace(/data-part=/g, 'id=').replace(/data-flow="1"/g, 'id="flow"').replace(/data-base="1"/g, 'id="base"');
    if (seen.length < Math.min(2, ids.length)) { fb = { prev, svg, whole: true, why: `- These parts cannot be seen (missing, covered or tiny): ${hid.map((p) => p.id).join(', ')}.` }; continue; }
    say('look'); const [s2, p2] = P.see(st, seen); let v = null; for (let j = 0; j < 2 && !v; j++) { const r = await llm.json('lab_see', s2, p2, { mend: mendJson, images: [await eye.marked(svg, seen, at)] }); if (r && typeof r.scene === 'boolean' && Array.isArray(r.parts)) v = r; } if (!v) continue;
    const wrong = new Map(v.parts.map((w) => [seen[Number(w && w.n) - 1], clean(w && w.why).slice(0, 300)]).filter(([p]) => p)); const flowBad = !!st.draw.flow && v.flow === false; const good = seen.filter((p) => !wrong.has(p));
    const score = (v.scene ? 100 : 0) + good.length * 10 - (flowBad ? 5 : 0) - (clean(v.fix) ? 1 : 0);
    if (!best || score > best.score) best = { score, scene: v.scene, svg: flowBad ? await eye.clean(svg.replace(/<g[^>]*data-flow="1"[\s\S]*?<\/g>/, ''), ids) : svg, flow: !flowBad && /data-flow/.test(svg), parts: good.map((p) => ({ ...p, x: at[p.id].x, y: at[p.id].y, box: at[p.id].box })), tries: k + 1 };
    if (v.scene && !wrong.size && !hid.length && !flowBad) break;
    fb = { prev, svg, whole: !v.scene, why: [...hid.map((p) => `- ${p.id} (${p.name}) cannot be seen: it is missing, covered or tiny.`), ...[...wrong].map(([p, w]) => `- ${p.id} (${p.name}): ${w}`), flowBad ? '- The movement runs the wrong way: write its path from its true start to its end.' : '', v.scene ? '' : '- As a whole it is not recognisable as what it is meant to be.', clean(v.fix) ? `- ${clean(v.fix).slice(0, 500)}` : ''].filter(Boolean).join('\n') }; }
  return best && best.scene && best.parts.length >= Math.min(2, ids.length) ? { svg: best.svg, parts: best.parts, flow: best.flow } : null;
}
Object.assign(E, { mendJson, LAB_V, labBare: bare, LAB_SHAPES: SHAPES, LAB_THEMES: THEMES, LAB_FIGURES: FIGURES, makeLabPlan, checkLabPlan: checkPlan, plainLabPlan: plainPlan, makeLabStation: makeStation, checkLabStation: checkStation, _labUncovered: uncovered, _labClaims: claimsOf, _labWithout: without, _labP: P, labLinesOnly: linesOnly, makeLabDrawing: makeDrawing, checkLabEval, _labJudge: checkEval, _labDraw: checkDraw, labThemeOf: themeOf });
})();
