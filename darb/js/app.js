// The page itself: where the student is, what is open, the running timer, and what each tap does.
import { html, render, useCallback, useEffect, useErrorBoundary, useMemo, useRef, useState } from './vendor/htm-preact.js';
import { App, Btn, Empty, Icon, IconBtn, Toasts, useDark, useNow } from './ui.js';
import { Hoopoe } from './art.js';
import { Mark, Name } from './logo.js';
import { createStore } from './store.js';
import { duration, relDay } from './dates.js';
import { aboutLecture, catchUp, dropTask, glance, momentOf, nextAhead, outlook, peakOf, rate, rateWords, replan, slide, subjectOf, takeAhead, titleOf, toggleLecture, toggleTask, horizon } from './actions.js';
import { amount, doneWords, finishAll, leftWords, nameOf } from './jobs.js';
import { HUSH, KINDS, LEVELS, clean, forecast, jobOf, weekDone, withChanges } from './model.js';
import { KEEP_FROM, MODES, dayNow, isOn, isOver, leftOf, newTimer, nextBreak, pause, resume, running, sessionOf } from './timer.js';
import { chime, playSound, setVolume, stopSound, wake } from './audio.js';
import { Today, FocusView, WAIT, clockFace } from './today.js';
import { Path } from './path.js';
import { Cards } from './cards.js';
import { Farm } from './farm.js';
import { Stats } from './stats.js';
import { DIALOGS } from './dialogs.js';
import { Reader } from './reader.js';
import { send, useSending } from './shelf.js';
import { apart, filesCount } from './lecfiles.js';
import { clearExample, exampleChanges, hasExample, leftOver } from './example.js';
import { readyToSave, saveFile, saved } from './files.js';
import { plainColours } from './colours.js';
import { answerTo, askedBy, feedOf, ofWidget, timerOf } from './widget.js';

const store = createStore();
const ROUTES = [['today', 'اليوم', 'house', Today], ['path', 'الدرب', 'route', Path], ['cards', 'البطاقات', 'layers', Cards], ['farm', 'مزرعتي', 'tree-palm', Farm], ['stats', 'إحصائياتي', 'chart-no-axes-column', Stats]];
const readRoute = () => { const h = location.hash.slice(1); return h === 'plans' ? 'path' : h === 'forest' ? 'farm' : ROUTES.some((r) => r[0] === h) ? h : 'today'; };
export const kept = { builder: null, card: null }; // what was being typed, kept if a dialog closes by accident

// The book as it stands on this day: what was missed of a subject without an exam has moved on by itself, and nothing stays of
// an example that was cleared. It is worked out from what is kept, on every device alike, and written down only with the
// student's next change.
const stand = { of: null, today: '', moved: [], book: null };
function bookOn(today) {
  const { book } = store;
  if (stand.of !== book || stand.today !== today) { const left = leftOver(book); const moved = [...left, ...slide(withChanges(book, left), today)]; Object.assign(stand, { of: book, today, moved, book: moved.length ? withChanges(book, moved) : book }); }
  return stand;
}

const UNDO = 'تراجع'; const WHOLE = 'خلّصتها كلها'; const STOPPED = 'وقفت بمكان ثاني';
const SYNC = {
  device: ['smartphone', 'محفوظ على هذا الجهاز'], temporary: ['triangle-alert', 'المتصفح يمنع الحفظ'], connecting: ['refresh-cw', 'يتصل بحسابك'], saving: ['refresh-cw', 'يحفظ'],
  synced: ['cloud-check', 'محفوظ في حسابك'], offline: ['cloud-off', 'بدون اتصال، محفوظ على الجهاز'], full: ['triangle-alert', 'مساحة الحفظ ممتلئة'],
};

function Root() {
  const [, redraw] = useState(0);
  const [clock, setClock] = useState(() => dayNow(store.book.prefs, store.book.timer));
  const [route, setRoute] = useState(readRoute);
  const [dialog, setDialog] = useState(null);
  const [reading, setReading] = useState(null); // the lecture file being read, over whatever window it was opened from
  const [over, setOver] = useState(null); // and a window opened from the file
  const [toasts, setToasts] = useState([]);
  const [focus, setFocus] = useState(false);
  const [sound, setSound] = useState(null);
  const [chosen, choose] = useState('');
  const dialogRef = useRef(null); dialogRef.current = dialog || reading; const readRef = useRef(null); readRef.current = reading;
  const { today, minute } = clock;
  const { book } = bookOn(today);

  useEffect(() => { const again = () => redraw((n) => n + 1); again(); return store.subscribe(again); }, []); // and whatever changed before this ran
  useEffect(() => {
    const tick = () => { const n = dayNow(store.book.prefs, store.book.timer); setClock((c) => (c.today === n.today && Math.abs(c.minute - n.minute) < 5 ? c : n)); };
    tick();
    const id = setInterval(tick, 20000);
    const seen = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', seen); };
  }, [book.prefs.newDay, book.prefs.fast, book.prefs.city, book.timer?.until]);
  const [asked, setAsked] = useState(() => askedBy(location.hash.slice(1))); // by a link of the iPad's widget
  useEffect(() => {
    const on = () => { setRoute(readRoute()); scrollTo(0, 0); const a = askedBy(location.hash.slice(1)); if (a) setAsked(a); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    const m = book.prefs.mode;
    if (m === 'auto') document.documentElement.removeAttribute('data-mode'); else document.documentElement.setAttribute('data-mode', m);
  }, [book.prefs.mode]);
  document.documentElement.toggleAttribute('data-still', !book.prefs.motion); // here, so that it stands before the hoopoe is drawn

  const drop = useCallback((id) => setToasts((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback((text, act = null, ms = 7000) => { // `act` is one button, or a list of them
    const id = Math.random(); const acts = !act ? [] : Array.isArray(act[0]) ? act : [act];
    // One message at a time: an older «تراجع» would take back the newer change. Only another kind of offer may wait, and a
    // question no longer than the tap it came with.
    const now = Date.now(); const stays = (t) => (t.acts.length > 1 ? acts.length < 2 && now - t.at < 100 : t.acts.length && ![UNDO, WHOLE, STOPPED].includes(t.acts[0][0]));
    setToasts((l) => [...l.filter(stays).slice(-1), { id, text, acts, at: now }]);
    setTimeout(() => drop(id), ms);
  }, []);
  const undo = () => { const what = store.takeBack(); if (what) toast(`تراجعت عن: ${what}`, null, 3500); };
  // `back` is the window to return to when this one closes: [name, props].
  const place = () => (readRef.current ? setOver : setDialog);
  const open = (name, props = {}, back = null) => place()({ name, props, back, key: Math.random() });
  const close = () => place()((d) => (d?.back ? { name: d.back[0], props: d.back[1], back: null, key: Math.random() } : null));
  // The student changes what they see, so what had moved by itself is written down first.
  const write = (changes, patch = {}, label = '') => { const { moved } = bookOn(today); if (moved.length) store.apply(moved, {}, '', true); store.apply(changes, patch, label); };
  // One change by the student: applied, and offered back.
  const run = (changes, { prefs = null, label = '', text = '' } = {}) => {
    write(changes, prefs ? { prefs } : {}, label);
    if (text) toast(text, label ? [UNDO, undo] : null);
  };

  // The page answers a tap at once; the hoopoe, who has to ask the planner, follows a moment later.
  const last = useRef(null);
  // His welcome never stands over a plan that has just arrived, so there he does not wait.
  if (!last.current || (last.current.of !== book && last.current.news.id === 'hello')) last.current = outlook(book, today, minute);
  const deep = last.current; const at = momentOf(today, minute); const current = deep.of === book && deep.at === at;
  useEffect(() => {
    if (current) return undefined;
    const id = setTimeout(() => { last.current = outlook(book, today, minute); redraw((n) => n + 1); }, 120);
    return () => clearTimeout(id);
  }, [book, at, current]);
  // Nothing on this device yet, and the student's account has not answered: say so instead of offering a fresh start.
  const waiting = store.status === 'connecting' && isEmpty(book);
  const look = current ? deep : { ...deep, ...glance(book, today, minute) };
  const week = useMemo(() => weekDone(book, today), [book.tasks, book.sessions, book.prefs, today]); // the fronds of the logo

  // ---- timer ----
  const finish = (early = false) => {
    const now = Date.now(); const t = store.book.timer;
    if (!isOn(t)) return;
    const task = store.book.tasks[t.task];
    const ses = sessionOf(t, now, { title: task ? titleOf(store.book, task) : t.title, label: subjectOf(store.book, t.subj)?.name || '', prefs: store.book.prefs });
    const keep = ses && (!ses.part || ses.mins >= KEEP_FROM);
    const b = nextBreak(keep ? { ...store.book, sessions: { ...store.book.sessions, [ses.id]: ses } } : store.book, today);
    const auto = !early && t.mode === 'focus' && store.book.prefs.autoBreak && now - t.until < 6e4;
    store.apply(keep ? [['sessions', ses]] : [], { timer: auto ? newTimer(store.book, b, now) : null });
    if (!early && store.book.prefs.chime && now - t.until < 6e4) chime();
    if (t.mode !== 'focus') { if (!early) toast('انتهت الاستراحة. جاهز للمحطة الجاية؟'); return; }
    if (early) { toast(`${keep ? `انحفظت ${duration(ses.mins)} من المذاكرة` : 'توقف المؤقت. أقل من 5 دقائق ما تنحفظ.'}${ofWidget(t) ? `${keep ? '.' : ''} وأنهِ مؤقت الودجت منه، لأنه يمشي لحاله.` : ''}`, null, ofWidget(t) ? 7000 : 4500); return; }
    if (dialogRef.current) toast('خلصت جلستك وزرعت شجرة', ['سجّل ملاحظة', () => open('finished', { id: ses.id, rest: b })], 12000);
    else open('finished', { id: ses.id, rest: b });
  };
  // A new clock takes the place of the one that is on. What was studied by then is kept.
  const settle = (at) => {
    const old = store.book.timer; if (!isOn(old) || old.mode !== 'focus') return;
    const ses = sessionOf(old, at, { title: store.book.tasks[old.task] ? titleOf(store.book, store.book.tasks[old.task]) : '', label: subjectOf(store.book, old.subj)?.name || '', prefs: store.book.prefs });
    if (ses && ses.mins >= KEEP_FROM) { store.apply([['sessions', ses]]); toast(`انحفظت ${duration(ses.mins)} من الجلسة السابقة`, null, 4000); }
  };
  const start = (mode, task = null) => {
    wake(); settle(Date.now());
    store.apply([], { timer: newTimer(store.book, mode, Date.now(), { task }) });
    if (task) choose(task.id);
  };
  // The widget's clock goes on here: the same session, the same end. The one before it was over when this one began.
  const follow = (run) => {
    if (store.book.timer?.id !== run.id) settle(Math.min(Date.now(), run.began));
    const t = timerOf(store.book, run); store.apply([], { timer: t }); if (t.task) choose(t.task);
    addEventListener('pointerdown', wake, { once: true }); // a browser lets a page make a sound only after a touch
    setFocus(true);
  };
  const alone = useRef('');
  const toggle = () => {
    const t = store.book.timer; if (!isOn(t)) return; wake(); store.apply([], { timer: running(t) ? pause(t, Date.now()) : resume(t, Date.now()) });
    if (ofWidget(t) && alone.current !== t.id) { alone.current = t.id; toast('مؤقت الودجت يمشي لحاله. إذا بغيت توقف الاثنين، وقّفه منه بعد.', null, 6000); }
  };
  const timer = book.timer;
  const held = !!(asked?.run || asked?.log) && ofWidget(timer); // the widget is about to say how that session went
  useEffect(() => {
    if (!running(timer) || held) return undefined;
    const check = () => { if (isOver(store.book.timer, Date.now())) finish(); };
    check();
    const id = setInterval(check, 1000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check); };
  }, [timer?.id, timer?.until, timer?.x, held]);

  const hear = (kind, volume = sound?.volume ?? 0.5) => {
    if (!kind) { stopSound(); setSound(null); return; }
    if (sound?.kind === kind) setVolume(volume); else if (!playSound(kind, volume)) { toast('متصفحك ما يدعم أصوات الخلفية.'); return; }
    setSound({ kind, volume });
  };

  // Files on their way to the student's account, each with the lecture it belongs to.
  const shelve = async (items) => {
    const r = await send(store, items); if (!r) return;
    const parts = [r.ok ? `حفظت ${filesCount(r.ok)}${r.left.length || r.refused.length ? '' : r.ok > 1 ? ' مع محاضراتها' : ''}` : '', r.left.length ? `باقي ${filesCount(r.left.length)}` : '', r.refused.length ? `ما انحفظ ${r.refused.slice(0, 2).map(apart).join(' و')}${r.refused.length > 2 ? ` و${r.refused.length - 2} غيرها` : ''}` : ''].filter(Boolean);
    toast(`${parts.join('، و')}${r.why ? `. ${r.why}` : ''}`, r.left.length ? ['كمّلها', () => shelve(r.left)] : null, r.why ? 20000 : 5000);
  };

  // A lecture is done: «كيف هي معك؟». Whoever lets that go by changes nothing, and after a few times it is not asked again.
  const ask = (t) => {
    if (!t || book.prefs.hush >= HUSH) return {};
    toast(`كيف ${t.title ? `«${clean(t.title, 40)}»` : titleOf(book, t)} معك؟`, [1, 2, 3].map((lv) => [LEVELS[lv], () => app.rate(t.id, lv)]), 10000);
    return { prefs: { hush: book.prefs.hush + 1 } };
  };

  // A part of a task with the day it is handed in is done: what is left of it, or how early all of it was. Whoever stopped at another
  // page than the last one of this part says so in its window.
  const handed = (id) => {
    const now = bookOn(today).book; const t = now.tasks[id]; const job = jobOf(now, t); if (!job) return; const stopped = t.amt ? [[STOPPED, () => app.open('task', { id, stopped: true })]] : [];
    if (job.open.length) toast(leftWords(job, today), [[WHOLE, () => app.whole(id)], ...stopped]); else toast(doneWords(job, today), stopped.length ? stopped : null, stopped.length ? 7000 : 5000);
  };

  const app = {
    store, toasts, drop, shelve, handed, covered: !!(dialog || reading || focus), read: (id, task = '') => setReading({ id, task, key: Math.random() }), book, today, minute, look, route, focus, sound, chosen, kept, waiting,
    go: (r) => { location.hash = r; }, open, close, toast, write, run, undo, choose, start, toggle, finish, hear, setFocus,
    stop: () => finish(true),
    tick: (id, also = []) => { // `also` is what was written in its window before that
      const on = withChanges(book, also); const t = on.tasks[id]; if (!t) return;
      write([...also, ...toggleTask(on, id, today)], t.done ? {} : ask(aboutLecture(book, t)));
      if (!t.done && isOn(timer) && timer.task === id) finish(true);
      if (t.job) { if (!t.done) handed(id); else setToasts((l) => l.filter((x) => ![WHOLE, STOPPED].includes(x.acts[0]?.[0]))); }
    },
    whole: (id, also = []) => { // all of it is done: it took less than was thought, so the rest of its parts go
      const now = withChanges(bookOn(today).book, also); const job = jobOf(now, now.tasks[id]); if (!job) return;
      run([...also, ...finishAll(now, id, today)], { label: `إنهاء ${nameOf(job)}`, text: doneWords(job, today) });
      if (isOn(store.book.timer) && job.open.some((x) => x.id === store.book.timer.task)) finish(true);
    },
    tickLecture: (l) => { if (l.parts.length === 1) app.tick(l.parts[0].id); else { write(toggleLecture(book, l, today), l.done ? {} : ask(l.parts[0])); if (!l.done && isOn(timer) && l.parts.some((t) => t.id === timer.task)) finish(true); } },
    rate: (id, lv) => { // what the student says of a lecture
      const now = bookOn(today).book; const t = now.tasks[id]; if (!t || t.x) return;
      const r = rate(now, t, lv, today, minute); const title = t.title ? `«${clean(t.title, 40)}»` : titleOf(now, t);
      write(r.changes, { prefs: { hush: 0 } }, `مستواك في ${title}`); toast(rateWords(lv, r.next, today), [UNDO, undo]);
    },
    remove: (id) => {
      const t = book.tasks[id]; if (!t) return; const job = jobOf(book, t); const what = job?.open.length > 1 ? `${t.step ? 'خطوة' : 'جزء'} من ${nameOf(job)}` : titleOf(book, t);
      run(dropTask(book, id), { label: `حذف ${what}`, text: `حذفت ${what}${t.amt && job.open.some((x) => x.id !== id) ? `، ووزّعت ${amount(t.amt, job.unit)} على الباقي` : ''}` });
    },
    catchUp: () => {
      const r = catchUp(book, today, minute);
      const top = peakOf(forecast(r.book, today, Math.max(7, horizon(r.book, today))));
      run(r.changes, { label: 'التوزيع الجديد', text: top && r.changes.some(([, x]) => x.kind === 'lec') ? `وزّعتها. أثقل يوم الآن ${relDay(top.date, today)}: ${duration(top.todo)}` : 'نقلتها لليوم' });
    },
    ahead: () => { const t = nextAhead(book, today); if (t) run(takeAhead(t, today), { label: 'تقديم محطة', text: `جبت لك ${titleOf(book, t)}` }); },
    example: () => { run(replan(book, today, minute, { also: exampleChanges(today, Date.now()) }).changes, { label: 'المثال', text: 'هذا مثال لطالب بنص الترم. جرّب براحتك.' }); },
    clear: () => { if (isOn(timer) && timer.subj.startsWith('demo:')) store.apply([], { timer: null }); run(clearExample(book), { label: 'مسح المثال', text: 'مسحت المثال' }); open('builder'); },
    restDay: (date, on) => app.restDays([date], on),
    restDays: (dates, on, name = relDay(dates[0], today)) => {
      const also = dates.map((id) => ['skips', { id, x: on ? 0 : 1 }]);
      const r = replan(book, today, minute, { also });
      const top = peakOf(forecast(r.book, today, Math.max(7, horizon(r.book, today))));
      run(r.changes, { label: on ? `راحة ${name}` : `فتح ${name}`, text: `${on ? `${name} صار ${dates.length > 1 ? 'إجازة' : 'راحة'}` : `رجع ${name} للمذاكرة`}${top ? `. أثقل يوم: ${duration(top.todo)}` : ''}` });
    },
  };
  app.act = ([what, , id]) => ({
    task: () => open('task', { date: today }), build: () => open('builder'), week: () => open('builder', { fill: true }), example: app.example, next: () => open('builder', { edit: id }), rescue: () => open('rescue'), adjust: () => open('days'), catch: app.catchUp, ahead: app.ahead,
    preview: () => open('preview'), begin: () => app.start('focus', book.tasks[id]), cards: () => app.go('cards'), notes: () => open('notes', { subj: id }),
  }[what]?.());

  // The iPad's widget. Its schedule follows the book a moment later, and at once when the student leaves the page.
  useEffect(() => {
    const give = () => store.leave(feedOf(bookOn(today).book, today)); const id = setTimeout(give, 2500);
    const off = () => { if (document.hidden) give(); };
    document.addEventListener('visibilitychange', off);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', off); };
  }, [book, today]);
  useEffect(() => {
    const [what, props] = (asked && answerTo(store.book, asked, store.status !== 'connecting')) || []; if (!what) return;
    setAsked(null);
    try { history.replaceState(history.state, '', `${location.href.split('#')[0]}#today`); } catch { /* then a reload asks again */ }
    if (what === 'same') setFocus(true);
    else if (what === 'run') follow(props.run);
    else if (what === 'over') toast('هذه الجلسة أنهيتها هنا قبل.', ['كمّلها', () => follow(props.run)], 12000);
    else if (what === 'fed') { store.sent(props.at); if (store.link) toast('وصل جدولك للودجت. يظهر فيه خلال دقائق، وأحيانًا يطول إلى ساعة.'); }
    else if (what === 'choose') scrollTo(0, 0);
    else if (what === 'added') { toast(store.link ? 'جدولك موجود هنا. اضغط «حدّث الودجت» ويطلع فيه.' : 'جدولك موجود هنا، ويطلع في الودجت مع تحديثه الجاي.'); document.getElementById('widget-h')?.scrollIntoView({ block: 'center' }); }
    else if (what === 'gone') toast(store.status === 'offline' ? 'ما وصلت لحسابك الآن. جرّب مرة ثانية إذا رجع الاتصال.' : 'ما لقيت هذه المحطة. يمكن تغيّر جدولك بعد آخر تحديث للودجت.');
    else {
      if (what === 'task') choose(props.id);
      if (asked.log && isOn(store.book.timer) && asked.log.some((s) => s.id === store.book.timer.id)) store.apply([], { timer: null }); // ended there, so the clock that followed it ends too
      if (what === 'finished' && dialogRef.current?.name === 'finished' && dialogRef.current.props.id === props.id) return; // the page has just seen it end
      open(what, props); if (what === 'finished') toast('هذه الجلسة مسجّلة عندك.', null, 4000);
    }
  }, [asked, book, store.status]);

  // Finished lectures of a past day that nobody ticked: spread again on their own, if the student asked for that.
  const caught = useRef('');
  useEffect(() => {
    if (!book.prefs.autoCatch || store.status === 'connecting' || caught.current === today || !look.late.some((t) => t.kind === 'lec')) return;
    caught.current = today; app.catchUp();
  }, [book, today, store.status]);

  const dark = useDark();
  const Page = ROUTES.find((r) => r[0] === route)[3];
  const D = dialog && DIALOGS[dialog.name]; const O = reading && over && DIALOGS[over.name];
  const [icon, words] = SYNC[store.status];
  const dueCards = look.week && Object.keys(book.cards).length ? dueCount(book) : 0;
  const nav = (cls) => html`<nav class=${cls} aria-label="الأقسام">${ROUTES.map(([id, name, ic]) => html`<a key=${id} href=${`#${id}`} aria-current=${route === id ? 'page' : null}><${Icon} name=${ic} size=${22} /><span>${name}</span>${id === 'cards' && dueCards > 0 && html`<b class="dot" aria-label=${`${dueCards} مستحقة`}>${dueCards > 99 ? '99+' : dueCards}</b>`}</a>`)}</nav>`;

  return html`<${App.Provider} value=${app}>
    <a class="skip" href="#main" onClick=${(e) => { e.preventDefault(); document.getElementById('main').focus(); }}>تخطَّ إلى المحتوى</a>
    <header class="top"><div class="top-in">
      <a class="brand" href="#today" aria-label="درب سعّد"><${Mark} size=${40} days=${week} /><${Name} /></a>
      ${nav('tabs')}
      <div class="top-end">
        <button type="button" class=${`sync ${store.status}`} aria-label=${words} title=${words} onClick=${() => open('settings', { at: 'data' })}><${Icon} name=${icon} size=${18} /><span>${words}</span></button>
        <claude-comment hidden><${IconBtn} icon="message-circle" label="تعليق على الصفحة" /></claude-comment>
        <claude-share hidden><${IconBtn} icon="share-2" label="مشاركة" /></claude-share>
        <${IconBtn} icon=${dark ? 'sun' : 'moon'} label=${dark ? 'الوضع النهاري' : 'الوضع الليلي'} onClick=${() => store.apply([], { prefs: { mode: dark ? 'day' : 'night' } })} />
        <${IconBtn} icon="settings" label="الإعدادات" onClick=${() => open('settings')} />
      </div>
    </div></header>
    <${Sending} />
    ${hasExample(book) && html`<div class="example"><p>هذا مثال للتجربة</p><${Btn} kind="soft" onClick=${app.clear}>امسحه وابدأ بموادي</${Btn}></div>`}
    <main id="main" tabindex="-1" class=${`page p-${route}`}><${Safe} key=${route}>${waiting && route !== 'today' ? html`<p class="wait" role="status">${WAIT}</p>` : html`<${Page} />`}</${Safe}></main>
    ${isOn(timer) && !focus && route !== 'today' && html`<${MiniTimer} app=${app} />`}
    ${nav('dock')}
    ${focus && html`<${FocusView} />`}
    ${D && html`<${SafeDialog} key=${dialog.key} fail=${() => { setDialog(null); toast('صار خطأ في هذه النافذة. بياناتك محفوظة.'); }}><${D} ...${dialog.props} /></${SafeDialog}>`}
    ${reading && html`<${SafeDialog} key=${reading.key} fail=${() => { setReading(null); setOver(null); toast('ما قدرت أكمّل فتح الملف. بياناتك محفوظة.'); }}><${Reader} id=${reading.id} task=${reading.task} onClose=${() => { setReading(null); setOver(null); }} /></${SafeDialog}>`}
    ${O && html`<${SafeDialog} key=${over.key} fail=${() => { setOver(null); toast('صار خطأ في هذه النافذة. بياناتك محفوظة.'); }}><${O} ...${over.props} /></${SafeDialog}>`}
    <${Toasts} list=${dialog || reading ? [] : toasts} drop=${drop} />
  </${App.Provider}>`;
}
// If something breaks while a page is drawn, the student still reads words, and can take their data out.
function Safe({ children }) {
  const [err, again] = useErrorBoundary(); const [msg, setMsg] = useState('');
  useEffect(() => { if (err) { console.error(err); readyToSave(); } }, [err]);
  if (!err) return children;
  return html`<div role="alert"><${Empty} art=${html`<${Hoopoe} size=${120} asleep />`} level="h1" title="صار خطأ هنا" act=${html`<div class="acts"><${Btn} kind="go lg" icon="refresh-cw" onClick=${() => again()}>جرّب مرة ثانية</${Btn}><${Btn} kind="soft lg" icon="download" onClick=${async () => setMsg(saved(await saveFile('darb-saad.json', JSON.stringify(store.book, null, 1)), 'نزّلت نسخة من كل بياناتك.'))}>نزّل نسخة من بياناتي</${Btn}></div>${msg && html`<p>${msg}</p>`}`}>بياناتك محفوظة. لو تكرر الخطأ، نزّل نسخة منها.</${Empty}></div>`;
}
function SafeDialog({ children, fail }) {
  const [err] = useErrorBoundary();
  useEffect(() => { if (err) { console.error(err); fail(); } }, [err]);
  return err ? null : children;
}
const isEmpty = (book) => !KINDS.some((k) => Object.keys(book[k]).length);
function dueCount(book) { const now = Date.now(); let n = 0; for (const c of Object.values(book.cards)) if (!c.x && c.due <= now) n++; return n; }

function MiniTimer({ app }) {
  const t = app.book.timer; const now = useNow(running(t)); const task = app.book.tasks[t.task];
  return html`<div class="mini"><button type="button" class="mini-open" onClick=${() => app.setFocus(true)}><b>${clockFace(leftOf(t, now))}</b><span>${task ? titleOf(app.book, task) : MODES[t.mode]}</span></button>
    <${IconBtn} icon=${running(t) ? 'pause' : 'play'} label=${running(t) ? 'إيقاف مؤقت' : 'كمّل'} onClick=${app.toggle} /></div>`;
}

function Sending() {
  const now = useSending();
  return now && html`<p class="sending" role="status"><${Icon} name="upload" size=${18} /><span>أرفع ملفاتك: ${Math.min(now.total, now.done + 1)} من ${now.total}. خلّ الصفحة مفتوحة.</span></p>`;
}

plainColours();
let started = false;
function start(seed) {
  if (started) return; started = true;
  if (seed?.builder) kept.builder = Array.isArray(seed.builder) ? { mode: 'whole', drafts: seed.builder } : seed.builder; // a list alone is from an older page
  if (seed?.card) kept.card = seed.card;
  const root = document.getElementById('app'); root.textContent = '';
  store.connect(); // first, so that the page knows from its first moment that an answer is on its way
  render(html`<${Safe}><${Root} /></${Safe}>`, root);
}
const hot = globalThis.claude?.hot;
const bare = (l) => l?.map(({ files, ...d }) => d); // files cannot travel to a new version of the page
hot?.snapshot?.(() => ({ ...kept, builder: kept.builder && { ...kept.builder, drafts: bare(kept.builder.drafts), rest: bare(kept.builder.rest) } }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
