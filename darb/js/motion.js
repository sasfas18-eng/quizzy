// How the hoopoe moves. Every movement is short, and begins and ends where the drawing stands still, so nothing
// runs in between: a page left open for a three-hour session costs no battery.
import { useEffect } from './vendor/htm-preact.js';

// He stands still when the device asks for less motion, or when the student turned his movements off.
export const calmMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const still = () => calmMotion() || document.documentElement.hasAttribute('data-still');
// `ease` shapes each step between two frames; `easing`, the browser's own option, would bend the whole movement.
// A turn is added to whatever else is moving, so that one act never cuts another short with a jump.
export const play = (el, frames, { ease, ...opts }) => (el && el.animate && !still() ? el.animate(ease ? frames.map((f) => ({ easing: ease, ...f })) : frames, { composite: frames.some((f) => 'opacity' in f) ? 'replace' : 'add', ...opts }) : null);
const all = (box, sel) => [...box.querySelectorAll(sel)];
const busy = (box) => !!box.getAnimations?.({ subtree: true }).some((a) => a.playState === 'running');
// The same act does not start again on top of itself.
const acts = new WeakMap();
const once = (box, act, ms) => { const mine = acts.get(box) || {}; acts.set(box, mine); if (mine[act] > Date.now()) return false; mine[act] = Date.now() + ms; return true; };

// Something on a spring is let go: from 1, past 0, to rest at 0.
const spring = (damp, turn, n = 26) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return i === n ? 0 : Math.exp(-damp * t) * (Math.cos(turn * t) + (damp / turn) * Math.sin(turn * t)); });
const FAN = spring(8, 11); const SOFT = spring(5.4, 10); const SHAKE = spring(3.6, 30, 34);
const by = (curve, make) => curve.map((s) => ({ transform: make(s) }));
const OUT = 'cubic-bezier(.22,.9,.32,1)'; const INOUT = 'cubic-bezier(.45,.05,.4,1)';

// ---- the big hoopoe -----------------------------------------------------------------------------
export const angleOf = (i) => 40 - 19.5 * i; // the front feather is today
const foldOf = (i) => -61 - 3.6 * i - angleOf(i); // how far each one turns to lie along his back
const lift = (i, k) => `rotate(${(angleOf(i) + 18.5) * k}deg)`; // the fan opens wider than it stands
const head = (svg) => all(svg, '.skull,.nod');

export function blink(svg, twice = false) {
  all(svg, '.gaze').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'scaleY(.06)', offset: 0.4 }, { transform: 'scaleY(.06)', offset: 0.5 }, { transform: 'none' }], { duration: 190, iterations: twice ? 2 : 1, ease: 'ease-in-out' }));
}
// He tells the news, as his name sounds: hud, hud.
export function call(svg, delay = 0) {
  if (!once(svg, 'call', delay + 900)) return;
  const beat = (to) => [{ transform: 'none', offset: 0 }, { transform: to, offset: 0.16 }, { transform: 'none', offset: 0.36 }, { transform: to, offset: 0.52 }, { transform: 'none', offset: 0.76 }, { transform: 'none', offset: 1 }];
  all(svg, '.jaw').forEach((e) => play(e, beat('rotate(8deg)'), { duration: 860, delay, ease: OUT }));
  head(svg).forEach((e) => play(e, beat('translate(2px,3px) rotate(2.4deg)'), { duration: 860, delay, ease: OUT }));
  all(svg, '.plume').forEach((e, i) => play(e, beat(`${lift(i, 0.05)} scale(1.035)`), { duration: 860, delay: delay + 30, ease: OUT }));
  all(svg, '.hoot path').forEach((e, i) => play(e, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 0.9, offset: 0.35 }, { opacity: 0, transform: 'scale(1.16)' }], { duration: 520, delay: delay + 90 + i * 70, iterations: 2, ease: 'ease-out' }));
}
// He turns to the day the student picked, and that day's feather answers.
const turned = new WeakMap();
export function look(svg, i) {
  if (still()) return;
  const back = (40 - angleOf(i)) / 117; // 0 is today's feather, in front
  // css/base.css carries the head there and back, from wherever it is: days are often picked one after another.
  const turn = (to) => head(svg).forEach((e) => { e.style.transform = to; });
  turn(`rotate(${(2 - 11 * back).toFixed(1)}deg)`); clearTimeout(turned.get(svg)); turned.set(svg, setTimeout(turn, 950, ''));
  play(all(svg, '.plume')[i], [{ transform: 'none' }, { transform: 'scale(1.1)', offset: 0.16, easing: 'linear' }, ...SOFT.map((s, k) => ({ transform: `scale(${1 + 0.1 * s})`, offset: 0.16 + (0.84 * k) / (SOFT.length - 1), easing: 'linear' }))], { duration: 1000, delay: 90 });
  setTimeout(() => blink(svg), 240);
}
// Half closed, then open again: what a hoopoe does with its crest all day.
export function ruffle(svg) {
  if (!once(svg, 'ruffle', 1500)) return;
  const n = 14; const part = 0.2;
  all(svg, '.plume').forEach((e, i) => play(e, [
    { transform: 'none', easing: INOUT }, { transform: `rotate(${foldOf(i) * 0.34}deg) scale(.97)`, offset: part, easing: 'linear' },
    ...FAN.filter((_, k) => k % 2 === 0).map((s, k) => ({ transform: `rotate(${foldOf(i) * 0.34 * s}deg) scale(${1 - 0.03 * s})`, offset: part + ((1 - part) * k) / (n - 1), easing: 'linear' })),
  ], { duration: 1350, delay: i * 26 }));
  head(svg).forEach((e) => play(e, [{ transform: 'none' }, { transform: 'rotate(3.2deg)', offset: 0.22 }, { transform: 'rotate(-2deg)', offset: 0.46 }, { transform: 'none' }], { duration: 1350, ease: INOUT }));
}
export function tilt(svg) {
  const to = Math.random() < 0.6 ? 5 : -5;
  head(svg).forEach((e) => play(e, [{ transform: 'none' }, { transform: `rotate(${to}deg)`, offset: 0.22 }, { transform: `rotate(${to * 0.9}deg)`, offset: 0.7 }, { transform: 'none' }], { duration: 1700, ease: INOUT }));
  setTimeout(() => blink(svg), 620);
}
// A breeze over the field: it comes from the side of the words, bends the lavender, and ends in his crest.
export function breeze(svg) {
  if (!once(svg, 'breeze', 3400)) return;
  const field = svg.closest('.hero')?.querySelector('.khuzama');
  if (field) {
    all(field, '.gust').forEach((e) => { const wait = 1150 - (+e.dataset.x / 1200) * 1000 + (+e.dataset.near ? 0 : 110); const k = +e.dataset.near ? 13 : 9; play(e, [{ transform: 'none' }, { transform: `skewX(${k}deg)`, offset: 0.2, easing: 'linear' }, ...SOFT.map((s, j) => ({ transform: `skewX(${k * s}deg)`, offset: 0.2 + (0.8 * j) / (SOFT.length - 1), easing: 'linear' }))], { duration: 2300, delay: Math.max(0, wait), ease: 'ease-out' }); });
    all(field, '.petal').forEach((e, i) => play(e, Array.from({ length: 13 }, (_, k) => { const t = k / 12; return { transform: `translate(${-t * (430 + i * 38)}px,${-Math.sin(t * Math.PI) * (40 + (i % 4) * 13) + Math.sin(t * 9 + i) * 9}px) rotate(${t * (300 + i * 70)}deg)`, opacity: t === 0 || t === 1 ? 0 : Math.min(1, t * 6, (1 - t) * 3) }; }), { duration: 2500 + i * 130, delay: i * 120 }));
  }
  all(svg, '.plume').forEach((e, i) => play(e, [{ transform: 'none' }, { transform: `rotate(${-3.4 - i * 0.35}deg)`, offset: 0.16, easing: 'linear' }, ...SOFT.map((s, j) => ({ transform: `rotate(${(-3.4 - i * 0.35) * s}deg)`, offset: 0.16 + (0.84 * j) / (SOFT.length - 1), easing: 'linear' }))], { duration: 2100, delay: (field ? 820 : 0) + i * 55, ease: 'ease-out' }));
  setTimeout(() => blink(svg), field ? 1000 : 200);
}
// A hop, the crest flung open, and a smile. For a whole day done he does it again, higher.
export function cheer(svg, whole = false) {
  if (!once(svg, whole ? 'feast' : 'cheer', whole ? 1500 : 1000)) return;
  const hops = whole ? [30, 20, 10] : [18, 8]; const ms = whole ? 1500 : 1000;
  const path = [[0, 0, 0]]; const step = 1 / hops.length;
  hops.forEach((h, k) => { const t = k * step; path.push([t + step * 0.16, 3, 1], [t + step * 0.5, -h, 0], [t + step * 0.92, 0, 0.6]); });
  const jump = (squash) => [...path.map(([offset, y, s]) => ({ transform: `translateY(${y}px)${squash ? ` scale(${1 + 0.025 * s},${1 - 0.045 * s})` : ''}`, offset, easing: y > 0 ? 'cubic-bezier(.2,.7,.4,1)' : y < 0 ? 'cubic-bezier(.6,0,.8,.5)' : 'ease-in-out' })), { transform: 'none', offset: 1 }];
  head(svg).forEach((e) => play(e, jump(false), { duration: ms }));
  all(svg, '.trunk').forEach((e) => play(e, jump(true), { duration: ms }));
  all(svg, '.plume').forEach((e, i) => play(e, [{ transform: 'none' }, { transform: `${lift(i, 0.17)} scale(1.07)`, offset: 0.2, easing: 'linear' }, ...SOFT.map((s, j) => ({ transform: `${lift(i, 0.17 * s)} scale(${1 + 0.07 * s})`, offset: 0.2 + (0.8 * j) / (SOFT.length - 1), easing: 'linear' }))], { duration: ms + 250, delay: 60 + Math.abs(i - 3) * 28, ease: OUT }));
  const show = (from, to) => [{ opacity: from }, { opacity: to, offset: 0.08 }, { opacity: to, offset: 0.9 }, { opacity: from }];
  if (all(svg, '.gaze').length) { all(svg, '.gaze').forEach((e) => play(e, show(1, 0), { duration: ms + 250 })); all(svg, '.smile').forEach((e) => play(e, show(0, 1), { duration: ms + 250 })); }
}
// A day has just run over its line: he starts back, and the feathers that crossed it shiver.
export function startle(svg) {
  if (!once(svg, 'startle', 1200)) return;
  head(svg).forEach((e) => play(e, [{ transform: 'none' }, { transform: 'translate(-7px,-5px) rotate(-6deg)', offset: 0.12 }, { transform: 'translate(-5px,-3px) rotate(-4deg)', offset: 0.5 }, { transform: 'none' }], { duration: 1200, ease: OUT }));
  all(svg, '.gaze').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'scale(1.22)', offset: 0.12 }, { transform: 'scale(1.16)', offset: 0.5 }, { transform: 'none' }], { duration: 1200, ease: OUT }));
  all(svg, '.feather').forEach((f, i) => play(f.querySelector('.plume'), f.classList.contains('crunch') ? by(SHAKE, (s) => `rotate(${4 * (s === 1 ? 0 : s)}deg)`) : [{ transform: 'none' }, { transform: `${lift(i, 0.08)}`, offset: 0.12 }, { transform: 'none' }], { duration: 1200, delay: f.classList.contains('crunch') ? 120 : 0, ease: OUT }));
}
// The student touches him, and he answers: each time in another way.
const ANSWERS = [(s) => call(s), ruffle, (s) => cheer(s), tilt]; let turn = 0;
export const poke = (svg) => { if (!busy(svg)) ANSWERS[turn++ % ANSWERS.length](svg); };
// He comes up out of the lavender with his crest folded, and opens it feather by feather.
export function arrive(svg, how = 'first') {
  const again = how === 'again'; const part = again ? 0.42 : 1; const from = how === 'first' ? 230 : 0; const ms = again ? 800 : 1400;
  if (how === 'first') { head(svg).forEach((e) => play(e, by(SOFT, (s) => `translateY(${96 * s}px) rotate(${11 * s}deg)`), { duration: 1000, fill: 'backwards' })); all(svg, '.trunk').forEach((e) => play(e, by(SOFT, (s) => `translateY(${96 * s}px)`), { duration: 1000, fill: 'backwards' })); }
  else head(svg).forEach((e) => play(e, by(SOFT, (s) => `rotate(${(again ? 4 : 9) * s}deg)`), { duration: ms, fill: 'backwards' }));
  all(svg, '.plume').forEach((e, i) => play(e, by(FAN, (s) => `rotate(${foldOf(i) * part * s}deg) scale(${1 - 0.22 * part * Math.max(0, s)})`), { duration: ms, delay: from + i * (again ? 22 : 58), fill: 'backwards' }));
  if (again) { setTimeout(() => blink(svg), 520); return; }
  all(svg, '.plume .n,.feather .rest').forEach((e) => play(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: from + 260, fill: 'backwards' }));
  all(svg, '.day,.exam-mark,.cap-line,.cap-word').forEach((e, i) => play(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: from + 120 + i * 24, fill: 'backwards' }));
  setTimeout(() => blink(svg), from + 980); call(svg, from + 1500);
}

// ---- the small hoopoe ---------------------------------------------------------------------------
const SMALL = [[84, 1], [62, 1], [40, 1], [18, 1], [-4, 1]]; // each feather's turn when the crest lies flat
export function greet(svg, wait = 0) {
  all(svg, '.tuft').forEach((e, i) => play(e, by(FAN, (s) => `rotate(${-SMALL[i][0] * s}deg)`), { duration: 1000, delay: wait + 160 + i * 40, fill: 'backwards' }));
  all(svg, '.upper').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'scale(1.04,.93)', offset: 0.14 }, { transform: 'translateY(-9px)', offset: 0.4 }, { transform: 'scale(1.03,.95)', offset: 0.68 }, { transform: 'none' }], { duration: 640, delay: wait, ease: INOUT }));
  setTimeout(() => blink(svg), wait + 900);
}
export const nod = (svg) => all(svg, '.face-on').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'translate(2px,2px) rotate(7deg)', offset: 0.18 }, { transform: 'none', offset: 0.42 }, { transform: 'translate(2px,2px) rotate(6deg)', offset: 0.6 }, { transform: 'none' }], { duration: 820, ease: INOUT }));
// He probes the ground with his long bill, twice.
export function peck(svg) {
  const down = 'rotate(43deg)'; const up = 'rotate(30deg)';
  all(svg, '.upper').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'rotate(-4deg)', offset: 0.1 }, { transform: down, offset: 0.3, easing: 'ease-out' }, { transform: up, offset: 0.42 }, { transform: down, offset: 0.52, easing: 'ease-out' }, { transform: down, offset: 0.6 }, { transform: 'rotate(-3deg)', offset: 0.86 }, { transform: 'none' }], { duration: 1500, ease: INOUT }));
  all(svg, '.tuft').forEach((e, i) => play(e, [{ transform: 'none' }, { transform: `rotate(${-SMALL[i][0] * 0.8}deg)`, offset: 0.24 }, { transform: `rotate(${-SMALL[i][0] * 0.8}deg)`, offset: 0.66 }, { transform: 'none' }], { duration: 1500, ease: INOUT }));
}
export const fan = (svg) => all(svg, '.tuft').forEach((e, i) => play(e, [{ transform: 'none', easing: INOUT }, { transform: `rotate(${-SMALL[i][0] * 0.7}deg)`, offset: 0.26, easing: 'linear' }, ...FAN.map((s, k) => ({ transform: `rotate(${-SMALL[i][0] * 0.7 * s}deg)`, offset: 0.26 + (0.74 * k) / (FAN.length - 1), easing: 'linear' }))], { duration: 1200, delay: i * 22 }));
export const skip = (svg, high = 13) => all(svg, '.whole').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'scale(1.05,.92)', offset: 0.14 }, { transform: `translateY(${-high}px) scale(.98,1.03)`, offset: 0.4, easing: 'cubic-bezier(.6,0,.8,.5)' }, { transform: 'scale(1.05,.93)', offset: 0.66 }, { transform: 'none', offset: 0.8 }, { transform: 'none' }], { duration: 620, ease: 'cubic-bezier(.2,.7,.4,1)' }));
const breathe = (svg) => { all(svg, '.upper').forEach((e) => play(e, [{ transform: 'none' }, { transform: 'scale(1.018,1.03)', offset: 0.42 }, { transform: 'none' }], { duration: 3600, ease: INOUT })); all(svg, '.tuft').forEach((e, i) => { const flat = -SMALL[i][0]; play(e, [{ transform: `rotate(${flat}deg)` }, { transform: `rotate(${flat + 4 + i}deg)`, offset: 0.46 }, { transform: `rotate(${flat}deg)` }], { duration: 3600, ease: INOUT, composite: 'replace' }); }); };
export const tickle = (svg) => { if (!busy(svg)) { skip(svg); fan(svg); setTimeout(() => blink(svg), 620); } };

// He flies from one place to another, both measured in the box he lives in: up and away, then down onto it from above.
// He faces the way he goes, so he turns round once on the way.
export function fly(el, from, to, landed) {
  const away = Math.hypot(to.x - from.x, to.y - from.y); const ms = Math.min(1700, 640 + away * 1.15); const bow = Math.min(96, 34 + away * 0.24); const n = 22;
  const pts = [from, { x: from.x - bow, y: from.y - 34 }, { x: to.x - bow * 0.8, y: to.y - 58 }, to];
  const at = (t) => { const u = 1 - t; const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return ['x', 'y'].map((k) => pts.reduce((m, p, i) => m + p[k] * w[i], 0)); };
  let round = 1;
  const path = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n; const p = 0.5 - Math.cos(t * Math.PI) / 2; const [x, y] = at(p); const [x2, y2] = at(Math.min(1, p + 0.02)); const [x1, y1] = at(Math.max(0, p - 0.02)); const dx = x2 - x1; const dy = y2 - y1;
    if (dx > 0 && round === 1 && t > 0.1) round = t;
    const dip = Math.max(-26, Math.min(26, (Math.atan2(dy, Math.abs(dx) + 1) * 180) / Math.PI)) * Math.sin(t * Math.PI);
    return { transform: `translate(${x.toFixed(1)}px,${(y + Math.sin(t * Math.PI * 2 * Math.max(1, Math.round(away / 190))) * 5 * Math.sin(t * Math.PI)).toFixed(1)}px) rotate(${(dx > 0 ? dip : -dip).toFixed(1)}deg)`, offset: t };
  });
  const trip = play(el, path, { duration: ms, composite: 'replace' });
  if (!trip) { landed(); return; }
  el.classList.add('up');
  const beats = all(el, '.flap').map((e, i) => play(e, [{ transform: 'scaleY(1)' }, { transform: 'scaleY(-.72)' }], { duration: 150, delay: i * 14, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }));
  if (round < 1) play(el.querySelector('.flies'), [{ transform: 'scaleX(-1)', offset: 0 }, { transform: 'scaleX(-1)', offset: Math.max(0, round - 0.05) }, { transform: 'scaleX(1)', offset: Math.min(1, round + 0.05) }, { transform: 'scaleX(1)', offset: 1 }], { duration: ms, composite: 'replace' });
  trip.onfinish = trip.oncancel = () => { beats.forEach((b) => b?.cancel()); el.classList.remove('up'); landed(); };
}

// A new tree comes out of the ground.
export const sprout = (tree) => play(tree, by(SOFT, (s) => `scale(${(1 - s * 0.94).toFixed(3)},${(1 - s).toFixed(3)})`), { duration: 1100, delay: 120, fill: 'backwards' });

// ---- a finished station -------------------------------------------------------------------------
const PLUME = '<svg viewBox="0 0 40 80" width="26" height="52"><path d="M20 78C15 62 5 46 6 26A14 14 0 0 1 34 26C35 46 25 62 20 78Z" fill="#f59b58" stroke="#c9682c"/><path d="M6.500 34Q20 27 33.500 34L34 26A14 14 0 0 0 6 26Z" fill="#fff6ec"/><path class="ink" d="M6.200 28Q20 21 33.800 28L34 26A14 14 0 0 0 6 26Z"/><path d="M20 74V36" stroke="#c9682c" stroke-width="1.600" fill="none"/></svg>';
export const pop = (el, to = 1.16) => play(el, [{ transform: 'none' }, { transform: 'scale(.86)', offset: 0.2 }, { transform: `scale(${to})`, offset: 0.5 }, { transform: 'scale(.97)', offset: 0.76 }, { transform: 'none' }], { duration: 460, ease: INOUT });
// It gives him a feather: from the stone to his crest, or to the mark in the header when he is out of sight.
let gifts = 0;
export const giving = () => gifts > 0;
export function reward(stone, whole = false) {
  if (still() || !stone.animate) return;
  pop(stone);
  const crest = document.querySelector('.hero .crest'); const c = crest && crest.getBoundingClientRect(); const crown = c && { x: c.left + c.width * 0.5, y: c.top + c.height * 0.47 };
  const seen = crown && crown.y > 90 && crown.y < innerHeight - 40; const mark = document.querySelector('.brand .mark'); const m = mark && mark.getBoundingClientRect();
  if (!seen && !m) return;
  const s = stone.getBoundingClientRect(); const from = { x: s.left + s.width / 2 - 13, y: s.top - 6 }; const to = seen ? { x: crown.x - 13, y: crown.y - 60 } : { x: m.left + m.width / 2 - 13, y: m.top - 8 };
  const top = { x: (from.x + to.x) / 2 + (from.x > to.x ? 70 : -70), y: Math.min(from.y, to.y) - (seen ? 30 : -30) }; const n = 20; const far = Math.hypot(to.x - from.x, to.y - from.y);
  const gift = document.createElement('div'); gift.className = 'gift'; gift.setAttribute('aria-hidden', 'true'); gift.innerHTML = PLUME; document.body.append(gift); gifts++;
  const trip = play(gift, Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n; const p = t * t * (3 - 2 * t); const u = 1 - p;
    return { transform: `translate(${(u * u * from.x + 2 * u * p * top.x + p * p * to.x).toFixed(1)}px,${(u * u * from.y + 2 * u * p * top.y + p * p * to.y).toFixed(1)}px) rotate(${(Math.sin(t * 7.5) * 26 * u - 14 * p).toFixed(1)}deg) scale(${(0.35 + 0.75 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) - (seen ? 0.2 : 0.62) * p).toFixed(3)})`, opacity: t > 0.9 ? 1 - (t - 0.9) * 9 : 1 };
  }), { duration: Math.min(1300, 720 + far * 0.55), delay: 90, fill: 'both' });
  trip.onfinish = trip.oncancel = () => { gift.remove(); gifts--; if (seen && crest.isConnected) cheer(crest, whole); else if (mark) pop(mark, 1.22); };
}

// ---- his life between the student's taps --------------------------------------------------------
const pickOne = (list) => { let n = Math.random() * list.reduce((m, a) => m + a[1], 0); return list.find((a) => (n -= a[1]) < 0) || list[0]; };
export const FOLDED = [[blink, 3], [(s) => blink(s, true), 1], [tilt, 3]]; // while he waits for the student's week
export const BIG_LIFE = [[blink, 34], [(s) => blink(s, true), 12], [tilt, 16], [breeze, 20], [ruffle, 13], [call, 5]];
export const SMALL_LIFE = [[blink, 40], [nod, 18], [peck, 14], [fan, 16], [skip, 7]];
export const SLEEP = [[breathe, 1]];
export const WALK = [[blink, 40], [nod, 30], [peck, 18], [fan, 8]]; // beside the timer he is quiet

// He lives while he can be seen. When the student has not touched the page for a minute he only blinks, and after
// five he rests until they come back.
let touched = Date.now();
const wakes = new Set();
const touch = () => { const slept = Date.now() - touched > 6e4; touched = Date.now(); if (slept) wakes.forEach((f) => f()); };
export function useLife(ref, list, { gap = [2200, 5200], first = 3600, seen = 0.3 } = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.animate || !list || !globalThis.IntersectionObserver) return undefined;
    let timer = 0; let near = false;
    const plan = (ms) => {
      clearTimeout(timer);
      if (near && !document.hidden && Date.now() - touched < 3e5) timer = setTimeout(next, ms ?? gap[0] + Math.random() * (gap[1] - gap[0]));
    };
    const next = () => {
      if (!busy(el) && (!document.documentElement.classList.contains('locked') || el.closest('dialog,.focus-view'))) (Date.now() - touched > 6e4 && list !== SLEEP ? blink : pickOne(list)[0])(el);
      plan();
    };
    const again = () => plan();
    const eye = new IntersectionObserver((l) => { near = l[l.length - 1].isIntersecting; plan(first); }, { threshold: seen });
    if (!wakes.size) ['pointerdown', 'keydown', 'scroll', 'pointermove'].forEach((e) => addEventListener(e, touch, { passive: true }));
    eye.observe(el); wakes.add(again); document.addEventListener('visibilitychange', again);
    return () => { clearTimeout(timer); eye.disconnect(); wakes.delete(again); document.removeEventListener('visibilitychange', again); };
  }, [list]);
}
// His eye follows the finger or the pointer over the field, and stays there a moment after it has gone.
export function useGaze(ref) {
  useEffect(() => {
    const el = ref.current; const field = el?.closest('.hero'); if (!field) return undefined;
    let timer = 0;
    const on = (e) => {
      clearTimeout(timer); if (still()) return;
      const c = el.getBoundingClientRect(); const x = e.clientX - (c.left + c.width * 0.592); const y = e.clientY - (c.top + c.height * 0.651); const d = Math.hypot(x, y) || 1; const k = Math.min(1, d / 160);
      all(el, '.gaze .eye').forEach((n) => { n.style.transform = `translate(${((x / d) * 2.2 * k).toFixed(1)}px,${((y / d) * 2 * k).toFixed(1)}px)`; });
      all(el, '.gaze .glint').forEach((n) => { n.style.transform = `translate(${((x / d) * 4.6 * k - 2 * k).toFixed(1)}px,${((y / d) * 4 * k + 1.4 * k).toFixed(1)}px)`; });
    };
    const rest = () => all(el, '.gaze>*').forEach((n) => { n.style.transform = ''; });
    const off = () => { clearTimeout(timer); timer = setTimeout(rest, 900); };
    field.addEventListener('pointermove', on, { passive: true }); field.addEventListener('pointerdown', on, { passive: true }); field.addEventListener('pointerleave', off);
    return () => { clearTimeout(timer); field.removeEventListener('pointermove', on); field.removeEventListener('pointerdown', on); field.removeEventListener('pointerleave', off); };
  }, []);
}
