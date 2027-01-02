// The student's week as a picture to send or keep: the same hoopoe, its crest opened by the hours studied.
import { html } from './vendor/htm-preact.js';
import { bird, crestSpot, feather, reach, tip } from './art.js';
import { Mark, Name } from './logo.js';
import { DAYS_SHORT, add, count, dayMonth, dow, duration, lectures, range, treesCount } from './dates.js';
import { dayOf, live, tasksOf } from './model.js';

// The week, Sunday to Saturday, `back` weeks ago.
export function weekOf(book, today, back = 0) {
  const from = add(today, -dow(today) - 7 * back); const to = add(from, 6);
  const ses = live(book.sessions).filter((s) => s.date >= from && s.date <= to);
  const done = tasksOf(book).filter((t) => t.kind === 'lec' && t.done && dayOf(t) >= from && dayOf(t) <= to);
  return {
    from, to, mins: ses.reduce((m, s) => m + s.mins, 0), trees: ses.filter((s) => !s.part).length, lecs: new Set(done.map((t) => t.lec || t.id)).size,
    days: range(from, 7).map((date) => ({ date, mins: ses.reduce((m, s) => m + (s.date === date ? s.mins : 0), 0), lecs: new Set(done.filter((t) => dayOf(t) === date).map((t) => t.lec || t.id)).size, later: date > today })),
  };
}
export const between = (a, b) => (a.slice(5, 7) === b.slice(5, 7) ? `من ${+a.slice(8)} إلى ${dayMonth(b)}` : `من ${dayMonth(a)} إلى ${dayMonth(b)}`);
const thread = (y, n, s) => Array.from({ length: n }, (_, i) => `M${i * s * 2} ${y + s}l${s} ${-s} ${s} ${s} ${-s} ${s}z`).join('');

export function WeekCard({ w, name, goal }) {
  const most = Math.max(goal / 2, ...w.days.map((d) => d.mins)); // the longest day opens the crest fully
  const angle = (i) => 40 - 19.5 * i;
  const words = { font: (weight, size, face = 'text') => ({ fontFamily: `var(--${face})`, fontWeight: weight, fontSize: `${size}px`, direction: 'rtl' }) };
  const stats = [[duration(w.mins), 'تركيز'], [w.lecs, w.lecs === 1 ? 'محاضرة خلصتها' : w.lecs === 2 ? 'محاضرتين خلصتهم' : `${count(w.lecs, '', '', 'محاضرات', 'محاضرة').replace(/^\d+\s/, '')} خلصتها`], [w.trees, w.trees >= 3 && w.trees <= 10 ? 'أشجار زرعتها' : 'شجرة زرعتها']];
  return html`<svg class="week-card" viewBox="0 0 1080 1350" role="img" aria-label=${`${duration(w.mins)} تركيز، ${lectures(w.lecs)}، ${treesCount(w.trees)}`}>
    <rect width="1080" height="1350" fill="#ece3f9" />
    <circle cx="500" cy="700" r="330" fill="#ffd3a5" />
    <path d="M0 850C180 780 360 800 560 850S900 930 1080 860V1350H0Z" fill="#cfbef0" />
    <path d="M0 960C200 900 420 930 640 980S960 1030 1080 990V1350H0Z" fill="#a78bdb" />
    <path d="M0 1070C260 1020 520 1060 760 1090S1000 1110 1080 1090V1350H0Z" fill="#6f4fb6" />
    ${Array.from({ length: 22 }, (_, i) => { const x = 24 + ((i * 197) % 1040); const y = 1110 - ((i * 37) % 60); return html`<g key=${i} transform=${`translate(${x} ${y}) rotate(${((i * 31) % 17) - 8}) scale(${1.9 + (i % 3) / 4})`}><path d="M0 6V-34" stroke="#4a3088" stroke-width="1.6" fill="none" /><path d="M-3-20q3-4 6 0-3 4-6 0M-3-26q3-4 6 0-3 4-6 0M-2.600-32q2.600-4 5.200 0-2.600 4-5.200 0M-2-38q2-4 4 0-2 4-4 0" fill="#7f5cc9" /></g>`; })}
    <path d=${thread(0, 40, 14)} fill="#5b3e9e" /><path d=${thread(7, 40, 7).replace(/M(\d+)/g, (_, x) => `M${+x * 2 + 7}`)} fill="#f28c45" />
    <text x="1010" y="164" fill="#2a1f45" style=${words.font(800, 66, 'head')}>أسبوع ${name} على الدرب</text>
    <text x="1010" y="226" fill="#5a4c78" style=${words.font(500, 36)}>${between(w.from, w.to)}</text>
    <g transform="translate(70 76)"><${Mark} size=${124} ink=${{ way: '#3b2a78', on: '#ee7f35' }} /></g>
    <g transform="translate(20 330) scale(2)">
      ${w.days.map((d, i) => {
        const r = reach((d.mins / most) * 1.2); const at = crestSpot(angle(i), Math.max(212, r + 18)); const n = crestSpot(angle(i), r - 16);
        const side = angle(i) > 24 ? 'end' : angle(i) < -24 ? 'start' : 'middle';
        return html`<g key=${d.date} opacity=${d.later ? 0.45 : 1}><g transform=${`translate(${crestSpot(0, 0).join(' ')}) rotate(${angle(i)})`}><path d=${feather(r)} fill="#f7a35f" stroke="#8a4a1c" stroke-width=".6" /><path d=${tip(r, 8)} fill="#fff" /><path d=${tip(r)} fill="#1f1636" /><path d=${`M0-40V${-(r - 42)}`} stroke="#c56a2a" stroke-width="1.4" fill="none" /></g>
          ${d.lecs > 0 && html`<text x=${n[0]} y=${n[1] + 5.5} text-anchor="middle" fill="#fff" style=${words.font(700, 15)}>${d.lecs}</text>`}
          <text x=${at[0] - (side === 'start' ? -6 : side === 'end' ? 6 : 0)} y=${at[1] + 5} text-anchor=${side} fill="#4a3088" style=${words.font(600, 15.5)}>${DAYS_SHORT[dow(d.date)]}</text></g>`;
      })}
      ${bird('calm')}
    </g>
    <rect y="1190" width="1080" height="160" fill="#6f4fb6" />
    <rect x="60" y="1092" width="960" height="178" rx="40" fill="#fff" />
    ${stats.map(([v, say], i) => html`<g key=${say}><text x=${860 - 320 * i} y="1178" text-anchor="middle" fill="#2a1f45" style=${words.font(800, 58, 'head')}>${v}</text><text x=${860 - 320 * i} y="1230" text-anchor="middle" fill="#665a80" style=${words.font(500, 30)}>${say}</text></g>`)}
    <g transform="translate(423 1279)"><${Name} width=${234} height=${60} ink=${{ word: '#fff', on: '#ffb27a' }} /></g>
  </svg>`;
}

// Draw one of the page's own drawings on a canvas, every shape and word as it looks on the page, its fonts too.
export function paint(svg, ctx) {
  const toRoot = svg.getScreenCTM().inverse();
  const shape = (el) => {
    const v = (k) => +(el.getAttribute(k) || 0); const p = new Path2D();
    switch (el.localName) {
      case 'path': return new Path2D(el.getAttribute('d'));
      case 'circle': p.arc(v('cx'), v('cy'), v('r'), 0, 7); return p;
      case 'ellipse': p.ellipse(v('cx'), v('cy'), v('rx'), v('ry'), 0, 0, 7); return p;
      case 'rect': if (p.roundRect) p.roundRect(v('x'), v('y'), v('width'), v('height'), v('rx')); else p.rect(v('x'), v('y'), v('width'), v('height')); return p;
      default: return null;
    }
  };
  const walk = (el, alpha) => {
    const css = getComputedStyle(el);
    if (css.display === 'none' || css.visibility === 'hidden') return;
    const a = alpha * +css.opacity; const path = shape(el);
    if (path || el.localName === 'text') {
      const m = toRoot.multiply(el.getScreenCTM());
      ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
      if (path && css.fill !== 'none') { ctx.globalAlpha = a * +css.fillOpacity; ctx.fillStyle = css.fill; ctx.fill(path); }
      if (path && css.stroke !== 'none') { ctx.globalAlpha = a * +css.strokeOpacity; ctx.strokeStyle = css.stroke; ctx.lineWidth = parseFloat(css.strokeWidth); ctx.lineCap = css.strokeLinecap; ctx.lineJoin = css.strokeLinejoin; ctx.stroke(path); }
      if (!path) {
        const rtl = css.direction === 'rtl';
        ctx.globalAlpha = a; ctx.fillStyle = css.fill; ctx.direction = css.direction; ctx.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        ctx.textAlign = css.textAnchor === 'middle' ? 'center' : (css.textAnchor === 'start') === rtl ? 'right' : 'left';
        ctx.fillText(el.textContent, +el.getAttribute('x'), +el.getAttribute('y'));
      }
    }
    for (const c of el.children) if (c.localName !== 'title') walk(c, a);
  };
  walk(svg, 1);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
export async function picture(svg) {
  await document.fonts?.ready;
  const { width, height } = svg.viewBox.baseVal;
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  paint(svg, c.getContext('2d'));
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
}
