// «دوامي» on the page: the day's classes over its stations, and the window in which they are entered and the absences counted.
import { html, useEffect, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Dialog, Field, Icon, IconBtn, Segment, Stepper, Tag, Woven, useApp } from './ui.js';
import { Hoopoe } from './art.js';
import { DAYS, DAYS_SHORT, clock, dow, duration, hourWords, parseClock, relDay } from './dates.js';
import * as A from './actions.js';
import * as K from './classes.js';
import * as M from './model.js';
import { aiTrouble, useEye } from './eye.js';

const toneOf = (book, c) => M.subjectsOf(book).find((s) => M.sameName(s.name, c.name))?.tone ?? c.tone;

// The classes of a day, one short line each. «غبت» is there for a day that has come. Once the last one of today is over they fold
// into one line, and make room for the stations.
export function ClassStrip({ date }) {
  const app = useApp(); const { book, today, minute } = app; const [unfold, setUnfold] = useState(false); const list = M.classesOf(book, dow(date)); if (!list.length) return null;
  const over = date === today && list.every((c) => minute >= c.to); const folded = over && !unfold;
  const due = date === today ? K.lecturesDue(book, today, A.nextEnd(book, today)) : 0;
  const miss = (c) => {
    const on = K.wasMissed(book, c, date); const changes = K.toggleMissed(book, c, date); const left = K.courseOf(M.withChanges(book, changes), c.name);
    app.run(changes, { label: `غياب ${c.name}`, text: on ? `شلت غيابك عن ${c.name}` : `سجّلت غيابك عن ${c.name}. ${K.leftWords(left)}` });
  };
  return html`<section class="classes" aria-labelledby="classes-h"><div class="classes-top"><h3 id="classes-h">${over ? 'دوامك اليوم خلص' : date === today ? 'دوامك اليوم' : `دوامك ${relDay(date, today)}`}</h3><div class="sec-acts">${over && html`<${IconBtn} icon="chevron-down" size=${18} label="محاضرات اليوم وغيابها" aria-expanded=${!folded} onClick=${() => setUnfold(!unfold)} />`}<${IconBtn} icon="pencil" size=${17} label="عدّل دوامي" onClick=${() => app.open('classes')} /></div></div>
    ${!folded && html`<ul>${list.map((c) => {
      const gone = K.wasMissed(book, c, date); const past = date < today || (date === today && minute >= c.to); const now = date === today && minute >= c.from && minute < c.to; const o = K.courseOf(book, c.name); const near = o && K.stateOfAbsence(o) !== 'calm';
      return html`<li key=${c.id} class=${`t${toneOf(book, c)} ${gone ? 'gone' : past ? 'past' : now ? 'now' : ''}`}><b>${hourWords(c.from)}</b><span><strong>${c.name}</strong>${(c.place || now || near) && html`<small>${[now && 'الآن', c.place, near && K.leftWords(o)].filter(Boolean).join('، ')}</small>`}</span>
        ${date <= today && html`<button type="button" class="chip" aria-pressed=${gone} aria-label=${`غبت عن ${c.name} ${hourWords(c.from)}`} onClick=${() => miss(c)}>غبت</button>`}</li>`; })}</ul>`}
    ${due > 0 && html`<button type="button" class="more" onClick=${() => app.open('builder', { fill: true })}><${Icon} name="route" size=${18} />وزّع محاضرات ${K.weekWord(today)} (${due})</button>`}
  </section>`;
}

// One class: a line that says it, and opens to be changed.
function ClassLine({ r, set, drop, open, toggle, wrong, clash }) {
  const id = `k-${r.key}`; const who = r.name.trim() || 'المادة'; const up = (o) => set({ ...r, ...o });
  const start = (v) => { const from = parseClock(v); if (from !== null) up({ from, to: Math.min(1439, from + Math.max(5, r.to - r.from)) }); }; // it stays as long as it was
  const end = (v) => { const to = parseClock(v); if (to !== null) up({ to: to || 1440 }); };
  if (!open && !wrong) return html`<li class=${`class-line t${r.tone}`}><button type="button" class="class-is" aria-expanded="false" onClick=${toggle}><strong>${r.name}</strong><span>${K.daysWords(r.days)}</span><small>${hourWords(r.from)} إلى ${hourWords(r.to)}${r.place ? `، ${r.place}` : ''}</small><${Icon} name="pencil" size=${17} /></button>${clash && html`<p class="hint">${clash}</p>`}</li>`;
  return html`<li class=${`class-line open t${r.tone}`}><fieldset><legend class="sr">${who}</legend>
    <div class="draft-top"><button type="button" class="dot-pick" aria-label=${`غيّر لون ${who}`} title="غيّر اللون" onClick=${() => up({ tone: (r.tone + 1) % M.TONES })}></button>
      <input id=${`${id}-name`} class="name-in" aria-label="اسم المادة" placeholder="اسم المادة" maxlength="80" enterkeyhint="done" value=${r.name} onInput=${(e) => up({ name: e.target.value })} onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }} />
      <${IconBtn} icon="trash-2" label=${`شيل ${who}`} onClick=${drop} /></div>
    <div class="seven" role="group" aria-label=${`أيام ${who}`}>${DAYS_SHORT.map((n, d) => html`<button key=${n} type="button" class="chip" aria-pressed=${r.days.includes(d)} onClick=${() => up({ days: r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d].sort() })}>${n}</button>`)}</div>
    <div class="class-time"><${Field} id=${`${id}-from`} label="من"><input id=${`${id}-from`} type="time" value=${clock(r.from)} onInput=${(e) => start(e.target.value)} /></${Field}><${Field} id=${`${id}-to`} label="إلى"><input id=${`${id}-to`} type="time" value=${clock(r.to)} onInput=${(e) => end(e.target.value)} /></${Field}><${Field} id=${`${id}-place`} label="القاعة (اختياري)"><input id=${`${id}-place`} maxlength="60" value=${r.place} onInput=${(e) => up({ place: e.target.value })} /></${Field}></div>
    ${wrong ? html`<p class="err" role="alert">${wrong}</p>` : clash && html`<p class="hint">${clash}</p>`}
  </fieldset></li>`;
}

// The week as it stands: each day, its classes, and how long they take.
function ClassWeek({ rows }) {
  const list = rows.filter((r) => r.name.trim() && r.days.length && r.to > r.from);
  if (!list.length) return html`<div class="build-wait"><${Hoopoe} size=${110} /><p>اكتب محاضراتك الثابتة مرة وحدة، ويطلع لك دوام كل يوم في صفحة اليوم.</p></div>`;
  return html`<ol class="week-plan">${DAYS.map((name, d) => { const day = list.filter((r) => r.days.includes(d)).sort((a, b) => a.from - b.from); const mins = M.inClass(day, 0, 1440); return (day.length > 0 || d < 5) && html`<li key=${name} class=${day.length ? '' : 'none'}><b>${name}</b><span>${day.map((r) => html`<${Tag} key=${r.key} s=${r}>${hourWords(r.from)} ${r.name.trim()}</${Tag}>`)}${!day.length && html`<small>بدون محاضرات</small>`}</span>${mins > 0 && html`<small>${duration(mins)}</small>`}</li>`; })}</ol>`;
}

function Absences() {
  const app = useApp(); const { book } = app; const list = K.courses(book); const { absent, weeks } = book.prefs;
  const set = (c, more) => app.store.apply(K.countMissed(c, more));
  return html`<div class="absences"><ul>${list.map((c) => { const st = K.stateOfAbsence(c); return html`<li key=${c.name} class=${st}><div><${Tag} s=${{ tone: toneOf(book, c) }}>${c.name}</${Tag}><b>${K.leftWords(c)}</b></div>
      <div class="absent-bar"><${Woven} value=${Math.max(0, c.most - Math.max(0, c.left))} max=${Math.max(1, c.most)} label=${`غياب ${c.name}`} /><small>الحد ${c.most}</small></div>
      <div class="stepper" role="group" aria-label=${`غياب ${c.name}`}><button type="button" aria-label=${`زد غياب ${c.name}`} onClick=${() => set(c, true)}><${Icon} name="plus" size=${18} /></button><output>${K.absentWords(c)}</output><button type="button" aria-label=${`نقّص غياب ${c.name}`} disabled=${!c.count} onClick=${() => set(c, false)}><${Icon} name="minus" size=${18} /></button></div></li>`; })}</ul>
    <div class="draft-grid"><div class="field"><span class="lbl">الحرمان بعد</span><${Stepper} label="نسبة الحرمان" value=${absent} set=${(v) => app.store.apply([], { prefs: { absent: v } })} min=${5} max=${60} step=${5} unit="%" /></div><div class="field"><span class="lbl">أسابيع الترم</span><${Stepper} label="أسابيع الترم" value=${weeks} set=${(v) => app.store.apply([], { prefs: { weeks: v } })} min=${1} max=${40} /></div></div>
    <p class="muted">أحسبها لك تقدير من دوامك: ${absent}% من محاضرات ${weeks} أسبوع. غيّر الرقمين إذا جامعتك تختلف، والغياب بعذر لا تحسبه.</p></div>`;
}

export function Classes({ at = 'week' }) {
  const app = useApp(); const { book, today, minute, kept } = app; const saved = K.classRows(book); const has = saved.length > 0;
  const fresh = (rows) => K.blankClass(A.freshTone(book, rows), [...rows].reverse().find((r) => r.name.trim()));
  const [tab, setTab] = useState(has ? at : 'week'); const [rows, setRows] = useState(() => kept.classes || (has ? saved : [fresh([])])); const [open, setOpen] = useState(() => (has && !kept.classes ? '' : rows[rows.length - 1]?.key));
  const [cap, setCap] = useState(null); const [tried, setTried] = useState(false);
  const eye = useEye(); const [reading, setReading] = useState(false); const [trouble, setTrouble] = useState(''); const photo = useRef();
  const written = rows.filter(K.isWrittenClass); const wrong = written.map(K.classProblem); const changes = K.classChanges(book, written);
  const none = !written.length && !has; // nothing typed yet, and nothing to take away
  useEffect(() => { kept.classes = changes.length ? rows : null; }, [rows]); // what was typed is still there when the window opens again
  const easy = K.lighter(written.filter((r, i) => !wrong[i]), book.prefs);
  const look = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return; setReading(true); setTrouble('');
    try {
      const out = await eye.json(K.PHOTO, { images: f, cache: false });
      const got = K.photoRows(out, (name, tones) => M.subjectsOf(book).find((s) => M.sameName(s.name, name))?.tone ?? A.freshTone(book, tones));
      if (got.length) { setRows((l) => [...l.filter((r) => K.isWrittenClass(r) && !got.some((g) => M.sameName(g.name, r.name) && g.from === r.from && g.days.some((d) => r.days.includes(d)))), ...got]); setOpen(''); } else setTrouble('ما لقيت محاضرات في الصورة. جرّب صورة أوضح.');
    } catch (err) { setTrouble(aiTrouble(err)); }
    setReading(false);
  };
  const plan = (c) => A.replan(book, today, minute, { also: c, prefs: cap ? { cap } : null });
  const save = () => {
    setTried(true); if (!rows.length && none) { setRows([fresh([])]); return; } if (none || wrong.some(Boolean)) { setTimeout(() => document.querySelector('.class-lines .err')?.scrollIntoView({ block: 'center' }), 0); return; }
    kept.classes = null; if (changes.length || cap) app.run(plan(changes).changes, { prefs: cap ? { cap } : null, label: 'دوامي', text: written.length ? 'حفظت دوامك' : 'مسحت دوامك' });
    app.close();
  };
  const wipe = () => { kept.classes = null; app.run(plan(K.clearClasses(book)).changes, { label: 'مسح دوامي', text: 'مسحت دوامك وغيابه' }); app.close(); };
  return html`<${Dialog} size="wide" title="دوامي" sub="محاضراتك الثابتة كل أسبوع. اكتبها مرة وحدة، والمذاكرة تمشي حولها" onClose=${app.close}
    foot=${tab === 'week' ? html`<${Btn} kind="go lg" icon="check" onClick=${save}>احفظ دوامي</${Btn}>${has && html`<${Btn} kind="danger" icon="trash-2" onClick=${wipe}>ترم جديد؟ امسحه</${Btn}>`}` : html`<${Btn} kind="go lg" onClick=${app.close}>تمام</${Btn}>`}>
    ${has && html`<${Segment} label="وش تبي تشوف؟" value=${tab} set=${setTab} options=${[['week', 'الجدول'], ['absent', 'غيابي']]} />`}
    ${tab === 'absent' ? html`<${Absences} />` : html`<div class="builder"><div class="build-form">
      ${eye && html`<div class="paste"><div class="acts"><${Btn} kind=${has ? 'soft' : 'pri'} icon="image" disabled=${reading} onClick=${() => photo.current.click()}>${reading ? 'أقرأ الصورة' : 'صورة جدولي'}</${Btn}><input ref=${photo} type="file" accept="image/*" class="sr" tabindex="-1" aria-label="صورة جدول المحاضرات" onChange=${look} /></div><small class="muted">صوّر جدولك من موقع الجامعة، وClaude يعبّيه وأنت تراجعه. تُحسب من استخدامك.</small>${trouble && html`<p class="err" role="alert">${trouble}</p>`}</div>`}
      <ul class="class-lines">${rows.map((r) => { const i = written.indexOf(r); return html`<${ClassLine} key=${r.key} r=${r} open=${open === r.key || (!r.name.trim() && !r.id)} toggle=${() => setOpen(r.key)} wrong=${tried && (i >= 0 ? wrong[i] : none && r === rows[0] && 'اكتب اسم المادة.')} clash=${K.clashOf(written, r)} set=${(n) => setRows((l) => l.map((x) => (x.key === r.key ? n : x)))} drop=${() => setRows((l) => l.filter((x) => x.key !== r.key))} />`; })}</ul>
      <${Btn} kind="soft wide" icon="plus" onClick=${() => { const n = fresh(rows); setRows([...rows, n]); setOpen(n.key); setTimeout(() => { const e = document.getElementById(`k-${n.key}-name`); if (e && !e.value) e.focus(); }, 40); }}>${rows.length ? 'محاضرة ثانية' : 'أضف محاضرة'}</${Btn}>
    </div><div class="build-view"><${ClassWeek} rows=${rows} />
      ${(easy || cap) && html`<div class="lighter"><p>${cap ? 'خفّفت مذاكرة الأيام اللي دوامها طويل. احفظ وأوزّع محاضراتك عليها.' : `دوام ${K.daysWords(easy.days)} طويل. أخفّف مذاكرته إلى ${duration(Math.max(...easy.days.map((d) => easy.cap[d])))}؟`}</p><div class="chips"><button type="button" class="chip" aria-pressed=${!!cap} onClick=${() => setCap(cap ? null : easy.cap)}>${cap ? 'رجّعها' : 'خفّفها'}</button></div></div>`}</div></div>`}
  </${Dialog}>`;
}
