// node claude-edition/test/explain_words.test.js — THE WORDS OF THE EXPLANATION'S PDF (frontend/js/runs.js, explain_words.js, explain_names.js): the slide's lines and
// the site's explanation put beside each other, nothing written and nothing lost. All of it invented:
//  1) Arabic around English, numbers and ions: each kept as it stands on the slide; 2) which line a sentence explains, a sentence about several lines, words read
//  from the picture; 3) the slide's lines in the slide's own order, its title of two lines, a sentence broken over lines, how deep a line is, the foot; 4) where each
//  line is on the slide, two names that share a word; 5) a sentence beside the line it names; 6) the highlighter's words, terms said once; 7) the lecture's title and
//  number, in English and in Arabic; 8) a figure's names and their Arabic, and where it may stand
const fs = require('fs'), path = require('path'), assert = require('assert');
const dir = path.join(__dirname, '../../frontend/js'), made = new Map(), url = (f) => { if (!made.has(f)) made.set(f, 'data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(dir, f), 'utf8').replace(/from '\.\/(\w+\.js)'/g, (_, g) => `from '${url(g)}'`)).toString('base64')); return made.get(f); };
const eq = assert.deepStrictEqual;
(async () => { const W = await import(url('explain_words.js')), N = await import(url('explain_names.js')); const { runs, flat, bare } = W;
  // 1) the runs
  const en = (t) => runs(t).filter((r) => r.en).map((r) => r.t), whole = (t) => runs(t).map((r) => r.t).join('');
  const SAY = [['يدخل Na⁺ إلى الخلية ويخرج K⁺ منها.', ['Na⁺', 'K⁺']], ['الضغط 4-9 mm Hg في الساق.', ['4-9 mm Hg']], ['تركيز [H⁺] يرتفع، وتركيز [Ca²⁺]i ينخفض.', ['[H⁺]', '[Ca²⁺]i']], ['أيون الكلور Cl- والبيكربونات HCO3-.', ['Cl-', 'HCO3-']],
    ['المراجعة (introspection) ثم الترشيح (filtration rate) يرتفع.', ['introspection', 'filtration rate']], ['أعضاء النبات (root, stem, etc.) كلها، ومنها [A (B) C].', ['root, stem, etc.', 'A (B) C']], ['الأوراق (leaf) (blade) تختلف.', ['leaf', 'blade']],
    // what belongs to the Arabic sentence is read with it: a bracket and what follows it, quotation marks, a bracket opened in the Arabic; an equation and «a) … b) …» stay whole
    ['وجها الورقة (upper side): Cuticle ثم (lower side): Stoma.', ['upper side', 'Cuticle', 'lower side', 'Stoma']], ['المعادلة (A - B)/A X 100 ثم (ADP + Pi) → ATP تتم.', ['(A - B)/A X 100', '(ADP + Pi) → ATP']],
    ['تبدأ بـ "ورقة" ("leaf" blade) وتسمى "green leaf" هنا.', ['"leaf" blade', 'green leaf']], ['النبات (اسمه Plant). Root تحته.', ['Plant', 'Root']], ['الأجزاء: a) root b) stem ثم الورقة.', ['a) root b) stem']], ['قناة Ca(2+) تفتح.', ['Ca(2+)']], ['النسبة 15-20% من الكل، أي ↓↓ BP.', ['15-20%', '↓↓ BP']], ['(مثل: A و B)', ['A', 'B']], ['لا إنجليزي هنا.', []], ['', []]];
  SAY.forEach(([t, w]) => { eq(en(t), w, '1) ' + t); assert.strictEqual(whole(t), t, '1) nothing lost: ' + t); });
  eq([W.dirOf('الدم (blood)'), W.dirOf('Blood'), W.dirOf('Blood flows to the lungs (الرئة)')], ['rtl', 'ltr', 'ltr']);
  // 2) the line a sentence explains
  const L = ['Parts of a leaf', '• Blade: the flat part', '• Petiole', '• Veins carry water', 'and sugar to the cells'], T = L.map(flat);
  eq(W.linesFor('Petiole', T).hit, [2]); eq(W.linesFor('the flat part | Petiole', T).hit, [1, 2]); eq(W.linesFor('Stomata', T), { hit: [], miss: ['Stomata'], parts: [['Stomata', -1]] });
  eq(W.partsOf([{ ar: 'النصل: هو الجزء العريض من الورقة | العنق: يحمل الورقة على الساق', quote: 'Blade | Petiole' }]).map((p) => [p.quote, p.ar.slice(0, 5)]), [['Blade', 'النصل'], ['Petiole', 'العنق']]); eq(W.partsOf([{ ar: 'أ | ب', quote: 'A | B' }]).length, 1);
  const x = (points, more) => ({ idea: '', terms: [], remember: [], points: points.map(([quote, ar]) => ({ quote, ar })), ...more });
  { const s = { lines: L, x: x([['Parts of a leaf', 'العنوان يذكر أجزاء الورقة.'], ['Blade: the flat part', 'النصل هو الجزء العريض.'], ['Veins carry water and sugar to the cells', 'العروق تنقل الماء والسكر.'], ['Guard cells', 'خلايا تحيط بالثغر.']]) };
    const R = W.rowsOf(s, new Set(), 1, W.goesOn(L, null)); eq([R.title, R.head.length], ['Parts of a leaf', 1]); eq(R.rows.map((r) => [r.lines, r.names, r.points.length]), [[[1, 2], [], 1], [[3, 4], [], 1], [[], ['Guard cells'], 1]], '2) each line beside its sentence, in the slide\'s order (a line no sentence explains goes with the one before it)');
    const said = R.head.concat(...R.rows.map((r) => r.points)); assert.strictEqual(said.length, 4, '2) every sentence stands once'); eq(R.rows.flatMap((r) => r.lines), [1, 2, 3, 4], '2) every line stands once'); }
  // 3) order, title, broken sentences, depth, foot
  const at = (t, x0, y0, w = 0.3, h = 0.04) => [t, x0, y0, x0 + w, y0 + h];
  { const lines = ['Where plants keep food', '• Roots', '• Stems', 'Carrot', 'Potato'], boxes = [at(lines[0], 0.05, 0.05, 0.6, 0.07), at('• Roots', 0.05, 0.2), at('• Stems', 0.05, 0.4), at('Carrot', 0.1, 0.28), at('Potato', 0.1, 0.48)];
    eq(W.inOrder(lines, boxes), ['Where plants keep food', '• Roots', 'Carrot', '• Stems', 'Potato'], '3) read as they stand on the slide'); eq(W.inOrder(['Title', '•', 'One', '–', '•', 'Two'], []), ['Title', 'One', 'Two'], '3) a bullet alone is no line');
    const O = W.inOrder(lines, boxes); eq(W.depths(O, W.placesOf(O, boxes).places), [0, 0, 1, 0, 1], '3) what stands under a bullet is deeper'); eq(W.depths(['T', '• a', '– b', '• c'], null), [0, 0, 1, 0]); }
  { const lines = ['How Seeds Travel in the Wind and', 'the Water', '• Light seeds'], boxes = [at(lines[0], 0.1, 0.05, 0.7, 0.07), at(lines[1], 0.1, 0.13, 0.3, 0.07), at(lines[2], 0.1, 0.4)], P = W.placesOf(lines, boxes).places;
    eq(W.titleLines(lines, P), 2, '3) a title of two lines'); eq(W.titleLines(['Seeds', 'Light seeds', '• Wind'], [at('', 0.1, 0.05, 0.2, 0.07), at('', 0.1, 0.3, 0.3, 0.04), at('', 0.1, 0.4)].map((b) => [...b.slice(1), b[4] - b[2]])), 1, '3) a smaller line under it is no title');
    eq([W.titleLines(['Kinds of Garden', 'Soil', '• Sand']), W.titleLines(['Kinds of Garden', 'Soil', '• Sand'], null, false, x([['Soil', 'تكملة العنوان: Soil أي التربة.']]))], [1, 2], '3) or the explanation says so'); }
  { const lines = ['Water', '• A seed takes in water', 'before it opens', '• Then a root'], go = W.goesOn(lines, null); eq(lines.map((_, i) => go(i)), [false, false, true, false], '3) a sentence that goes on'); }
  eq([bare('• Roots'), bare('-70 mV'), bare('– 3 cells'), bare('--word'), bare('5% of all')], ['Roots', '-70 mV', '3 cells', 'word', '5% of all'], '3) a dash right before a number is a minus');
  // beside a picture kept from an older reading the small raised letters stand apart: the line («1st») has its place all the same
  { const L = ['Water', '• Roots are the 1st line of defence.', '• They drink on the 2nd and 3rd day'], at = W.placesOf(L, [['Water', 0.1, 0.05, 0.3, 0.1], ['• Roots are the 1', 0.1, 0.3, 0.4, 0.35], ['st', 0.4, 0.295, 0.42, 0.32], ['line of defence.', 0.43, 0.3, 0.7, 0.35], ['• They drink on the 2nd and 3', 0.1, 0.5, 0.5, 0.55], ['rd', 0.5, 0.495, 0.52, 0.52], ['day', 0.53, 0.5, 0.6, 0.55]]);
    eq(at.vis, [[0], [1, 2, 3], [4, 5, 6]]); eq(at.places[1].map((v) => +v.toFixed(3)), [0.1, 0.295, 0.7, 0.35, 0.05]); }
  // lines that stand in the figure: the names in the quote's own order, found in the slide's words or not; a sentence over two lines of it is one name
  { const f = { lines: ['Rows', '• The long root goes down to', 'the deep water', 'Tip'], boxes: [], x: { points: [{ quote: 'The long root goes down to | the deep water', ar: 'أ' }, { quote: 'Tip | Scale', ar: 'ب' }] } }, R = W.rowsOf(f, new Set([1, 2, 3]), 1, W.goesOn(f.lines, [])).rows;
    eq(R.map((r) => [r.names, r.full]), [[['The long root goes down to the deep water'], ['The long root goes down to the deep water']], [['Tip', 'Scale'], []]]); }
  { const slides = Array.from({ length: 8 }, (_, i) => ({ lines: [`Slide of plant ${'abcdefgh'[i]}`, `• Fact ${i} of its own`, 'Green Garden Course 2026', '© Green Garden Press, all rights reserved'].concat(i === 2 ? ['Continued on next slide'] : []), x: null })), again = W.repeated(slides);
    eq([[...again(slides[0], null)], [...again(slides[2], null)]], [[2, 3], [2, 3, 4]], '3) what every slide repeats goes to the foot, its title never');
    eq([...W.repeated(slides.map((q) => ({ lines: [q.lines[0], 'Garden', ...q.lines.slice(1)], x: null })))({ lines: ['A walk in the Spring', 'Garden', '• Fact'], x: null }, null)], [], '3) nor its second line when places are not known');
    // the last word of a bullet that takes two lines, on many slides: it stays with its bullet; and a word at many heights is no foot, one at the same height is
    const walks = Array.from({ length: 8 }, (_, i) => ({ lines: [`Walk ${'abcdefgh'[i]}`, `• Parts of the ${'abcdefgh'[i]} plant`, '• Water moves in the Root', 'System', '• Light is food', '• Rain is drink', `• Fact ${'abcdefgh'[i]}`], x: null })); eq([...W.repeated(walks)(walks[2], null)], [], '3) the last word of a bullet stays');
    // (the same word is the second line of other slides' titles)
    const mixed = walks.map((q, i) => (i === 2 ? q : { lines: [q.lines[0], 'System', ...q.lines.slice(1, 3)], x: null })); eq([...W.repeated(mixed)(mixed[2], null)], [], '3) even when it is the second line of the other titles');
    const at = (y) => ({ lines: [`Day ${y}`, 'Garden walk', '• A plant drinks'], boxes: [[`Day ${y}`, 0.1, 0.05, 0.4, 0.12], ['Garden walk', 0.1, y, 0.3, y + 0.04], ['• A plant drinks', 0.1, 0.5, 0.5, 0.55]], x: null }), foot = (l) => { const again = W.repeated(l); return [...again(l[1], W.placesOf(l[1].lines, l[1].boxes).places)]; };
    eq([foot(Array.from({ length: 8 }, (_, i) => at(0.6 + i * 0.04))), foot(Array.from({ length: 8 }, () => at(0.93)))], [[], [1]], '3) one height on every slide: the foot; many heights: the slide\'s own'); }
  // 4) places; two names that share a word
  { const lines = ['Upper leaf', 'Upper stem', 'Root'], boxes = [at('Upper', 0.7, 0.1, 0.08), at('leaf', 0.7, 0.15, 0.08), at('Upper', 0.1, 0.5, 0.08), at('stem', 0.1, 0.55, 0.08), at('Root', 0.4, 0.8, 0.08)], v = W.placesOf(lines, boxes).vis;
    eq(v, [[0, 1], [2, 3], [4]], '4) each word with the name it stands next to'); eq(W.placesOf(['Upper stem', 'Upper leaf', 'Root'], boxes).vis, [[2, 3], [0, 1], [4]], '4) whatever order the file has them in');
    eq(W.placesOf(['Title', 'One line'], [at('Title', 0.1, 0.1), at('▪', 0.08, 0.3, 0.01), at('One line', 0.12, 0.3)]).places[1][5], 0.08, '4) a bullet drawn apart is its line\'s'); }
  // 5) a sentence beside its own line
  const side = (t, n, terms) => { const b = W.besideLine(t, n, terms); return [b.lead, b.rest.trim(), b.name || '']; };
  eq(side('Root (الجذر): يثبّت النبات في التربة.', ['Root']), ['الجذر:', 'يثبّت النبات في التربة.', 'الجذر']); eq(side('الجذر (Root) هو ما يثبّت النبات.', ['Root']), ['الجذر', 'هو ما يثبّت النبات.', 'الجذر']);
  eq(side('الساق هو ما يحمل الأوراق.', ['Stem'], [{ en: 'Stem', ar: 'الساق' }]), ['الساق', 'هو ما يحمل الأوراق.', 'الساق']); eq(side('Root (الجذر): يثبّت النبات.', ['Root', 'Stem'])[0], 'Root (الجذر):', '5) beside two lines, which one is said');
  eq([W.leadOf('الوظيفة الأولى: حمل الماء.'), W.leadOf('ينمو النبات كل يوم.')], ['الوظيفة الأولى:'.length, 0]); eq([W.shortName('Hardy: Lives through the cold of winter without any cover at all'), W.shortName('Roots')], ['Hardy', 'Roots']); assert(/…$/.test(W.shortName('A very long sentence that names nothing at all and simply goes on and on')));
  // 6) the highlighter; terms said once
  { const seen = new Set(), line = 'The petiole joins the leaf blade to the stem'; const cut = (m) => m.map(([a, b]) => line.slice(a, b)); eq(cut(W.marksOf(line, ['leaf blade', 'petiole', 'stem'], seen)), ['petiole', 'leaf blade'], '6) two in a line'); eq(cut(W.marksOf(line, ['petiole', 'stem'], seen)), ['stem'], '6) each once on the page'); }
  { const terms = [{ en: 'petiole', ar: 'عنق الورقة' }, { en: 'stoma', ar: 'ثغر' }]; eq(W.unsaid(terms, ['عنق الورقة (petiole) يحملها.']).map((t) => t.en), ['stoma'], '6) a term already said beside its Arabic is not said again'); eq(W.unsaid(terms, [], [['petiole', 'عنق الورقة هو ما يحملها']]).map((t) => t.en), ['stoma']); }
  eq(W.englishOf('الجذر (root) ثم leaf blade ثم 12'), ['leaf blade', 'root']);
  // 7) the first page
  const F = (n) => { const f = W.fromFile(n); return [f.title, f.label]; };
  eq(F('Lecture 6 - Plant Food.pdf'), ['Plant Food', 'Lecture 6']); eq(F('ch-10 Garden Soil & Water (2).pptx'), ['Garden Soil & Water', 'Chapter 10']); eq(F('Garden_Soil-2026-1.pdf')[0], 'Garden Soil'); eq(F('محاضرة ٣ - غذاء النبات.pdf'), ['غذاء النبات', 'محاضرة ٣']); eq(F('المحاضرة الأولى: غذاء النبات.pdf'), ['غذاء النبات', 'المحاضرة الأولى']);
  eq(W.coverOf([['Green University', 0.03], ['Chapter 4', 0.05], ['How Plants', 0.09], ['Keep Their Food', 0.09], ['Dr. Someone', 0.03]], 'ch4.pdf'), { title: 'How Plants Keep Their Food', label: 'Chapter 4' }); eq(W.coverOf([], 'Lecture 6 - Plant Food'), { title: 'Plant Food', label: 'Lecture 6' });
  eq(W.coverOf([['Welcome to the course', 0.09]], 'Lecture 6 - Plant Food'), { title: 'Plant Food', label: 'Lecture 6' }, '7) words that are not surely its title are not taken for it');
  // 8) the names of a figure
  { const slides = [{ lines: ['A leaf', 'Blade Vein Petiole', 'Blade', 'Vein', 'Petiole'], x: x([['Blade', 'النصل (Blade) هو الجزء العريض.'], ['Stoma', 'Stoma (الثغر): فتحة صغيرة.'], ['Vein | Petiole', 'العروق والعنق.']], { terms: [{ en: 'Vein', ar: 'عرق: ينقل الماء' }] }) }, { lines: ['Roots', 'Root cap'], x: null }];
    const { names, others } = N.namesFor(slides, 0); const by = Object.fromEntries(names.map((n) => [n.en, n.ar])); assert(!('Blade Vein Petiole' in by), '8) three names on one row are not one more name'); eq([by.Vein, by.Stoma, by.Blade], ['عرق', 'الثغر', 'النصل'], '8) the Arabic the explanation itself gives'); assert(others.some((o) => o.en === 'Root cap') && !others.some((o) => o.en === 'Blade')); }
  { const box = { x0: 100, y0: 100, x1: 160, y1: 114 }, name = { en: 'Vein', ar: 'عرق', lines: [box], em: 12, base: 111 }, wide = (t, px) => t.length * px * 0.5; const under = N.arabicAt({ names: [name], free: () => true }, 1, wide); assert(under.length === 1 && under[0].t === 'عرق' && under[0].y > 114, '8) right under its name');
    const over = N.arabicAt({ names: [name], free: (a, b) => b < 100 }, 1, wide); assert(over.length === 1 && over[0].y < 101, '8) over it where the ground under it is not free'); eq(N.arabicAt({ names: [name], free: () => false }, 1, wide), [], '8) nowhere free: not written'); const two = N.arabicAt({ names: [name, { ...name, en: 'x' }], free: (a, b) => b > 113 }, 1, wide); assert(two.every((p, i) => two.every((q, j) => i === j || p.box[0] >= q.box[2] || q.box[0] >= p.box[2] || p.box[1] >= q.box[3] || q.box[1] >= p.box[3])), '8) never one over another'); }
  console.log('explain words ok: runs of English, numbers and ions; lines and their sentences in the slide\'s order, none lost; titles, depth, foot; places and shared names; the first page in two languages; a figure\'s names');
})().catch((e) => { console.error(e); process.exit(1); });
