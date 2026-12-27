// The road: every day until the last exam, with its stations, rest pools and exam gates.
import { html, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Empty, Icon, LoadBars, STATE_WORD, Tag, Woven, capWords, loadWords, useApp } from './ui.js';
import { Gate, Hoopoe, Oasis, calmMotion } from './art.js';
import { dayMonth, daysCount, diff, duration, hourWords, lectures, longDate, relDay } from './dates.js';
import { partOf, reviewed, state, subjectOf, titleOf } from './actions.js';
import { subjectProgress, subjectsOf, tasksOn } from './model.js';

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
    <span>${t.kind === 'rev' && s ? html`مراجعة <b>${s.name}</b> ${reviewed(app.book, t).join('، ')}` : t.kind === 'fin' && s ? html`المراجعة الختامية <b>${s.name}</b>` : html`<b>${s && t.kind !== 'own' ? s.name : ''}</b> ${titleOf(app.book, t)}${partOf(app.book, t) ? `، ${partOf(app.book, t)}` : ''}`}</span><small>${duration(t.mins)}</small></button></li>`;
}

function Day({ d, i, last }) {
  const app = useApp(); const { today } = app;
  const skip = app.book.skips[d.date]; const skipped = !!skip && !skip.x;
  const tasks = tasksOn(app.book, d.date); const st = state(d.ratio); const rest = d.off && !tasks.length;
  return html`<li class=${`road-day ${rest ? 'rest' : st} ${d.exams.length ? 'exam' : ''}`} id=${`d-${d.date}`}>
    <div class="rail"><${Track} i=${i} last=${last} /><span class="node" style=${{ insetInlineStart: `${88 - BEND[i % 2] - 30}px` }}>${d.exams.length ? html`<${Gate} size=${62} open=${d.date === today} />` : rest ? html`<${Oasis} size=${54} />` : html`<i class=${`post ${st}`}>${+d.date.slice(8)}</i>`}</span></div>
    <div class="road-body">
      <div class="road-head"><div><div class="road-title"><h3>${d.exams.length ? `اختبار ${d.exams.map((s) => s.name).join(' و')}` : relDay(d.date, today)}</h3>${d.mins > 0 && st !== 'calm' && html`<span class=${`state ${st}`}>${STATE_WORD[st]}</span>`}</div>
        <p>${[d.exams.length ? longDate(d.date) : diff(today, d.date) < 7 ? dayMonth(d.date) : '', d.exams.length && d.exams[0].examAt !== null ? `الساعة ${hourWords(d.exams[0].examAt)}` : '', d.mins ? loadWords(d) : ''].filter(Boolean).join('، ')}</p></div>
        ${!d.exams.length && (skipped || !d.off) && html`<button type="button" class="rest-btn" aria-label=${`${skipped ? 'افتح' : 'خلّ'} ${relDay(d.date, today)} ${skipped ? 'للمذاكرة' : 'راحة'}`} title=${skipped ? 'افتح اليوم' : 'خلّه راحة'} onClick=${() => app.restDay(d.date, !skipped)}><${Icon} name=${skipped ? 'undo-2' : 'tent-tree'} size=${19} /><span>${skipped ? 'افتح اليوم' : 'خلّه راحة'}</span></button>`}
      </div>
      ${tasks.length > 0 && html`<ul class="chips-st">${tasks.map((t) => html`<${Chip} key=${t.id} t=${t} />`)}</ul>`}
      ${rest && html`<p class="rest-say">واحة. ما عليك شي هنا.</p>`}
    </div></li>`;
}

export function Path() {
  const app = useApp(); const { book, today, look } = app;
  const [more, setMore] = useState(false); const [picked, pick] = useState(null);
  const list = useRef();
  const subjects = subjectsOf(book).filter((s) => s.exam);
  const ahead = subjects.filter((s) => s.exam >= today); const over = subjects.filter((s) => s.exam < today);
  const room = new Map(look.room.map((r) => [r.id, r]));
  const days = look.all;
  let end = days.length; while (end > 1 && !days[end - 1].tasks && !days[end - 1].exams.length) end--;
  const shown = days.slice(0, more ? end : Math.min(end, 21));
  const goTo = (date) => { pick(date); if (diff(today, date) >= shown.length) setMore(true); setTimeout(() => document.getElementById(`d-${date}`)?.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'center' }), 30); };

  if (!subjects.length) {
    return html`<div class="page-head"><h1>الدرب</h1></div><${Empty} art=${html`<${Hoopoe} size=${132} />`} level="h2" title="ما فيه درب للحين" act=${html`<div class="acts"><${Btn} kind="go lg" icon="route" onClick=${() => app.open('builder')}>وزّع محاضراتي</${Btn}></div>`}>اكتب موادك ومواعيد اختباراتها وعدد محاضراتها. أوزّعها كلها مع بعض، بحيث ما يصير فيه يوم زنقة.</${Empty}>`;
  }
  return html`<div class="page-head"><div><h1>الدرب</h1><p>${ahead.length ? `${daysCount(diff(today, ahead[ahead.length - 1].exam))} إلى آخر بوابة` : 'خلصت كل البوابات'}</p></div>
      <div class="acts"><${Btn} kind="pri" icon="plus" onClick=${() => app.open('builder')}>أضف مادة</${Btn}><${Btn} kind="soft" icon="sliders-horizontal" onClick=${() => app.open('days')}>أيامي وطاقتي</${Btn}><${Btn} kind="soft" icon="refresh-cw" onClick=${() => app.open('preview')}>أعد التوزيع</${Btn}><${Btn} kind="soft" icon="copy" onClick=${() => app.open('copy')}>انسخ الجدول</${Btn}></div></div>
    <ul class="subjects">${ahead.map((s) => {
      const p = subjectProgress(book, s.id); const r = room.get(s.id); const n = diff(today, s.exam);
      return html`<li key=${s.id} class=${`subject t${s.tone}`}><button type="button" onClick=${() => app.open('subject', { id: s.id })}>
        <span class="subj-top"><${Gate} size=${46} open=${n === 0} /><span><strong>${s.name}</strong><small>${longDate(s.exam)}</small></span><b>${n === 0 ? 'اليوم' : daysCount(n)}</b></span>
        <${Woven} value=${p.done} max=${p.total} label=${`إنجاز ${s.name}`} />
        <span class="subj-foot"><span>${p.done} من ${lectures(p.total)}</span>${r && html`<span class=${r.free < 0 ? 'bad' : ''}>${r.free >= 0 ? `فراغك قبله ${duration(r.free)}` : `ناقصك ${duration(-r.free)}`}</span>`}</span></button></li>`;
    })}</ul>
    <section class="crowd" aria-labelledby="crowd-h"><div class="sec-head"><div><h2 id="crowd-h">زحمة أيامك</h2><p>الرقم عدد المحاضرات، والخط المنقّط طاقتك: ${capWords(book.prefs)}</p></div></div>
      <${LoadBars} days=${days.slice(0, end)} today=${today} picked=${picked} pick=${goTo} /></section>
    <ol class="road" ref=${list}>${shown.map((d, i) => html`<${Day} key=${d.date} d=${d} i=${i} last=${i === shown.length - 1} />`)}</ol>
    ${shown.length < end && html`<div class="acts center"><${Btn} kind="soft" icon="chevron-down" onClick=${() => setMore(true)}>كمّل الدرب (${daysCount(end - shown.length)})</${Btn}></div>`}
    ${over.length > 0 && html`<section class="passed"><h2>بوابات عبرتها</h2><ul>${over.map((s) => { const p = subjectProgress(book, s.id); return html`<li key=${s.id}><button type="button" onClick=${() => app.open('builder', { edit: s.id })}><${Tag} s=${s} /><span>${longDate(s.exam)}</span><span>${p.done} من ${lectures(p.total)}</span></button></li>`; })}</ul></section>`}`;
}
