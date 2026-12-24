// THE SHAPES OF THE INTERACTIVE SUMMARY: a station's data (claude-edition/lab.js: written by Claude, checked, read a second time) drawn as something the student
// works with. Every shape is drawn here once, the same for every lecture; Claude chooses among them and fills them, it never writes the page.
//   steps · phases (a time bar that plays) · curve · compare (columns coloured by likeness, one covered to test oneself) · switch (opposite effects) · numbers
//   (ranges on one scale, coverable) · tree · cards · lines (the slides' own lines, when no sound station came)
// view(data, ctx) -> { stage, now, stop }: `now` is what the drawing needs beside it (null where the explanation opens in place). ctx.source(entry) shows its slide.
import { h, svg, fill, dirOf, num } from './core.js';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const flat = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** a piece of the lecture's content, in its own direction (never translated with the interface) */
/** (an Arabic sentence full of English terms is still an Arabic sentence: two Arabic words are enough, where dirOf asks for a third of the letters) */
export const dirIn = (t) => ((String(t || '').match(/[\u0621-\u064a]{2,}/g) || []).length >= 2 ? 'rtl' : dirOf(t));
/** an Arabic sentence with everything that is not Arabic - a term, «Na⁺», «0-2 mm Hg», «[H⁺]», «↓↓ BP» - kept whole and left to right inside it (the browser alone shows «+Na» and «2-0») */
const lone = (s) => { const up = []; for (let i = 0; i < s.length; i++) { if ('(['.includes(s[i])) up.push(i); else if (')]'.includes(s[i])) up.pop(); } return up.length ? up[0] : -1; };      // a bracket the run opens and the Arabic closes: «CO (cardiac output، النتاج القلبي)»
const joined = (t) => String(t || '').replace(/((?:^|[\s(«])[\u0621-\u064A]|\u0640) (?=[A-Za-z])/g, '$1\u00A0');      // «الـ egg», «و cilia»: a joined letter is not left alone at the end of a line
export const mixed = (t) => joined(t).split(/([^\u0600-\u06ff«»]+)/).flatMap((part, i) => { const k = i % 2 ? lone(part) : -1; return k < 0 ? [[part, i % 2]] : [[part.slice(0, k), 1], [part[k], 0], [part.slice(k + 1), 1]]; }).flatMap(([part, out]) => { if (!out || !/[A-Za-z\d\u0370-\u03ff↑↓]/.test(part)) return part ? [part] : []; let a = '', b = '';
  const open = (o, c) => { let n = 0; for (const ch of part) n += ch === o ? 1 : ch === c ? -1 : 0; return n; };
  for (let go = true; go;) { go = false; const m = part.match(/^(?:\s+|[)\]]|[-–—:,.;|/]+\s+)/) || part.match(/^\((?=[^)]*$)|^\[(?=[^\]]*$)/); if (m) { a += m[0]; part = part.slice(m[0].length); go = true; }
    const e = part.match(/(?:\s+|[(\[]|\s[-–—|/]+|[.,:;!?]+)$/) || (open('(', ')') < 0 && part.match(/\)$/)) || (open('[', ']') < 0 && part.match(/\]$/)); if (e) { b = e[0] + b; part = part.slice(0, -e[0].length); go = true; } }
  return [a, part ? h('bdi', { dir: 'ltr' }, part) : '', b].filter(Boolean); });
export const txt = (tag, cls, t) => { const d = dirIn(t); return h(tag, { class: cls || null, dir: d }, d === 'rtl' ? mixed(t) : t); };
const PIC = (d) => svg(`<svg viewBox="0 0 24 24" class="ico" aria-hidden="true" focusable="false">${d}</svg>`);
const DIR = { up: ['يزيد', '<path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/>', 'increases'], down: ['يقل', '<path d="M12 4v15M5.5 12.5 12 19l6.5-6.5"/>', 'decreases'], none: ['لا تأثير', '<path d="M5 9.5h14M5 14.5h14"/>', 'no effect'], change: ['يتغيّر', '<path d="M4 13c2.7-5 5.3-5 8 0s5.3 5 8 0"/>', 'changes'], flat: ['يبقى كما هو', '<path d="M5 12h14"/>', 'stays the same'] };
/** what a sign says, in the words of a lecture given in English or in Arabic */
const dirWord = (e, en) => (en ? h('span', { dir: 'ltr', translate: 'no' }, DIR[e.dir][2]) : h('span', {}, DIR[e.dir][0]));

/** «سلايد 4»: every entry carries it; pressing it shows the line and the slide it came from */
export const srcBtn = (e, ctx) => h('button', { type: 'button', class: 'lsrc', 'data-ui': '', onclick: (ev) => { ev.stopPropagation(); ctx.source(e); } }, `سلايد ${num(e.p)}`);
/** the words that decide an answer, under the marker: whole words («urea» is not looked for inside «urease»), each once */
const marked = (t, keys) => { let l = [t]; for (const k of keys || []) { const words = String(k).trim().split(/\s+/).filter(Boolean); if (!words.length) continue; const rx = new RegExp('(^|[^\\p{L}\\p{N}])(' + words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+') + ')(?![\\p{L}\\p{N}])', 'iu'); let done = false;
  l = l.flatMap((x) => { const m = done || typeof x !== 'string' ? null : x.match(rx); if (!m) return [x]; done = true; const i = m.index + m[1].length; return [x.slice(0, i), h('mark', {}, m[2]), x.slice(i + m[2].length)].filter((y) => y !== ''); }); } return l; };
/** the slide's own line beside an entry, as the exam says it; '' when it only repeats the entry's name */
const ownLine = (e) => { const t = String(e.q || '').split(' | ').map((x) => x.replace(/^[•▪–\-\s]+/, '').trim()).filter(Boolean).join(' · '); return !t || flat(t.replace(/^\(?(?:\d{1,2}|[a-z])[.)]\s*/i, '')) === flat(e.t) || flat(t).split(' ').length < 3 ? '' : t; };
/** AN ENTRY'S WORDS: [what is read, what stands under it]. en - the lecture is given in English (or another language than Arabic): its own words are what is read, and Arabic, smaller, only explains
 *  them. An entry that has none of its own - or a summary made before, which told everything in Arabic - shows the slide's line there. A lecture given in Arabic: its words, and the slide's line */
export const told = (e, en) => { const q = ownLine(e), main = en ? e.en || (q && dirOf(q) === 'ltr' ? q : '') : ''; if (!main) return [e.ar ? txt('p', 'lar', e.ar) : null, q ? h('p', { class: 'qline', dir: dirOf(q), translate: 'no' }, marked(q, e.key)) : null];
  return [h('p', { class: 'len', dir: 'ltr', translate: 'no' }, marked(main, e.key)), aside(e.ar)]; };
/** the Arabic that explains what was just read */
export const aside = (t) => (t ? h('p', { class: 'lnote', dir: 'rtl' }, mixed(t)) : null);
/** the same on a line of a list; after: what stands behind the words (its slide) */
export const brief = (e, en, ...after) => { const [main, under] = en ? told(e, true) : []; return main && main.className === 'len' ? [h('span', { class: 'len', dir: 'ltr', translate: 'no' }, ...main.childNodes), ' ', ...after, under] : [txt('span', '', e.ar || e.en || ''), ' ', ...after]; };
/** the details the station adds to one entry */
export const extras = (e, ctx) => { const l = ctx.of(e.id); return l.length ? h('ul', { class: 'lex' }, l.map((m) => h('li', {}, brief(m, ctx.en, srcBtn(m, ctx))))) : null; };
const says = (e, ctx) => (ctx.en ? told(e, true) : [e.ar ? txt('p', 'lar', e.ar) : null]);
const body = (e, ctx, head) => [head, ...says(e, ctx), extras(e, ctx), h('p', { class: 'lsrcs' }, srcBtn(e, ctx))];

// ---------------------------------------------------------------- the heart: drawn by hand once; its parts light up by name
const RA = 'M80 250C75 205 120 195 150 198C195 200 212 230 208 265C206 290 202 305 200 322L125 322C100 310 84 285 80 250Z', LA = 'M366 322C362 300 356 285 358 260C358 215 400 200 430 205C470 210 476 250 466 285C460 305 446 312 436 322Z',
  RV = 'M125 322L200 322Q213 318 215 296L253 296C254 370 270 440 282 490C205 470 128 410 125 322Z', LV = 'M305 296L343 296Q347 318 366 322L436 322C440 400 385 468 316 500C306 440 303 370 305 296Z';
const WIDE = { RA, LA, RV, LV }, TIGHT = { RA: 'M100 258C98 226 128 218 150 220C180 222 192 240 190 268C190 290 196 305 200 322L125 322C112 308 103 285 100 258Z', LA: 'M366 322C368 300 374 285 376 264C378 232 404 222 426 226C454 230 458 254 450 282C446 300 440 312 436 322Z',
  RV: 'M125 322L200 322Q213 318 215 296L253 296C253 350 257 402 268 444C214 428 158 388 125 322Z', LV: 'M305 296L343 296Q347 318 366 322L436 322C412 382 374 424 330 452C317 410 307 360 305 296Z' };
const TUBES = { VC: [['M118 40V230', 'b', 34], ['M96 440V270', 'b', 30]], PV: [['M530 226H440', 'r', 22], ['M530 268H440', 'r', 22]], PA: [['M234 300V166Q234 146 214 146H166', 'b', 36], ['M234 180Q236 146 262 146H440', 'b', 36]], AORTA: [['M324 300V130Q326 66 392 66Q452 68 456 118', 'r', 38]] };
const WIRES = { INTERNODAL: ['M112 214C140 236 220 226 278 286'], BUNDLE: ['M279 296V346'], BRANCHES: ['M279 346L270 380Q268 440 288 498', 'M279 346L294 380Q292 440 304 510'], PURKINJE: ['M288 498C210 480 136 424 112 346', 'M304 510C388 474 446 400 452 340'] };
const NODES = { SA: [112, 214], AV: [279, 292] }, VALVES = { TRICUSPID: [162, 322, 50, 20], MITRAL: [401, 322, 48, 20], PULMONIC: [234, 296, 31, 17], AORTIC: [324, 296, 31, 17] };
const ELECTRIC = new Set([...Object.keys(WIRES), ...Object.keys(NODES)]);
const PART = { RA: 'Right atrium', LA: 'Left atrium', RV: 'Right ventricle', LV: 'Left ventricle', SEPTUM: 'Septum', AORTA: 'Aorta', PA: 'Pulmonary artery', PV: 'Pulmonary veins', VC: 'Vena cava', TRICUSPID: 'Tricuspid valve', MITRAL: 'Mitral valve', PULMONIC: 'Pulmonary valve', AORTIC: 'Aortic valve', SA: 'SA node', INTERNODAL: 'Internodal pathway', AV: 'AV node', BUNDLE: 'AV bundle', BRANCHES: 'Bundle branches', PURKINJE: 'Purkinje fibers' };
const leaf = (x1, x2, y, k) => { const w = (x2 - x1) / 2 + 1; return `<line class="lf ${k}l" x1="${x1}" y1="${y}" x2="${x1 + w}" y2="${y}" style="transform-origin:${x1}px ${y}px"/><line class="lf ${k}r" x1="${x2}" y1="${y}" x2="${x2 - w}" y2="${y}" style="transform-origin:${x2}px ${y}px"/>`; };
/** { el, light(parts, past), valves(av, sl, squeeze), beat(seconds) }. wires: its conducting system is drawn (only for a station that is about it) */
export function heart(wires) {
  const tube = (k) => TUBES[k].map(([d, , w]) => `<path class="hl" data-on="${k}" d="${d}" stroke-width="${w + 24}"/>`).join('') + TUBES[k].map(([d, c, w]) => `<path class="t w" d="${d}" stroke-width="${w + 11}"/>`).join('') + TUBES[k].map(([d, c, w]) => `<path class="t ${c}" d="${d}" stroke-width="${w}"/>`).join('');
  const el = svg(`<svg class="lheart" viewBox="20 20 550 520" data-av="closed" data-sl="closed" role="img" aria-label="رسم مبسّط للقلب بحجراته الأربع وصماماته">${['VC', 'PV', 'PA', 'AORTA'].map(tube).join('')}
<path class="wall" d="M66 250C56 180 118 180 160 184C196 186 212 214 214 262V290H254V262Q280 250 304 262V290H344V262C346 206 390 184 432 188C496 194 500 270 484 330C462 424 384 500 300 532C196 508 98 432 88 340C74 312 68 282 66 250Z"/>
<rect class="b" x="215" y="240" width="38" height="58"/><rect class="r" x="305" y="240" width="38" height="58"/>
${Object.entries(WIDE).map(([k, d]) => `<path class="${k[0] === 'R' ? 'b' : 'r'}" data-c="${k}" d="${d}"/>`).join('')}
<path class="flow f-av" d="M178 256V404"/><path class="flow f-av" d="M386 256V404"/><path class="flow f-sl" d="M204 354Q233 336 234 190"/><path class="flow f-sl" d="M354 354Q325 336 324 140"/>
<path class="zn fillz" data-on="SEPTUM" d="M257 300H302C301 372 304 440 312 496L286 489C272 440 257 372 257 300Z"/>${['RA', 'LA', 'RV', 'LV'].map((k) => `<path class="zn" data-on="${k}" d="${WIDE[k]}"/>`).join('')}
${leaf(125, 200, 322, 'av')}${leaf(366, 436, 322, 'av')}${leaf(215, 253, 296, 'sl')}${leaf(305, 343, 296, 'sl')}
${Object.entries(VALVES).map(([k, [x, y, a, b]]) => `<ellipse class="zn" data-on="${k}" cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>`).join('')}
${wires ? Object.values(WIRES).flat().map((d) => `<path class="wire" d="${d}"/>`).join('') + Object.entries(WIRES).map(([k, l]) => l.map((d) => `<path class="sig" pathLength="1" data-on="${k}" d="${d}"/>`).join('')).join('') + Object.entries(NODES).map(([k, [x, y]]) => `<circle class="node" data-on="${k}" cx="${x}" cy="${y}" r="12"/>`).join('') : ''}
<g>${[['RA', 128, 256], ['LA', 428, 256], ['RV', 208, 388], ['LV', 352, 388]].map(([t, x, y]) => `<text class="hlab" x="${x}" y="${y}">${t}</text>`).join('')}</g><text class="hout" x="486" y="92" direction="ltr">Aorta</text><text class="hout" x="452" y="152" direction="ltr">PA</text></svg>`);
  const sq = {}; const nums = (d) => d.match(/[\d.]+/g).map(Number);
  const morph = (c, to) => { const from = sq[c] || 0; if (from === to) return; const t0 = performance.now(), a = nums(WIDE[c]), b = nums(TIGHT[c]); sq[c] = to; const p = el.querySelector(`[data-c="${c}"]`);
    const step = (t) => { if (sq[c] !== to) return; const u = calm() ? 1 : Math.min(1, Math.max(0, (t - t0) / 600)), k = from + (to - from) * (u * (2 - u)); let i = 0; p.setAttribute('d', WIDE[c].replace(/[\d.]+/g, () => { const v = a[i] + (b[i] - a[i]) * k; i++; return v.toFixed(1); })); if (u < 1) requestAnimationFrame(step); };
    if (calm() || !el.isConnected) step(t0 + 1e6); else requestAnimationFrame(step); };
  const cap = h('p', { class: 'lcap', dir: 'ltr' });
  return { el, cap,
    light(on, past = []) { const cur = new Set(on), was = new Set(past); el.querySelectorAll('[data-on]').forEach((x) => { const k = x.dataset.on; x.classList.toggle('on', cur.has(k) || (ELECTRIC.has(k) && was.has(k))); x.classList.toggle('cur', cur.has(k)); }); cap.textContent = [...cur].map((k) => PART[k]).filter(Boolean).join(' · '); },
    valves(av, sl, squeeze) { el.dataset.av = av || 'closed'; el.dataset.sl = sl || 'closed'; el.classList.toggle('flows', !!av); for (const c of ['RV', 'LV']) morph(c, squeeze === 'ventricles' ? 1 : 0); for (const c of ['RA', 'LA']) morph(c, squeeze === 'atria' ? 1 : 0); },
    beat(s) { el.classList.toggle('beats', !!s); if (s) el.style.setProperty('--b', s + 's'); } };
}
const wired = (l) => l.some((e) => (e.on || []).some((k) => ELECTRIC.has(k)));

// ---------------------------------------------------------------- pieces the shapes share
/** the entries as a list whose explanation opens in place: a walk (numbers, a line between them) or separate cards */
function list(entries, ctx, { ordered, loop, badge, first = 0, onOpen, bodyOf }) {
  let at = first, all = false; const seen = new Set(first >= 0 ? [first] : []); const ol = h(ordered ? 'ol' : 'ul', { class: 'llist' + (ordered ? ' walk' : '') });
  const rows = entries.map((e, i) => { const b = h('div', { class: 'lbody', hidden: true }); const btn = h('button', { type: 'button', class: 'lnode', 'aria-expanded': 'false', onclick: () => open(all ? i : at === i ? -1 : i, true) }, h('i', { class: 'ldot', 'aria-hidden': 'true' }, ordered ? num(i + 1) : ''), txt('b', '', e.t), badge ? badge(e) : null);
    const li = h('li', {}, btn, b); ol.append(li); return { li, btn, b, e }; });
  if (loop) ol.append(h('li', { class: 'lloop' }, PIC('<path d="M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4"/>'), h('span', {}, 'ثم تعود إلى البداية')));
  const paint = () => rows.forEach((r, i) => { const on = all || i === at; r.btn.setAttribute('aria-expanded', String(on)); r.li.className = (i === at ? 'cur' : ordered && i < at ? 'past' : '') + (seen.has(i) ? ' seen' : ''); if (on && !r.b.childNodes.length) fill(r.b, bodyOf ? bodyOf(r.e) : body(r.e, ctx)); r.b.hidden = !on; });
  function open(i, user) { if (all) all = false; at = i; if (i >= 0) seen.add(i); paint(); if (i >= 0 && onOpen) onOpen(i, user); }
  paint(); return { el: ol, open: (i) => { open(i, false); const r = rows[i]; if (r && ol.isConnected) r.li.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, get at() { return at; }, showAll(v) { all = v; paint(); } };
}
const allBtn = (l) => { let on = false; const b = h('button', { type: 'button', class: 'lbtn', 'aria-pressed': 'false', onclick: () => { on = !on; l.showAll(on); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'اطوِ الشرح' : 'اعرض الشرح كله'; } }, 'اعرض الشرح كله'); return b; };
/** a bar of the stages, each as wide as it lasts (or all alike), pressed to go to one */
function bar(steps, go, timed) { const groups = [...new Set(steps.map((s) => s.group).filter(Boolean))]; const box = h('div', { class: 'lbar' }, steps.map((s, k) => h('button', { type: 'button', class: 'g' + Math.max(0, groups.indexOf(s.group)), 'aria-label': s.t, title: s.t, style: `flex:${timed ? Math.max(1, Math.round(s.dur * 1000)) : 1} 1 0`, onclick: () => go(k) }, timed ? null : num(k + 1))));
  const spans = []; steps.forEach((s, k) => { const w = timed ? s.dur : 1; const last = spans[spans.length - 1]; if (last && last.g === s.group) last.w += w; else spans.push({ g: s.group, w }); });
  return { el: h('div', { class: 'lbarbox', dir: 'ltr' }, groups.length > 1 ? h('div', { class: 'lends' }, spans.map((x) => h('span', { style: `flex:${Math.round(x.w * 1000)} 1 0` }, x.g || ''))) : null, box), set(i) { [...box.children].forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'))); } }; }
/** what each thing is at every stage: a lane of colours per thing, its state now written beside it */
function lanes(tracks) { if (!tracks.length) return null; const rows = tracks.map((k) => { const kinds = [...new Set(k.vals.map(flat))]; const cells = k.vals.map((v) => h('i', { class: 'v' + (kinds.indexOf(flat(v)) % 4), title: v })); const now = h('b', { dir: 'ltr' }); return { k, cells, now, el: h('div', { class: 'llane' }, h('span', { dir: dirOf(k.name) }, k.name), h('div', { class: 'lcells', dir: 'ltr', 'aria-hidden': 'true' }, cells), now) }; });
  return { el: h('div', { class: 'llanes' }, rows.map((r) => r.el)), set(i) { rows.forEach((r) => { r.now.textContent = r.k.vals[i]; r.now.className = 'v' + ([...new Set(r.k.vals.map(flat))].indexOf(flat(r.k.vals[i])) % 4); r.cells.forEach((c, k) => c.classList.toggle('on', k === i)); }); } }; }
const stepName = (e) => h('h3', { dir: 'ltr', class: 'lname' }, e.t);
const durOf = (e, unit) => (e.dur ? h('span', { class: 'ldur', dir: 'ltr' }, `${e.dur}${unit ? ' ' + unit : ''}`) : null);

// ---------------------------------------------------------------- the shapes
const VIEW = {
  steps(d, ctx, st) { const timed = st.shape === 'phases'; const S = d.steps; const fig = st.figure === 'heart' && (S.some((e) => (e.on || []).length) || S[0].av) ? heart(wired(S)) : null; let i = 0, timer = null; const now = h('div', { class: 'lnow', 'aria-live': 'polite' });
    const tracks = lanes((d.tracks || []).filter((k) => !(S[0].av && /valve|صمام/i.test(k.name)))); const b = fig || timed ? bar(S, (k) => { stop(); go(k); }, timed) : null;
    const l = fig ? null : list(S, ctx, { ordered: true, loop: d.loop, badge: (e) => durOf(e, d.unit), onOpen: (k, user) => { if (user) stop(); i = k; paint(); } });
    const prev = h('button', { type: 'button', class: 'lbtn', onclick: () => { stop(); go(i - 1); } }, 'السابق'), next = h('button', { type: 'button', class: 'lbtn' + (timed ? '' : ' main'), onclick: () => { stop(); go(i < S.length - 1 ? i + 1 : 0); } }), play = timed ? h('button', { type: 'button', class: 'lbtn main', onclick: () => (timer ? (stop(), paint()) : run(true)) }) : null;
    const valve = (n, v) => h('div', {}, h('b', { class: v === 'open' ? 'o' : '' }, ctx.en ? v : v === 'open' ? 'مفتوحة' : 'مغلقة'), h('span', {}, n)), valves = (e) => (ctx.en ? h('div', { class: 'lstate', dir: 'ltr', translate: 'no' }, valve('AV valves', e.av), valve('Semilunar valves', e.sl)) : h('div', { class: 'lstate' }, valve('الصمامات بين الأذينين والبطينين (AV)', e.av), valve('الصمامات الهلالية (Semilunar)', e.sl)));
    function paint() { const e = S[i]; if (b) b.set(i); if (tracks) tracks.set(i); prev.disabled = !i; next.textContent = i < S.length - 1 ? (timed ? 'التالي' : 'الخطوة التالية') : 'من البداية'; if (play) play.textContent = timer ? 'إيقاف' : 'شغّلها بالترتيب';
      if (fig) { fig.light(e.on || [], S.slice(0, i).flatMap((x) => x.on || [])); if (e.av) fig.valves(e.av, e.sl, e.squeeze);
        fill(now, stepName(e), h('p', { class: 'lcount' }, `${timed ? 'المرحلة' : 'الخطوة'} ${num(i + 1)} من ${num(S.length)}`, e.dur ? [' · ', durOf(e, d.unit)] : null), ...says(e, ctx), e.av ? valves(e) : null, extras(e, ctx), h('p', { class: 'lsrcs' }, srcBtn(e, ctx))); } }
    function go(k) { i = (k + S.length) % S.length; if (l) l.open(i); paint(); }
    function stop() { clearTimeout(timer); timer = null; }
    const total = timed ? S.reduce((a, s) => a + s.dur, 0) : 1;
    function run(first) { if (first) go(0); timer = setTimeout(() => { if (i >= S.length - 1) { stop(); if (d.loop) go(0); else paint(); return; } go(i + 1); run(); }, Math.max(1100, (S[i].dur / total) * 18000)); paint(); }
    paint(); return { stage: [fig && fig.el, fig && fig.cap, b && b.el, l && l.el, tracks && tracks.el, h('div', { class: 'lctl' }, prev, play, next)], now: fig ? now : null, stop }; },
  curve(d, ctx) { const S = d.steps, W = 560, H = 300, x0 = 46, x1 = W - 14, y = (v) => 262 - v * 22; let lv = d.start; const w = (x1 - x0) / S.length; let i = 0;
    const seg = S.map((s, k) => { const a = x0 + k * w, b = a + w, from = lv; lv = s.level; return `M${a.toFixed(1)} ${y(from).toFixed(1)}C${(a + w * .45).toFixed(1)} ${y(from).toFixed(1)} ${(a + w * .4).toFixed(1)} ${y(lv).toFixed(1)} ${b.toFixed(1)} ${y(lv).toFixed(1)}`; });
    const el = svg(`<svg class="lcurve" viewBox="0 0 ${W} ${H}" role="img" aria-label="منحنى يبيّن الصعود والنزول مرحلة بعد مرحلة"><path class="ax" d="M${x0} 20V274H${x1 + 6}"/>${S.map((s, k) => `<rect class="band" data-k="${k}" x="${(x0 + k * w).toFixed(1)}" y="20" width="${w.toFixed(1)}" height="254"/>`).join('')}${seg.map((p, k) => `<path class="cv" data-k="${k}" d="${p}"/>`).join('')}${S.map((s, k) => `<text class="cn" data-k="${k}" x="${(x0 + (k + .5) * w).toFixed(1)}" y="292">${k + 1}</text>`).join('')}</svg>`);
    const lab = svg(`<svg><text class="cm" transform="translate(24 147) rotate(-90)" direction="ltr"></text></svg>`).firstElementChild; lab.textContent = d.measure; el.append(lab);
    const now = h('div', { class: 'lnow', 'aria-live': 'polite' }); const chips = h('div', { class: 'lseg', dir: 'ltr' }, S.map((s, k) => h('button', { type: 'button', onclick: () => go(k) }, h('i', { 'aria-hidden': 'true' }, k + 1), s.t)));
    el.addEventListener('click', (ev) => { const t = ev.target.closest('[data-k]'); if (t) go(+t.dataset.k); });
    function go(k) { i = k; el.querySelectorAll('[data-k]').forEach((e) => e.classList.toggle('on', +e.dataset.k === i)); [...chips.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === i))); const e = S[i];
      fill(now, stepName(e), h('p', { class: 'lcount' }, `المرحلة ${num(i + 1)} من ${num(S.length)}`, ' · ', h('span', { class: 'ldir ' + e.dir }, PIC(DIR[e.dir][1]), dirWord(e, ctx.en))), ...body(e, ctx, null)); }
    go(0); return { stage: [el, chips, h('p', { class: 'lhint' }, 'الرسم يبيّن الصعود والنزول فقط، وليس قيمًا بمقياس.')], now }; },
  compare(d, ctx) { let hide = -1, lit = -1; const n = d.cols.length, seen = ctx.light && d.on; const box = h('div', { class: 'lcmpbox' });
    const kind = (cells) => { const f = cells.map((c) => (c === '—' ? '' : flat(c))); const g = [...new Set(f.filter((x) => x && f.filter((z) => z === x).length > 1))]; const every = f.every((x) => x && x === f[0]); return f.map((x) => (every ? 'every' : g.indexOf(x) === 0 ? 'same' : g.indexOf(x) === 1 ? 'same2' : '')); };
    const shared = d.rows.some((r) => kind(r.cells).some(Boolean));
    function draw() { fill(box, h('table', { class: 'lcmp c' + n, dir: 'ltr' }, h('thead', {}, h('tr', {}, d.cols.map((c, k) => h('th', { scope: 'col' }, h('button', { type: 'button', 'aria-pressed': String((seen ? lit : hide) === k), title: seen ? 'أره في الرسم' : 'غطِّ هذا العمود', onclick: () => { if (seen) { lit = lit === k ? -1 : k; ctx.light(lit < 0 ? [] : d.on[k]); } else hide = hide === k ? -1 : k; draw(); } }, c))))),
      h('tbody', {}, d.rows.map((r) => { const kd = kind(r.cells); return [h('tr', { class: 'g' }, h('td', { colspan: n, dir: dirIn(r.label) }, h('div', {}, txt('b', '', r.label), srcBtn(r, ctx)))), h('tr', {}, r.cells.map((c, k) => { const td = h('td', { class: k === hide && c !== '—' ? 'hid' : kd[k], dir: c === '—' ? null : dirIn(c) }); if (k === hide && c !== '—') td.append(h('button', { type: 'button', 'aria-label': 'اكشف الإجابة', onclick: () => { td.className = kd[k]; td.textContent = c; } }, '؟')); else td.textContent = c; return td; }))]; }))),
      h('div', { class: 'lctl' }, h('button', { type: 'button', class: 'lbtn main', onclick: () => { hide = hide >= 0 ? -1 : n > 2 ? 1 : n - 1; draw(); } }, hide >= 0 ? 'أظهر العمود' : 'غطِّ عمودًا واختبر نفسك'))); }
    draw(); return { stage: [box, h('p', { class: 'lhint' }, seen ? 'اضغط اسم أي عمود لتراه في الرسم.' : shared ? 'اللون نفسه في الصف يعني صفة مشتركة. اضغط اسم أي عمود لتغطيته.' : 'اضغط اسم أي عمود لتغطيته واختبار نفسك.')], now: null }; },
  switch(d, ctx, st) { const S = d.states; const fig = st.figure === 'heart' && S.some((s) => s.effects.some((e) => (e.on || []).length)) ? heart(S.some((s) => wired(s.effects))) : null; let i = 0; const out = h('div', { class: 'leffbox', 'aria-live': 'polite' });
    const seg = h('div', { class: 'lseg big', dir: 'ltr' }, S.map((s, k) => h('button', { type: 'button', onclick: () => go(k) }, s.t)));
    const row = (e) => h('li', { class: 'd-' + e.dir }, h('span', { class: 'ldir ' + e.dir, translate: ctx.en ? 'no' : null, title: DIR[e.dir][ctx.en ? 2 : 0] }, PIC(DIR[e.dir][1]), h('span', { class: 'sr' }, dirWord(e, ctx.en))), h('div', {}, h('b', { dir: 'ltr' }, e.part), txt('span', '', e.en || e.ar || ownLine(e))), srcBtn(e, ctx));
    function go(k) { i = k; const s = S[i]; [...seg.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === i))); if (ctx.light) ctx.light(s.effects.flatMap((e) => e.on || [])); if (fig) { fig.light(s.effects.filter((e) => e.dir !== 'none').flatMap((e) => e.on || [])); const sa = s.effects.find((e) => (e.on || []).includes('SA')); fig.beat(sa ? { up: .6, down: 1.8 }[sa.dir] || 1.1 : 0); }
      fill(out, ...says(s, ctx), h('ul', { class: 'leff' }, s.effects.map(row))); }
    go(0); return { stage: fig ? [fig.el, seg] : [seg, out], now: fig ? h('div', { class: 'lnow' }, out) : null }; },
  numbers(d, ctx) { let cover = false; const key = (u) => String(u || '').toLowerCase().replace(/[\s.]/g, '').replace(/([a-z]{3})s$/, '$1'); /* («1 bone» and «22 bones» are one unit) */  const units = [...new Set(d.items.map((e) => key(e.unit)))]; const box = h('div', {});
    function draw() { fill(box, units.map((u) => { const l = d.items.filter((e) => key(e.unit) === u); const max = Math.max(...l.map((e) => (e.hi != null ? e.hi : e.lo != null ? e.lo * 1.25 : 0))), min = Math.min(0, ...l.map((e) => (e.lo != null ? e.lo : 0))), span = max - min || 1; const scale = l.length > 1;
        return h('div', { class: 'lnums' }, units.length > 1 && u ? h('p', { class: 'lunit', dir: 'ltr' }, l[0].unit) : null, l.map((e) => { const lo = e.lo != null ? e.lo : min, hi = e.hi != null ? e.hi : max; const one = e.lo != null && e.lo === e.hi; const a = one ? 0 : ((lo - min) / span) * 100, w = one ? ((hi - min) / span) * 100 : ((hi - lo) / span) * 100;
          const open = h('div', { class: 'lbody', hidden: true }); const val = h('span', { class: 'lval', dir: 'ltr' }, cover ? '؟' : e.v); let shown = !cover;
          const btn = h('button', { type: 'button', class: 'lnum', 'aria-expanded': 'false', onclick: () => { if (!shown) { shown = true; val.textContent = e.v; btn.classList.remove('cov'); return; } open.hidden = !open.hidden; btn.setAttribute('aria-expanded', String(!open.hidden)); if (!open.childNodes.length) fill(open, body(e, ctx)); } }, h('b', { dir: 'ltr' }, e.t), val, scale ? h('span', { class: 'lrange' + (e.hi == null ? ' more' : e.lo == null ? ' less' : ''), dir: 'ltr', 'aria-hidden': 'true' }, h('i', { style: `left:${a.toFixed(1)}%;width:max(4px,${w.toFixed(1)}%)` })) : null); if (cover) btn.classList.add('cov');
          return h('div', { class: 'lnumrow' }, btn, open); })); }), h('div', { class: 'lctl' }, h('button', { type: 'button', class: 'lbtn main', onclick: () => { cover = !cover; draw(); } }, cover ? 'أظهر الأرقام' : 'غطِّ الأرقام واختبر نفسك'))); }
    draw(); return { stage: [box, h('p', { class: 'lhint' }, 'اضغط أي قيمة لتقرأ معناها.')], now: null }; },
  tree(d, ctx, st) { const B = d.branches; const leaves = (b) => [...says(b, ctx), extras(b, ctx), h('p', { class: 'lsrcs' }, srcBtn(b, ctx)), b.leaves.length ? h('ul', { class: 'lleaves' }, b.leaves.map((e) => h('li', {}, h('div', {}, txt('b', '', e.t), ...(ctx.en ? told(e, true) : [txt('span', '', e.ar)]), extras(e, ctx)), srcBtn(e, ctx)))) : null];
    const root = h('div', { class: 'lroot' }, txt('b', '', d.root)); const every = B.flatMap((b) => [b, ...b.leaves]); const fig = st.figure === 'heart' && every.some((e) => (e.on || []).length) ? heart(wired(every)) : null; const on = (i) => { if (fig) fig.light(i < 0 ? [] : [B[i], ...B[i].leaves].flatMap((e) => e.on || [])); };
    const l = list(B, ctx, { ordered: false, bodyOf: leaves, badge: (b) => (b.leaves.length ? h('span', { class: 'lcnt' }, num(b.leaves.length)) : null), onOpen: on }); l.el.classList.add('branches'); on(0); return { stage: [fig && fig.el, fig && fig.cap, root, l.el, h('div', { class: 'lctl' }, allBtn(l))], now: null }; },
  cards(d, ctx, st) { const C = d.cards; const fig = st.figure === 'heart' && C.some((e) => (e.on || []).length) ? heart(wired(C)) : null; const on = (i) => { if (fig) fig.light(i < 0 ? [] : C[i].on || []); }; const l = list(C, ctx, { ordered: false, onOpen: on }); on(0);
    return { stage: [fig && fig.el, fig && fig.cap, l.el, C.length > 1 ? h('div', { class: 'lctl' }, allBtn(l)) : null], now: null }; },
  lines(d, ctx) { return { stage: d.slides.map((s) => h('div', { class: 'lraw' }, s.lines.map((t, i) => h(i ? 'p' : 'b', { dir: dirOf(t) }, t)), srcBtn({ p: s.p, q: '' }, ctx))), now: null }; },
};
VIEW.phases = VIEW.steps;
/** draw a station: { stage: [elements], now: element|null, stop() }. Unknown to this version (an older page, a newer summary): its slides' lines cannot be shown, so nothing is invented */
export function view(st, ctx) { const f = VIEW[st.shape]; if (!f) return { stage: [h('p', { class: 'lhint' }, 'حدّث الصفحة لتظهر هذه المحطة.')], now: null, stop() {} }; const v = f(st.data, ctx, st); return { stop() {}, ...v, stage: v.stage.filter(Boolean) }; }
export const _heart = heart;
