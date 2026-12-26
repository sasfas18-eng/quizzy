// The forest: one tree for each finished session.
import { html, useMemo, useState } from './vendor/htm-preact.js';
import { Btn, Empty, Icon, Segment, useApp } from './ui.js';
import { TREES, Tree } from './art.js';
import { add, clock, diff, dow, duration, iso, longDate, minuteOfDay, relDay, sessionsCount, treesCount } from './dates.js';
import { live } from './model.js';

const spot = (id, i, n) => { // steady places: the same tree always stands in the same spot
  let h = 7; for (let k = 0; k < id.length; k++) h = (h * 33 + id.charCodeAt(k)) >>> 0;
  const rows = Math.min(5, Math.max(1, Math.ceil(n / 9))); const row = i % rows; const per = Math.ceil(n / rows); const col = Math.floor(i / rows);
  return { x: ((col + 0.5) / per) * 88 + 6 + ((h % 100) / 100 - 0.5) * Math.min(8, 60 / per), y: 40 + (row / Math.max(1, rows - 1 || 1)) * 44 + ((h >> 8) % 5), s: 0.72 + (row / rows) * 0.5 };
};

export function Forest() {
  const app = useApp(); const { book, today } = app;
  const [span, setSpan] = useState('week'); const [more, setMore] = useState(20);
  const all = useMemo(() => [...live(book.sessions)].sort((a, b) => b.at - a.at), [book.sessions]);
  const from = span === 'week' ? add(today, -dow(today)) : span === 'month' ? `${today.slice(0, 8)}01` : '0';
  const list = all.filter((s) => s.date >= from); const trees = list.filter((s) => !s.part);
  const total = all.filter((s) => !s.part).length;
  const nextKind = TREES.find((t) => t.at > total);
  const kinds = TREES.map((t, i) => ({ ...t, i, n: all.filter((s) => !s.part && s.tree === i).length }));
  const field = [...list].reverse().slice(-60);
  return html`<div class="page-head"><div><h1>غابتي</h1><p>${total ? `زرعت ${treesCount(total)} في ${duration(all.reduce((m, s) => m + s.mins, 0))} من التركيز` : 'كل جلسة تركيز تزرع شجرة'}</p></div>
      <${Segment} label="المدة" value=${span} set=${setSpan} options=${[['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['all', 'الكل']]} /></div>
    <section class="meadow"><img src="img/meadow.webp" alt="" width="1536" height="1024" />
      <div class="planted" role="img" aria-label=${trees.length ? `مرج فيه ${treesCount(trees.length)}` : 'مرج فاضي'}>${field.map((s, i) => { const p = spot(s.id, i, field.length); return html`<span key=${s.id} title=${`${s.title || 'تركيز حر'}، ${duration(s.mins)}`} style=${{ left: `${p.x}%`, top: `${p.y}%`, zIndex: Math.round(p.y), '--s': p.s * (s.part ? 0.7 : Math.min(1.15, 0.8 + s.mins / 120)) }}><${Tree} kind=${s.tree} sapling=${!!s.part} size=${128} /></span>`; })}</div>
      ${!list.length && html`<div class="meadow-say"><p>المرج فاضي ${span === 'week' ? 'هذا الأسبوع' : span === 'month' ? 'هذا الشهر' : ''}. ازرع أول شجرة.</p><${Btn} kind="go" icon="play" onClick=${() => app.go('today')}>ابدأ جلسة</${Btn}></div>`}
      ${list.length > 60 && html`<span class="meadow-note">تظهر آخر 60 شجرة</span>`}</section>
    <section class="species"><div class="sec-head"><div><h2>أنواع الأشجار</h2><p>${nextKind ? `باقي ${sessionsCount(nextKind.at - total)} وتنفتح ${nextKind.name}` : 'فتحت كل الأنواع'}</p></div></div>
      <ul>${kinds.map((k) => html`<li key=${k.i} class=${total < k.at ? 'locked' : ''}><${Tree} kind=${k.i} size=${68} /><strong>${k.name}</strong><span>${total < k.at ? `بعد ${k.at} جلسة` : k.n ? treesCount(k.n) : 'ما زرعتها'}</span></li>`)}</ul></section>
    <section class="log"><h2>سجل الجلسات</h2>${list.length ? html`<ul>${list.slice(0, more).map((s) => html`<li key=${s.id}><button type="button" onClick=${() => app.open('finished', { id: s.id, review: true })}><${Tree} kind=${s.tree} sapling=${!!s.part} size=${42} /><span><strong>${s.title || 'تركيز حر'}</strong><small>${relDay(s.date, today)}، ${clock(minuteOfDay(new Date(s.at)))}${s.label ? `، ${s.label}` : ''}${s.part ? '، توقفت قبل النهاية' : ''}</small>${s.note && html`<em>${s.note}</em>`}</span><b>${duration(s.mins)}</b></button></li>`)}</ul>${list.length > more && html`<${Btn} kind="soft" icon="chevron-down" onClick=${() => setMore(more + 40)}>أظهر أكثر</${Btn}>`}`
      : html`<p class="muted">ما فيه جلسات في هذه المدة.</p>`}</section>`;
}
export { Empty, Icon, diff, iso, longDate };
