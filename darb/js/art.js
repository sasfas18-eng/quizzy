// Drawings: the hoopoe whose crest is the week's gauge, trees, the Najdi gate, milestones, the oasis.
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { DAYS_SHORT, diff, dow, duration, lectures, relDay, tasksCount } from './dates.js';
import { isOver, stateOf } from './planner.js';
import { allDone, handIn } from './jobs.js';
import { BIG_LIFE, FOLDED, SLEEP, SMALL_LIFE, angleOf, arrive, call, cheer, giving, greet, look, poke, startle, still, tickle, useGaze, useLife } from './motion.js';

// Follow a list of numbers smoothly, so that a re-planned week visibly evens out.
function useEased(target) {
  const [shown, setShown] = useState(target);
  const at = useRef(target);
  const key = target.map((v) => v.toFixed(3)).join();
  useEffect(() => {
    if (still() || document.hidden) { at.current = target; setShown(target); return undefined; }
    const from = at.current; const t0 = performance.now(); let raf;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / 620);
      const e = 1 - (1 - p) ** 3;
      at.current = target.map((v, i) => (from[i] ?? 0) + (v - (from[i] ?? 0)) * e);
      setShown(at.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return shown.length === target.length ? shown : target;
}

const CROWN = [262, 268];
const FULL = 192; // the arc a full day reaches
export const reach = (r) => 98 + (FULL - 98) * Math.min(1.42, r);

export function feather(r) {
  return `M-6-34C-10 ${-r * 0.5} -18 ${-(r - 50)} -17 ${-(r - 17)}A17 17 0 0 1 17 ${-(r - 17)}C18 ${-(r - 50)} 10 ${-r * 0.5} 6-34Z`;
}
export function tip(r, drop = 0) {
  const a = r - 30 - drop;
  return `M-17.6 ${-a}Q0 ${-(a + 8)} 17.6 ${-a}L17 ${-(r - 17)}A17 17 0 0 0-17 ${-(r - 17)}Z`;
}

// A place on the crest: degrees from straight up, and the distance from the crown.
export const crestSpot = (deg, r) => [CROWN[0] + Math.sin((deg * Math.PI) / 180) * r, CROWN[1] - Math.cos((deg * Math.PI) / 180) * r];

// His parts are grouped by what moves together: the body, the head with its lower bill, and the eye. The body goes
// on below the picture's edge, so that a hop shows no gap.
export const bird = (mood, touch) => html`<g class="bird" aria-hidden="true" onClick=${touch}>
  <g class="trunk">
    <path class="body" d="M214 300C196 346 168 384 128 430L82 484H390L372 430C362 400 352 372 338 346Z" />
    <path class="chest" d="M262 352C258 384 262 410 270 430L290 484H390L372 430C362 400 352 372 338 346Z" />
    <path class="wing" d="M196 352C168 376 140 402 116 430L68 484H256L252 430C250 402 236 370 196 352Z" />
    <path class="bar" d="M184 361C182 386 190 410 204 430L240 484H218L182 430C168 410 164 390 166 376ZM214 366C216 390 224 412 234 430L254 470V446L252 430C250 404 238 380 214 366ZM150 392C146 406 148 420 154 430L184 484H160L136 430C132 420 134 410 138 404Z" />
  </g>
  <g class="skull">
    <path class="head" d="M200 286C198 240 232 216 272 218C316 220 346 250 346 290C346 330 316 356 276 356C232 356 202 328 200 286Z" />
    <path class="bill jaw" d="M336 288C400 294 458 314 505 343.400C452 322 396 312 336 310C341 304 341 295 336 288Z" />
    <path class="face" d="M284 238C322 236 346 262 346 292C346 320 330 340 306 348C280 340 262 318 262 290C262 264 268 246 284 238Z" />
    <path class="bill" d="M338 274C404 276 462 300 506 344C456 318 398 304 339 302C345 294 345 283 338 274Z" />
    <path class="bill-shine" d="M344 280C398 283 444 300 480 326" />
    ${mood !== 'done' && html`<g class="gaze"><circle class="eye" cx="308" cy="280" r="11.5" /><circle class="glint" cx="312" cy="276" r="3.8" /></g>`}
    <path class=${`lid ${mood === 'done' ? '' : 'smile'}`} d="M295 284Q308 269 321 284" />
    ${mood === 'crunch' && html`<path class="brow" d="M292 262L322 254" />`}
    <ellipse class="cheek" cx="296" cy="316" rx="13" ry="7.5" />
    <g class="hoot"><path d="M486 292Q500 298 506 312" /><path d="M492 274Q514 283 523 305" /><path d="M498 256Q527 268 540 298" /></g>
  </g>
</g>`;

export function dayWords(d, today) {
  const what = d.lecs ? lectures(d.lecs) : d.tasks ? tasksCount(d.tasks) : 'فاضي';
  const st = isOver(d) ? 'خالص' : { calm: 'سالك', full: 'مضغوط', crunch: 'زنقة' }[stateOf(d)];
  const ahead = diff(today, d.date);
  return `${ahead > 0 && ahead < 7 ? DAYS_SHORT[dow(d.date)] : relDay(d.date, today)}${ahead === 1 ? '، بكرة' : ''}: ${what}${d.mins ? `، ${duration(d.mins)}` : ''}${d.off ? '، يوم راحة' : d.mins ? `، ${st}` : ''}${d.exams.length ? `، اختبار ${d.exams.map((s) => s.name).join(' و')}` : ''}${d.dues.length ? `، ${handIn(d.dues)}` : ''}`;
}

// days: seven of forecast()'s days, today first. The front feather is today. While he waits for the student's own
// week his crest lies folded. `news` is what he has to say: when it changes, he says it.
let met = '';
export function Crest({ days, today, picked, pick, mood = 'calm', news = '', folded = false }) {
  const eased = useEased(days.map((d) => Math.min(1.42, d.full)));
  const [cx, cy] = CROWN; const box = useRef(); const was = useRef({ picked, mood, news });
  useLayoutEffect(() => { if (!folded) arrive(box.current, met === 'up' ? 'again' : met ? 'open' : 'first'); met = folded ? 'folded' : 'up'; }, []);
  useLife(box, folded ? FOLDED : BIG_LIFE, { first: folded ? 700 : 5200 }); useGaze(box);
  useEffect(() => {
    const old = was.current; was.current = { picked, mood, news }; const i = days.findIndex((d) => d.date === picked);
    if (giving()) return; // a feather is on its way to him, and he answers that
    if (mood !== old.mood && mood === 'crunch') startle(box.current); else if (mood !== old.mood && mood === 'done') cheer(box.current, true);
    else if (picked !== old.picked && (picked || old.picked)) look(box.current, Math.max(0, i));
    else if (news !== old.news) call(box.current);
  }, [picked, mood, news]);
  const arc = (a, b, r) => { const p = crestSpot(a, r); const q = crestSpot(b, r); return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}A${r} ${r} 0 0 0 ${q[0].toFixed(1)} ${q[1].toFixed(1)}`; };
  const angle = angleOf;
  const cap = crestSpot(60, FULL - 4);
  return html`<svg class=${`crest ${folded ? 'folded' : ''}`} ref=${box} viewBox="0 0 520 430" role="group" aria-label="عُرف الهدهد: حمل الأيام السبعة القادمة">
    <path class="cap-line" d=${arc(50, -90, FULL)} />
    <text class="cap-word" aria-hidden="true" x=${cap[0]} y=${cap[1] + 4}>طاقتك</text>
    ${days.map((d, i) => {
      const r = reach(eased[i]);
      const st = d.off && !d.mins ? 'off' : stateOf(d);
      // Names sit on one ring outside the arc, so short feathers never push them into each other.
      const at = crestSpot(angle(i), Math.max(FULL + 20, r + 18));
      const side = angle(i) > 24 ? 'end' : angle(i) < -24 ? 'start' : 'middle'; // written away from the arc
      const words = dayWords(d, today);
      const n = d.lecs || d.tasks;
      return html`<g key=${d.date} class=${`feather ${st} ${picked === d.date ? 'picked' : ''}`} role="button" tabindex="0" aria-label=${words} aria-pressed=${picked === d.date}
          onClick=${() => pick(d.date)} onKeyDown=${(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d.date); } }}>
        <title>${words}</title>
        <path class="hit" transform=${`translate(${cx} ${cy}) rotate(${angle(i)})`} d=${feather(r + 34)} />
        <g class="nod"><g class="plume" style=${`--fold:${-61 - 3.6 * i - angle(i)}deg`}>
          <g transform=${`translate(${cx} ${cy}) rotate(${angle(i)})`}>
            <path class="vane" d=${feather(r)} />
            <path class="band" d=${tip(r, 8)} />
            <path class="tip" d=${tip(r)} />
            <path class="quill" d=${`M0-40V${-(r - 42)}`} />
          </g>
          ${n === 0 && d.off && html`<circle class="rest" cx=${crestSpot(angle(i), r - 16)[0]} cy=${crestSpot(angle(i), r - 16)[1]} r="4" />`}
          ${n > 0 && html`<text class="n" aria-hidden="true" x=${crestSpot(angle(i), r - 16)[0]} y=${crestSpot(angle(i), r - 16)[1] + 5.5}>${n}</text>`}
        </g></g>
        <text class="day" aria-hidden="true" x=${at[0] - (side === 'start' ? -6 : side === 'end' ? 6 : 0)} y=${at[1] + 5} style=${{ textAnchor: side }}>${i === 0 ? 'اليوم' : DAYS_SHORT[dow(d.date)]}</text>${' '}
        ${d.exams.length > 0 && html`<g class="exam-mark" transform=${`translate(${at[0] - (side === 'start' ? 24 : side === 'end' ? -6 : 9)} ${at[1] - 35})`}><path d="M0 16V4l3-4 3 4h6l3-4 3 4v12h-6v-5a3 3 0 0 0-6 0v5z" /></g>`}
        ${d.dues.length > 0 && !d.exams.length && html`<g class="hand-mark" transform=${`translate(${at[0] - (side === 'start' ? 24 : side === 'end' ? -6 : 9)} ${at[1] - 36})`}><rect x="1" y="2" width="15" height="17" rx="3" /><path d=${`M5.5 2V0h6v2${allDone(d.dues) ? 'M5 11.5l2.6 2.6L12 9' : 'M5 8.5h7M5 13h4.5'}`} /></g>`}
      </g>`;
    })}
    ${bird(mood, () => poke(box.current))}
  </svg>`;
}

// The mark: the same bird, five feathers.
export const Mark = ({ size = 40 }) => html`<svg class="mark" width=${size} height=${size} viewBox="0 0 48 48" aria-hidden="true">
  <rect width="48" height="48" rx="14" fill="#5b3e9e" />
  ${[34, 8, -18, -44, -70].map((a, i) => html`<g key=${i} transform=${`translate(22 28) rotate(${a})`}><g class="lock" style=${`--i:${i}`}><path d="M-1.4-6C-2-12-3.6-15-3.4-19A3.4 3.4 0 0 1 3.4-19C3.6-15 2-12 1.4-6Z" fill="#f7a35f" /><path d="M-3.5-17.6Q0-16.2 3.5-17.6L3.4-19A3.4 3.4 0 0 0-3.4-19Z" fill="#1f1636" /></g></g>`)}
  <circle cx="23" cy="30" r="8.4" fill="#f7a35f" /><path d="M30.4 27.4C36 27.8 40.8 30.4 44 34.6 39.6 32.4 35 31.8 30.2 32.2Z" fill="#1f1636" />
  <circle cx="26.4" cy="28.4" r="1.7" fill="#1f1636" /><path d="M9 48C10.6 41.4 15 37.4 18.4 36.4L29 37.2C32 40 33.4 43.8 34 48Z" fill="#f7a35f" /><path d="M9 48C10.6 42.4 13.6 39 16.6 37.4 19.6 40 21 44 21.4 48Z" fill="#1f1636" /><path d="M13 43.4C13.2 45 13.8 46.6 14.6 48H18C16.6 45.8 16 43.4 16 41Z" fill="#fff" />
</svg>`;

// A small whole bird for empty states and dialogs. The groups are what moves together, as above.
const TUFTS = [22, 0, -22, -44, -66];
export const Perched = ({ asleep = false }) => html`<g class="whole">
  <path d="M52 100l-2 8h-5m5 0l4 2M66 100l1 8h-5m5 0l4 2" class="legs" />
  <g class="upper">
    <path class="ink" d="M40 74C22 80 10 92 4 104 20 104 38 100 50 94Z" /><path d="M24 86C18 91 14 96 11 103 17 102.600 22 102 26 101 27 95 27 90 24 86Z" fill="#fff" />
    <g class="face-on">${TUFTS.map((a, i) => html`<g key=${i} class=${`tuft ${asleep ? 'flat' : ''}`} style=${`--fold:${-(a + 62)}deg`}><g transform=${`translate(66 40) rotate(${a})`}><path d="M-3-12C-4-22-6-26-6-32A6 6 0 0 1 6-32C6-26 4-22 3-12Z" fill="#f3904b" /><path d="M-6.200-29Q0-26 6.200-29L6-32A6 6 0 0 0-6-32Z" class="ink" /></g></g>`)}</g>
    <path d="M50 46C36 60 34 84 48 96 62 106 82 98 84 78 85 66 82 56 80 50Z" fill="#f3904b" />
    <path d="M62 62C54 74 56 90 66 98 78 96 84 88 84 78 85 66 80 60 76 58Z" fill="#ffd9b0" />
    <path class="ink" d="M46 58C34 68 30 82 34 94 46 96 58 90 62 80 62 70 56 62 46 58Z" /><path d="M40 66C44 74 45 84 43 93M50 64C55 71 56 80 54 87" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" />
    <g class="face-on"><circle cx="68" cy="42" r="17" fill="#f7a35f" /><path class="ink" d="M83 36C96 37 107 43 115 53 104 48 94 46.500 82.500 47Z" />
      ${asleep ? html`<path d="M70 41q4 4 8 0" stroke="#1f1636" stroke-width="2.4" fill="none" stroke-linecap="round" />` : html`<g class="gaze small"><circle cx="74" cy="39" r="3.200" fill="#1f1636" /><circle cx="75" cy="38" r="1" fill="#fff" /></g>`}
      <ellipse cx="70" cy="50" rx="4" ry="2.200" fill="#e4654a" opacity=".7" /></g>
  </g>
</g>`;
export function Hoopoe({ size = 96, asleep = false }) {
  const box = useRef();
  useLayoutEffect(() => { if (!asleep) greet(box.current); }, [asleep]);
  useLife(box, asleep ? SLEEP : SMALL_LIFE, asleep ? { gap: [3900, 5200], first: 600 } : { first: 3200 });
  return html`<svg class="hoopoe" ref=${box} width=${size} height=${size} viewBox="0 0 120 120" aria-hidden="true" onClick=${() => tickle(box.current)}><ellipse cx="60" cy="108" rx="36" ry="5" fill="currentColor" opacity=".1" /><${Perched} asleep=${asleep} /></svg>`;
}
// The same bird on the wing, and one that can go from place to place: css/base.css shows one of the two at a time.
export const Flying = () => html`<g class="on-wing">
  <g class="flap far"><path d="M58 60C48 44 44 22 52 6 64 4 78 10 82 24 84 38 80 50 74 60Z" fill="#3b2d5c" /><path d="M51 34C60 30 72 30 83 34L82 41C72 37 60 37 53 42ZM50 18C60 14 70 15 79 19L82 26C72 21 60 21 50 26Z" fill="#d9cdec" /></g>
  <path class="ink" d="M44 66C30 64 16 68 5 76 18 82 34 82 48 78Z" /><path d="M22 68C18 71 17 75 19 79.500L27 80C25 76 26 71 29 66.500Z" fill="#fff" />
  <path d="M38 70C46 56 66 50 84 54 92 60 90 72 80 78 64 86 48 82 38 70Z" fill="#f3904b" /><path d="M56 80C64 72 78 68 89 66 88 72 85 76 80 78 72 82 64 83 56 80Z" fill="#ffd9b0" />
  ${[-86, -76, -66].map((a, i) => html`<g key=${i} transform=${`translate(87 49) rotate(${a})`}><path d="M-3-8C-4-18-5-22-5-27A5 5 0 0 1 5-27C5-22 4-18 3-8Z" fill="#f3904b" /><path class="ink" d="M-5.200-24Q0-21 5.200-24L5-27A5 5 0 0 0-5-27Z" /></g>`)}
  <circle cx="89" cy="53" r="13.5" fill="#f7a35f" /><path class="ink" d="M100.500 48C108 49.500 114 53.500 119 60 112 56.500 106 55.500 100 56.500Z" />
  <circle cx="93.500" cy="50.500" r="2.700" fill="#1f1636" /><circle cx="94.300" cy="49.700" r=".9" fill="#fff" /><ellipse cx="90" cy="59" rx="3.200" ry="1.800" fill="#e4654a" opacity=".7" />
  <g class="flap near"><path class="ink" d="M52 62C40 46 34 22 42 4 56 0 72 8 77 24 80 38 78 52 72 62Z" /><path d="M42 36C52 31 66 31 78 36L77.500 44C66 39 54 39 45 45ZM38.500 18C50 13 62 14 73 19L76.500 27C65 21 51 21 39 27Z" fill="#fff" /></g>
</g>`;
export const Rover = ({ box, size = 46, asleep = false }) => html`<div class="rover" ref=${box} aria-hidden="true" style=${{ width: `${size}px`, height: `${size}px` }}>
  <svg class="hoopoe sits" viewBox="0 0 120 120"><${Perched} asleep=${asleep} /></svg><svg class="hoopoe flies" viewBox="0 0 120 120"><${Flying} /></svg></div>`;

// The exam gate: a Najdi mud-brick gateway with stepped crenels and a painted door.
export const Gate = ({ size = 64, open = false }) => html`<svg class="gate" width=${size} height=${size} viewBox="0 0 80 80" aria-hidden="true">
  <ellipse cx="40" cy="74" rx="36" ry="4" fill="currentColor" opacity=".12" />
  <path d="M6 74V24l3-7 3 7 3-7 3 7 3-7 3 7v10h32V24l3-7 3 7 3-7 3 7 3-7 3 7v50Z" fill="#d9a26c" />
  <path d="M6 74V24h5v50ZM56 34h5v40h-5Z" fill="#c08650" opacity=".55" /><path d="M24 34h32v6H24Z" fill="#c08650" opacity=".5" />
  <path d="M12 34l3-4 3 4zM12 44l3-4 3 4zM62 34l3-4 3 4zM62 44l3-4 3 4zM30 40l2.500-3.500L35 40zM37.500 40l2.500-3.500 2.500 3.500zM45 40l2.500-3.500L50 40z" fill="#fff4e4" />
  ${open ? html`<path d="M29 74V54a11 11 0 0 1 22 0v20Z" fill="#2a1f45" /><path d="M29 74V54a11 11 0 0 1 4-8.500V70ZM51 74V54a11 11 0 0 0-4-8.500V70Z" fill="#8a5a34" />`
    : html`<path d="M29 74V54a11 11 0 0 1 22 0v20Z" fill="#8a5a34" /><path d="M40 43.500V74M29 60h22" stroke="#5f3b20" stroke-width="1.600" /><path d="M34.500 52l2.500 3-2.500 3-2.500-3zM45.500 52l2.500 3-2.500 3-2.500-3zM34.500 64l2.500 3-2.500 3-2.500-3zM45.500 64l2.500 3-2.500 3-2.500-3z" fill="#f28c45" />`}
</svg>`;

export const Oasis = ({ size = 56 }) => html`<svg class="oasis" width=${size} height=${size} viewBox="0 0 64 64" aria-hidden="true">
  <ellipse cx="34" cy="54" rx="26" ry="6" fill="#7ec4d8" /><ellipse cx="30" cy="53" rx="12" ry="2" fill="#fff" opacity=".6" />
  <path d="M22 54C24 42 23 34 20 24l4-1c3 10 4 20 3 31Z" fill="#9a6a3f" /><path d="M22 24C12 16 5 19 2 27 9 23 15 23 22 25ZM22 24C15 28 11 34 11 42 15 35 19 31 23 26ZM22 24C32 15 41 18 45 26 37 22 30 23 22 25ZM22 24C30 27 34 33 35 41 30 35 26 31 21 26ZM22 24C20 14 24 8 32 6 28 12 26 18 23 25Z" fill="#2f8f5b" />
  <circle cx="21" cy="28" r="2" fill="#d2793a" /><circle cx="25" cy="29" r="2" fill="#d2793a" />
</svg>`;

// ---- trees --------------------------------------------------------------------------------------
// The first five are the first site's own drawings; the last three grow in Arabia.
export const TREES = [
  { name: 'الصنوبر', at: 0 }, { name: 'الكرز', at: 0 }, { name: 'البرتقال', at: 0 },
  { name: 'البلوط', at: 5 }, { name: 'القيقب', at: 12 },
  { name: 'النخلة', at: 20 }, { name: 'السدرة', at: 35 }, { name: 'الطلح', at: 50 },
];
const LEAF = [['#176149', '#2e9664', '#82c358'], ['#af5474', '#ec88a7', '#ffcfdb'], ['#276d40', '#62a23e', '#a1ce51'], ['#225d47', '#439064', '#86bc54'], ['#bb5232', '#e9843f', '#ffbc54']];
const PINE = [[0, 0, 1], [7, -9, 0.83], [14, -17, 0.66]];
const DOTS = [[21, 37], [36, 27], [49, 18], [52, 38], [25, 50], [65, 45], [17, 27], [40, 14]];
function crown(kind) {
  if (kind === 5) {
    return html`<path fill="#9a6a3f" d="M37 34h8l3 44H34z" /><path d="M36 46h10M36 54h10M35 62h12M35 70h12" stroke="#7a4f2b" stroke-width="2" />
      <path fill="#1f7a4d" d="M41 34C28 18 12 20 4 34 16 28 28 28 41 36ZM41 34C54 18 70 20 78 34 66 28 54 28 41 36ZM41 34C32 34 20 44 18 58 26 48 34 42 42 38ZM41 34C50 34 62 44 64 58 56 48 48 42 40 38Z" /><path fill="#46a86c" d="M41 34C34 20 34 10 41 2 48 10 48 20 41 34ZM41 35C28 26 18 24 8 26 20 18 34 22 41 33ZM41 35C54 26 64 24 74 26 62 18 48 22 41 33Z" />
      <path fill="#d2793a" d="M34 38a3 3 0 1 1 5 3 3 3 0 1 1-5-3zM44 38a3 3 0 1 1 5 3 3 3 0 1 1-5-3z" />`;
  }
  if (kind === 6) {
    return html`<path fill="#8b5638" d="M36 50h10l2 26 5 6H29l5-6z" /><path fill="#2c6b42" d="M6 46C2 28 18 12 40 12S80 26 76 46C74 58 60 62 41 60 22 62 8 58 6 46Z" /><path fill="#4f9a55" d="M10 42C8 26 22 14 40 14S74 26 71 42C64 54 52 50 41 52 30 54 16 54 10 42Z" /><path fill="#93c35f" d="M16 32C20 20 32 16 44 18 38 22 34 26 26 27 22 28 18 30 16 32ZM46 28q10-4 16 4-8-2-16-4" />
      ${[[22, 40], [34, 34], [46, 40], [58, 36], [30, 48], [52, 50], [40, 26]].map(([x, y], i) => html`<circle key=${i} cx=${x} cy=${y} r="2.600" fill="#e2b33c" />`)}`;
  }
  if (kind === 7) {
    return html`<path d="M41 80C42 64 34 56 24 44M41 66C44 56 52 50 60 42M41 80h-5M41 80h6" stroke="#7a5233" stroke-width="5" fill="none" stroke-linecap="round" /><path fill="#3a7a48" d="M2 38C10 26 28 22 42 24S74 26 80 36C70 44 56 42 42 42S12 46 2 38Z" /><path fill="#6fae58" d="M8 35C18 26 30 25 42 26S68 28 74 34C62 38 52 35 42 36S18 40 8 35Z" />
      ${[[18, 34], [30, 31], [44, 33], [56, 31], [66, 35]].map(([x, y], i) => html`<circle key=${i} cx=${x} cy=${y} r="2.200" fill="#f6d35b" />`)}`;
  }
  const [a, b, c] = LEAF[kind] || LEAF[0];
  if (kind === 0) {
    return html`<path fill="#8b5638" d="M37 53h8l2 23 5 6H30l5-6z" /><path fill="#b57f48" d="M37 61h4l-2 16-4 2z" />${PINE.map(([x, y, s], i) => html`<g key=${i} transform=${`translate(${x} ${y}) scale(${s})`}>
      <path fill=${a} d="M41 22q-5 20-34 43-4 6 14 4-1 6 15 1 3 7 12 1 15 5 14-1 18 2 10-7Q52 44 41 22" /><path fill=${b} d="M41 22Q31 44 7 65q10 2 20-7l-2 6q9-2 15-11 2 10 16 12l-4-7q7 5 17 4Q50 44 41 22" /><path fill=${c} d="M41 23Q30 45 13 59q13-3 20-15l-3 7q8-7 11-20z" /></g>`)}`;
  }
  return html`<path fill="#8b5638" d="M37 53h8l2 23 5 6H30l5-6z" /><path fill="#b57f48" d="M37 61h4l-2 16-4 2z" />
    <path fill=${a} d="M20 65Q1 65 6 45q1-7 8-10-3-18 13-19Q38-4 55 13q18 1 16 21 16 14 3 26-7 8-15 6-13 10-21 1-12 6-18-2" /><path fill=${b} d="M13 54Q-1 43 13 33q-1-15 15-19Q37-4 56 11q18 3 13 21 14 11 2 21-9 6-14 1-1 11-14 8L31 54q-10 9-18 0" />
    <path fill=${c} d="M12 36q-3-17 13-18Q34 0 53 10q12 6 8 12-9-9-17 0-4-7-13 3-9-3-19 11M9 45q-1-7 10-10Q21 43 9 45" /><path fill="#754630" d="M39 68 22 45l15 14 4-22 2 18 15-12-14 19v7z" />
    ${DOTS.map(([x, y], i) => html`<circle key=${i} cx=${x} cy=${y} r=${kind === 2 ? 4.5 : kind === 1 ? 3 : 2} fill=${kind === 2 ? '#ffac27' : kind === 1 ? '#fff2dd' : c} />`)}`;
}
export const Tree = ({ kind = 0, size = 60, sapling = false }) => html`<svg class="tree" viewBox="0 0 82 90" width=${size} height=${size} aria-hidden="true">
  <ellipse cx="41" cy="82" rx=${sapling ? 14 : 26} ry=${sapling ? 3 : 5} fill="#214b36" opacity=".14" />
  ${sapling ? html`<path d="M41 82C41 70 41 64 40 56" stroke="#5a8f4a" stroke-width="4" fill="none" stroke-linecap="round" /><path fill="#7fc062" d="M40 62C30 62 24 56 23 47 33 47 39 53 40 62ZM41 58C41 48 47 41 57 40 57 50 51 57 41 58Z" />` : crown(kind)}
</svg>`;

// Spring in Najd: dunes and wild lavender behind the hoopoe. The sprigs stand in patches, so that a breeze can pass
// over them one after another, and carry a few petals along.
const SPRIGS = Array.from({ length: 46 }, (_, i) => { const near = i % 3 === 0; return [i, (i * 137) % 1200, 420 - ((i * 53) % 26), ((i * 31) % 17) - 8, (near ? 1.25 : 0.8) + ((i * 7) % 5) / 14]; });
const GUSTS = [0, 1].flatMap((near) => [100, 300, 500, 700, 900, 1100].map((x) => ({ x, near, sprigs: SPRIGS.filter((p) => (p[0] % 3 === 0) === !!near && Math.abs(p[1] - x) <= 100 && p[1] !== x + 100) })));
const PETALS = [[1010, 372], [900, 384], [780, 366], [690, 386], [560, 376], [470, 382], [340, 372]];
export const Khuzama = () => html`<svg class="khuzama" viewBox="0 0 1200 420" preserveAspectRatio="xMinYMax slice" aria-hidden="true">
  <circle class="sun" cx="330" cy="150" r="104" />
  <path class="k1" d="M0 262C130 216 250 236 380 262S640 318 800 306 1070 268 1200 292V420H0Z" />
  <path class="k2" d="M0 318C120 278 262 290 396 322S676 372 844 360 1096 332 1200 346V420H0Z" />
  <path class="k3" d="M0 372C160 336 330 352 500 380S860 410 1200 384V420H0Z" />
  ${GUSTS.map((g) => html`<g key=${`${g.x}${g.near}`} class="gust" data-x=${g.x} data-near=${g.near}>${g.sprigs.map(([i, x, y, turn, s]) => html`<g key=${i} class=${g.near ? 'sprig near' : 'sprig'} transform=${`translate(${x} ${y}) rotate(${turn}) scale(${s})`}><path d="M0 6V-34" /><path class="bloom" d="M-3-20q3-4 6 0-3 4-6 0M-3-26q3-4 6 0-3 4-6 0M-2.600-32q2.600-4 5.200 0-2.600 4-5.200 0M-2-38q2-4 4 0-2 4-4 0" /></g>`)}</g>`)}
  ${PETALS.map(([x, y], i) => html`<g key=${i} class="petal"><ellipse cx=${x} cy=${y} rx="6.400" ry="3.300" /></g>`)}
</svg>`;
