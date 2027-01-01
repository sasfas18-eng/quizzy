// Today: the hoopoe's news, the day's stations, and the focus timer.
import { html, useEffect, useMemo, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Empty, Icon, IconBtn, STATE_WORD, Segment, Tag, Woven, useApp, useDark, useHold, useNow } from './ui.js';
import { Crest, Gate, Khuzama, Mark, Oasis, Perched, TREES, Tree } from './art.js';
import { SLEEP, WALK, calmMotion, reward, skip, useLife } from './motion.js';
import { add, dayMonth, dayName, daysCount, diff, duration, hijri, hourWords, longDate, relDay, stationsCount, to } from './dates.js';
import { prayers } from './prayers.js';
import { ClassStrip } from './timetable.js';
import { layJob, nextAhead, parseTitles, partOf, state, subjectOf, timeline, titleOf, wallsOn } from './actions.js';
import { MOST, amount, daysFor, dueWords, farWords, handIn, markOf, minutesFor, oneTakes, planWords, spread } from './jobs.js';
import { deadline, subjectIn } from './say.js';
import { dueOf, filesFor, live, subjectsOf, taskId, tasksOf, tasksOn } from './model.js';
import { MODES, isOn, leftOf, minutesOn, running, spentOn } from './timer.js';
import { SOUNDS } from './audio.js';
import { OpenPapers } from './papers.js';
import { isBehind, ofWidget } from './widget.js';

export const WAIT = 'لحظة، أجيب دربك';
export const clockFace = (ms) => { const s = Math.ceil(ms / 1000); const h = Math.floor(s / 3600); const m = Math.floor(s / 60) % 60; return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const hello = (m) => (m >= 240 && m < 720 ? 'صباح الخير' : 'مساء الخير');
// After midnight the student is still in «the night of» the coming day.
const dateLine = (today, minute) => (minute >= 1440 ? `ليلة ${dayName(add(today, 1))}، ${dayMonth(add(today, 1))}` : [longDate(today), hijri(today)].filter(Boolean).join('، '));

// One lecture or task on the road. The round-topped stone is its check box.
export function Station({ t, at = null, late = false }) {
  const app = useApp(); const { book, today } = app;
  const s = subjectOf(book, t.subj); const title = titleOf(book, t); const part = partOf(book, t);
  const on = isOn(book.timer) && book.timer.mode === 'focus' && book.timer.task === t.id;
  const spent = spentOn(book, t.id); const due = t.done ? '' : dueOf(book, t);
  const mark = { rev: 'repeat', fin: 'target' }[t.kind];
  return html`<li class=${`station t${s ? s.tone : 0} ${t.done ? 'done' : ''} ${on ? 'on' : ''}`}>
    <button type="button" class="stone" aria-pressed=${!!t.done} aria-label=${`${t.done ? 'ألغِ إنجاز' : 'خلصت'}${t.kind === 'lec' && t.title ? ` المحاضرة ${t.n + 1}` : ''}: ${title}`} onClick=${(e) => { if (!t.done) reward(e.currentTarget, t.date === today && !tasksOn(book, today).some((x) => !x.done && x.id !== t.id)); app.tick(t.id); }}>${t.done ? html`<${Icon} name="check" size=${20} />` : mark ? html`<${Icon} name=${mark} size=${17} />` : t.kind === 'lec' ? html`<b>${t.n + 1}</b>` : ''}</button>
    <button type="button" class="station-main" onClick=${() => app.open('task', { id: t.id })}>
      <strong>${title}</strong>
      <span class="meta">${at !== null && !t.done && html`<b class="at">${hourWords(at)}</b>`}${s && html`<${Tag} s=${s} />`}<span>${duration(t.mins)}</span>${t.rep && html`<span>${t.rep[0] === 'w' ? 'كل أسبوع' : 'كل يوم'}</span>`}${part && html`<span>${part}</span>`}${due ? html`<span class=${due <= today ? 'was' : ''}>${dueWords(due, today)}</span>` : late && html`<span class="was">كانت ${relDay(t.date, today)}</span>`}${spent > 0 && html`<span>ذاكرت ${duration(spent)}</span>`}${t.note && html`<${Icon} name="notebook-pen" size=${15} />`}${filesFor(book, t).length > 0 && html`<${Icon} name="paperclip" size=${15} />`}</span>
    </button>
    ${!t.done && html`<${IconBtn} icon=${on && running(book.timer) ? 'pause' : 'play'} kind="go" label=${on ? (running(book.timer) ? 'إيقاف مؤقت' : 'كمّل التركيز') : `ابدأ التركيز على ${title}`} onClick=${() => (on ? app.toggle() : app.start('focus', t))} />`}
  </li>`;
}

// A task in the fewest steps: its name, and Enter. «المذاكرة | 45» gives its minutes too, and «واجب الإحصاء تسليمه الخميس ساعتين» or
// «قراءة 60 صفحة تسليمها الخميس» the day it is handed in: then it is spread over the days before that one, and the line says so before
// it is added.
function QuickTask({ date }) {
  const app = useApp(); const { book, today, minute } = app; const [text, setText] = useState(''); const [plain, setPlain] = useState(''); const box = useRef();
  const heard = useMemo(() => {
    const got = text !== plain && deadline(text, today); if (!got) return null;
    const total = got.mins ? Math.min(MOST, Math.max(5, got.mins)) : got.unit ? minutesFor(got.amt, oneTakes(book, got.unit)) : 60; const span = daysFor(book, got.due, today, minute); const parts = spread(total, span, null, got.amt);
    return { ...got, total: parts.reduce((n, p) => n + p.mins, 0), span, parts };
  }, [text, plain, today, book, Math.floor(minute / 15)]);
  const save = (e) => {
    e.preventDefault(); box.current.focus();
    if (heard) {
      const r = layJob(book, { title: heard.title, subj: subjectIn(subjectsOf(book), heard.title), due: heard.due, unit: heard.unit, start: heard.start }, heard.parts, today, minute);
      app.run(r.changes, { label: 'إضافة مهمة', text: r.text }); setText(''); return;
    }
    const [got] = parseTitles(text, 30); if (!got?.title) return;
    app.run([['tasks', { id: taskId(), kind: 'own', subj: '', title: got.title, mins: got.mins, date, at: null, note: '', done: 0, doneOn: null, x: 0 }]], { label: 'إضافة مهمة', text: `أضفتها ${to(relDay(date, today))}` });
    setText('');
  };
  return html`<div class="quick-box"><form class="quick" onSubmit=${save}><input ref=${box} maxlength="180" autocomplete="off" enterkeyhint="done" aria-label=${`مهمة سريعة ${relDay(date, today)}`} placeholder=${+date.slice(8) % 2 ? 'مثال: واجب تسليمه الخميس ساعتين' : 'مثال: قراءة 60 صفحة تسليمها الخميس'} value=${text} onInput=${(e) => setText(e.target.value)} />
    <button type="submit" class="icon-btn" aria-label="أضفها" title="أضفها" disabled=${!text.trim()}><${Icon} name="plus" /></button></form>
    <div aria-live="polite">${heard && html`<div class="heard"><p><b>${[dueWords(heard.due, today), heard.unit && amount(heard.amt, heard.unit), heard.mins && duration(heard.total)].filter(Boolean).join('، ')}.</b> ${planWords(heard.parts, heard.due, today, heard.span.why, heard.unit)}${heard.mins ? '' : heard.unit ? ` حسبتها ${duration(heard.total)}، وتقدر تكتب وقتك مثل «ساعتين».` : ' حسبتها ساعة، وإذا هي أكثر اكتب مثلًا «3 ساعات».'}</p><button type="button" class="chip" onClick=${() => { setPlain(text); box.current.focus(); }}>لا، مهمة عادية</button></div>`}</div></div>`;
}

export function DayStations({ date, head = true }) {
  const app = useApp(); const { book, today, look } = app;
  const tasks = tasksOn(book, date);
  const open = tasks.filter((t) => !t.done); const done = tasks.filter((t) => t.done);
  const info = look.all[diff(today, date)] || null;
  const exams = subjectsOf(book).filter((s) => s.exam === date); const dues = info?.dues || [];
  const times = book.prefs.times && date >= today ? new Map(timeline(open, book.prefs, date === today ? Math.ceil(app.minute / 5) * 5 : null, wallsOn(book, date)).map((x) => [x.t.id, x.at])) : null;
  if (times) open.sort((a, b) => (times.get(a.id) ?? 9999) - (times.get(b.id) ?? 9999));
  // With times shown, the prayers stand between the stations they part.
  const timed = times ? open.filter((t) => times.get(t.id) !== null && times.get(t.id) !== undefined) : [];
  const calls = timed.length ? prayers(book.prefs.city, date).filter(([, at]) => at >= times.get(timed[0].id) - 40 && at <= times.get(timed[timed.length - 1].id) + timed[timed.length - 1].mins + 10) : [];
  const rows = [...open.map((t) => ({ t, at: times ? times.get(t.id) ?? 9999 : 0 })), ...calls.map(([name, at]) => ({ name, at }))];
  if (calls.length) rows.sort((a, b) => a.at - b.at);
  const total = tasks.reduce((m, t) => m + t.mins, 0); const got = done.reduce((m, t) => m + t.mins, 0);
  const late = date === today ? look.late : []; const missed = late.some((t) => t.kind !== 'own'); const ahead = date === today && nextAhead(book, today); // something to get ahead with
  return html`<section class="day-list" aria-labelledby="day-h">
    ${head && html`<div class="sec-head"><div><h2 id="day-h">${date === today ? 'محطات اليوم' : `محطات ${relDay(date, today)}`}</h2>
        <p>${tasks.length ? html`${done.length ? `خلصت ${done.length} من ${tasks.length}، ${duration(got)} من ${duration(total)}` : `${stationsCount(tasks.length)}، ${duration(total)}`}${info && info.mins && open.length ? html` <span class=${`state ${state(info.ratio)}`}>${STATE_WORD[state(info.ratio)]}</span>` : ''}` : date === today ? longDate(date) : dayMonth(date)}</p></div>
      <div class="sec-acts"><${IconBtn} icon="clock" label=${book.prefs.times ? 'أخفِ الأوقات' : 'أظهر وقت كل محطة'} aria-pressed=${book.prefs.times} onClick=${() => app.run([], { prefs: { times: !book.prefs.times } })} /><${Btn} kind="soft add" icon="plus" aria-label="أضف مهمة" onClick=${() => app.open('task', { date })}>أضف مهمة</${Btn}></div></div>
      ${tasks.length > 0 && html`<${Woven} value=${got} max=${total} label="إنجاز اليوم" />`}<${ClassStrip} date=${date} />`}
    ${late.length > 0 && html`<div class=${`late ${missed ? '' : 'own'}`}><div class="late-head"><h3>${missed ? 'فاتتك من قبل' : 'باقية من قبل'}</h3><${Btn} kind="soft" icon=${missed ? 'split' : 'calendar-days'} onClick=${app.catchUp}>${missed ? 'وزّعها على أيامي' : 'انقلها لليوم'}</${Btn}></div>
      <p>إذا خلصت شيئًا منها ونسيت تأشّره، أشّره الآن${missed ? ' قبل التوزيع' : ''}.</p>
      <ul class="stations">${late.slice(0, 12).map((t) => html`<${Station} key=${t.id} t=${t} late />`)}</ul>${late.length > 12 && html`<p>و${late.length - 12} غيرها.</p>`}</div>`}
    <ul class="stations">${rows.map(({ t, name, at }) => (t ? html`<${Station} key=${t.id} t=${t} at=${times ? times.get(t.id) ?? null : t.at} />` : html`<li key=${name} class="call"><span>${name}</span><b>${hourWords(at)}</b></li>`))}${done.map((t) => html`<${Station} key=${t.id} t=${t} />`)}</ul>
    ${exams.map((s) => html`<div key=${s.id} class="end gate-end"><${Gate} size=${64} open /><div><h3>اختبار ${s.name}</h3><p>${s.examAt !== null ? `الساعة ${hourWords(s.examAt)}` : 'بوابة اليوم'}</p></div></div>`)}
    ${dues.map((j) => html`<div key=${j.id} class="end hand-end"><i aria-hidden="true"><${Icon} name=${markOf([j])} size=${26} /></i><div><h3>${handIn([j])}</h3><p>${farWords(j)}${j.open.length ? '' : date === today ? '. باقي تسلّمها' : ' قبل يومها'}</p></div></div>`)}
    ${tasks.length > 0 && !open.length && !exams.length && html`<div class="end"><${Oasis} size=${60} /><div><h3>وصلت الواحة</h3><p>${date === today ? 'خلصت كل محطات اليوم. ارتاح.' : 'هذا اليوم خالص.'}</p></div>${ahead && html`<${Btn} kind="soft" icon="plus" onClick=${app.ahead}>استبق بمحطة</${Btn}>`}</div>`}
    ${!tasks.length && !late.length && !exams.length && !dues.length && html`<${Empty} art=${html`<${Oasis} size=${88} />`} title=${info?.off ? 'يوم راحة' : 'ما فيه محطات'} act=${ahead ? html`<div class="acts"><${Btn} kind="pri" icon="plus" onClick=${app.ahead}>استبق بمحطة</${Btn}></div>` : !subjectsOf(book).length && html`<div class="acts"><${Btn} kind="pri" icon="route" onClick=${() => app.open('builder')}>أضف مادة</${Btn}></div>`}>${ahead ? `ارتاح، أو خذ محطة من ${relDay(ahead.date, today)}.` : date === today ? 'اكتب مهمة تخلّصها اليوم، أو أضف مادة وأوزّع لك محاضراتها.' : 'اكتب له مهمة، أو انقل له محطة من يوم مزدحم.'}</${Empty}>`}
    ${date >= today && html`<${QuickTask} key=${date} date=${date} />`}
  </section>`;
}

const ART = { lake: ['img/grove.webp', 'بحيرة وسط الأشجار وأرنب يقرأ'], night: ['img/night.webp', 'البحيرة نفسها في الليل'] };
export function useScene() {
  const { scene } = useApp().book.prefs; const dark = useDark();
  return ART[scene === 'night' || dark ? 'night' : 'lake'];
}

// He goes through the session with the student, one small hop after another, as far as the bar under him is woven.
// In a break he naps.
const HOPS = 40;
function Walker({ part, on, nap }) {
  const box = useRef(); const was = useRef({ on, at: 0 }); const at = nap ? 0 : Math.floor(part * HOPS + 1e-6) / HOPS;
  useLife(box, nap ? SLEEP : WALK, nap ? { gap: [3900, 5200], first: 400 } : { gap: [5000, 12000], first: 2400 });
  useEffect(() => { const old = was.current; was.current = { on, at }; if (on && !nap && (!old.on || at > old.at)) skip(box.current, old.on ? 7 : 13); }, [on, at]);
  return html`<svg class="hoopoe walker" ref=${box} viewBox="0 0 120 120" aria-hidden="true" style=${{ insetInlineStart: `calc((100% - var(--w)) * ${at})` }}><g transform="matrix(-1 0 0 1 120 0)"><${Perched} asleep=${nap} /></g></svg>`;
}

// How far one tap moves each length, and where it stops.
const DIAL = { focus: [5, 180], short: [1, 60], long: [5, 60] };
function TimerFace({ big = false }) {
  const app = useApp(); const { book, today } = app; const t = isOn(book.timer) ? book.timer : null;
  const [mode, setMode] = useState('focus');
  const now = useNow(running(t));
  const m = t ? t.mode : mode;
  const left = t ? leftOf(t, now) : book.prefs[m] * 6e4;
  const open = [...app.look.late, ...tasksOn(book, today)].filter((x) => !x.done);
  const far = book.tasks[app.chosen]; if (far && !far.x && !far.done && !open.some((x) => x.id === far.id)) open.push(far); // a lecture of a later day, picked from its window or the widget
  const chosen = t ? book.tasks[t.task] : app.chosen === 'free' ? null : open.find((x) => x.id === app.chosen) || open[0] || null;
  const total = t ? t.length * 6e4 : left; const named = (x) => { const s = subjectOf(book, x.subj); return `${s ? `${s.name}: ` : ''}${titleOf(book, x)}`; };
  const [step, most] = DIAL[m]; const mins = book.prefs[m]; const [said, setSaid] = useState('');
  const turn = (to) => { const v = Math.min(most, Math.max(step, to)); app.store.apply([], { prefs: { [m]: v } }); setSaid(duration(v)); };
  const begin = () => app.start(m, m === 'focus' ? chosen : null);
  // The space bar starts and stops it, when nothing else on the page is waiting for a key.
  useEffect(() => {
    const key = (e) => {
      const at = e.target;
      if (e.key !== ' ' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || big !== app.focus || document.querySelector('dialog[open]')) return;
      if (at !== document.body && at.id !== 'main' && !at.classList?.contains('focus-view')) return;
      e.preventDefault(); if (t) app.toggle(); else begin();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  return html`<div class=${`face ${big ? 'big' : ''} ${m}`}>
    ${!t && html`<${Segment} label="نوع الجلسة" value=${mode} set=${setMode} options=${[['focus', 'تركيز'], ['short', 'استراحة'], ['long', 'استراحة طويلة']]} />`}
    ${t && html`<p class="face-mode">${MODES[m]}${ofWidget(t) ? ' من الودجت' : ''}${running(t) ? '' : '، متوقف مؤقتًا'}</p>`}
    <div class=${`knob ${t ? '' : 'idle'} ${left >= 36e5 ? 'hours' : ''}`}>
      ${!t && html`<${IconBtn} icon="plus" label=${`زد مدة ${MODES[m]}`} disabled=${mins >= most} onClick=${() => turn(Math.floor(mins / step) * step + step)} />`}
      <div class="time" role="timer" aria-label=${`باقي ${duration(Math.ceil(left / 6e4))}`}>${clockFace(left)}</div>
      ${!t && html`<${IconBtn} icon="minus" label=${`نقّص مدة ${MODES[m]}`} disabled=${mins <= step} onClick=${() => turn(Math.ceil(mins / step) * step - step)} /><span class="sr" role="status">${said}</span>`}
    </div>
    <div class="march"><${Walker} part=${(total - left) / total} on=${running(t)} nap=${!!t && m !== 'focus'} /><${Woven} tone="focus" value=${Math.round((total - left) / 1000)} max=${Math.round(total / 1000)} label="ما مضى من الجلسة" /></div>
    ${m === 'focus' && (t ? html`<p class="face-task">${chosen ? named(chosen) : 'تركيز حر'}</p>`
      : html`<label class="pick" for=${`pick${big}`}><span>على</span><select id=${`pick${big}`} value=${chosen?.id || 'free'} onChange=${(e) => app.choose(e.target.value)}>${open.map((x) => html`<option key=${x.id} value=${x.id}>${named(x)}</option>`)}<option value="free">تركيز حر</option></select></label>`)}
    ${m === 'focus' && chosen && html`<${OpenPapers} t=${chosen} />`}
    <div class="face-acts">
      ${!t && html`<${Btn} kind="go lg" icon="play" title="أو اضغط مفتاح المسافة" onClick=${begin}>${m === 'focus' ? 'ابدأ التركيز' : 'ابدأ الاستراحة'}</${Btn}>`}
      ${t && html`<${Btn} kind="go lg" icon=${running(t) ? 'pause' : 'play'} onClick=${app.toggle}>${running(t) ? 'وقّف مؤقتًا' : 'كمّل'}</${Btn}><${Btn} kind="soft lg" icon="square" onClick=${app.stop}>${m === 'focus' ? 'أنهِ الجلسة' : 'أنهِ الاستراحة'}</${Btn}>`}
    </div>
  </div>`;
}

function SoundPicker() {
  const app = useApp();
  return html`<div class="sounds"><div class="chips" role="group" aria-label="صوت الخلفية">${Object.entries(SOUNDS).map(([k, name]) => html`<button key=${k} type="button" class="chip" aria-pressed=${app.sound?.kind === k} onClick=${() => app.hear(app.sound?.kind === k ? null : k)}>${name}</button>`)}</div>
    ${app.sound && html`<label class="vol"><${Icon} name="volume-2" size=${18} /><input type="range" min="0" max="1" step="0.05" aria-label="مستوى الصوت" value=${app.sound.volume} onInput=${(e) => app.hear(app.sound.kind, +e.target.value)} /></label>`}</div>`;
}

export function TimerCard() {
  const app = useApp(); const { book, today } = app; const scene = useScene();
  const total = live(book.sessions).filter((s) => !s.part).length;
  const mins = minutesOn(book, today); const goal = book.prefs.goal;
  return html`<section class="timer-card" aria-label="مؤقت التركيز">
    <div class="scene-img"><img src=${scene[0]} alt="" width="2172" height="724" decoding="async" />
      <${IconBtn} icon="maximize" label="وضع التركيز الكامل" kind="on-img" onClick=${() => app.setFocus(true)} /></div>
    <${TimerFace} />
    <${SoundPicker} />
    <div class="seedlings"><span>الشجرة الجاية</span><div class="tree-pick" role="group" aria-label="اختر الشجرة">${TREES.map((x, i) => { const locked = total < x.at; return html`<button key=${i} type="button" aria-pressed=${book.prefs.tree === i} disabled=${locked} aria-label=${locked ? `${x.name}: تنفتح بعد ${x.at} جلسة` : x.name} title=${locked ? `${x.name}: بعد ${x.at} جلسة` : x.name} onClick=${() => app.run([], { prefs: { tree: i } })}><${Tree} kind=${i} size=${40} />${locked && html`<${Icon} name="lock" size=${14} />`}</button>`; })}</div></div>
    <div class="goal"><div><b>${duration(mins)}</b><span>من هدف ${duration(goal)}</span></div><${Woven} value=${mins} max=${goal} label="هدف اليوم" /></div>
  </section>`;
}

// Where the student has the iPad's widget: that it is linked, what it has of the schedule, and the way to send it over now.
function WidgetCard() {
  const app = useApp(); const { link } = app.store; if (!link) return null;
  const filled = subjectsOf(app.book).length > 0 || tasksOf(app.book).some((t) => !t.done); const behind = filled && isBehind(link, link.given, Date.now());
  return html`<section class="widget-card" aria-labelledby="widget-h">
    <${Mark} size=${46} />
    <div><h2 id="widget-h">ودجت الآيباد <span class="linked"><${Icon} name="check" size=${15} />مربوط</span></h2>
      <p>${!filled ? 'ينتظر محاضراتك ومهامك. أضفها وتطلع فيه.' : behind ? 'تغيّر جدولك، والودجت باقي على القديم.' : 'جدولك يوصله لحاله كل فجر.'} واضغط المؤقت فيه تكمّل الجلسة هنا.</p></div>
    ${filled ? html`<a class=${`btn ${behind ? 'go' : 'soft'}`} href=${link.refresh} target="_blank" rel="noopener"><${Icon} name="refresh-cw" /><span>حدّث الودجت</span></a>` : html`<${Btn} kind="soft" icon="plus" onClick=${() => app.open('builder')}>أضف موادي</${Btn}>`}
  </section>`;
}

export function FocusView() {
  const app = useApp(); const scene = useScene(); const box = useRef(); const last = useRef(null);
  useEffect(() => {
    last.current = document.activeElement; box.current.focus();
    let lock = null; navigator.wakeLock?.request?.('screen').then((l) => { lock = l; }).catch(() => {});
    const esc = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) app.setFocus(false); };
    addEventListener('keydown', esc);
    return () => { removeEventListener('keydown', esc); lock?.release?.().catch(() => {}); last.current?.focus?.(); };
  }, []);
  useHold();
  return html`<div class="focus-view" ref=${box} tabindex="-1" role="dialog" aria-modal="true" aria-label="وضع التركيز">
    <img class="focus-bg" src=${scene[0]} alt="" />
    <${IconBtn} icon="minimize" label="اخرج من وضع التركيز" kind="on-img" onClick=${() => app.setFocus(false)} />
    <div class="focus-panel"><${TimerFace} big /><${SoundPicker} /></div>
  </div>`;
}

export function Today() {
  const app = useApp(); const { book, today, minute, look } = app; const { news, week } = look;
  const [day, setDay] = useState(today);
  useEffect(() => setDay(today), [today]);
  const list = useRef();
  const pick = (d) => { setDay(d); if (innerWidth < 900) list.current?.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'start' }); };
  const next = subjectsOf(book).filter((s) => s.exam && s.exam >= today).slice(0, 4);
  if (app.waiting) return html`<section class="hero calm"><div class="field-bg"><${Khuzama} /></div><div class="hero-in"><div class="words" role="status"><p class="greet">${hello(minute)}</p><h1>${WAIT}</h1><p class="lead">أفتح لك موادك المحفوظة في حسابك.</p></div>
    <div class="crest-box"><${Crest} days=${week} today=${today} picked=${null} pick=${() => {}} folded /></div></div></section>`;
  return html`<section class=${`hero ${news.mood}`}>
    <div class="field-bg"><${Khuzama} /></div>
    <div class="hero-in">
      <div class="words"><p class="greet">${hello(minute)} يا ${book.prefs.name}، ${dateLine(today, minute)}</p>
        <h1>${news.title}</h1><p class="lead">${news.text}</p>
        <div class="acts">${news.act && html`<${Btn} kind="go lg" onClick=${() => app.act(news.act)}>${news.act[1]}</${Btn}>`}${news.also && html`<${Btn} kind="glass lg" onClick=${() => app.act(news.also)}>${news.also[1]}</${Btn}>`}</div>
        ${news.id === 'hello' && html`<div class="also"><button type="button" class="more" onClick=${app.example}><${Icon} name="eye" size=${18} />شوف مثال</button><button type="button" class="more" onClick=${() => app.open('settings', { at: 'data' })}><${Icon} name="upload" size=${18} />انقل بياناتي من موقعي الأول</button></div>`}
      </div>
      <div class="crest-box"><${Crest} days=${week} today=${today} picked=${day === today ? null : day} pick=${pick} mood=${news.mood} news=${news.id} /></div>
    </div>
  </section>
  <div class=${`cols ${isOn(book.timer) ? 'timing' : ''}`}>
    <div class="col-main" ref=${list}>
      ${day !== today && html`<${Btn} kind="soft back" icon="arrow-right" onClick=${() => setDay(today)}>رجوع لليوم</${Btn}>`}
      <${DayStations} date=${day} />
    </div>
    <aside class="col-side"><${WidgetCard} /><${TimerCard} /></aside>
    ${next.length > 0 && html`<section class="gates" aria-labelledby="gates-h"><h2 id="gates-h">البوابات الجاية</h2><ul>${next.map((s) => html`<li key=${s.id}><button type="button" onClick=${() => app.open('subject', { id: s.id })}><${Gate} size=${44} open=${s.exam === today} /><span><strong>${s.name}</strong><small>${longDate(s.exam)}</small></span><b>${s.exam === today ? 'اليوم' : daysCount(diff(today, s.exam))}</b></button></li>`)}</ul></section>`}
  </div>`;
}
