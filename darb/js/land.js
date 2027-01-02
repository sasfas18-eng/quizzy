// The farm on a canvas: pictures made in 3D (art/), put together as the student's sessions stand, with wind, water and lanterns. Which
// trees there are and where each of them stands comes from js/orchard.js. It draws only while it is seen and somebody is there, and
// with little motion asked for it stands still.
import { num } from './dates.js';
import { CELL, COS, K, SIN, dice, middle, spotAt } from './orchard.js';
import { SHEETS } from './sprites.js';

export const TREE_SHEETS = ['juniper', 'almond', 'orange', 'olive', 'pomegranate', 'palm', 'sidr', 'acacia'];
export const BITS = { house: 0, lamp: 1, lit: 2, stand: 3, crest: 4, peck: 5, up: 6, down: 7, glide: 8 };
const LAND = { yard: 4, dry: 5, wet: 6, wall: 7, post: 9 }; // the first four are the cells of the land, which join on every side
const PX = { ground: 56, basin: 64, house: 64, tree: 64, shade: 32, bird: 74 }; // pixels a metre, as they were made; the hoopoe is larger than life
const LOW = 0.8; // and the trees a little smaller, so that what stands behind them shows
const ABOVE = 4.6; const BELOW = 1.5; const ASIDE = 0.8; // metres of picture for the house at the back, the earth in front and the edges
const AWAY = 12e4; // nobody has touched the page for so long: the wind rests
const MANY = 260; // more trees than this stand without wind, as one picture
const GROWS = 900; const RISES = 800; // ms a tree and a new piece of land take to come up
const HIGH = [5, 5, 3, 1.4]; // metres of a tree by its age, for the finger that looks for it

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// The pictures by their name, each with smaller copies for a view from further away.
const shelf = new Map();
export function sheet(name) {
  if (!shelf.has(name)) {
    shelf.set(name, (async () => {
      const img = new Image(); img.src = `img/farm/${name}.webp`; await img.decode(); const levels = [img];
      for (let i = 0; i < 4; i++) { const from = levels[i]; const c = canvasOf(from.width / 2, from.height / 2); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); levels.push(c); }
      return { levels, frames: SHEETS[name] };
    })().catch((e) => { shelf.delete(name); throw e; }));
  }
  return shelf.get(name);
}
const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - (1 - p) ** 3);
const spring = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2);
const HOME = { x: 4.3, y: -4.5 }; const LEGS = 0.5; // where the hoopoe starts from, in the yard
const seen = new Set(); // the trees of today that have come up before the student's eyes already

// How far the moon is tonight: 0 new, .5 full. Counted from the new moon of 6 January 2000.
export const moonAge = (ms) => { const p = ((ms / 864e5 - 10962.76) / 29.530588853) % 1; return p < 0 ? p + 1 : p; };
// What a view must show for a land of `n` cells a side: its middle, and how many of the page's pixels a metre gets.
export function frameFor(n, w, h) {
  const top = -2 * CELL * K * SIN; const deep = 2 * n * CELL * K * SIN; const s = Math.min(w / (2 * n * CELL * K + 2 * ASIDE), h / (deep + ABOVE + BELOW));
  return { cx: 0, cy: top + (deep + BELOW - ABOVE) / 2, s };
}

export class Land {
  constructor(canvas, pick) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.sheets = {}; this.farm = null; this.plants = []; this.seen = true; this.still = false; this.light = ''; this.last = 0; this.touched = Date.now();
    this.born = new Map(); this.bird = { at: null, from: null, t0: 0, act: 'stand', until: 0 }; this.view = null; this.move = null; this.grew = null; this.dirty = true; this.coming = 0;
    this.frame = (t) => { this.raf = 0; if (!this.alive()) return; if (t - this.last >= 31 || this.move) { this.last = t; this.paint(t); } this.raf = requestAnimationFrame(this.frame); };
    this.onPick = (e) => { const id = this.hit(e.offsetX, e.offsetY); if (id) pick(id); }; canvas.addEventListener('click', this.onPick);
    this.onOver = (e) => { if (e.pointerType === 'mouse') canvas.style.cursor = this.hit(e.offsetX, e.offsetY) ? 'pointer' : ''; }; canvas.addEventListener('pointermove', this.onOver);
    this.eye = new IntersectionObserver((l) => { this.seen = l[l.length - 1].isIntersecting; this.wake(); }, { rootMargin: '60px' }); this.eye.observe(canvas);
    this.onShow = () => { this.touched = Date.now(); this.wake(); }; document.addEventListener('visibilitychange', this.onShow);
    this.onTouch = () => { this.touched = Date.now(); if (!this.raf && !this.still && this.seen) this.wake(); }; for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll']) addEventListener(e, this.onTouch, { passive: true });
  }
  end() {
    cancelAnimationFrame(this.raf); this.eye.disconnect(); this.canvas.removeEventListener('click', this.onPick); this.canvas.removeEventListener('pointermove', this.onOver); document.removeEventListener('visibilitychange', this.onShow);
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll']) removeEventListener(e, this.onTouch); this.farm = null; this.base = null;
  }
  alive() { return this.farm && this.seen && !document.hidden && (this.move || this.grew || this.coming || this.bird.from || this.bird.wait || (!this.still && Date.now() - this.touched < AWAY)); }
  wake() { if (this.raf || !this.farm) return; if (this.alive()) this.raf = requestAnimationFrame(this.frame); else this.paint(performance.now()); }

  // The room there is for it, in the page's pixels.
  size(width, height) {
    const d = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1)); const c = this.canvas; const W = Math.round(width * d); const H = Math.round(height * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.base = null; }
    Object.assign(this, { d, w: width, h: height, move: null, dirty: true }); if (this.farm) { this.view = frameFor(this.farm.side, width, height); this.wake(); }
  }
  // Which tree lies under a point of the picture, the one in front first. Not one that is still to come.
  hit(px, py) {
    const v = this.view; if (!this.farm || !v) return '';
    for (let i = this.plants.length - 1; i >= 0; i--) {
      const w = this.plants[i]; if (w.t.later || w.t.id === 'now') continue; const x = px - ((w.x + w.y) * K - v.cx) * v.s - this.w / 2; const y = py - ((w.x - w.y) * K * SIN - v.cy) * v.s - this.h / 2;
      const high = HIGH[w.t.age] * w.size * COS * v.s; if (Math.abs(x) <= Math.max(11, high * 0.42) && y <= Math.max(7, 0.7 * v.s) && y >= -Math.max(22, high)) return w.t.id;
    }
    return '';
  }

  // What is to be seen: the pictures it takes are fetched first, and until they are here the farm stays as it was.
  async show(farm, { light, still, today = '' }) {
    const names = [`ground-${light}`, `house-${light}`, ...new Set(farm.trees.map((t) => `tree-${TREE_SHEETS[t.kind]}-${light}`))];
    const turn = (this.turn = (this.turn || 0) + 1); const got = await Promise.all(names.map((n) => this.sheets[n] || sheet(n))); if (turn !== this.turn || !this.canvas.isConnected) return false;
    const t = performance.now(); const was = this.farm; const same = was?.key === farm.key; const quiet = still || (was && this.light !== light); this.sheets = Object.fromEntries(names.map((n, i) => [n, got[i]]));
    if (this.light && this.light !== light) for (const n of shelf.keys()) if (!n.endsWith(light)) shelf.delete(n); // another hour: those pictures are not needed any more
    // Only what was not there before comes up, and at the first look what was planted today. Of another stretch all of it does, unless
    // there is very much; and going back in time, things simply go.
    let k = 0; const when = (tree) => {
      if (same && this.born.has(tree.id)) return this.born.get(tree.id);
      if (quiet || tree.id === 'now') return 0;
      if (!was) return tree.date === today && !tree.later && !seen.has(tree.id) ? t + 700 + Math.min(8, k++) * 170 : 0;
      return same ? t + dice(k++, 9) * 180 : farm.trees.length > MANY ? 0 : t + dice(k++, 9) * 420;
    };
    this.born = new Map(farm.trees.map((tree) => [tree.id, when(tree)])); for (const tree of farm.trees) if (tree.date === today && !tree.later) seen.add(tree.id);
    this.plants = farm.trees.map((tree, i) => { const p = spotAt(i); return { t: tree, x: p.x, y: p.y, born: this.born.get(tree.id), sh: this.sheets[`tree-${TREE_SHEETS[tree.kind]}-${light}`], size: tree.size * LOW, beat: dice(i, 4) * 6 }; }).sort((a, b) => a.x - a.y - (b.x - b.y));
    Object.assign(this, { farm, light, still, dirty: true, coming: this.plants.some((w) => w.born) ? -1 : 0 });
    // A larger land than before: the new row of cells comes up, and the view steps back to take it in.
    if (this.w) {
      const to = frameFor(farm.side, this.w, this.h); const from = this.view; const more = was && same && farm.side > was.side;
      if (more && !still) this.grew = { from: this.grew ? this.grew.from : was.side, t0: t }; else if (!same || still || farm.side < was.side) this.grew = null;
      if (!from || still || !was || from.s === to.s) { this.view = to; this.move = null; } else if (this.move?.to.s !== to.s) this.move = { from, to, t0: t };
    }
    const spot = this.perch(); if (!was && !still) { this.fly(HOME, true); this.bird.wait = { spot, at: t + 1100 }; } else this.fly(spot, still || !was);
    this.wake(); return true;
  }
  // He stands by the tree that was planted last; before the first one, by the basin that waits for it.
  perch() { const { trees, next } = this.farm; let i = trees.length - 1; while (i >= 0 && trees[i].later) i--; if (i < 0 && next < 0) return HOME; const p = spotAt(i < 0 ? next : i); return { x: p.x + 0.1, y: p.y - 1.45 }; }
  fly(to, now) {
    const b = this.bird; b.wait = null; if (b.at && Math.hypot(b.at.x - to.x, b.at.y - to.y) < 0.01) return;
    if (now || !b.at) { b.at = to; b.from = null; } else { b.from = b.at; b.at = to; b.t0 = performance.now(); b.ms = 1100 + Math.min(44, Math.hypot(to.x - b.from.x, to.y - b.from.y)) * 50; } b.act = 'stand'; b.until = 0;
  }

  // ---- drawing ----------------------------------------------------------------------------------------
  // One picture with its foot at x, y (metres) and `z` above the ground; `lean` bends it, `up` lets it grow.
  put(g, sh, frame, px, x, y, { z = 0, size = 1, lean = 0, up = 1, alpha = 1, flip = 1 } = {}) {
    const v = this.view; const [fx, fy, fw, fh, ox, oy] = sh.frames[frame]; const s = v.s * this.d; let k = (s * size) / px; let l = 0;
    const X = ((x + y) * K - v.cx) * s + this.canvas.width / 2; const Y = ((x - y) * K * SIN - z * COS - v.cy) * s + this.canvas.height / 2; const reach = (Math.abs(ox) + fw + fh) * k; if (X + reach < 0 || X - reach > this.canvas.width || Y + reach < 0 || Y - reach > this.canvas.height) return;
    while (k <= 0.55 && l < 4) { k *= 2; l++; } const q = 2 ** -l;
    g.globalAlpha = alpha; g.setTransform(k * flip * (up < 1 ? 0.4 + 0.6 * up : 1), 0, -lean * k, k * up, X, Y); g.drawImage(sh.levels[l], fx * q, fy * q, fw * q, fh * q, -ox * q, -oy * q, fw * q, fh * q);
  }
  at(x, y, z = 0) { const v = this.view; const s = v.s * this.d; return [((x + y) * K - v.cx) * s + this.canvas.width / 2, ((x - y) * K * SIN - z * COS - v.cy) * s + this.canvas.height / 2]; }
  // Stars, and the moon of that evening as it stands over Arabia: from one day to the next it grows and wanes.
  sky(g) {
    if (this.light !== 'night') return; const w = this.canvas.width; const h = this.canvas.height; const d = this.d; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) { const y = dice(i, 21); g.globalAlpha = (0.25 + 0.6 * dice(i, 22)) * (1 - y * 0.9); g.beginPath(); g.arc(dice(i, 20) * w, y * h * 0.62, (0.5 + dice(i, 23) ** 3 * 1.1) * d, 0, 7); g.fill(); }
    const age = moonAge((num(this.farm.on) + 0.75) * 864e5); const r = Math.min(20, this.w * 0.032) * d; const cx = r * 2.1; const cy = r * 2 + (this.w > 860 ? 128 * d : 0); // below the days on a wide page
    const a = Math.cos(age * 2 * Math.PI); const young = age < 0.5;
    g.globalAlpha = 0.16; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#f6efd9'; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !young); g.ellipse(cx, cy, Math.abs(a) * r, r, 0, Math.PI / 2, -Math.PI / 2, a > 0 === young); g.fill();
  }
  // The land, from the back to the front. The yard lies on it and runs out into it.
  ground(g, rise) {
    const G = this.sheets[`ground-${this.light}`]; const n = this.farm.side; const old = this.grew ? this.grew.from : n; this.sky(g);
    for (let d = 0; d < 2 * n - 1; d++) for (let i = Math.max(0, d - n + 1); i <= Math.min(d, n - 1); i++) { const j = d - i; const m = middle(i, j); const mine = Math.max(i, j) < old ? 1 : rise; if (mine > 0.02) this.put(g, G, (i % 2) + 2 * (j % 2), PX.ground, m.x, m.y, { size: 1.006, z: -1.8 * (1 - mine), alpha: mine }); }
    this.put(g, G, LAND.yard, PX.ground, 0, 0);
    if (this.farm.next >= 0) { const p = spotAt(this.farm.next); this.put(g, G, LAND.dry, PX.basin, p.x, p.y); }
  }
  // The walls along its two far sides go on from those of the yard, with a post wherever two lengths of them meet.
  house(g, rise) {
    const G = this.sheets[`ground-${this.light}`]; const n = this.farm.side; const old = this.grew ? this.grew.from : n; const right = (i) => (i - 1) * CELL - 0.65; const left = (i) => (1 - i) * CELL + 0.8;
    for (let i = 2; i < n; i++) { const alpha = i < old ? 1 : rise; if (alpha > 0.02) { this.put(g, G, LAND.wall, PX.ground, right(i), 0, { alpha }); this.put(g, G, LAND.wall + 1, PX.ground, 0, left(i), { alpha }); } }
    this.put(g, this.sheets[`house-${this.light}`], BITS.house, PX.house, 0, 0);
    for (let i = 2; i <= n; i++) { const alpha = i <= old ? 1 : rise; if (alpha > 0.02) { this.put(g, G, LAND.post, PX.ground, right(i), 6.28, { alpha }); this.put(g, G, LAND.post, PX.ground, -6.28, left(i), { alpha }); } }
  }
  basins(g, list, t) { const G = this.sheets[`ground-${this.light}`]; for (const w of list) { const p = this.grown(w, t); if (!w.t.later && p > 0.02) this.put(g, G, w.t.fresh ? LAND.wet : LAND.dry, PX.basin, w.x, w.y, { alpha: Math.min(1, p * 2) }); } }
  shades(g, list, t) { // on the land, and not beyond its edge
    const dark = this.light === 'night' ? 0.55 : 0.72; g.globalCompositeOperation = 'source-atop';
    for (const w of list) { const up = spring(this.grown(w, t)); if (up > 0.05) this.put(g, w.sh, w.t.age * 2 + 1, PX.shade, w.x, w.y, { size: w.size * up, alpha: w.t.later ? dark * 0.35 : dark }); }
    g.globalCompositeOperation = 'source-over';
  }
  // The trees from the back to the front, each in its own breath of the wind, and at dusk and by night a lantern by those that have one.
  trees(g, list, t, wind) {
    const lamps = this.light !== 'day'; const B = this.sheets[`house-${this.light}`];
    for (const w of list) {
      const up = spring(this.grown(w, t)); if (up <= 0.02) continue; const palm = w.t.kind === 5 ? 1.5 : 1;
      this.put(g, w.sh, w.t.age * 2, PX.tree, w.x, w.y, { size: w.size * (0.3 + 0.7 * up), up: Math.max(0.05, up), alpha: w.t.later ? 0.42 : 1, lean: wind * palm * (0.013 + 0.011 * Math.sin(t / 900 + w.beat + w.x * 0.14) + 0.005 * Math.sin(t / 331 + w.beat * 3)) });
      if (lamps && w.t.lamp) { this.put(g, B, BITS.lit, PX.house, w.x + 1.2, w.y - 0.3, { alpha: Math.min(1, up) }); this.glow(g, this.still ? 0 : t, w, Math.min(1, up) * (w.t.fresh ? 1 : 0.75)); } else if (!lamps && w.t.fresh && !this.still) this.glint(g, w, t, up);
    }
  }
  grown(w, t) { return w.born ? Math.max(0, Math.min(1, (t - w.born) / GROWS)) : 1; }

  paint(t) {
    const g = this.ctx; const W = this.canvas.width; const H = this.canvas.height; if (!this.farm || !this.view || !W) return;
    if (this.move) { const p = (t - this.move.t0) / RISES; const e = ease(p); const { from, to } = this.move; this.view = p >= 1 ? to : { cx: 0, cy: from.cy + (to.cy - from.cy) * e, s: from.s * (to.s / from.s) ** e }; if (p >= 1) this.move = null; this.dirty = true; }
    const rise = this.grew ? ease((t - this.grew.t0) / RISES) : 1; if (this.grew) { this.dirty = true; if (rise >= 1) this.grew = null; }
    // What was planted in the last moments still grows. All that stands already is one picture with the land if there is very much of it,
    // and otherwise the land and the shades are.
    const coming = this.plants.filter((w) => w.born && t < w.born + GROWS); if (coming.length !== this.coming) { this.dirty = true; this.coming = coming.length; }
    const many = this.plants.length > MANY; const stood = coming.length ? this.plants.filter((w) => !coming.includes(w)) : this.plants;
    g.imageSmoothingQuality = 'medium'; g.globalCompositeOperation = 'source-over';
    if (this.dirty || !this.base) {
      this.base = this.base || canvasOf(W, H); const b = this.base.getContext('2d'); b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.clearRect(0, 0, W, H); b.imageSmoothingQuality = 'high'; this.ground(b, rise); this.basins(b, stood, t);
      if (many || !coming.length) this.shades(b, stood, t); if (many) { this.house(b, rise); this.trees(b, stood, t, 0); } this.dirty = false;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.drawImage(this.base, 0, 0);
    const calm = this.still; const wind = calm ? 0 : 0.6 + 0.4 * Math.sin(t / 5200) * Math.sin(t / 2300 + 2);
    this.basins(g, coming, t); if (many) { this.shades(g, coming, t); this.trees(g, coming, t, 0); } else { if (coming.length) this.shades(g, this.plants, t); this.house(g, rise); this.trees(g, this.plants, t, wind); }
    if (this.light !== 'night' && !calm) this.clouds(g, t);
    this.hoopoe(g, t, this.sheets[`house-${this.light}`], calm);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  }
  // The sun on the water of a basin.
  glint(g, w, t, up) {
    const s = this.view.s * this.d; g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = Math.max(0.8, s * 0.035);
    for (let n = 0; n < 2; n++) { const p = (t / 3400 + n / 2 + w.beat) % 1; const [x, y] = this.at(w.x + 0.25 - n * 0.35, w.y - 0.3 - n * 0.2, -0.08); const r = s * (0.06 + 0.14 * p); g.globalAlpha = 0.6 * up * Math.sin(Math.PI * p); g.beginPath(); g.ellipse(x, y, r, r * SIN, 0, 0.3, 2.3); g.stroke(); }
  }
  glow(g, t, w, up) {
    if (!this.halo) { const c = canvasOf(128, 128); const q = c.getContext('2d'); const r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,170,80,.62)'); r.addColorStop(0.35, 'rgba(255,140,50,.24)'); r.addColorStop(1, 'rgba(255,120,30,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); this.halo = c; }
    const [x, y] = this.at(w.x + 1, w.y - 0.5, 0.1); const W = this.canvas.width; const r = Math.min(2.9 * this.view.s * this.d, Math.max(8, x), Math.max(8, W - x)) * (1 + (t ? 0.05 * Math.sin(t / 170 + w.beat) + 0.03 * Math.sin(t / 61 + w.beat * 2) : 0));
    g.globalCompositeOperation = 'lighter'; g.setTransform(1, 0, 0, SIN, x, y); g.globalAlpha = up * (this.light === 'night' ? 0.85 : 0.4); g.drawImage(this.halo, -r, -r, 2 * r, 2 * r); g.globalCompositeOperation = 'source-over';
  }
  clouds(g, t) { // their shadows go over the land, and only over it
    if (!this.cloud) { const c = canvasOf(256, 128); const q = c.getContext('2d'); for (const [x, y, r] of [[88, 66, 60], [136, 54, 52], [176, 70, 56], [124, 82, 46]]) { const s = q.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(30,20,60,.5)'); s.addColorStop(1, 'rgba(30,20,60,0)'); q.fillStyle = s; q.fillRect(0, 0, 256, 128); } this.cloud = c; }
    const W = this.canvas.width; const H = this.canvas.height; g.globalCompositeOperation = 'source-atop'; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = this.light === 'day' ? 0.3 : 0.2;
    for (let i = 0; i < 2; i++) { const w = W * (0.62 - i * 0.16); const x = ((t / (90000 + i * 30000) + 0.28 + i * 0.47) % 1) * (W + w * 2) - w * 1.5; g.drawImage(this.cloud, x, H * (0.1 + i * 0.42), w, w * 0.42); }
    g.globalCompositeOperation = 'source-over';
  }
  // Now and then he opens his crest, or looks for something in the earth.
  hoopoe(g, t, B, calm) {
    const b = this.bird; if (b.wait && t > b.wait.at) this.fly(b.wait.spot); if (!b.at) return; let { x, y } = b.at; let z = 0; let act; let flip = b.face || 1;
    if (b.from && t >= b.t0 + b.ms) { b.from = null; b.act = 'crest'; b.until = t + 1400; }
    if (b.from) {
      const p = Math.max(0, (t - b.t0) / b.ms); const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2; x = b.from.x + (x - b.from.x) * e; y = b.from.y + (y - b.from.y) * e; z = Math.sin(Math.PI * p) * (2.4 + b.ms / 900) + 0.3;
      act = p > 0.84 ? 'glide' : Math.floor(t / 110) % 2 ? 'up' : 'down'; flip = b.at.x + b.at.y >= b.from.x + b.from.y ? 1 : -1; b.face = flip;
    } else { if (!calm && t > b.until) { const r = Math.random(); b.act = r < 0.2 ? 'crest' : r < 0.38 ? 'peck' : 'stand'; b.until = t + (b.act === 'stand' ? 1600 + Math.random() * 3400 : b.act === 'peck' ? 420 : 1300); } act = b.act; }
    const s = this.view.s * this.d; const [X, Y] = this.at(x, y); const size = Math.max(1, 15 / this.view.s); // he stays large enough to be found on a wide land
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.28 / (1 + z * 0.35); g.fillStyle = '#120a24'; g.beginPath(); g.ellipse(X, Y, s * size * 0.8, s * size * 0.34, 0, 0, 7); g.fill();
    this.put(g, B, BITS[act], PX.bird, x, y, { z: z + LEGS * size, size, flip });
  }
}
