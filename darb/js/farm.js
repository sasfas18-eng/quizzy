// «مزرعتي»: one farm for all the work. Every session that is finished is a tree on it, whatever it was for, and one can look at it by
// the day, the week, the month or the year. What stands where is worked out in js/orchard.js, and js/land.js draws it.
import { html, useEffect, useLayoutEffect, useMemo, useRef, useState } from './vendor/htm-preact.js';
import { Btn, IconBtn, Segment, useApp } from './ui.js';
import { TREES, Tree } from './art.js';
import { dayMonth, duration, hijri, hourWords, longDate, minuteOfDay, relDay, sessionsCount, treesCount } from './dates.js';
import { live } from './model.js';
import { SPANS, before, daysOf, farmOn, planted, sayDay, sayStretch, stretch, whole } from './orchard.js';
import { Land } from './land.js';
import { lightAt } from './light.js';
import { still } from './motion.js';
import { isOn, leftOf } from './timer.js';

const kept = { kind: 'month' }; // the farm as it was looked at last, while the page is open

// The picture, as large as the page has room for. A tap on a tree opens its session.
function Stage({ farm, light, say, round, again }) {
  const app = useApp(); const { today } = app; const box = useRef(); const canvas = useRef(); const land = useRef(); const pick = useRef(); const [high, setHigh] = useState(0); const [state, setState] = useState('wait');
  pick.current = (id) => app.open('finished', { id, review: true });
  useLayoutEffect(() => { const l = new Land(canvas.current, (id) => pick.current(id)); land.current = l; return () => l.end(); }, []);
  useLayoutEffect(() => {
    let was = [0, 0]; // a phone's browser hides its bars while the page is scrolled: that is no reason to draw the farm in another size
    const fit = () => { const w = box.current.clientWidth; if (!w || (w === was[0] && Math.abs(innerHeight - was[1]) < 140)) return; was = [w, innerHeight]; const h = Math.round(Math.min(w * 0.8, innerWidth < 760 ? Math.max(290, innerHeight * 0.5) : Math.max(380, Math.min(720, innerHeight - 240)))); land.current.size(w, h); setHigh(h); };
    fit(); const o = new ResizeObserver(fit); o.observe(box.current); addEventListener('resize', fit); return () => { o.disconnect(); removeEventListener('resize', fit); };
  }, []);
  useEffect(() => { let on = true; land.current.show(farm, { light, still: still(), today }).then((ok) => { if (on && ok) setState('ready'); }, () => { if (on) setState('failed'); }); return () => { on = false; }; }, [farm, light, today, round]);
  return html`<div class=${`stage ${light} ${state}`} ref=${box} style=${high && { height: `${high}px` }}>
    <canvas ref=${canvas} role="img" aria-label=${say}></canvas>
    ${state === 'wait' && html`<p class="stage-say" role="status">أجهّز مزرعتك</p>`}
    ${state === 'failed' && html`<div class="stage-say" role="alert"><p>ما وصلت صور المزرعة.</p><${Btn} kind="soft" icon="refresh-cw" onClick=${() => { setState('wait'); again(round + 1); }}>جرّب مرة ثانية</${Btn}></div>`}
  </div>`;
}

// Which stretch of time: its length, and the way to the ones before it.
function When({ when, kind, back, go, more }) {
  const label = SPANS.find((s) => s[0] === kind)[1];
  return html`<div class="farm-when"><${Segment} label="مزرعتك خلال" value=${kind} set=${(k) => go(k, 0)} options=${SPANS} />
    <div class="farm-step"><${IconBtn} icon="chevron-right" label=${`${label} اللي قبل`} disabled=${!more} onClick=${() => go(kind, back + 1)} /><p aria-live="polite"><strong>${when.name}</strong>${when.sub && html`<small>${when.sub}</small>`}</p><${IconBtn} icon="chevron-left" label=${`${label} اللي بعد`} disabled=${!back} onClick=${() => go(kind, back - 1)} /></div></div>`;
}

// The farm from the first day of the stretch to its last, or as far as the plan goes: a road, trodden up to today.
const WHOLE = 9000; // ms for all of it
function Days({ span, at, set, farm, say }) {
  const { today } = useApp(); const [playing, setPlaying] = useState(false); const now = useRef(at); now.current = at;
  const step = Math.max(1, Math.ceil((span.days * 110) / WHOLE)); const beat = Math.min(620, Math.max(110, (WHOLE * step) / span.days));
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => { const to = Math.min(span.days, now.current + step); set(to); if (to >= span.days) setPlaying(false); }, beat);
    return () => clearInterval(id);
  }, [playing, step, beat, span.days]);
  const play = () => { if (playing) { setPlaying(false); return; } if (at >= span.days || at === span.now) set(0); setPlaying(true); };
  const here = span.at(span.now) === today; const ahead = span.days > span.now; const away = at !== span.now; const p = (n) => n / span.days; const date = farm.on === today ? 'اليوم' : longDate(farm.on);
  return html`<section class="days" aria-label="مزرعتك يوم بيوم" style=${{ '--now': p(span.now), '--at': p(at) }}>
    <${IconBtn} icon=${playing ? 'pause' : 'play'} kind="go" label=${playing ? 'وقّف' : 'شفها تكبر من أول يوم'} onClick=${play} />
    <div class="days-road"><div class="days-marks" aria-hidden="true">${here && html`<u></u>`}</div>
      <input type="range" min="0" max=${span.days} step="1" value=${at} aria-label="اليوم" aria-valuetext=${`${date}. ${say}`} onInput=${(e) => { setPlaying(false); set(+e.target.value); }} /></div>
    <p class="days-say"><strong>${date}</strong><small>${farm.on === today ? longDate(today) : hijri(farm.on)}</small><span>${say}</span></p>
    ${(away || ahead) && html`<${Btn} kind="soft" icon=${away ? 'undo-2' : 'sprout'} onClick=${() => { if (away) { setPlaying(false); set(span.now); } else setPlaying(true); }}>${away ? (here ? 'ارجع لليوم' : 'ارجع لآخرها') : `شفها ${dayMonth(span.last)}`}</${Btn}>`}
  </section>`;
}

export function Farm() {
  const app = useApp(); const { book, today, minute } = app; const [kind, setKind] = useState(kept.kind); const [back, setBack] = useState(0); const [day, setDay] = useState(null); // null is today, also when it turns into the next one
  const [more, setMore] = useState(8); const [round, again] = useState(0); const light = lightAt(book.prefs, today, minute); const t = isOn(book.timer) && book.timer.mode === 'focus' ? book.timer : null;
  const run = t ? Math.floor((1 - leftOf(t, Date.now()) / (t.length * 6e4)) * 20) / 20 : null; // a step of a twentieth is enough for the eye
  const when = useMemo(() => stretch(kind, today, back), [kind, today, back]); const span = useMemo(() => daysOf(book, today, when), [book, today, when]); const at = day === null ? span.now : Math.min(span.days, day); const on = span.at(at);
  const farm = useMemo(() => farmOn(book, on, today, when, run), [book, on, today, when, run]); const list = useMemo(() => planted(book, when), [book, when]); const log = useMemo(() => [...list].reverse(), [list]);
  // A window over the page hides the farm: what was planted meanwhile comes up when the student is back.
  const held = useRef(farm); if (!app.covered) held.current = farm;
  const go = (k, b) => { kept.kind = k; setKind(k); setBack(b); setDay(null); setMore(8); };
  const say = sayDay(farm, book, today, when); const total = whole(live(book.sessions)); const nextKind = TREES.find((x) => x.at > total); const kinds = TREES.map((x, i) => ({ ...x, i, n: list.filter((s) => !s.part && s.tree % 8 === i).length }));
  return html`<div class=${`farm-top ${light}`}>
      <div class="farm-head"><div class="page-head"><div><h1>مزرعتي</h1><p>${sayStretch(list, when, today)}</p></div>${!total && html`<${Btn} kind="go" icon="play" onClick=${() => app.go('today')}>ابدأ جلسة</${Btn}>`}</div><${When} when=${when} kind=${kind} back=${back} go=${go} more=${before(book, when)} /></div>
      <${Stage} farm=${held.current} light=${light} say=${`مزرعتك، ${when.name}${on === today || span.days === 0 ? '' : `، ${longDate(on)}`}: ${say}`} round=${round} again=${again} /></div>
    ${span.days > 0 && (list.length > 0 || span.days > span.now) && html`<${Days} key=${farm.key} span=${span} at=${at} set=${(n) => setDay(n === span.now ? null : n)} farm=${farm} say=${say} />`}
    <section class="species"><div class="sec-head"><div><h2>أنواع الأشجار</h2><p>${nextKind ? `باقي ${sessionsCount(nextKind.at - total)} وتنفتح ${nextKind.name}` : 'فتحت كل الأنواع'}</p></div></div>
      <ul>${kinds.map((k) => html`<li key=${k.i} class=${total < k.at ? 'locked' : ''}><${Tree} kind=${k.i} size=${96} /><strong>${k.name}</strong><small>${k.home}</small><span>${total < k.at ? `بعد ${k.at} جلسة` : k.n ? treesCount(k.n) : 'ما زرعتها'}</span></li>`)}</ul></section>
    <section class="log"><div class="sec-head"><div><h2>سجل الجلسات</h2><p>${when.name}</p></div></div>${log.length ? html`<ul>${log.slice(0, more).map((s) => html`<li key=${s.id}><button type="button" onClick=${() => app.open('finished', { id: s.id, review: true })}><${Tree} kind=${s.tree} sapling=${!!s.part} size=${48} /><span><strong>${s.title || 'تركيز حر'}</strong><small>${relDay(s.date, today)}، ${hourWords(minuteOfDay(new Date(s.at)))}${s.label ? `، ${s.label}` : ''}${s.part ? '، توقفت قبل النهاية' : ''}</small>${s.note && html`<em>${s.note}</em>`}</span><b>${duration(s.mins)}</b></button></li>`)}</ul>${log.length > more && html`<${Btn} kind="soft" icon="chevron-down" onClick=${() => setMore(more + 40)}>أظهر أكثر</${Btn}>`}`
      : html`<p class="muted">ما فيه جلسات في هذه المدة.</p>`}</section>`;
}
