// THE DRAWN THINGS OF THE EXPLANATION'S PDF (explain_pdf.js), with a canvas's calls: كويزي's highlighter - a chisel tip moved along a path, its streaks, the ink gathered
// where it lands and stops, the paper seen where the felt ran dry -, the tick of the logo written with it, the logo itself and the page's paper. Nothing is
// random: the same seed draws the same stroke, so the same lecture gives the same file every time.
// (the paper is the site's own but for one step of red that no eye sees: a colour a JPEG holds exactly, so that where a picture's ground meets the page there is nothing to see)
export const C = { paper: '#FAF6EA', ink: '#12302B', ink2: '#4D625C', brand: '#0F5D50', deep: '#0A3F36', mark: '#FFD84A', soft: '#FFE070', coral: '#A93318' };
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** many points along a line, with a hand's slow wobble */
function path(pts, seed, wob, step) { const r = rng(seed), out = [], ph = r() * 6, ph2 = r() * 6; let run = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0) || 1, n = Math.max(2, Math.round(L / (step || 14))), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
    for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, d = run + L * t, w = (Math.sin(d / 97 + ph) * 0.7 + Math.sin(d / 41 + ph2) * 0.3) * wob; out.push([x0 + (x1 - x0) * t + nx * w, y0 + (y1 - y0) * t + ny * w]); } run += L; }
  return out; }
/** ink of one colour over another, as a felt pen's: the paper is seen through it */
export const over = (ink, ground) => '#' + [1, 3, 5].map((i) => Math.round((parseInt(ink.slice(i, i + 2), 16) * parseInt(ground.slice(i, i + 2), 16)) / 255).toString(16).padStart(2, '0')).join('');
/** the marker moved along `pts`; v = half of its tip (the pen is not turned while it writes). on: the colour of what it is drawn on. Without it: on a clear layer, which is then laid over a picture as ink is (multiply) */
export function mark(g, pts, v, o) { o = Object.assign({ seed: 1, color: C.mark, dark: '#F2B705', light: '#FFF1AE', wob: 1.4, streaks: 16, dry: 0.5, paper: null }, o); if (o.on) for (const k of ['color', 'dark', 'light', 'paper']) if (o[k]) o[k] = over(o[k], o.on); const r = rng(o.seed * 7919 + 13), P = path(pts, o.seed, o.wob, o.step);
  const W = P.map((_, i) => 1 + Math.sin(i / 5 + o.seed) * 0.012 + (r() - 0.5) * 0.014);      // (the tip's edge is not a perfect line)
  g.save(); g.lineCap = g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = o.color; g.lineWidth = 0.8; g.beginPath();
  for (let i = 0; i + 1 < P.length; i++) { const at = (j, s) => [P[j][0] + s * v[0] * W[j], P[j][1] + s * v[1] * W[j]], a = at(i, -1), b = at(i + 1, -1), c = at(i + 1, 1), e = at(i, 1);
    const s = (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]); (s >= 0 ? [a, b, c, e] : [a, e, c, b]).forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); }
  g.fill(); g.stroke();
  const T = Math.hypot(v[0], v[1]), strip = (t, a, b, w, col, op) => { const A = Math.floor(a * (P.length - 1)), B = Math.max(A + 1, Math.floor(b * (P.length - 1))); g.globalAlpha = op; g.strokeStyle = col; g.lineWidth = w; g.beginPath();
    P.slice(A, B + 1).forEach(([x, y], i) => { const X = x + v[0] * t * W[A + i], Y = y + v[1] * t * W[A + i]; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.stroke(); };
  for (let k = 0; k < o.streaks; k++) { const t = r() * 1.84 - 0.92, dk = r() < 0.55, a = r() < 0.4 ? 0 : r() * 0.5, b = r() < 0.4 ? 1 : a + 0.25 + r() * (0.75 - a); strip(t, a, Math.min(1, b), T * (0.02 + r() * 0.06), dk ? o.dark : o.light, dk ? 0.10 + r() * 0.16 : 0.25 + r() * 0.3); }
  strip(-0.965, 0, 1, T * 0.045, o.dark, 0.20); strip(0.965, 0, 1, T * 0.05, o.dark, 0.24);
  const cap = (i, op) => { const [x, y] = P[i], j = i ? i - 1 : 1, dx = P[j][0] - x, dy = P[j][1] - y, L = Math.hypot(dx, dy) || 1, w = Math.min(T * 0.16, 9), ux = (dx / L) * w, uy = (dy / L) * w;
    g.globalAlpha = op; g.fillStyle = o.dark; g.beginPath(); g.moveTo(x - v[0], y - v[1]); g.lineTo(x + v[0], y + v[1]); g.lineTo(x + v[0] + ux, y + v[1] + uy); g.lineTo(x - v[0] + ux, y - v[1] + uy); g.closePath(); g.fill(); };
  cap(0, 0.22); cap(P.length - 1, 0.30);
  if (o.paper) for (let k = 0; k < Math.round(o.dry * 14); k++) { const t = r() * 1.8 - 0.9, a = 0.52 + r() * 0.4, b = Math.min(1, a + 0.05 + r() * 0.16); strip(t, a, b, T * (0.012 + r() * 0.03), o.paper, 0.55 + r() * 0.35); }
  g.restore(); }
/** the logo's own tick, written with the marker: `s` = its size, (x, y) = its middle */
export const tick = (g, x, y, s, o) => mark(g, [[24.2, 29.2], [29.4, 35.6], [37.2, 20.2]].map(([a, b]) => [x + (a - 30.7) * s, y + (b - 28) * s]), [s * 2.05, s * 0.12], Object.assign({ seed: 5, streaks: 26, wob: 1.6 }, o));
export const round = (g, x, y, w, h, r) => { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
/** the soft shadow of a card (its place, the roundness of its corners): laid in thin leaves, each a little smaller, as light falls */
export function shade(g, x, y, w, h, r) { const soft = 6.5, all = 0.2, dark = (d) => { const z = d / soft, t = 1 / (1 + 0.2316419 * Math.abs(z)), q = 0.3989423 * Math.exp(-(z * z) / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return all * (z > 0 ? q : 1 - q); }; let was = 0; g.save(); g.fillStyle = C.ink; for (let d = 16; d >= -5; d--) { const a = dark(d); g.globalAlpha = 1 - (1 - a) / (1 - was); was = a; round(g, x - d, y - d + 4.5, w + 2 * d, h + 2 * d, Math.max(1, r + d)); g.fill(); } g.restore(); }
/** كويزي's logo, `s` px wide, its corner at (x, y) */
export function logo(g, x, y, s) { const k = s / 64; g.save(); g.translate(x, y); g.scale(k, k); g.fillStyle = C.brand; round(g, 0, 0, 64, 64, 16); g.fill();
  g.save(); g.translate(10.27, 52.75); g.scale(0.056, -0.056); g.fillStyle = C.paper; g.beginPath(); g.moveTo(40, 150); g.lineTo(556, 150); g.quadraticCurveTo(616, 150, 616, 210); g.lineTo(616, 741); g.lineTo(736, 741); g.lineTo(736, 210); g.quadraticCurveTo(736, 102, 692, 51); g.quadraticCurveTo(649, 0, 556, 0); g.lineTo(40, 0); g.closePath(); g.fill(); g.restore();
  g.strokeStyle = C.mark; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(24.2, 29.2); g.lineTo(29.4, 35.6); g.lineTo(37.2, 20.2); g.stroke(); g.restore(); }
/** the page's paper: كويزي's warm paper with a little light at the top right and a little green at the bottom left */
export function paper(g, W, H) { g.save(); g.fillStyle = C.paper; g.fillRect(0, 0, W, H);
  const glow = (cx, cy, rx, ry, col, y0, y1) => { g.save(); g.beginPath(); g.rect(0, y0, W, y1 - y0); g.clip(); g.translate(cx, cy); g.scale(1, ry / rx); const q = g.createRadialGradient(0, 0, 0, 0, 0, rx); q.addColorStop(0, col); q.addColorStop(0.7, C.paper); q.addColorStop(1, C.paper); g.fillStyle = q; g.beginPath(); g.arc(0, 0, rx * 0.7, 0, 7); g.fill(); g.restore(); };
  glow(W * 0.92, -90, 760, 420, '#FCF0C6', 0, H / 2); glow(-W * 0.08, H + 32, 620, 420, '#E3E7DA', H / 2, H);
  g.restore(); }
/** the dots of the first page and the last (under the ink and seen through it: they may be painted after it) */
export function dots(g, W, H) { g.save(); g.strokeStyle = C.brand; g.globalAlpha = 0.2; g.lineCap = 'round'; g.lineWidth = 2.3; g.setLineDash([0.01, 28]); g.beginPath(); for (let y = 27; y < H; y += 28) { g.moveTo(28, y); g.lineTo(W, y); } g.stroke(); g.restore(); }
