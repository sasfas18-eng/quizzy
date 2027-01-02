// «مزرعتي»: the student's work as a farm. Each subject is a field with a bed for every lecture, each session is a tree, and one line
// takes it all back to the first day, or ahead along the plan to the day of the exam. What stands where is worked out in js/fields.js,
// and js/land.js draws it.
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Icon, IconBtn, Segment, Woven, useApp } from './ui.js';
import { TREES, Tree } from './art.js';
import { add, daysCount, diff, dow, duration, hijri, hourWords, longDate, minuteOfDay, relDay, sessionsCount, tasksCount, treesCount } from './dates.js';
import { live, subjectsOf, tasksOf, tasksOn } from './model.js';
import { subjectOf, titleOf } from './actions.js';
import { CROPS, OWN, farmOn, plots, sayDay, spanOf } from './fields.js';
import { Land, look } from './land.js';
import { lightAt } from './light.js';
import { still } from './motion.js';
import { isOn, minutesOn } from './timer.js';

const WIDE = 860; // from here on a plot's card lies beside the plot, on the picture itself
const CARD = 356;
const nextOf = (app) => [...app.look.late, ...tasksOn(app.book, app.today)].find((t) => !t.done) || null;

// What a plot is called, and what there is to say about it.
function nameOf(c, book) { return { house: `بيت ${book.prefs.name}`, own: 'مهامي', empty: 'أضف مادة', grove: 'البستان' }[c.kind] || c.s.name; }
function plotWords(c, book) {
  const name = nameOf(c, book); const trees = c.trees.length ? treesCount(c.trees.length + (c.more || 0)) : '';
  if (c.kind === 'subject') return [name, c.total ? `أزهر ${c.done} من ${c.total}` : 'بدون محاضرات', trees, c.wet && 'انسقى'].filter(Boolean).join('، ');
  if (c.kind === 'own') return [name, c.total ? `خلصت ${c.done} من ${c.total}` : 'بدون مهام', trees].filter(Boolean).join('، ');
  return [name, trees].filter(Boolean).join('، ');
}

// The next thing to do there, with the button that starts it.
function Next({ t, lead = 'الجاية' }) {
  const app = useApp(); const { book, today } = app; const on = isOn(book.timer) && book.timer.task === t.id;
  return html`<div class="plot-next"><div><small>${lead}</small><strong>${titleOf(book, t)}</strong><small>${t.date <= today ? 'اليوم' : relDay(t.date, today)}، ${duration(t.mins)}</small></div>
    <${Btn} kind="go" icon="play" disabled=${on} onClick=${() => app.start('focus', t)}>${on ? 'شغّالة' : 'ابدأ'}</${Btn}></div>`;
}

function PlotCard({ c, on, close }) {
  const app = useApp(); const { book, today } = app; const title = useRef(); const now = on === today;
  useLayoutEffect(() => { title.current.focus({ preventScroll: true }); if (innerWidth < WIDE) title.current.closest('.plot-card').scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }); }, [c.id]);
  const mine = live(book.sessions).filter((s) => s.date <= on && (c.kind === 'subject' ? s.subj === c.id : c.kind === 'own' ? !subjectOf(book, s.subj) : true)); const mins = mine.reduce((m, s) => m + s.mins, 0);
  const facts = (...list) => html`<ul class="plot-facts">${list.filter(Boolean).map(([icon, text]) => html`<li key=${icon}><${Icon} name=${icon} size=${18} />${text}</li>`)}</ul>`;
  const grown = c.trees.length + (c.more || 0);
  let body;
  if (c.kind === 'subject') {
    const t = tasksOf(book).filter((x) => x.subj === c.id && !x.done).sort((a, b) => a.date.localeCompare(b.date) || (a.n ?? 0) - (b.n ?? 0))[0]; const far = c.s.exam ? diff(on, c.s.exam) : -1;
    body = html`${c.total > 0 && html`<div class="plot-sum"><p><b>${c.done}</b> من ${c.total} ${now || on < today ? 'أزهرت' : 'تزهر'}</p><${Woven} value=${c.done} max=${c.total} label="محاضرات أزهرت" /></div>`}
      ${facts(['sprout', `${CROPS[c.s.tone % CROPS.length][1]}${c.ready ? '، وانتهى حصاده' : ''}`], grown > 0 && ['trees', treesCount(mine.filter((s) => !s.part).length || grown)], mins > 0 && ['clock', `${duration(mins)} مذاكرة`], far >= 0 && ['flag', far ? `الاختبار بعد ${daysCount(far)}` : 'يوم الاختبار'])}
      ${now && t && html`<${Next} t=${t} />`}
      <div class="plot-acts"><${Btn} kind="soft" icon="book-open" onClick=${() => app.open('subject', { id: c.id })}>افتح المادة</${Btn}></div>`;
  } else if (c.kind === 'own') {
    const t = tasksOf(book).filter((x) => x.kind === 'own' && !subjectOf(book, x.subj) && !x.done).sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? 1441) - (b.at ?? 1441))[0];
    body = html`<p class="muted">${c.done ? `خلصت ${tasksCount(c.done)}، وكل نص ساعة منها تطلع لك ${OWN[1]}.` : `كل مهمة تخلّصها تطلع هنا ${OWN[1]}.`}</p>
      ${facts(grown > 0 && ['trees', treesCount(grown)], mins > 0 && ['clock', `${duration(mins)} تركيز`])}
      ${now && t && html`<${Next} t=${t} />`}
      ${now && html`<div class="plot-acts"><${Btn} kind="soft" icon="plus" onClick=${() => app.open('task', { date: today })}>أضف مهمة</${Btn}></div>`}`;
  } else if (c.kind === 'house') {
    const list = tasksOn(book, on); const left = list.filter((t) => !t.done); const t = nextOf(app); const studied = minutesOn(book, on); const all = mine.filter((s) => !s.part).length;
    body = html`<p class="muted">${now ? (left.length ? `باقي لك اليوم ${tasksCount(left.length)}.` : list.length ? 'خلصت كل اللي عليك اليوم. كفو!' : 'ما عليك شي اليوم.') : on < today ? (list.some((x) => x.done) ? `خلصت ${tasksCount(list.filter((x) => x.done).length)} ${relDay(on, today)}.` : `ما خلصت شي ${relDay(on, today)}.`) : left.length ? `عليك ${tasksCount(left.length)} ${relDay(on, today)}.` : `ما عليك شي ${relDay(on, today)}.`}</p>
      ${facts(studied > 0 && ['clock', `ذاكرت ${duration(studied)}`], all > 0 && ['trees', `${treesCount(all)} في المزرعة`])}
      ${now && t && html`<${Next} t=${t} />`}`;
  } else body = html`<p class="muted">الأشجار اللي زادت عن أطراف الحقول تكمل هنا.</p>${facts(c.trees.length > 0 && ['trees', `${treesCount(c.trees.length)} في هذا البستان`], c.more > 0 && ['sprout', `و${treesCount(c.more)} ما عاد لها مكان في الصورة`])}`;
  return html`<section class=${`plot-card ${c.s ? `t${c.s.tone}` : ''}`} aria-labelledby="plot-h">
    <header><h2 id="plot-h" ref=${title} tabindex="-1">${c.kind === 'house' ? (now ? 'اليوم في مزرعتك' : longDate(on)) : nameOf(c, book)}</h2><${IconBtn} icon="x" label="ارجع للمزرعة كلها" onClick=${close} /></header>${body}</section>`;
}

// The farm itself, with the names of the plots over it.
function Stage({ farm, light, next, sum, open, setOpen, head, round, again }) {
  const app = useApp(); const { book, today } = app; const box = useRef(); const canvas = useRef(); const land = useRef(); const pick = useRef(); const chips = useRef([]);
  const [lay, setLay] = useState(null); const [state, setState] = useState('wait');
  const go = (i) => { const c = farm.cells[i]; if (!c) { if (open) setOpen(''); } else if (c.kind === 'empty') app.open('builder'); else setOpen(open === c.id ? '' : c.id); };
  pick.current = go;
  useLayoutEffect(() => { const l = new Land(canvas.current, (i) => pick.current(i)); land.current = l; return () => l.end(); }, []);
  const n = farm.cells.length;
  useLayoutEffect(() => {
    let was = [0, 0]; // a phone's browser hides its bars while the page is scrolled: that is no reason to draw the farm in another size
    const fit = () => { const w = box.current.clientWidth; if (!w || (w === was[0] && Math.abs(innerHeight - was[1]) < 140)) return; was = [w, innerHeight]; setLay({ ...land.current.size(n, w, innerWidth < 760 ? Math.max(300, innerHeight * 0.58) : Math.max(360, Math.min(720, innerHeight - 240))), w }); };
    fit(); const o = new ResizeObserver(fit); o.observe(box.current); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, [n]);
  useEffect(() => { let on = true; land.current.show(farm, { light, still: still(), today, next }).then((ok) => { if (on && ok) setState('ready'); }, () => { if (on) setState('failed'); }); return () => { on = false; }; }, [farm, light, next, round]);
  const at = farm.cells.findIndex((c) => c.id === open); const wide = (lay?.w || 0) >= WIDE;
  useEffect(() => { land.current.zoom(at < 0 ? null : at, wide ? CARD + 20 : 0); }, [at, wide]);
  const was = useRef(''); useEffect(() => { if (was.current && !open) chips.current[farm.cells.findIndex((c) => c.id === was.current)]?.focus({ preventScroll: true }); was.current = open; }, [open]);
  useEffect(() => { if (!open) return undefined; const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) setOpen(''); }; addEventListener('keydown', esc); return () => removeEventListener('keydown', esc); }, [open]);
  const room = lay ? Math.max(58, 19.8 * lay.scale - 10) : 0;
  return html`<div class=${`farm-top ${light} ${open ? 'near' : ''}`}>${head}<div class=${`stage ${light} ${state}`} ref=${box} style=${lay && { height: `${lay.height}px` }}>
    <canvas ref=${canvas} role="img" aria-label=${sum}></canvas>
    ${state === 'wait' && html`<p class="stage-say" role="status">أجهّز مزرعتك</p>`}
    ${state === 'failed' && html`<div class="stage-say" role="alert"><p>ما وصلت صور المزرعة.</p><${Btn} kind="soft" icon="refresh-cw" onClick=${() => { setState('wait'); again(round + 1); }}>جرّب مرة ثانية</${Btn}></div>`}
    ${lay?.spots.length === n && state === 'ready' && html`<div class="plot-names" inert=${!!open}>${farm.cells.map((c, i) => html`<button key=${c.id} type="button" ref=${(e) => { chips.current[i] = e; }} class=${`plot-name ${c.kind} ${c.s ? `t${c.s.tone}` : ''} ${c.wet ? 'wet' : ''}`} style=${{ left: `${lay.spots[i].left}px`, top: `${lay.spots[i].top + 4.5 * lay.scale}px`, maxWidth: `${room}px` }} aria-label=${plotWords(c, book)} onClick=${() => go(i)}>
        <span>${c.kind === 'empty' && html`<${Icon} name="plus" size=${15} />`}<b>${nameOf(c, book)}</b>${c.kind === 'subject' && c.total > 0 && room > 86 && html`<small>${c.done}/${c.total}</small>`}</span></button>`)}</div>`}
    ${open && wide && at >= 0 && html`<${PlotCard} c=${farm.cells[at]} on=${farm.on} close=${() => setOpen('')} />`}
  </div>${open && !wide && at >= 0 && html`<${PlotCard} c=${farm.cells[at]} on=${farm.on} close=${() => setOpen('')} />`}</div>`;
}

// The farm from its first day to the last one the plan knows of: a road, trodden up to today.
const WHOLE = 11000; // ms for all of it
function Days({ span, at, set, farm }) {
  const { book, today } = useApp(); const [playing, setPlaying] = useState(false); const now = useRef(at); now.current = at;
  const step = Math.max(1, Math.ceil((span.days * 110) / WHOLE)); const beat = Math.min(460, Math.max(110, (WHOLE * step) / span.days));
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => { const to = Math.min(span.days, now.current + step); set(to); if (to >= span.days) setPlaying(false); }, beat);
    return () => clearInterval(id);
  }, [playing, step, beat, span.days]);
  const play = () => { if (playing) { setPlaying(false); return; } if (at >= span.days || at === span.now) set(0); setPlaying(true); };
  const ahead = span.days > span.now; const away = farm.on !== today; const end = subjectsOf(book).some((s) => s.exam === span.last) ? 'شفها يوم الاختبار' : 'شفها آخر الدرب';
  const exams = [...new Map(subjectsOf(book).filter((s) => s.exam && s.exam >= span.first && s.exam <= span.last).map((s) => [s.exam, s])).values()]; const p = (n) => n / span.days;
  const date = farm.on === today ? 'اليوم' : longDate(farm.on); const say = sayDay(farm, book, today);
  return html`<section class="days" aria-label="مزرعتك مع الأيام" style=${{ '--now': p(span.now), '--at': p(at) }}>
    <${IconBtn} icon=${playing ? 'pause' : 'play'} kind="go" label=${playing ? 'وقّف' : 'شفها من أول يوم'} onClick=${play} />
    <div class="days-road"><div class="days-marks" aria-hidden="true">${exams.map((s) => html`<i key=${s.id} class=${`t${s.tone}`} style=${{ '--p': p(diff(span.first, s.exam)) }}><${Icon} name="flag" size=${16} /></i>`)}<u></u></div>
      <input type="range" min="0" max=${span.days} step="1" value=${at} aria-label="اليوم" aria-valuetext=${`${date}. ${say}`} onInput=${(e) => { setPlaying(false); set(+e.target.value); }} /></div>
    <p class="days-say"><strong>${date}</strong><small>${farm.on === today ? longDate(today) : hijri(farm.on)}</small><span>${say}</span></p>
    ${(away || ahead) && html`<${Btn} kind="soft" icon=${away ? 'undo-2' : 'flag'} onClick=${() => { if (away) { setPlaying(false); set(span.now); } else setPlaying(true); }}>${away ? 'ارجع لليوم' : end}</${Btn}>`}
  </section>`;
}

// The farm in four words, each beside a close look at a field.
const LEGEND = [['bloom', 'أزهر', 'محاضرة خلصتها'], ['young', 'طلع', 'محاضرة بديتها'], ['water', 'ماء وفانوس', 'ذاكرت المادة ذاك اليوم'], ['harvest', 'سلال حصاد', 'خلصت المادة كلها']];
function Look({ of, light, round }) {
  const ref = useRef(); useEffect(() => { look(ref.current, of, light).catch(() => {}); }, [of, light, round]);
  return html`<canvas ref=${ref} width="160" height="160" aria-hidden="true"></canvas>`;
}

export function Farm() {
  const app = useApp(); const { book, today, minute } = app;
  const [seg, setSeg] = useState('week'); const [more, setMore] = useState(8); const [open, setOpen] = useState(''); const [round, again] = useState(0); const [day, setDay] = useState(null); // null is today, also when it turns into the next one
  const light = lightAt(book.prefs, today, minute); const list = useMemo(() => plots(book), [book]); const span = useMemo(() => spanOf(book, today), [book, today]);
  const at = day === null ? span.now : Math.min(span.days, day); const on = span.at(at); const farm = useMemo(() => farmOn(book, on, today, list), [book, on, today, list]);
  const all = useMemo(() => [...live(book.sessions)].sort((a, b) => b.at - a.at), [book.sessions]); const total = all.filter((s) => !s.part).length; const mins = all.reduce((m, s) => m + s.mins, 0);
  const from = seg === 'week' ? add(today, -dow(today)) : seg === 'month' ? `${today.slice(0, 8)}01` : '0'; const log = all.filter((s) => s.date >= from);
  const nextKind = TREES.find((t) => t.at > total); const kinds = TREES.map((t, i) => ({ ...t, i, n: all.filter((s) => !s.part && s.tree === i).length }));
  const t = nextOf(app); const next = t ? (list.some((p) => p.id === t.subj) ? t.subj : 'own') : 'house';
  useEffect(() => { if (open && !list.some((p) => p.id === open)) setOpen(''); }, [list]);
  const head = html`<div class="page-head"><div><h1>مزرعتي</h1><p>${total ? `${treesCount(total)} من ${duration(mins)} تركيز` : 'كل مادة حقل، وكل جلسة شجرة'}</p></div>${!total && html`<${Btn} kind="go" icon="play" onClick=${() => app.go('today')}>ابدأ جلسة</${Btn}>`}</div>`;
  return html`<${Stage} head=${head} farm=${farm} light=${light} next=${next} sum=${`مزرعتك ${on === today ? 'اليوم' : longDate(on)}: ${sayDay(farm, book, today)}`} open=${open} setOpen=${setOpen} round=${round} again=${again} />
    ${span.days > 0 && html`<${Days} span=${span} at=${at} set=${(n) => setDay(n === span.now ? null : n)} farm=${farm} />`}
    <section class="legend" aria-label="وش معنى كل شي"><ul>${LEGEND.map(([of, name, what]) => html`<li key=${of}><${Look} of=${of} light=${light} round=${round} /><div><strong>${name}</strong><span>${what}</span></div></li>`)}</ul></section>
    <section class="species"><div class="sec-head"><div><h2>أنواع الأشجار</h2><p>${nextKind ? `باقي ${sessionsCount(nextKind.at - total)} وتنفتح ${nextKind.name}` : 'فتحت كل الأنواع'}</p></div></div>
      <ul>${kinds.map((k) => html`<li key=${k.i} class=${total < k.at ? 'locked' : ''}><${Tree} kind=${k.i} size=${96} /><strong>${k.name}</strong><small>${k.home}</small><span>${total < k.at ? `بعد ${k.at} جلسة` : k.n ? treesCount(k.n) : 'ما زرعتها'}</span></li>`)}</ul></section>
    <section class="log"><div class="sec-head"><h2>سجل الجلسات</h2><${Segment} label="المدة" value=${seg} set=${setSeg} options=${[['week', 'هذا الأسبوع'], ['month', 'هذا الشهر'], ['all', 'الكل']]} /></div>${log.length ? html`<ul>${log.slice(0, more).map((s) => html`<li key=${s.id}><button type="button" onClick=${() => app.open('finished', { id: s.id, review: true })}><${Tree} kind=${s.tree} sapling=${!!s.part} size=${48} /><span><strong>${s.title || 'تركيز حر'}</strong><small>${relDay(s.date, today)}، ${hourWords(minuteOfDay(new Date(s.at)))}${s.label ? `، ${s.label}` : ''}${s.part ? '، توقفت قبل النهاية' : ''}</small>${s.note && html`<em>${s.note}</em>`}</span><b>${duration(s.mins)}</b></button></li>`)}</ul>${log.length > more && html`<${Btn} kind="soft" icon="chevron-down" onClick=${() => setMore(more + 40)}>أظهر أكثر</${Btn}>`}`
      : html`<p class="muted">ما فيه جلسات في هذه المدة.</p>`}</section>`;
}
