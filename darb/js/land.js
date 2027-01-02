// The farm on a canvas: pictures made in 3D (art/), put together as the student's work stands, with wind, water and lanterns.
// What stands where comes from js/fields.js. It draws only while it is seen and somebody is there, and with little motion asked for
// it stands still.
import { num } from './dates.js';
import { COLS, COS, K, PLOT, ROWS, SIN, edgeSpot, groveSpot, layOut } from './fields.js';
import { SHEETS } from './sprites.js';

const GROUNDS = { dry: 0, wet: 1, yard: 2, grove: 3 };
export const TREE_SHEETS = ['juniper', 'almond', 'orange', 'olive', 'pomegranate', 'palm', 'sidr', 'acacia'];
const BITS = { house: 0, harvest: 1, lamp: 2, lit: 3, stand: 4, crest: 5, peck: 6, up: 7, down: 8, glide: 9 };
const PX = { ground: 56, house: 64, tree: 64, shade: 32, crop: 64, bird: 74 }; // pixels a metre, as they were made; the hoopoe is larger than life
const LOW = 0.8; // and the trees a little smaller, so that the fields behind them show
const AWAY = 12e4; // nobody has touched the page for so long: the wind rests

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// The pictures by their name, each with two smaller copies for a view from further away.
const shelf = new Map();
export function sheet(name) {
  if (!shelf.has(name)) {
    shelf.set(name, (async () => {
      const img = new Image(); img.src = `img/farm/${name}.webp`; await img.decode(); const levels = [img];
      for (let i = 0; i < 2; i++) { const from = levels[i]; const c = canvasOf(from.width / 2, from.height / 2); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); levels.push(c); }
      return { levels, frames: SHEETS[name] };
    })().catch((e) => { shelf.delete(name); throw e; }));
  }
  return shelf.get(name);
}
// Random, but always the same for the same place.
const dice = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - (1 - p) ** 3);
const spring = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2);
// Plants stand in rows; each clump a hand's breadth off its place.
const CLUMP = Array.from({ length: ROWS * COLS }, (_, i) => ({ x: -5.05 + ((i % COLS) + 0.5) * (10.1 / COLS) + (dice(i, 1) - 0.5) * 0.16, y: 4.95 - 0.9 * Math.floor(i / COLS) + (dice(i, 2) - 0.5) * 0.12, v: Math.floor(dice(i, 3) * 6), young: 6 + Math.floor(dice(i, 4) * 3), s: 0.94 + dice(i, 5) * 0.14 }));
const LAMP = [6.25, 6.3]; const BASKETS = [5.9, -4.6];
const PERCH = { house: [4.3, -4.5], plot: [1, -6.35] }; // where the hoopoe stands
const LEGS = 0.5; const GROWS = 800; const RISES = 620; // ms a tree and a clump take to come up

// How far the moon is tonight: 0 new, .5 full. Counted from the new moon of 6 January 2000.
export const moonAge = (ms) => { const p = ((ms / 864e5 - 10962.76) / 29.530588853) % 1; return p < 0 ? p + 1 : p; };

export class Land {
  constructor(canvas, pick) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.sheets = {}; this.farm = null; this.seen = true; this.still = false; this.light = ''; this.last = 0; this.touched = Date.now();
    this.grown = new Map(); this.sown = new Map(); this.bird = { at: null, from: null, t0: 0, act: 'stand', until: 0 }; this.view = null; this.move = null; this.dirty = true; this.target = null; this.pad = 0;
    this.frame = (t) => { this.raf = 0; if (!this.alive()) return; if (t - this.last >= 31 || this.move) { this.last = t; this.paint(t); } this.raf = requestAnimationFrame(this.frame); };
    this.onPick = (e) => pick(this.hit(e.offsetX, e.offsetY)); canvas.addEventListener('click', this.onPick);
    this.eye = new IntersectionObserver((l) => { this.seen = l[l.length - 1].isIntersecting; this.wake(); }, { rootMargin: '60px' }); this.eye.observe(canvas);
    this.onShow = () => { this.touched = Date.now(); this.wake(); }; document.addEventListener('visibilitychange', this.onShow);
    this.onTouch = () => { this.touched = Date.now(); if (!this.raf && !this.still && this.seen) this.wake(); }; for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll']) addEventListener(e, this.onTouch, { passive: true });
  }
  end() {
    cancelAnimationFrame(this.raf); this.eye.disconnect(); this.canvas.removeEventListener('click', this.onPick); document.removeEventListener('visibilitychange', this.onShow);
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'scroll']) removeEventListener(e, this.onTouch); this.farm = null; this.base = null;
  }
  alive() { return this.farm && this.seen && !document.hidden && (this.move || this.busy || (!this.still && Date.now() - this.touched < AWAY)); }
  wake() { if (this.raf || !this.farm) return; if (this.alive()) this.raf = requestAnimationFrame(this.frame); else this.paint(performance.now()); }

  // The room there is, in the page's pixels. Gives back how high the farm is, and where the middle of each plot lies, for its name.
  size(count, width, most) {
    const lay = layOut(count, width, most); const d = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1)); const h = Math.round(lay.height); const c = this.canvas;
    if (c.width !== Math.round(width * d) || c.height !== Math.round(h * d)) { c.width = Math.round(width * d); c.height = Math.round(h * d); this.base = null; }
    Object.assign(this, { d, w: width, h, lay, home: { cx: lay.mid.x, cy: lay.mid.y, s: lay.scale }, move: null, dirty: true }); this.view = this.target === null ? this.home : this.near(this.target);
    if (this.farm?.cells.length === count) this.wake();
    return { height: h, scale: lay.scale, spots: lay.cells.map(({ s, d: row }) => ({ left: width / 2 + (s * PLOT * K - lay.mid.x) * lay.scale, top: h / 2 + (row * PLOT * K * SIN - lay.mid.y) * lay.scale })) };
  }
  // One plot from near by, in the middle of what the card at its side leaves free.
  near(i) { const c = this.lay.cells[i]; const free = this.w - this.pad; const s = Math.max(this.home.s, Math.min(free / 20.6, this.h / 17.4, 36)); return { cx: c.s * PLOT * K + this.pad / 2 / s, cy: c.d * PLOT * K * SIN - (i ? 1.2 : 3.4), s }; }
  zoom(i, pad = 0) {
    this.target = i; this.pad = pad; if (!this.lay) return; const to = i === null ? this.home : this.near(i); if (this.view && to.cx === this.view.cx && to.s === this.view.s && to.cy === this.view.cy) return;
    if (this.still) { this.view = to; this.move = null; this.dirty = true; } else this.move = { from: this.view, to, t0: performance.now() };
    this.wake();
  }
  // Which plot lies under a point of the picture: -1 for none.
  hit(px, py) {
    const v = this.view; if (!this.farm || !v) return -1; const u = (px - this.w / 2) / v.s + v.cx; const w = (py - this.h / 2) / v.s + v.cy;
    const x = (u + w / SIN) / (2 * K); const y = (u - w / SIN) / (2 * K); const i = this.lay.cells.findIndex((c) => Math.abs(x - c.x) <= PLOT / 2 && Math.abs(y - c.y) <= PLOT / 2);
    return i < 0 && Math.abs(u) < 3.6 && w > -11 && w < 0 ? 0 : i; // the house stands higher than its plot
  }

  // What is to be seen: the pictures it takes are fetched first, and until they are here the farm stays as it was.
  async show(farm, { light, still, today = '', next = 'house' }) {
    const names = [`ground-${light}`, `house-${light}`, ...new Set(farm.cells.flatMap((c) => [...c.trees.map((t) => `tree-${TREE_SHEETS[t.kind]}-${light}`), ...(c.beds?.some(Boolean) ? [`crop-${c.crop}-${light}`] : [])]))];
    const turn = (this.turn = (this.turn || 0) + 1); const got = await Promise.all(names.map((n) => this.sheets[n] || sheet(n))); if (turn !== this.turn || !this.canvas.isConnected) return false;
    const t = performance.now(); const first = !this.farm; const quiet = still || this.light !== light; this.sheets = Object.fromEntries(names.map((n, i) => [n, got[i]]));
    if (this.light && this.light !== light) for (const n of shelf.keys()) if (!n.endsWith(light)) shelf.delete(n); // another hour: those pictures are not needed any more
    // Only what was not there before comes up, and at the first look what was planted today; of an earlier day, things simply go.
    let k = 0; const grown = new Map(); for (const c of farm.cells) for (const tree of c.trees) { const was = this.grown.get(tree.id); grown.set(tree.id, was !== undefined ? was : still || (first ? tree.date !== today || farm.on !== today : quiet) ? 0 : t + (first ? 700 + Math.min(8, k++) * 170 : dice(k++, 9) * 180)); } this.grown = grown;
    for (const c of farm.cells) if (c.beds) { const old = this.sown.get(c.id); const since = new Float64Array(c.beds.length); c.beds.forEach((b, i) => { since[i] = !old ? 0 : old.beds[i] === b ? old.since[i] : quiet || b < old.beds[i] ? 0 : t + (i % COLS) * 22; }); this.sown.set(c.id, { beds: c.beds, since }); }
    Object.assign(this, { farm, light, still, dirty: true, busy: !still });
    const spot = Math.max(0, farm.cells.findIndex((c) => c.id === next)); if (first && !still && spot) { this.fly(0, true); this.bird.wait = { spot, at: t + 1100 }; } else this.fly(spot, still || first);
    this.wake(); return true;
  }
  fly(i, now) {
    const c = this.lay?.cells[i]; if (!c) return; const [dx, dy] = i ? PERCH.plot : PERCH.house; const to = { x: c.x + dx, y: c.y + dy }; const b = this.bird; b.wait = null; if (b.at && Math.hypot(b.at.x - to.x, b.at.y - to.y) < 0.01) return;
    if (now || !b.at) { b.at = to; b.from = null; } else { b.from = b.at; b.at = to; b.t0 = performance.now(); b.ms = 1100 + Math.hypot(to.x - b.from.x, to.y - b.from.y) * 62; } b.act = 'stand'; b.until = 0;
  }

  // ---- drawing ----------------------------------------------------------------------------------------
  // One picture with its foot at x, y (metres) and `z` above the ground; `lean` bends it, `up` lets it grow.
  put(g, sh, frame, px, x, y, { z = 0, size = 1, lean = 0, up = 1, alpha = 1, flip = 1 } = {}) {
    const v = this.view; const [fx, fy, fw, fh, ox, oy] = sh.frames[frame]; const s = v.s * this.d; let k = (s * size) / px; let l = 0;
    const X = ((x + y) * K - v.cx) * s + this.canvas.width / 2; const Y = ((x - y) * K * SIN - z * COS - v.cy) * s + this.canvas.height / 2; const reach = Math.max(fw, fh) * k; if (X + reach < 0 || X - reach > this.canvas.width || Y + reach < 0 || Y - reach > this.canvas.height) return;
    while (k <= 0.55 && l < 2) { k *= 2; l++; } const q = 2 ** -l;
    g.globalAlpha = alpha; g.setTransform(k * flip * (up < 1 ? 0.4 + 0.6 * up : 1), 0, -lean * k, k * up, X, Y); g.drawImage(sh.levels[l], fx * q, fy * q, fw * q, fh * q, -ox * q, -oy * q, fw * q, fh * q);
  }
  at(x, y, z = 0) { const v = this.view; const s = v.s * this.d; return [((x + y) * K - v.cx) * s + this.canvas.width / 2, ((x - y) * K * SIN - z * COS - v.cy) * s + this.canvas.height / 2]; }
  // Stars, and the moon of that evening as it stands over Arabia: from one day to the next it grows and wanes.
  sky(g) {
    if (this.light !== 'night' || this.bare) return; const w = this.canvas.width; const h = this.canvas.height; const d = this.d; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) { const y = dice(i, 21); g.globalAlpha = (0.25 + 0.6 * dice(i, 22)) * (1 - y * 0.9); g.beginPath(); g.arc(dice(i, 20) * w, y * h * 0.62, (0.5 + dice(i, 23) ** 3 * 1.1) * d, 0, 7); g.fill(); }
    const age = moonAge((num(this.farm.on) + 0.75) * 864e5); const r = Math.min(20, this.w * 0.032) * d; const cx = r * 2.1; const cy = r * 2 + (this.w > 860 ? 72 * d : 0); // below the button of an empty farm
    const a = Math.cos(age * 2 * Math.PI); const young = age < 0.5;
    g.globalAlpha = 0.16; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.globalAlpha = 1; g.fillStyle = '#f6efd9'; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !young); g.ellipse(cx, cy, Math.abs(a) * r, r, 0, Math.PI / 2, -Math.PI / 2, a > 0 === young); g.fill();
  }
  ground(g) {
    const { cells } = this.farm; const at = this.lay.cells; const G = this.sheets[`ground-${this.light}`]; this.sky(g);
    this.order = cells.map((_, i) => i).sort((a, b) => at[a].d - at[b].d || at[a].s - at[b].s);
    for (const i of this.order) { const c = cells[i]; this.put(g, G, GROUNDS[c.kind === 'house' ? 'yard' : c.kind === 'grove' ? 'grove' : c.wet ? 'wet' : 'dry'], PX.ground, at[i].x, at[i].y, { size: 1.003 }); }
    this.woods = cells.map((c, i) => c.trees.map((t, k) => { const p = c.kind === 'grove' ? groveSpot(k) : edgeSpot(k); return { t, x: at[i].x + p.x, y: at[i].y + p.y, sh: this.sheets[`tree-${TREE_SHEETS[t.kind]}-${this.light}`], size: t.size * LOW, beat: dice(k, i) * 6 }; }).sort((a, b) => a.x - a.y - (b.x - b.y)));
    if (!this.busy) this.shades(g, 0);
  }
  shades(g, t) { // on the land, and not beyond its edge
    const dark = this.light === 'night' ? 0.55 : 0.72; g.globalCompositeOperation = 'source-atop';
    for (const i of this.order) for (const w of this.woods[i]) { const born = this.grown.get(w.t.id); const up = born && t ? spring((t - born) / GROWS) : 1; if (up > 0.05) this.put(g, w.sh, w.t.age * 2 + 1, PX.shade, w.x, w.y, { size: w.size * up, alpha: dark }); }
    g.globalCompositeOperation = 'source-over';
  }

  paint(t) {
    const g = this.ctx; const W = this.canvas.width; const H = this.canvas.height; if (!this.farm || !this.view || !W || this.farm.cells.length !== this.lay.cells.length) return;
    if (this.move) { const p = (t - this.move.t0) / 720; const e = ease(p); const { from, to } = this.move; this.view = p >= 1 ? to : { cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e, s: from.s * (to.s / from.s) ** e }; if (p >= 1) this.move = null; this.dirty = true; }
    // What was planted or came up in the last moments still moves. After that the ground with its shadows is one picture.
    const busy = [...this.grown.values()].some((a) => a && t - a < GROWS + 20) || [...this.sown.values()].some((s) => s.since.some((a) => a && t - a < RISES + 20)); if (busy !== this.busy) { this.busy = busy; this.dirty = true; }
    g.imageSmoothingQuality = 'medium'; g.globalCompositeOperation = 'source-over';
    if (this.dirty || !this.base) { this.base = this.base || canvasOf(W, H); const b = this.base.getContext('2d'); b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.clearRect(0, 0, W, H); b.imageSmoothingQuality = 'high'; this.ground(b); this.dirty = false; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.drawImage(this.base, 0, 0);
    if (this.busy) this.shades(g, t);
    const calm = this.still; const B = this.sheets[`house-${this.light}`]; const wind = calm ? 0 : 0.6 + 0.4 * Math.sin(t / 5200) * Math.sin(t / 2300 + 2);
    if (!calm) this.water(g, t);
    for (const i of this.order) {
      const c = this.farm.cells[i]; const o = this.lay.cells[i];
      if (!i) this.put(g, B, BITS.house, PX.house, o.x, o.y);
      for (const w of this.woods[i]) {
        const born = this.grown.get(w.t.id); const up = born ? spring((t - born) / GROWS) : 1; if (up <= 0.02) continue; const palm = w.t.kind === 5 ? 1.5 : 1;
        this.put(g, w.sh, w.t.age * 2, PX.tree, w.x, w.y, { size: w.size * (0.3 + 0.7 * up), up: Math.max(0.05, up), lean: wind * palm * (0.013 + 0.011 * Math.sin(t / 900 + w.beat + w.x * 0.14) + 0.005 * Math.sin(t / 331 + w.beat * 3)) });
      }
      const sh = c.beds && this.sheets[`crop-${c.crop}-${this.light}`]; const mine = sh && this.sown.get(c.id);
      if (mine) for (let n = 0; n < c.beds.length; n++) {
        const bed = c.beds[n]; if (!bed) continue; const p = CLUMP[n]; const up = mine.since[n] ? spring((t - mine.since[n]) / RISES) : 1; if (up <= 0.02) continue;
        const wave = wind && wind * (0.045 + 0.07 * Math.sin(t / 620 - (o.x + p.x) * 0.55 + (o.y + p.y) * 0.3) + 0.02 * Math.sin(t / 240 + n));
        this.put(g, sh, bed === 2 ? p.v : p.young, PX.crop, o.x + p.x, o.y + p.y, { size: p.s * (0.45 + 0.55 * up), up: Math.max(0.1, up), lean: wave });
      }
      if (c.beds) {
        const lit = c.wet && this.light !== 'day'; this.put(g, B, lit ? BITS.lit : BITS.lamp, PX.house, o.x + LAMP[0], o.y + LAMP[1], { size: 0.95 }); if (lit) this.glow(g, calm ? 0 : t, o, i);
        if (c.ready) this.put(g, B, BITS.harvest, PX.house, o.x + BASKETS[0], o.y + BASKETS[1], { size: 1.15 });
      }
    }
    if (this.light !== 'night' && !calm) this.clouds(g, t);
    this.hoopoe(g, t, B, calm);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  }
  // The water runs beside every plot that was studied that day: along the far side first, then down the other.
  water(g, t) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = this.light === 'night' ? '#bcd4ff' : '#fff'; g.lineCap = 'round'; g.lineWidth = Math.max(1, this.view.s * this.d * 0.05);
    this.farm.cells.forEach((c, i) => {
      if (!c.wet || !c.beds) return; const o = this.lay.cells[i];
      for (let n = 0; n < 14; n++) {
        const p = (t / 15000 + n / 14 + dice(n, 31) * 0.05) % 1; const a = p * 23.4; const len = 0.3 + 0.35 * dice(n, 32); const off = (dice(n, 33) - 0.5) * 0.3; const [x, y, dx, dy] = a < 11.7 ? [-5.7 + a, 6.02 + off, 1, 0] : [-6.02 + off, 5.7 - (a - 11.7), 0, -1];
        g.globalAlpha = 0.5 * Math.sin(p * Math.PI) * (0.55 + 0.45 * Math.sin(t / 300 + n * 2)); const [x1, y1] = this.at(o.x + x, o.y + y, -0.08); const [x2, y2] = this.at(o.x + x + dx * len, o.y + y + dy * len, -0.08); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    });
  }
  glow(g, t, o, i) {
    if (!this.halo) { const c = canvasOf(128, 128); const q = c.getContext('2d'); const r = q.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,170,80,.62)'); r.addColorStop(0.35, 'rgba(255,140,50,.24)'); r.addColorStop(1, 'rgba(255,120,30,0)'); q.fillStyle = r; q.fillRect(0, 0, 128, 128); this.halo = c; }
    const [x, y] = this.at(o.x + LAMP[0] - 0.35, o.y + LAMP[1] - 0.35, 0.1); const W = this.canvas.width; const r = Math.min(3.4 * this.view.s * this.d, Math.max(8, x, 0), Math.max(8, W - x)) * (1 + (t ? 0.05 * Math.sin(t / 170 + i * 2) + 0.03 * Math.sin(t / 61 + i) : 0));
    g.globalCompositeOperation = 'lighter'; g.setTransform(1, 0, 0, SIN, x, y); g.globalAlpha = this.light === 'night' ? 0.9 : 0.4; g.drawImage(this.halo, -r, -r, 2 * r, 2 * r); g.globalCompositeOperation = 'source-over';
  }
  clouds(g, t) { // their shadows go over the land, and only over it
    if (!this.cloud) { const c = canvasOf(256, 128); const q = c.getContext('2d'); for (const [x, y, r] of [[88, 66, 60], [136, 54, 52], [176, 70, 56], [124, 82, 46]]) { const s = q.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(30,20,60,.5)'); s.addColorStop(1, 'rgba(30,20,60,0)'); q.fillStyle = s; q.fillRect(0, 0, 256, 128); } this.cloud = c; }
    const W = this.canvas.width; const H = this.canvas.height; g.globalCompositeOperation = 'source-atop'; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = this.light === 'day' ? 0.3 : 0.2;
    for (let i = 0; i < 2; i++) { const w = W * (0.62 - i * 0.16); const x = ((t / (90000 + i * 30000) + 0.28 + i * 0.47) % 1) * (W + w * 2) - w * 1.5; g.drawImage(this.cloud, x, H * (0.1 + i * 0.42), w, w * 0.42); }
    g.globalCompositeOperation = 'source-over';
  }
  // He stands by the plot that comes next today; now and then he opens his crest or looks for something in the earth.
  hoopoe(g, t, B, calm) {
    const b = this.bird; if (b.wait && t > b.wait.at) this.fly(b.wait.spot); if (!b.at) return; let { x, y } = b.at; let z = 0; let act; let flip = b.face || 1;
    if (b.from && t >= b.t0 + b.ms) { b.from = null; b.act = 'crest'; b.until = t + 1400; }
    if (b.from) {
      const p = Math.max(0, (t - b.t0) / b.ms); const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2; x = b.from.x + (x - b.from.x) * e; y = b.from.y + (y - b.from.y) * e; z = Math.sin(Math.PI * p) * (2.4 + b.ms / 900) + 0.3;
      act = p > 0.84 ? 'glide' : Math.floor(t / 110) % 2 ? 'up' : 'down'; flip = b.at.x + b.at.y >= b.from.x + b.from.y ? 1 : -1; b.face = flip;
    } else { if (!calm && t > b.until) { const r = Math.random(); b.act = r < 0.2 ? 'crest' : r < 0.38 ? 'peck' : 'stand'; b.until = t + (b.act === 'stand' ? 1600 + Math.random() * 3400 : b.act === 'peck' ? 420 : 1300); } act = b.act; }
    const s = this.view.s * this.d; const [X, Y] = this.at(x, y); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.28 / (1 + z * 0.35); g.fillStyle = '#120a24'; g.beginPath(); g.ellipse(X, Y, s * 0.8, s * 0.34, 0, 0, 7); g.fill();
    this.put(g, B, BITS[act], PX.bird, x, y, { z: z + LEGS, flip });
  }
}

// Close looks at one made-up field, for the words that explain the farm: where each of them aims, and how many metres it shows.
const LOOKS = { bloom: [0.6, 3.3, 4.6], young: [0.4, -3, 4.6], water: [5.2, 6, 4.4], harvest: [5.7, -4.5, 4.2] };
export async function look(canvas, what, light) {
  const names = [`ground-${light}`, `house-${light}`, `crop-flax-${light}`]; const got = await Promise.all(names.map(sheet)); const [x, y, wide] = LOOKS[what]; const beds = new Uint8Array(ROWS * COLS).fill(what === 'young' ? 1 : 2);
  const land = Object.create(Land.prototype); const bare = { beds: null, trees: [] }; const round = [[-1, 1], [0, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [0, -1], [1, -1]].map(([a, b]) => ({ x: a * PLOT, y: b * PLOT, s: a + b, d: a - b }));
  Object.assign(land, { canvas, ctx: canvas.getContext('2d'), d: 1, light, still: true, dirty: true, bare: true, sheets: Object.fromEntries(names.map((n, i) => [n, got[i]])), grown: new Map(), sown: new Map([['', { beds, since: new Float64Array(beds.length) }]]), bird: {}, view: { cx: (x + y) * K, cy: (x - y) * K * SIN - 0.35, s: canvas.width / wide },
    lay: { cells: [{ x: -99, y: 99, s: 0, d: -14 }, { x: 0, y: 0, s: 0, d: 0 }, ...round] }, farm: { cells: [{ kind: 'house', ...bare }, { kind: 'own', id: '', crop: 'flax', beds, trees: [], wet: true, ready: true }, ...round.map(() => ({ kind: 'grove', ...bare }))] } });
  land.paint(0);
}
