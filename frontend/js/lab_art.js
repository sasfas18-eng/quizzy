// THE PICTURES OF THE INTERACTIVE SUMMARY. The lecture's own ones: the close-ups Claude outlines things on (place, close), those outlines drawn to the true border (fitted) and shown one by one for the second look (outlined, tiles). And the
// rare drawing, for what no picture shows: Claude draws it as shapes grouped by PART (claude-edition/lab.js asks for it, looks at it and corrects it);
// here a drawing is (1) rebuilt from a short list of harmless shapes - nothing else of what was written survives, (2) looked at: which pixels each part really shows,
// where its middle is, (3) turned into the picture Claude checks (each part numbered). The page (pages_lab.js) builds the drawing with the same `clean`.
import { noInk, trueEdge } from './lab_edge.js';
const NS = 'http://www.w3.org/2000/svg';
export const W = 800, H = 600;
const NUM = /^-?\d*\.?\d+$/, HEX = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i, PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s,.eE+-]+$/, PTS = /^[\d\s,.eE+-]+$/, TF = /^(?:\s*(?:translate|rotate|scale|matrix|skewX|skewY)\([-\d\s,.eE+]*\)\s*,?)+$/;
const is = (rx) => (v) => rx.test(v), one = (...l) => (v) => l.includes(v);
const PAINT = { fill: (v) => v === 'none' || HEX.test(v), stroke: (v) => v === 'none' || HEX.test(v), 'stroke-width': is(NUM), 'stroke-linecap': one('round', 'butt', 'square'), 'stroke-linejoin': one('round', 'miter', 'bevel'), 'stroke-dasharray': is(PTS), opacity: is(NUM), 'fill-opacity': is(NUM), 'stroke-opacity': is(NUM), 'fill-rule': one('evenodd', 'nonzero'), transform: is(TF) };
const TAGS = { g: {}, path: { d: is(PATH) }, circle: { cx: is(NUM), cy: is(NUM), r: is(NUM) }, ellipse: { cx: is(NUM), cy: is(NUM), rx: is(NUM), ry: is(NUM) }, rect: { x: is(NUM), y: is(NUM), width: is(NUM), height: is(NUM), rx: is(NUM), ry: is(NUM) }, line: { x1: is(NUM), y1: is(NUM), x2: is(NUM), y2: is(NUM) }, polyline: { points: is(PTS) }, polygon: { points: is(PTS) } };
/** the drawing's markup rebuilt from the shapes allowed: groups named by the parts asked for (data-part), «base» and «flow»; null when it is not a drawing */
export function clean(text, ids) {
  const src = String(text || ''); const a = src.indexOf('<svg'), z = src.lastIndexOf('</svg>'); if (a < 0 || z < a || src.length > 90000) return null;
  let doc = new DOMParser().parseFromString(src.slice(a, z + 6).replace(/<svg[^>]*>/, `<svg xmlns="${NS}">`).replace(/<!--[\s\S]*?-->/g, ''), 'image/svg+xml'); if (doc.querySelector('parsererror')) return null;
  const known = new Set(ids); let n = 0;
  const walk = (el, inside) => { let out = ''; for (const c of el.children) { const tag = c.localName, spec = TAGS[tag]; if (!spec || ++n > 900) continue; let at = '', part = null;
      for (const { name, value } of c.attributes) { const v = value.trim(); const ok = spec[name] || PAINT[name]; if (ok && ok(v)) at += ` ${name}="${v}"`; }
      const id = c.getAttribute('id') || c.getAttribute('data-part'); if (id && !inside && tag === 'g') { if (known.has(id)) part = id; else if (/^(?:flow|base)$/i.test(id)) at += ` data-${id.toLowerCase()}="1"`; } if (part) at += ` data-part="${part}"`;
      if (tag === 'g') { const kids = walk(c, inside || !!part); if (kids) out += `<g${at}>${kids}</g>`; } else if (at) out += `<${tag}${at}/>`; }
    return out; };
  const body = walk(doc.documentElement, false); return body ? `<svg viewBox="0 0 ${W} ${H}">${body}</svg>` : null;
}
const keyOf = (g) => g.getAttribute('data-part') || (g.hasAttribute('data-flow') ? '#flow' : g.hasAttribute('data-base') ? '#base' : null);
/** a drawing with some of its groups drawn again: each new group takes the place of the one it corrects (one that was missing comes before the flow) */
export function patch(markup, text, ids) { const add = clean(text, ids); if (!add) return null; const a = build(markup), b = build(add); if (!a || !b) return null; const all = (el) => [...el.querySelectorAll('[data-part],[data-flow],[data-base]')]; let n = 0;
  for (const g of all(b)) { const k = keyOf(g), old = all(a).filter((x) => keyOf(x) === k); if (old.length) { old[0].replaceWith(g); old.slice(1).forEach((x) => x.remove()); } else if (k === '#base') a.prepend(g); else { const f = a.querySelector('[data-flow]'); if (f && k !== '#flow' && f.parentNode === a) f.before(g); else a.append(g); } n++; }
  return n ? new XMLSerializer().serializeToString(a).replace(` xmlns="${NS}"`, '') : null; }
/** the cleaned markup as a live element */
export function build(markup) { const doc = new DOMParser().parseFromString(String(markup || '').replace('<svg', `<svg xmlns="${NS}"`), 'image/svg+xml'); return doc.querySelector('parsererror') ? null : document.importNode(doc.documentElement, true); }

const load = (markup, w, h) => new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('drawing')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup.replace('<svg', `<svg xmlns="${NS}" width="${w}" height="${h}"`)); });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const MW = 400, MH = 300;
/** where every part shows: { ID: { x, y (its middle, on it), box: [x0,y0,x1,y1], share (of the picture) } } - by painting each part in a colour of its own, in the drawing's own order (what lies under another part does not show) */
export async function look(markup, ids) {
  const el = build(markup); if (!el) return {}; const paint = (g, c) => { for (const s of [g, ...g.querySelectorAll('*')]) { for (const k of ['opacity', 'fill-opacity', 'stroke-opacity']) s.removeAttribute(k); if (s.localName === 'g') { for (const k of ['fill', 'stroke']) if (s.hasAttribute(k) && s.getAttribute(k) !== 'none') s.setAttribute(k, c); } else { const f = s.getAttribute('fill'), st = s.getAttribute('stroke'); if (f && f !== 'none') s.setAttribute('fill', c); if (st && st !== 'none') s.setAttribute('stroke', c); } } };
  el.querySelectorAll('[data-flow]').forEach((g) => g.remove()); paint(el, '#ffffff'); el.setAttribute('shape-rendering', 'crispEdges'); const col = new Map();
  ids.forEach((id, i) => { const c = [40 + ((i * 53) % 200), 20 + ((i * 97) % 220), 30 + ((i * 151) % 210)]; col.set(id, c); el.querySelectorAll(`[data-part="${id}"]`).forEach((g) => { g.setAttribute('fill', g.getAttribute('fill') || '#000000'); paint(g, '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('')); }); });
  const cv = canvas(MW, MH), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(await load(new XMLSerializer().serializeToString(el).replace(` xmlns="${NS}"`, ''), MW, MH), 0, 0, MW, MH); const px = g.getImageData(0, 0, MW, MH).data; const out = {};
  for (const [id, [r, gr, b]] of col) { const m = new Uint16Array(MW * MH); let n = 0, x0 = MW, y0 = MH, x1 = 0, y1 = 0; for (let y = 0, i = 0; y < MH; y++) for (let x = 0; x < MW; x++, i++) { const k = i * 4; if (px[k + 3] > 200 && Math.abs(px[k] - r) < 5 && Math.abs(px[k + 1] - gr) < 5 && Math.abs(px[k + 2] - b) < 5) { m[i] = 1; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (!n) continue; let best = 0, at = 0;      // the point farthest from its edge
    for (let y = 1, i; y < MH; y++) for (let x = 1; x < MW; x++) { i = y * MW + x; if (m[i]) m[i] = 1 + Math.min(m[i - 1], m[i - MW], m[i - MW - 1]); } for (let i = 0; i < m.length; i++) if (m[i] > best) { best = m[i]; at = i; }
    const half = (best - 1) / 2; const s = W / MW; out[id] = { x: Math.round(((at % MW) - half + .5) * s), y: Math.round((Math.floor(at / MW) - half + .5) * s), box: [x0, y0, x1 + 1, y1 + 1].map((v) => Math.round(v * s)), share: n / (MW * MH), thick: best * s }; }
  return out; }
/** the picture Claude checks: the drawing with a numbered dot on every part (and the way the flow runs) */
export async function marked(markup, parts, at, type = 'image/jpeg') {
  const el = build(markup); const fl = [...el.querySelectorAll('[data-flow]')]; let arrows = ''; if (fl.length) { const live = document.createElementNS(NS, 'svg'); live.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden'); document.body.append(live); for (const g of fl) { const c = document.importNode(g, true); live.append(c); for (const p of c.querySelectorAll('path,line,polyline')) { try { const L = p.getTotalLength(); for (const t of [.35, .7, 1]) { const b = p.getPointAtLength(L * t), a = p.getPointAtLength(Math.max(0, L * t - 6)); const d = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; arrows += `<path d="M0 0L-17 -9V9Z" fill="#d6006e" transform="translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${d.toFixed(0)})"/>`; } } catch { /* a shape with no length */ } } } live.remove(); }
  const dots = parts.map((p, i) => { const a = at[p.id]; return a ? `<circle cx="${a.x}" cy="${a.y}" r="15" fill="#ffe100" stroke="#111" stroke-width="2.5"/><text x="${a.x}" y="${a.y + 6}" font-family="Arial" font-size="18" font-weight="700" text-anchor="middle" fill="#111">${i + 1}</text>` : ''; }).join('');
  const cv = canvas(W, H), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(await load(markup.replace('</svg>', arrows + dots + '</svg>'), W, H), 0, 0, W, H); return new Promise((ok) => cv.toBlob(ok, type, .9)); }

/** the lecture's slides that carry a figure, small, on sheets of twelve, each under its number: what the agent sees of the lecture */
export async function sheets(items, most = 4) { const C = 4, R = 3, w = 380, h = 285, out = []; const step = Math.max(1, items.length / (most * C * R)); const l = Array.from({ length: Math.min(items.length, most * C * R) }, (_, i) => items[Math.floor(i * step)]);
  for (let a = 0; a < l.length; a += C * R) { const part = l.slice(a, a + C * R), rows = Math.ceil(part.length / C), cv = canvas(C * w, rows * (h + 30)), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); let n = 0;
    for (const [i, it] of part.entries()) { const url = URL.createObjectURL(it.blob); try { const img = await new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = no; m.src = url; }); const k = Math.min((w - 10) / img.width, (h - 6) / img.height), x = (i % C) * w, y = Math.floor(i / C) * (h + 30); g.fillStyle = '#111'; g.font = '700 20px Arial'; g.fillText('SLIDE ' + it.page, x + 8, y + 22); g.drawImage(img, x + 5, y + 30, img.width * k, img.height * k); g.strokeStyle = '#999'; g.strokeRect(x + 5, y + 30, img.width * k, img.height * k); n++; } catch { /* a picture this browser cannot read */ } finally { URL.revokeObjectURL(url); } }
    if (n) out.push(await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', .82))); }
  return out.filter(Boolean); }

const opened = async (blob, use) => { const url = URL.createObjectURL(blob); try { return await use(await new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => no(new Error('picture')); m.src = url; })); } finally { URL.revokeObjectURL(url); } };
/** a slide's picture: its width and height in px; null when this browser cannot read it */
export const size = (blob) => opened(blob, (m) => ({ w: m.naturalWidth, h: m.naturalHeight })).catch(() => null);
/** a square of the picture ([x, y, side] in px of `dim`) enlarged to 1000 x 1000 px: a position on its grid is a px. White where it reaches past the picture */
const NEAR = 1000, near = (img, dim, [x, y, side]) => { const cv = canvas(NEAR, NEAR), g = cv.getContext('2d', { willReadFrequently: true }), k = NEAR / side; g.fillStyle = '#fff'; g.fillRect(0, 0, NEAR, NEAR); g.imageSmoothingQuality = 'high'; g.drawImage(img, -x * k, -y * k, dim.w * k, dim.h * k); return [cv, g]; };
const jpeg = (cv, q = .88) => new Promise((ok) => cv.toBlob(ok, 'image/jpeg', q));
/** outlines in a close-up (closed lines on its grid; the first `n` of them, the others are only not to be entered) drawn to the border the picture itself shows (lab_edge.js): in their order; null where one stays as Claude gave it. The page breathes between two */
export const fitted = (blob, dim, sq, lines, n = lines.length) => opened(blob, async (img) => { const px = noInk(near(img, dim, sq)[1].getImageData(0, 0, NEAR, NEAR).data, NEAR, NEAR, Math.max(3, Math.round(Math.min(14, (dim.w / sq[2]) * 2)))), out = []; for (let i = 0; i < n; i++) { await new Promise((ok) => setTimeout(ok)); out.push(trueEdge(px, NEAR, NEAR, lines, i, 900)); } return out; });
/** the whole picture with a red frame round the place of a close-up */
export const place = (blob, dim, [x, y, side]) => opened(blob, (img) => { const k = Math.min(1, 1400 / dim.w), cv = canvas(Math.round(dim.w * k), Math.round(dim.h * k)), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height); g.strokeStyle = '#e60000'; g.lineWidth = 3; const a = Math.max(2, x * k), b = Math.max(2, y * k); g.strokeRect(a, b, Math.min(cv.width - 2, (x + side) * k) - a, Math.min(cv.height - 2, (y + side) * k) - b); return jpeg(cv); });
const INKS = ['#e6004c', '#0a7d2c', '#1d4fd8', '#d35400', '#8e24aa', '#00707a', '#7a4a00', '#b00000', '#5b5bd6'];
const numbered = (g, n, [x, y]) => { g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fillStyle = '#ffe100'; g.fill(); g.strokeStyle = INKS[(n - 1) % INKS.length]; g.lineWidth = 3; g.stroke(); g.fillStyle = '#111'; g.font = '700 15px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), x, y + 1); };
const around = (g, n, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 6; g.stroke(); g.strokeStyle = INKS[(n - 1) % INKS.length]; g.lineWidth = 3.2; g.stroke(); };
/** a close-up, as Claude outlines things on it */
export const close = (blob, dim, sq) => opened(blob, (img) => jpeg(near(img, dim, sq)[0], .9));
/** every outline alone on its own close-up, its number in the corner ([{ n, sq, edge: on the grid of sq }]): four to a sheet, or as many as it takes to keep to `most` sheets */
export const tiles = (blob, dim, items, most = 3) => opened(blob, async (img) => { const side = Math.max(2, Math.ceil(Math.sqrt(items.length / Math.max(1, most)))), per = side * side, out = [];
  for (let a = 0; a < items.length; a += per) { const l = items.slice(a, a + per), cols = l.length === 1 ? 1 : side, T = Math.floor(1080 / Math.max(cols, 1.4)), E = T - 6, rows = Math.ceil(l.length / cols), cv = canvas(cols * T, rows * T), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    l.forEach((it, i) => { const x = (i % cols) * T, y = Math.floor(i / cols) * T; g.drawImage(near(img, dim, it.sq)[0], x, y, E, E); g.save(); g.beginPath(); g.rect(x, y, E, E); g.clip(); around(g, it.n, it.edge.map(([u, v]) => [x + (u * E) / NEAR, y + (v * E) / NEAR])); g.restore(); g.fillStyle = '#ffe100'; g.fillRect(x, y, 44, 36); g.fillStyle = '#111'; g.font = '700 26px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(it.n), x + 22, y + 19); g.strokeStyle = '#333'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, E - 2, E - 2); }); out.push(await jpeg(cv, .9)); }
  return out; });
/** what Claude looks at a second time: the picture cut to its frame, a yellow number at every thing (spots: where) and the way of what moves, with its arrowheads; the outlines too, unless each is shown enlarged (bare) */
export const outlined = (blob, dim, m, spots, bare) => opened(blob, (img) => { const [x0, y0, x1, y1] = m.fig || [0, 0, 1000, 1000]; const sx = dim.w / 1000, sy = dim.h / 1000, w = (x1 - x0) * sx, hh = (y1 - y0) * sy, k = Math.min(1500 / w, 1100 / hh, 3); const cv = canvas(Math.round(w * k), Math.round(hh * k)), g = cv.getContext('2d'); const at = ([x, y]) => [(x - x0) * sx * k, (y - y0) * sy * k];
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, x0 * sx, y0 * sy, w, hh, 0, 0, cv.width, cv.height); g.lineJoin = g.lineCap = 'round'; const line = (pts) => { g.beginPath(); pts.map(at).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  if (!bare) m.parts.forEach((p, i) => around(g, i + 1, p.edge.map(at)));
  if (m.flow) { line(m.flow.path); g.strokeStyle = '#ff00c8'; g.lineWidth = 4; g.stroke(); const l = m.flow.path.map(at); g.fillStyle = '#ff00c8'; for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], [x, y] = l[i], a = Math.atan2(y - ay, x - ax); if (i < l.length - 1 && i % 2) continue; g.beginPath(); g.moveTo(x + 6 * Math.cos(a), y + 6 * Math.sin(a)); for (const d of [2.6, -2.6]) g.lineTo(x + 17 * Math.cos(a + d), y + 17 * Math.sin(a + d)); g.closePath(); g.fill(); } }
  m.parts.forEach((p, i) => numbered(g, i + 1, at(spots[i])));
  return jpeg(cv); });
