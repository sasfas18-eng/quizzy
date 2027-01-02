// Ramadan and the holidays on the page: one question, «متى تذاكر فيه؟», that a tap answers; the hours of a fasting day; the road lit by
// lanterns; and days off as one stretch instead of day by day.
import { html, useRef } from './vendor/htm-preact.js';
import { Btn, Icon, Segment, Stepper, useApp } from './ui.js';
import { Fanous } from './art.js';
import { add, dayMonth, daysCount, diff, duration, fastDay, hourWords, longDate, valid } from './dates.js';
import { prayers } from './prayers.js';
import { cityOn, feasts, hoursOn, lessOf, nextFast, runs, turns } from './ramadan.js';
import { replan } from './actions.js';
import { tasksOf } from './model.js';

const WAYS = [['night', 'بعد التراويح', 'moon-star'], ['dawn', 'بعد الفجر', 'sunrise'], ['asr', 'قبل الفطور', 'sunset'], ['same', 'نفس أوقاتي', 'clock']];
const nameOf = (fast) => WAYS.find(([k]) => k === fast)?.[1] || '';
// «9:15 م إلى 4:25 ص», or «من 5:40 ص» for who goes on from there as long as they like.
const hoursOf = (prefs, fast, date) => { const [from, to] = hoursOn({ ...prefs, fast }, date); return fast === 'dawn' || fast === 'asr' ? `من ${hourWords(from)}` : `${hourWords(from)} إلى ${hourWords(to % 1440)}`; };
// What the page sets for a way: its hours, and with them less time a day. Whoever keeps their hours keeps their time.
const wayPrefs = (prefs, fast) => ({ fast, fastCap: fast === 'same' ? 0 : prefs.fastCap || lessOf(prefs) });
// «بعد التراويح، 2 س في اليوم»
const fastWords = (prefs) => [turns(prefs) ? nameOf(prefs.fast) : 'بنفس أوقاتك', prefs.fastCap && `${duration(prefs.fastCap)} في اليوم`].filter(Boolean).join('، ');

// The four ways, each with its hours.
const Ways = ({ prefs, date, value = '', set }) => html`<div class="fast-ways" role="group" aria-label="متى تذاكر في رمضان؟">${WAYS.map(([k, name, icon]) => html`<button key=${k} type="button" aria-pressed=${value === k} onClick=${() => set(k)}><${Icon} name=${icon} size=${22} /><b>${name}</b><small>${hoursOf(prefs, k, date)}</small></button>`)}</div>`;

// ---- on the page of the day -----------------------------------------------------------------------
// Asked once, when it is two weeks away or the plan reaches it, and not again after any answer.
const SOON = 14;
const inPlan = (book, f) => tasksOf(book).some((t) => !t.done && t.date >= f.from && t.date <= f.to);
export function fastAsked(book, today) { const f = book.prefs.fast ? null : nextFast(today); return f && (diff(today, f.from) <= SOON || inPlan(book, f)) ? f : null; }
export function FastCard() {
  const app = useApp(); const { book, today, minute } = app; const f = fastAsked(book, today); if (!f) return null;
  const left = diff(today, f.from);
  const answer = (fast) => {
    const prefs = wayPrefs(book.prefs, fast);
    app.run(replan(book, today, minute, { prefs }).changes, { prefs, label: 'أوقات رمضان', text: `${fast === 'same' ? 'تمام، رمضان بنفس أوقاتك' : `تمام، في رمضان ${fastWords({ ...book.prefs, ...prefs })}`}. وتغيّرها من «أيامي وطاقتي».` });
  };
  return html`<section class="fast-sky fast-card" aria-labelledby="fast-h"><${Fanous} size=${76} /><div><h2 id="fast-h">${left > 1 ? `رمضان بعد ${daysCount(left)}` : left === 1 ? 'رمضان بكرة' : 'رمضان كريم'}</h2><p>متى تذاكر فيه؟ أنقل مذاكرتك للوقت اللي يناسبك وأخففها.</p></div>
    <${Ways} prefs=${book.prefs} date=${left > 0 ? f.from : today} set=${answer} /></section>`;
}

// Of a fasting day: how long there is until it is broken or begins, and when the student studies. Not beside the question.
export function FastLine({ date }) {
  const app = useApp(); const { book, today, minute } = app; const n = fastDay(date); if (!n || (date === today && fastAsked(book, today))) return null;
  const { prefs } = book; const city = cityOn({ ...prefs, fast: 'night' }, date); const at = (d, i) => prayers(city, d)[i][1];
  const dawn = at(date, 0); const iftar = at(date, 3); const next = fastDay(add(date, 1)) ? 1440 + at(add(date, 1), 0) : 0;
  const to = date !== today ? null : minute < dawn ? ['الفجر', dawn] : minute < iftar ? ['الفطور', iftar] : minute < next ? ['الفجر', next] : null;
  return html`<div class="fast-sky fast-line"><${Fanous} size=${34} /><div><p><b>${to ? `باقي على ${to[0]} ${duration(to[1] - minute)}` : `${n} رمضان`}</b></p>
      <p>${[`الفجر ${hourWords(dawn)}`, `الفطور ${hourWords(iftar)}`, prefs.fast && turns(prefs) && `مذاكرتك ${hoursOf(prefs, prefs.fast, date)}`].filter(Boolean).join('، ')}</p>
      ${!prefs.city && html`<button type="button" class="more" onClick=${() => app.open('days', { at: 'city' })}>على توقيت الرياض، اختر مدينتك</button>`}</div></div>`;
}

// ---- on the road ----------------------------------------------------------------------------------
// Every night of it a lantern hangs by the road, on the side that the road leaves free.
export const Lantern = ({ start }) => html`<span class=${`lamp ${start ? 'start' : ''}`} aria-hidden="true"><svg width="30" height="62" viewBox="0 0 30 62"><path d="M26 62V12a10 10 0 0 0-17-7" /></svg><${Fanous} size=${19} /></span>`;
// Where it begins, or where the road is in it already: what the student said of it.
export function FastMark({ date }) {
  const app = useApp(); const { prefs } = app.book;
  return html`<div class="mark-say"><p><b>${fastDay(date) === 1 ? 'أول يوم في رمضان' : 'أيام رمضان'}</b><span>${prefs.fast ? `تذاكر ${fastWords(prefs)}` : 'متى تذاكر فيه؟'}</span></p><button type="button" class="chip" onClick=${() => app.open('days', { at: 'fast' })}>${prefs.fast ? 'عدّلها' : 'اختر وقتك'}</button></div>`;
}
// The days of an Eid that the student has not closed yet.
export const FeastMark = ({ name, dates }) => { const app = useApp(); return html`<div class="mark-say"><p><b>${name}</b><span>${spanWords(dates[0], dates[dates.length - 1])}</span></p><button type="button" class="chip" onClick=${() => app.restDays(dates, true, name)}>خلّه إجازة</button></div>`; };
// The name of the holiday on a day, if there is one: date -> [name, its days].
export function feastDays(today, days) {
  const out = new Map();
  for (const [name, from, to] of feasts(today, days)) { const dates = []; for (let d = from; d <= to; d = add(d, 1)) dates.push(d); for (const d of dates) if (!out.has(d)) out.set(d, [name, dates]); }
  return out;
}

// ---- in the window of the student's days ----------------------------------------------------------
// «9 إلى 12 مارس»، «27 فبراير إلى 3 مارس»
export const spanWords = (from, to) => (from === to ? longDate(from) : `${from.slice(0, 7) === to.slice(0, 7) ? +from.slice(8) : dayMonth(from)} إلى ${dayMonth(to)}`);
// It stands there from two months before, or when the plan reaches it.
export function FastPart({ f, set, book, today }) {
  const r = nextFast(today); if (!r || (diff(today, r.from) > 60 && !inPlan(book, r))) return null;
  const less = f.fastCap > 0; const usual = lessOf(f);
  return html`<div class="field fast-part" id="fast-part"><span class="lbl">متى تذاكر في رمضان؟</span>
    <${Ways} prefs=${{ ...book.prefs, ...f }} date=${r.from > today ? r.from : today} value=${f.fast} set=${(k) => set(wayPrefs(f, k))} />
    ${f.fast && html`<div class="fast-much"><${Segment} label="كم تذاكر في اليوم؟" value=${less ? 'less' : 'usual'} set=${(v) => set({ fastCap: v === 'less' ? f.fastCap || usual : 0 })} options=${[['usual', 'وقتي العادي'], ['less', 'أخف']]} />
      ${less && html`<${Stepper} label="دقائق المذاكرة في اليوم" value=${f.fastCap} set=${(fastCap) => set({ fastCap })} min=${15} max=${600} step=${15} unit="د في اليوم" />`}</div>`}
    <small>${r.from > today ? `يبدأ ${longDate(r.from)}` : `إلى ${longDate(r.to)}`} حسب تقويم أم القرى.${f.city ? '' : ' والساعات على توقيت الرياض، واختر مدينتك تحت.'}</small></div>`;
}

const LONGEST = 120; // days in one holiday
const between = (from, to) => { const out = []; for (let d = from; d <= to; d = add(d, 1)) out.push(d); return out; };
// What stands in the two fields: the days, or what is wrong with them.
export function gapOf([from, to], today) {
  const end = to || from; if (!valid(from) || from < today || (to && !valid(to))) return { days: [] };
  return end < from ? { days: [], wrong: 'آخر يوم لازم يكون بعد أول يوم.' } : diff(from, end) >= LONGEST ? { days: [], wrong: `أطول إجازة ${daysCount(LONGEST)}.` } : { days: between(from, end) };
}
// Days off: those closed already, those that everyone has with a tap, and any others from one date to another.
export function Breaks({ skips, set, gap, setGap, today }) {
  const first = useRef(); const shut = (days) => days.every((d) => skips.includes(d)); const put = (days) => set([...new Set([...skips, ...days])].sort());
  const known = feasts(today); const ahead = known.map(([name, a, b]) => [name, between(a, b)]).filter(([, days]) => !shut(days)); const { days, wrong } = gapOf(gap, today);
  const words = (name, a, b) => `${name}، ${a === b ? dayMonth(a) : spanWords(a, b)}`; const said = (a, b) => { const x = known.find(([, c, d]) => c === a && d === b); return x ? words(x[0], a, b) : spanWords(a, b); };
  return html`<div class="field breaks" id="breaks-part" role="group" aria-labelledby="breaks-h"><span class="lbl" id="breaks-h">إجازاتك وأيام ما تذاكر فيها</span>
    ${skips.length + ahead.length > 0 && html`<div class="chips">${runs(skips).map(([a, b]) => html`<button key=${a} type="button" class="chip on" aria-label=${`شيل ${said(a, b)}`} onClick=${() => set(skips.filter((d) => d < a || d > b))}><${Icon} name="tent-tree" size=${17} />${said(a, b)}<${Icon} name="x" size=${15} /></button>`)}
      ${ahead.map(([name, list]) => html`<button key=${name + list[0]} type="button" class="chip" onClick=${() => put(list)}><${Icon} name="plus" size=${15} />${words(name, list[0], list[list.length - 1])}</button>`)}</div>`}
    <div class="from-to"><div><label for="br-from">من</label><input id="br-from" type="date" ref=${first} min=${today} value=${gap[0]} onInput=${(e) => setGap([e.target.value, gap[1]])} /></div><div><label for="br-to">إلى</label><input id="br-to" type="date" min=${gap[0] || today} value=${gap[1]} onInput=${(e) => setGap([gap[0], e.target.value])} /></div>
      <${Btn} kind="soft" icon="plus" disabled=${!days.length || shut(days)} onClick=${() => { put(days); setGap(['', '']); first.current.focus(); }}>أضفها</${Btn}></div>
    ${wrong ? html`<small class="err" role="alert">${wrong}</small>` : html`<small>ليوم واحد اترك «إلى» فاضي.</small>`}</div>`;
}
