// The road: every day until the last exam, or the last lecture, with its stations, rest pools and exam gates.
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Empty, Icon, LoadBars, STATE_WORD, Tag, Woven, capWords, loadWords, useApp } from './ui.js';
import { Gate, Hoopoe, Oasis, Rover } from './art.js';
import { FastMark, FeastMark, Lantern, feastDays, spanWords } from './fasting.js';
import { SLEEP, SMALL_LIFE, calmMotion, fan, fly, nod, skip, still, useLife } from './motion.js';
import { dayMonth, daysCount, diff, duration, fastDay, hourWords, lectures, longDate, relDay, tasksCount } from './dates.js';
import { lead, manner, partOf, reviewed, stateOf, subjectOf, titleOf } from './actions.js';
import { farWords, handIn, markOf } from './jobs.js';
import { lastDay, subjectProgress, subjectsOf, tasksOf, tasksOn } from './model.js';

const BEND = [30, 58]; // where the track crosses from one day to the next

function Track({ i, last, past }) {
  const a = BEND[i % 2]; const b = BEND[(i + 1) % 2];
  const d = last ? `M${a} 0V34` : `M${a} 0V30C${a} 66 ${b} 58 ${b} 100`;
  return html`<svg class=${`track ${past ? 'past' : ''}`} viewBox="0 0 88 100" preserveAspectRatio="none" aria-hidden="true"><path class="bed" d=${d} vector-effect="non-scaling-stroke" /><path class="dash" d=${d} vector-effect="non-scaling-stroke" /></svg>`;
}

function Chip({ t }) {
  const app = useApp(); const s = subjectOf(app.book, t.subj);
  return html`<li><button type="button" class=${`chip-st t${s ? s.tone : 0} ${t.done ? 'done' : ''} ${t.kind}`} onClick=${() => app.open('task', { id: t.id })}>
    ${t.done ? html`<${Icon} name="check" size=${16} />` : t.kind === 'rev' ? html`<${Icon} name="repeat" size=${15} />` : t.kind === 'fin' ? html`<${Icon} name="target" size=${15} />` : ''}
    <span>${t.kind === 'rev' && s ? html`مراجعة <b>${s.name}</b> ${reviewed(app.book, t).join('، ')}` : t.kind === 'fin' && s ? html`المراجعة الختامية <b>${s.name}</b>` : html`<b>${s && t.kind !== 'own' ? s.name : ''}</b> ${titleOf(app.book, t)}${!t.step && partOf(app.book, t) ? `، ${partOf(app.book, t)}` : ''}`}</span><small>${duration(t.mins)}</small></button></li>`;
}

function Day({ d, i, last, feast }) {
  const app = useApp(); const { today } = app; const n = fastDay(d.date);
  const skip = app.book.skips[d.date]; const skipped = !!skip && !skip.x;
  const tasks = tasksOn(app.book, d.date); const st = stateOf(d); const rest = d.off && !tasks.length;
  return html`<li class=${`road-day ${rest ? 'rest' : st} ${d.exams.length ? 'exam' : ''}`} id=${`d-${d.date}`}>
    <div class="rail"><${Track} i=${i} last=${last} /><span class="node" style=${{ insetInlineStart: `${88 - BEND[i % 2] - 30}px` }}>${d.exams.length ? html`<${Gate} size=${62} open=${d.date === today} />` : rest ? html`<${Oasis} size=${54} />` : html`<i class=${`post ${st}`}>${+d.date.slice(8)}</i>`}</span>${n > 0 && html`<${Lantern} start=${i % 2 === 0} />`}</div>
    <div class="road-body">
      <div class="road-head"><div><div class="road-title"><h3>${d.exams.length ? `اختبار ${d.exams.map((s) => s.name).join(' و')}` : relDay(d.date, today)}</h3>${d.mins > 0 && st !== 'calm' && html`<span class=${`state ${st}`}>${STATE_WORD[st]}</span>`}</div>
        <p>${[d.exams.length ? longDate(d.date) : diff(today, d.date) < 7 ? dayMonth(d.date) : '', n ? `${n} رمضان` : feast?.[0], d.exams.length && d.exams[0].examAt !== null ? `الساعة ${hourWords(d.exams[0].examAt)}` : '', d.mins ? loadWords(d) : ''].filter(Boolean).join('، ')}</p></div>
        ${!d.exams.length && (skipped || !d.off) && html`<button type="button" class="rest-btn" aria-label=${`${skipped ? 'افتح' : 'خلّ'} ${relDay(d.date, today)} ${skipped ? 'للمذاكرة' : 'راحة'}`} title=${skipped ? 'افتح اليوم' : 'خلّه راحة'} onClick=${() => app.restDay(d.date, !skipped)}><${Icon} name=${skipped ? 'undo-2' : 'tent-tree'} size=${19} /><span>${skipped ? 'افتح اليوم' : 'خلّه راحة'}</span></button>`}
      </div>
      ${n > 0 && (n === 1 || i === 0) && html`<${FastMark} date=${d.date} />`}
      ${feast && feast[1].length > 1 && feast[1].find((x) => x >= today) === d.date && feast[1].some((x) => x >= today && !(app.book.skips[x] && !app.book.skips[x].x)) && html`<${FeastMark} name=${feast[0]} dates=${feast[1].filter((x) => x >= today)} />`}
      ${tasks.length > 0 && html`<ul class="chips-st">${tasks.map((t) => html`<${Chip} key=${t.id} t=${t} />`)}</ul>`}
      ${d.dues.map((j) => html`<p key=${j.id} class="hand-say"><${Icon} name=${markOf([j])} size=${18} /><b>${handIn([j])}</b><span>${farWords(j)}</span></p>`)}
      ${rest && !d.dues.length && html`<p class="rest-say">واحة. ما عليك شي هنا.</p>`}
    </div></li>`;
}

// A holiday is one place on the road, not a row for each of its days: three or more empty days in a row that the student closed, with the
// days of rest beside them. Today always has its own row, so that it can be opened again.
export function stretches(days, book, today) {
  const out = []; const closed = (d) => !!book.skips[d] && !book.skips[d].x;
  for (const d of days) { const rest = d.off && d.date !== today && !d.exams.length && !d.dues.length && !tasksOn(book, d.date).length; const old = out[out.length - 1]; if (rest && old?.rest) old.days.push(d); else out.push({ rest, days: [d] }); }
  return out.flatMap((x) => (x.days.length > 2 && x.days.some((d) => closed(d.date)) ? [x.days] : x.days.map((d) => [d])));
}
function Holiday({ days, i, last, feast }) {
  const app = useApp(); const [a, b] = [days[0].date, days[days.length - 1].date]; const fast = days.some((d) => fastDay(d.date));
  return html`<li class="road-day rest" id=${`d-${a}`}>
    <div class="rail"><${Track} i=${i} last=${last} /><span class="node" style=${{ insetInlineStart: `${88 - BEND[i % 2] - 30}px` }}><${Oasis} size=${62} /></span>${fast && html`<${Lantern} start=${i % 2 === 0} />`}</div>
    <div class="road-body"><div class="road-head"><div><div class="road-title"><h3>${feast ? `إجازة ${feast}` : 'إجازة'}</h3></div><p>${daysCount(days.length)}، ${spanWords(a, b)}</p></div>
      <button type="button" class="rest-btn" aria-label=${`عدّل ${feast ? `إجازة ${feast}` : 'الإجازة'}`} title="عدّلها" onClick=${() => app.open('days', { at: 'breaks' })}><${Icon} name="pencil" size=${18} /><span>عدّلها</span></button></div>
      <p class="rest-say">واحة. محاضراتك قبلها وبعدها.</p></div></li>`;
}

// The hoopoe goes ahead: he sits on the day that needs a look among those on the screen, and flies on as the
// student scrolls. On a day of rest he naps.
const WORTH = { exam: 4, crunch: 3, full: 2, rest: 1, calm: 0 };
const kindOf = (row) => Object.keys(WORTH).find((k) => row.classList.contains(k)) || 'calm';
const SIZE = 46;
function Scout({ days, wish }) {
  const box = useRef(); const me = useRef({ on: '', busy: false, go: null, settle: null, wish: '' }); const [nap, setNap] = useState(false);
  useLife(box, nap ? SLEEP : SMALL_LIFE, nap ? { gap: [3900, 5200], first: 500 } : { first: 2800 });
  useEffect(() => {
    const el = box.current; const wrap = el.parentElement; const it = me.current; let timer = 0; let gone = false;
    // Where his feet stand on a milestone, on the wall over a gate, or beside the palm; measured inside the road.
    const spot = (row) => { const w = wrap.getBoundingClientRect(); const p = row.querySelector('.node').firstElementChild.getBoundingClientRect(); const k = kindOf(row); return { x: p.left - w.left + p.width / 2 - SIZE / 2 + (k === 'rest' ? 9 : 0), y: p.top - w.top - SIZE * 0.88 + (k === 'exam' ? 27 : k === 'rest' ? 44 : 1) }; };
    const put = (s) => { it.at = s; el.style.transform = `translate(${s.x}px,${s.y}px)`; };
    const rows = () => [...wrap.querySelectorAll('.road-day')];
    const seen = (row) => { const b = row.querySelector('.node').getBoundingClientRect(); return b.top > 112 && b.top < innerHeight - (innerWidth < 900 ? 128 : 64); };
    const best = () => { const near = rows().filter(seen); const asked = near.find((r) => r.id === it.wish); if (asked) return asked; const top = near.reduce((a, r) => (!a || WORTH[kindOf(r)] > WORTH[kindOf(a)] ? r : a), null); const here = near.find((r) => r.id === it.on); return here && WORTH[kindOf(here)] >= WORTH[kindOf(top)] ? here : top; };
    it.settle = () => { const row = rows().find((r) => r.id === it.on) || rows()[0]; if (!row || it.busy) return; it.on = row.id; put(spot(row)); setNap(kindOf(row) === 'rest'); };
    it.go = () => {
      if (it.busy || gone || still()) return;
      const row = best(); if (!row || row.id === it.on) return;
      // From far away he comes in over the edge of the screen.
      const top = wrap.getBoundingClientRect().top; const from = { x: it.at.x, y: Math.min(innerHeight - top + 30, Math.max(it.at.y, 20 - top)) }; const to = spot(row); const kind = kindOf(row);
      it.on = row.id; it.busy = true; setNap(false); put(to);
      fly(el, from, to, () => { it.busy = false; if (gone) return; it.settle(); if (kind !== 'rest') { skip(el, 5); fan(el); if (kind === 'exam' || kind === 'crunch') setTimeout(() => nod(el), 700); } setTimeout(it.go, 300); });
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(it.go, 160); };
    it.settle(); later(); addEventListener('scroll', later, { passive: true });
    const room = globalThis.ResizeObserver ? new ResizeObserver(() => it.settle()) : null; room?.observe(wrap);
    return () => { gone = true; clearTimeout(timer); removeEventListener('scroll', later); room?.disconnect(); };
  }, []);
  // A day picked on the bars is where he goes, as long as it is on the screen.
  useLayoutEffect(() => { me.current.wish = wish; }, [wish]);
  useLayoutEffect(() => { me.current.settle?.(); const id = setTimeout(() => me.current.go?.(), 400); return () => clearTimeout(id); }, [days]);
  return html`<${Rover} box=${box} size=${SIZE} asleep=${nap} />`;
}

export function Path() {
  const app = useApp(); const { book, today, look } = app;
  const [more, setMore] = useState(false); const [picked, pick] = useState(null);
  const list = useRef();
  // Those with an exam come first. Those without one go on until their last lecture is done.
  const subjects = subjectsOf(book).map((s) => ({ s, p: subjectProgress(book, s.id) }));
  const ahead = subjects.filter(({ s }) => s.exam >= today); const free = subjects.filter(({ s, p }) => !s.exam && p.done < p.total);
  const over = subjects.filter(({ s, p }) => (s.exam ? s.exam < today : p.total > 0 && p.done === p.total)); const bare = subjects.filter(({ s, p }) => !s.exam && !p.total);
  const todo = new Set(tasksOf(book).filter((t) => t.kind === 'own' && !t.done && t.date >= today).map((t) => t.job || t.id)).size; const said = lead(book, today);
  const room = new Map(look.room.map((r) => [r.id, r]));
  const days = look.all;
  let end = days.length; while (end > 1 && !days[end - 1].tasks && !days[end - 1].exams.length && !days[end - 1].dues.length) end--;
  const shown = days.slice(0, more ? end : Math.min(end, 21));
  const rowOf = (date, list) => { const row = date && list.find((x) => x.some((d) => d.date === date)); return row ? `d-${row[0].date}` : ''; };
  const rows = stretches(shown, book, today); const named = feastDays(today, shown.length);
  const goTo = (date) => { pick(date); if (diff(today, date) >= shown.length) setMore(true); setTimeout(() => document.getElementById(rowOf(date, stretches(days.slice(0, end), book, today)))?.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'center' }), 30); };

  if (!subjects.length && !todo) {
    return html`<div class="page-head"><h1>الدرب</h1></div><${Empty} art=${html`<${Hoopoe} size=${132} />`} level="h2" title="ما فيه درب للحين" act=${html`<div class="acts"><${Btn} kind="go lg" icon="route" onClick=${() => app.open('builder')}>أضف مادة</${Btn}></div>`}>اكتب مواد هالأسبوع وكم محاضرة من كل وحدة، وأوزّعها على أيامك بحيث ما يصير فيه يوم زنقة. موعد الاختبار اختياري.</${Empty}>`;
  }
  const where = ahead.length ? `${daysCount(diff(today, ahead[ahead.length - 1].s.exam))} إلى آخر بوابة` : free.length ? `على هالمشي تخلّص محاضراتك ${relDay(lastDay(book), today)}` : todo ? `عندك ${tasksCount(todo)}` : 'خلّصت كل اللي عليك';
  const card = ({ s, p }) => {
    const r = room.get(s.id); const n = s.exam ? diff(today, s.exam) : 0; const good = lead(book, today, s.id);
    return html`<li key=${s.id} class=${`subject t${s.tone}`}><button type="button" onClick=${() => app.open('subject', { id: s.id })}>
        <span class="subj-top">${s.exam ? html`<${Gate} size=${46} open=${n === 0} />` : html`<${Oasis} size=${46} />`}<span><strong>${s.name}</strong><small>${s.exam ? longDate(s.exam) : manner(s, today)}</small></span>${s.exam && html`<b>${n === 0 ? 'اليوم' : daysCount(n)}</b>`}</span>
        <${Woven} value=${p.done} max=${p.total} label=${`إنجاز ${s.name}`} />
        <span class="subj-foot"><span>${p.done} من ${lectures(p.total)}</span>${r && r.free < 0 ? html`<span class="bad">ناقصك ${duration(-r.free)}</span>` : good ? html`<span class="good">${good}</span>` : r ? html`<span>فراغك قبله ${duration(r.free)}</span>` : !s.exam && html`<span>تخلّصها ${relDay(lastDay(book, s.id), today)}</span>`}</span></button></li>`;
  };
  const Row = ({ s, p }, words, act) => html`<li key=${s.id}><button type="button" onClick=${act}><${Tag} s=${s} /><span>${words}</span>${p.total > 0 && html`<span>${p.done} من ${lectures(p.total)}</span>`}</button></li>`;
  return html`<div class="page-head"><div><h1>الدرب</h1><p>${where}${said ? html`، <b class="good">${said}</b>` : ''}</p></div>
      <div class="acts"><${Btn} kind="pri" icon="plus" onClick=${() => app.open('builder')}>أضف مادة</${Btn}><${Btn} kind="soft" icon="sliders-horizontal" onClick=${() => app.open('days')}>أيامي وطاقتي</${Btn}><${Btn} kind="soft" icon="calendar-days" onClick=${() => app.open('classes')}>دوامي</${Btn}><${Btn} kind="soft" icon="refresh-cw" onClick=${() => app.open('preview')}>أعد التوزيع</${Btn}><${Btn} kind="soft" icon="copy" onClick=${() => app.open('copy')}>انسخ الجدول</${Btn}></div></div>
    ${ahead.length + free.length > 0 && html`<ul class="subjects">${[...ahead, ...free].map(card)}</ul>`}
    <section class="crowd" aria-labelledby="crowd-h"><div class="sec-head"><div><h2 id="crowd-h">زحمة أيامك</h2><p>الرقم عدد المحاضرات، ${days[0]?.mins > days[0]?.todo ? 'والأخضر خلّصته، ' : ''}والخط المنقّط طاقتك: ${capWords(book.prefs, days.slice(0, end).some((d) => fastDay(d.date)))}</p></div></div>
      <${LoadBars} days=${days.slice(0, end)} today=${today} picked=${picked} pick=${goTo} /></section>
    <div class="road-box"><ol class="road" ref=${list}>${rows.map((row, i) => (row.length > 1 ? html`<${Holiday} key=${row[0].date} days=${row} i=${i} last=${i === rows.length - 1} feast=${row.map((d) => named.get(d.date)).find((x) => x?.[1].length > 1)?.[0]} />` : html`<${Day} key=${row[0].date} d=${row[0]} i=${i} last=${i === rows.length - 1} feast=${named.get(row[0].date)} />`))}</ol><${Scout} days=${days} wish=${rowOf(picked, rows)} /></div>
    ${shown.length < end && html`<div class="acts center"><${Btn} kind="soft" icon="chevron-down" onClick=${() => setMore(true)}>كمّل الدرب (${daysCount(end - shown.length)})</${Btn}></div>`}
    ${over.length > 0 && html`<section class="passed"><h2>${over.every(({ s }) => s.exam) ? 'بوابات عبرتها' : 'مواد خلّصتها'}</h2><ul>${over.map((x) => (x.s.exam ? Row(x, longDate(x.s.exam), () => app.open('builder', { edit: x.s.id })) : Row(x, manner(x.s, today), () => app.open('subject', { id: x.s.id }))))}</ul></section>`}
    ${bare.length > 0 && html`<section class="passed"><h2>مواد بدون محاضرات</h2><ul>${bare.map((x) => Row(x, 'أضف محاضراتها', () => app.open('builder', { edit: x.s.id })))}</ul></section>`}`;
}
