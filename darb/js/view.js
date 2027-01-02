// The view beside the timer: Tuwaiq, the house and the khuzama in the light of the hour, and in front the tree of the session, which
// grows as far as the session has gone. The pictures are made in 3D (art/); the trees are eight ages of each kind on that same view.
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { useApp, useNow } from './ui.js';
import { growAt, lightAt } from './light.js';
import { TREE_SHEETS, sheet } from './land.js';
import { FOOT, ROOM, SHEETS } from './sprites.js';
import { play, still, useLife } from './motion.js';
import { isOn, leftOf, running } from './timer.js';

const pct = (v) => `${+(v * 100).toFixed(3)}%`;
// Where one age lies in its sheet and on the view, all in shares, so that it fits a view of any size.
function place(name, j) {
  const [x, y, w, h, l, t, wide, high] = SHEETS[name][j]; const [W, H] = ROOM[name]; const part = (v, room) => (room > 0 ? pct(v / room) : '0%');
  return { left: pct(l / 1e4), top: pct(t / 1e4), width: pct(wide / 1e4), height: pct(high / 1e4), backgroundImage: `url(img/farm/${name}.webp)`, backgroundSize: `${pct(W / w)} ${pct(H / h)}`, backgroundPosition: `${part(x, W - w)} ${part(y, H - h)}`, transformOrigin: `${pct((FOOT[0] * 1e4 - l) / wide)} ${pct((FOOT[1] * 1e4 - t) / high)}` };
}
// Now and then the wind: one gust, and the tree stands still again.
const gust = (k) => (box) => box.querySelectorAll('i').forEach((e) => play(e, [0, k, 0.3 * k, 0.8 * k, -0.2 * k, 0.12 * k, 0].map((a) => ({ transform: `skewX(${a}deg)` })), { duration: 4200, ease: 'cubic-bezier(.45,0,.55,1)' }));
const WIND = [[gust(-1.5), 3], [gust(-0.8), 4]];

function Growing({ kind, light, p }) {
  const box = useRef(); const name = `grow-${TREE_SHEETS[kind % 8]}-${light}`; useLife(box, WIND, { gap: [5000, 13000], first: 2200, seen: 0.2 });
  return html`<div class="growing" ref=${box} style=${{ '--foot': `${pct(FOOT[0])} ${pct(FOOT[1])}` }}>${growAt(SHEETS[name], FOOT[1], p).map(({ j, scale, show }) => html`<span key=${`${name}${j}`} style=${{ transform: `scale(${scale.toFixed(4)})`, opacity: +show.toFixed(3) }}><i style=${place(name, j)}></i></span>`)}</div>`;
}
const View = ({ light, children }) => html`<div class="view" aria-hidden="true"><div class="plate"><img src=${`img/farm/view-${light}.webp`} alt="" width="2048" height="1152" decoding="async" />${children}</div></div>`;

// From sprout to tree in a moment, each time `key` changes; `first` also at the start.
function useLapse(key, ms, first) {
  const [p, setP] = useState(first && !still() ? 0 : 1); const was = useRef(first ? null : key);
  useLayoutEffect(() => {
    if (was.current === key) return undefined; was.current = key; if (still()) { setP(1); return undefined; }
    let raf; let t0; const run = (t) => { t0 = t0 || t; const a = Math.min(1, (t - t0) / ms); setP(1 - (1 - a) ** 2.2); if (a < 1) raf = requestAnimationFrame(run); }; setP(0); raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return p;
}

// Beside the timer: the tree that comes next, and once the session runs, as much of it as the student has earned.
export function SessionView() {
  const { book, today, minute } = useApp(); const t = isOn(book.timer) && book.timer.mode === 'focus' ? book.timer : null; const now = useNow(!!t && running(t)); const grown = useLapse(book.prefs.tree, 1700);
  return html`<${View} light=${lightAt(book.prefs, today, minute)}><${Growing} kind=${book.prefs.tree} light=${lightAt(book.prefs, today, minute)} p=${t ? 1 - leftOf(t, now) / (t.length * 6e4) : grown} /></${View}>`;
}

// After a session: the whole of it once more in a few moments, and the hoopoe comes to see.
const BIRD = { stand: 4, crest: 5, peck: 6, up: 7, down: 8, glide: 9 };
export function Planted({ kind }) {
  const { book, today, minute } = useApp(); const light = lightAt(book.prefs, today, minute); const p = useLapse('now', 2800, true); const bird = useRef();
  useEffect(() => {
    let raf; let on = true; const c = bird.current; const calm = still();
    sheet(`house-${light}`).then(({ levels, frames }) => {
      if (!on) return; const g = c.getContext('2d'); let shown = ''; g.imageSmoothingQuality = 'high';
      const draw = (act) => { if (act === shown) return; shown = act; const [x, y, w, h, ox, oy] = frames[BIRD[act]]; g.clearRect(0, 0, c.width, c.height); g.drawImage(levels[0], x, y, w, h, c.width / 2 - ox, c.height * 0.8 - oy, w, h); };
      if (calm) { draw('stand'); c.style.opacity = 1; return; }
      const t0 = performance.now() + 2300; const LAND = 1500;
      const run = (t) => {
        const a = Math.max(0, (t - t0) / LAND); if (a < 1) { const e = 1 - (1 - a) ** 2; c.style.opacity = a > 0 ? 1 : 0; c.style.transform = `translate(${(1 - e) * 190}px,${-150 * (1 - a) ** 1.5}px)`; draw(a > 0.82 ? 'glide' : Math.floor(t / 105) % 2 ? 'up' : 'down'); } else { c.style.transform = ''; const s = t - t0 - LAND; draw(s < 1500 ? 'crest' : s < 1750 || (s > 2050 && s < 2300) ? 'peck' : 'stand'); if (s > 2400) return; }
        raf = requestAnimationFrame(run);
      };
      raf = requestAnimationFrame(run);
    }, () => {}); // without his picture there is still the tree
    return () => { on = false; cancelAnimationFrame(raf); };
  }, []);
  return html`<div class="planted-one"><${View} light=${light}><${Growing} kind=${kind} light=${light} p=${p} /><canvas class="guest" ref=${bird} width="280" height="200"></canvas></${View}></div>`;
}
