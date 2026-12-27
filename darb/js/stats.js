// Where the time went, and whether the plan is being kept.
import { html, useMemo, useState } from './vendor/htm-preact.js';
import { Btn, Icon, IconBtn, Tag, Woven, useApp } from './ui.js';
import { DAYS, DAYS_SHORT, add, dayMonth, daysCount, dow, duration, lectures, range } from './dates.js';
import { behind as past, beyond, live, realPace, streak, subjectsOf, tasksOf, dayOf } from './model.js';
import { replan, subjectOf } from './actions.js';
import { between, weekOf } from './share.js';

const brief = (m) => (m < 60 ? `${m}\u00a0د` : m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : `${m / 60}\u00a0س`); // fits over a narrow bar
const PARTS = [['الفجر والصباح', 4, 12], ['الظهر والعصر', 12, 18], ['المساء', 18, 23], ['آخر الليل', 23, 28]];

export function Stats() {
  const app = useApp(); const { book, today, minute } = app;
  const [back, setBack] = useState(0); // how many weeks ago the week chart stands
  const s = useMemo(() => {
    const ses = live(book.sessions); const by = new Map();
    for (const x of ses) by.set(x.date, (by.get(x.date) || 0) + x.mins);
    const start = add(today, -dow(today));
    const first = add(start, -7 * 25); const heat = range(first, 7 * 26).map((d) => ({ d, m: by.get(d) || 0 }));
    const subj = new Map(); for (const x of ses) { const k = x.subj && subjectOf(book, x.subj) ? x.subj : x.label || ''; subj.set(k, (subj.get(k) || 0) + x.mins); }
    const parts = PARTS.map(([name, a, b]) => [name, ses.reduce((m, x) => { let h = new Date(x.at).getHours(); if (h < 4) h += 24; return m + (h >= a && h < b ? x.mins : 0); }, 0)]);
    const studied = [...by.values()].filter(Boolean).length;
    return { ses, by, start, first: ses.reduce((a, x) => (x.date < a ? x.date : a), today), heat, subj: [...subj].sort((a, b) => b[1] - a[1]), parts, avg: studied ? Math.round([...by.values()].reduce((a, b) => a + b, 0) / studied) : 0, all: ses.reduce((m, x) => m + x.mins, 0) };
  }, [book.sessions, book.subjects, today]);
  // The week on the chart, against the one before it: this week only up to today.
  const w = useMemo(() => {
    const now = weekOf(book, today, back); const until = back ? add(now.to, -7) : add(today, -7);
    return { ...now, before: s.ses.reduce((m, x) => m + (x.date >= add(now.from, -7) && x.date <= until ? x.mins : 0), 0) };
  }, [book.sessions, book.tasks, today, back]);
  const run = streak(book, today); const pace = realPace(book);
  const lecDone = new Set(tasksOf(book).filter((t) => t.kind === 'lec' && t.done && dayOf(t) >= add(today, -dow(today))).map((t) => t.lec)).size;
  const goal = book.prefs.goal; const top = Math.max(goal, ...w.days.map((x) => x.mins)) * 1.08;
  const steps = [0, 0.01, 0.35, 0.7, 1]; const heatOf = (m) => { let k = 0; steps.forEach((v, i) => { if (m / goal >= v && m > 0) k = i; }); return k; };
  const track = subjectsOf(book).filter((x) => x.exam && x.exam >= today).map((x) => {
    const lecs = tasksOf(book).filter((t) => t.subj === x.id && t.kind === 'lec' && !past(book, t) && !beyond(x, t)); const total = new Set(lecs.map((t) => t.lec)).size;
    const open = new Set(lecs.filter((t) => !t.done).map((t) => t.lec)); const behind = new Set(lecs.filter((t) => !t.done && t.date < today).map((t) => t.lec)).size;
    const early = new Set(lecs.filter((t) => t.done && t.date > t.doneOn && !open.has(t.lec) && t.date > today).map((t) => t.lec)).size;
    return { x, total, done: total - open.size, behind, early };
  });
  const delta = w.mins - w.before; const best = [...s.parts].sort((a, b) => b[1] - a[1])[0];
  const applyPace = (p) => {
    const also = tasksOf(book).filter((t) => t.subj === p.subj && t.kind === 'lec' && !t.again && !t.done && !t.t && !past(book, t)).map((t) => ['tasks', { ...t, mins: p.real }]);
    const r = replan(book, today, minute, { also });
    app.run(r.changes, { label: 'تحديث مدة المحاضرات', text: `صارت محاضرات ${subjectOf(book, p.subj).name} ${duration(p.real)}، ووزّعتها من جديد` });
  };
  return html`<div class="page-head"><div><h1>إحصائياتي</h1><p>${s.all ? `ذاكرت ${duration(s.all)} من يوم بدأت` : 'تبدأ الأرقام مع أول جلسة تركيز'}</p></div>${s.all > 0 && html`<div class="acts"><${Btn} kind="soft" icon="image" onClick=${() => app.open('week')}>صورة أسبوعي</${Btn}></div>`}</div>
    ${pace.map((p) => html`<section key=${p.subj} class="pace"><${Icon} name="lightbulb" size=${24} /><div><h2>${subjectOf(book, p.subj).name} تاخذ منك ${duration(p.real)} للمحاضرة</h2><p>مخططها ${duration(p.usual)}. هذا متوسط آخر ${lectures(p.from)} خلصتها بالمؤقت.</p></div><${Btn} kind="pri" onClick=${() => applyPace(p)}>حدّث الباقي (${p.left})</${Btn}></section>`)}
    <div class="stat-grid">
      <section class="panel wide"><div class="week-head"><h2 aria-live="polite">${back === 0 ? 'هذا الأسبوع' : back === 1 ? 'الأسبوع الماضي' : between(w.from, w.to)}</h2>
          ${s.first < s.start && html`<div class="sec-acts"><${IconBtn} icon="chevron-right" label="الأسبوع اللي قبله" disabled=${s.first >= w.from} onClick=${() => setBack(back + 1)} /><${IconBtn} icon="chevron-left" label="الأسبوع اللي بعده" disabled=${!back} onClick=${() => setBack(back - 1)} /></div>`}
          <p><b class="big-n">${duration(w.mins)}</b>${w.before > 0 && html` <span class=${delta >= 0 ? 'up' : 'down'}>${delta ? `${delta > 0 ? 'أكثر' : 'أقل'} بـ ${duration(Math.abs(delta))} من ${back ? 'اللي قبله' : 'الأسبوع الماضي'}` : `نفس ${back ? 'اللي قبله' : 'الأسبوع الماضي'}`}</span>`}${back > 0 && w.lecs > 0 && html` <span>وخلصت ${lectures(w.lecs)}</span>`}</p></div>
        <div class="week" role="img" aria-label=${w.days.map((x) => `${DAYS[dow(x.date)]} ${duration(x.mins)}`).join('، ')} style=${{ '--goal': goal / top }}>${w.days.map((x) => html`<span key=${x.date} class=${x.date === today ? 'now' : ''} title=${`${DAYS[dow(x.date)]} ${dayMonth(x.date)}: ${duration(x.mins)}`}><i class=${`${x.mins >= goal ? 'met' : x.mins >= goal * 0.84 ? 'in' : ''}`} style=${{ height: `${(x.mins / top) * 100}%` }}>${x.mins > 0 && html`<small>${brief(x.mins)}</small>`}</i><b>${DAYS_SHORT[dow(x.date)]}</b></span>`)}</div><p class="muted">الخط المنقّط هدفك: ${duration(goal)} في اليوم</p></section>
      <section class="panel nums"><div><b>${run}</b><span>سلسلة أيام المذاكرة</span></div><div><b>${lecDone}</b><span>محاضرات خلصتها هذا الأسبوع</span></div><div><b>${duration(s.avg)}</b><span>متوسط يوم المذاكرة</span></div><p class="muted">أيام راحتك ما تقطع السلسلة.</p></section>
      ${track.length > 0 && html`<section class="panel wide"><h2>ماشي على الدرب؟</h2><ul class="track-list">${track.map(({ x, total, done, behind, early }) => html`<li key=${x.id}><${Tag} s=${x} /><${Woven} value=${done} max=${total} label=${`إنجاز ${x.name}`} /><span>${done} من ${total}</span><b class=${behind ? 'down' : 'up'}>${behind ? `متأخر ${lectures(behind)}` : early ? `سابق بـ ${lectures(early)}` : 'على الموعد'}</b></li>`)}</ul></section>`}
      <section class="panel"><h2>وقتك على المواد</h2>${s.subj.length ? html`<ul class="hbars">${s.subj.slice(0, 7).map(([k, m]) => { const x = subjectOf(book, k); return html`<li key=${k} class=${`t${x ? x.tone : 0}`}><span>${x ? x.name : k || 'تركيز حر'}</span><i><u style=${{ width: `${(m / s.subj[0][1]) * 100}%` }}></u></i><b>${duration(m)}</b></li>`; })}</ul>` : html`<p class="muted">يظهر هنا بعد أول جلسة.</p>`}</section>
      <section class="panel"><h2>متى تذاكر؟</h2>${s.all ? html`<p>أكثر وقتك <b>${best[0]}</b></p><ul class="hbars">${s.parts.map(([n, m]) => html`<li key=${n}><span>${n}</span><i><u style=${{ width: `${(m / Math.max(1, best[1])) * 100}%` }}></u></i><b>${duration(m)}</b></li>`)}</ul>` : html`<p class="muted">يظهر هنا بعد أول جلسة.</p>`}</section>
      <section class="panel wide"><h2>آخر 6 شهور</h2><div class="heat" role="img" aria-label=${`ذاكرت في ${daysCount(s.heat.filter((x) => x.m).length)} من آخر 6 شهور`}>${s.heat.map((x) => html`<i key=${x.d} class=${`h${heatOf(x.m)} ${x.d > today ? 'later' : ''} ${x.d === today ? 'now' : ''}`} title=${`${dayMonth(x.d)}: ${duration(x.m)}`}></i>`)}</div><div class="heat-key"><span>أقل</span>${[0, 1, 2, 3, 4].map((k) => html`<i class=${`h${k}`}></i>`)}<span>هدف كامل</span></div></section>
    </div>`;
}
