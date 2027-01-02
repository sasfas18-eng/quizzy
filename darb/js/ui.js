// Shared pieces of the page.
import { createContext, html, useContext, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { ICONS } from './icons.js';
import { DAYS, DAYS_SHORT, dayMonth, diff, dow, duration, lectures, relDay, tasksCount, westernDigits } from './dates.js';
import { isOver, state, stateOf } from './planner.js';
import { LEVELS } from './model.js';
import { handIn, markOf } from './jobs.js';

export const App = createContext(null);
export const useApp = () => useContext(App);

export const Icon = ({ name, size = 20 }) => html`<svg class="i" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICONS[name] || '' }} />`;
export const Btn = ({ kind = '', icon, children, ...p }) => html`<button type="button" class=${`btn ${kind}`} ...${p}>${icon && html`<${Icon} name=${icon} />`}<span>${children}</span></button>`;
export const IconBtn = ({ icon, label, kind = '', size, ...p }) => html`<button type="button" class=${`icon-btn ${kind}`} aria-label=${label} title=${label} ...${p}><${Icon} name=${icon} size=${size} /></button>`;

export function useNow(on, every = 500) {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    if (!on) return undefined;
    set(Date.now());
    const id = setInterval(() => set(Date.now()), every);
    return () => clearInterval(id);
  }, [on, every]);
  return on ? Math.max(now, Date.now()) : Date.now();
}

// A calculation that takes a slow phone a moment follows the student's taps instead of holding them up.
// Gives the last result, and a function for the one that belongs to what is on the screen right now.
export function useLater(make, deps) {
  const kept = useRef(null); const [, draw] = useState(0);
  if (!kept.current) kept.current = { deps, value: make() };
  const same = kept.current.deps.every((d, i) => d === deps[i]);
  const now = () => { if (!same) kept.current = { deps, value: make() }; return kept.current.value; };
  useEffect(() => {
    if (same) return undefined;
    const id = setTimeout(() => { now(); draw((n) => n + 1); }, 120);
    return () => clearTimeout(id);
  }, deps);
  return [kept.current.value, now];
}

// How many windows hold the page still: a dialog can open over the focus view.
let holds = 0;
export function useHold() {
  useEffect(() => {
    document.documentElement.classList.toggle('locked', ++holds > 0);
    return () => { document.documentElement.classList.toggle('locked', --holds > 0); };
  }, []);
}
// Windows lie on top of each other, and only the one on top can be tapped: the page's messages belong to it.
const layers = [];
export function useLayer() {
  const [top, setTop] = useState(true);
  useEffect(() => { layers[layers.length - 1]?.(false); layers.push(setTop); return () => { layers.splice(layers.indexOf(setTop), 1); layers[layers.length - 1]?.(true); }; }, []);
  return top;
}
// What was said on the page before the window opened stays there: it would only cover the window's buttons.
export function Say({ top }) {
  const app = useApp(); const ref = useRef(); const [from] = useState(() => Date.now() - 1000); const list = top ? app.toasts.filter((t) => t.at >= from) : [];
  // Where the window scrolls, its last button can still come out from under the message.
  useEffect(() => { const box = ref.current.previousElementSibling; if (box) box.classList.toggle('room', list.length > 0 && (box.classList.contains('room') || box.scrollHeight > box.clientHeight + 1)); }, [list.length]);
  return html`<div class="dlg-say" ref=${ref}><${Toasts} list=${list} drop=${app.drop} /></div>`;
}
// Night or day, as it looks now: the student's own choice, then Claude's, then the device's.
export const isDark = () => { const r = document.documentElement; const m = r.dataset.mode; if (m) return m === 'night'; const t = r.dataset.theme; if (t) return t === 'dark'; return matchMedia('(prefers-color-scheme: dark)').matches; };
export function useDark() {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const on = () => setDark(isDark()); on();
    const q = matchMedia('(prefers-color-scheme: dark)'); q.addEventListener('change', on);
    const o = new MutationObserver(on); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] });
    return () => { q.removeEventListener('change', on); o.disconnect(); };
  }, []);
  return dark;
}

export function Dialog({ title, sub, onClose, children, foot, size = '', busy }) {
  const ref = useRef(); const down = useRef(null); const top = useLayer();
  useLayoutEffect(() => { // before the screen is drawn again, so that one window takes the place of another without a blink
    const d = ref.current;
    if (!d.open) d.showModal();
    d.querySelector('h2').focus({ preventScroll: true }); // not the close button: a screen reader starts at the title
    return () => { if (d.open) d.close(); };
  }, []);
  useHold();
  return html`<dialog ref=${ref} class=${`dlg ${size}`} aria-label=${title} onCancel=${(e) => { if (e.target !== ref.current) return; e.preventDefault(); if (!busy) onClose(); }}
    onPointerDown=${(e) => { down.current = e.target; }} onClick=${(e) => { if (e.target === ref.current && down.current === ref.current && !busy) onClose(); }}>
    <header class="dlg-top"><div><h2 tabindex="-1">${title}</h2>${sub && html`<p>${sub}</p>`}</div><${IconBtn} icon="x" label="إغلاق" onClick=${onClose} /></header>
    <div class="dlg-body">${children}</div>
    <${Say} top=${top} />
    ${foot && html`<footer class="dlg-foot">${foot}</footer>`}
  </dialog>`;
}

export function Stepper({ id, label, value, set, min = 0, max = 999, step = 1, unit = '', size = '' }) {
  const [typed, setTyped] = useState(null);
  const put = (v) => set(Math.min(max, Math.max(min, v)));
  const snap = (dir) => { setTyped(null); put(dir > 0 ? Math.floor(value / step + 1e-9) * step + step : Math.ceil(value / step - 1e-9) * step - step); };
  return html`<div class=${`stepper ${size}`} role="group" aria-label=${label}>
    <button type="button" aria-label=${`زيادة: ${label}`} disabled=${value >= max} onClick=${() => snap(1)}><${Icon} name="plus" size=${18} /></button>
    <span class="stepper-v"><input id=${id} inputmode="numeric" autocomplete="off" size="3" aria-label=${label} value=${typed ?? String(value)}
      onFocus=${(e) => { setTyped(String(value)); const t = e.target; setTimeout(() => t.select(), 0); }} onBlur=${() => setTyped(null)}
      onInput=${(e) => { const s = westernDigits(e.target.value).replace(/\D/g, '').slice(0, 4); setTyped(s); if (s) put(+s); }}
      onKeyDown=${(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); snap(1); } if (e.key === 'ArrowDown') { e.preventDefault(); snap(-1); } }} />${unit && html`<small>${unit}</small>`}</span>
    <button type="button" aria-label=${`إنقاص: ${label}`} disabled=${value <= min} onClick=${() => snap(-1)}><${Icon} name="minus" size=${18} /></button>
  </div>`;
}

export const Segment = ({ label, options, value, set, kind = '' }) => html`<div class=${`segment ${kind}`} role="group" aria-label=${label}>${options.map(([v, text]) => html`<button key=${v} type="button" aria-pressed=${value === v} onClick=${() => set(v)}>${text}</button>`)}</div>`;
// How well a lecture is known. A tap on what is chosen takes it back.
export const Level = ({ label = 'كيف هي معك؟', value = 0, set }) => html`<div class="segment levels" role="group" aria-label=${label}>${[1, 2, 3].map((lv) => html`<button key=${lv} type="button" class=${`lv${lv}`} aria-pressed=${value === lv} onClick=${() => set(value === lv ? 0 : lv)}>${LEVELS[lv]}</button>`)}</div>`;
export const Switch = ({ id, label, hint, on, set }) => html`<label class="switch" for=${id}><span>${label}${hint && html`<small>${hint}</small>`}</span><input id=${id} type="checkbox" role="switch" checked=${on} onChange=${(e) => set(e.target.checked)} /><i aria-hidden="true"></i></label>`;
export const Field = ({ id, label, hint, children, error }) => html`<div class="field"><label for=${id}>${label}</label>${children}${hint && !error && html`<small>${hint}</small>`}${error && html`<small class="err" role="alert">${error}</small>`}</div>`;
export const Woven = ({ value, max, label, tone = '' }) => html`<div class=${`woven ${tone}`} role="progressbar" aria-label=${label} aria-valuemin="0" aria-valuemax=${max} aria-valuenow=${Math.min(value, max)}><i style=${{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }}></i></div>`;
export const Tag = ({ s, children }) => html`<span class=${`tag t${s ? s.tone : 0}`}>${children || s?.name}</span>`;
export const Empty = ({ art, title, children, act, level = 'h3' }) => html`<div class="empty">${art}<${level}>${title}</${level}>${children && html`<p>${children}</p>`}${act}</div>`;

export const STATE_WORD = { calm: 'سالك', full: 'مضغوط', crunch: 'زنقة' };
export const loadWords = (d) => `${d.lecs ? lectures(d.lecs) : d.tasks ? tasksCount(d.tasks) : 'فاضي'}${d.mins ? `، ${duration(d.mins)}` : ''}${d.mins > d.todo ? (d.todo ? `، باقي ${duration(d.todo)}` : '، خالص') : ''}`;

const dayName = (d, i, today) => (i === 0 && d.date === today ? 'اليوم' : DAYS_SHORT[dow(d.date)]);
// The days ahead as columns, today at the right, the part that is done in green. `before` draws the old load behind the new one.
export function LoadBars({ days, before = null, today, picked, pick, tall = 132 }) {
  const top = Math.max(1.15, 1.2 * Math.max(0, ...days.map((d) => Math.min(2, d.full))), ...(before || []).map((d) => Math.min(2, d.full))); // room for the number above the highest
  const inside = (r) => r < 0.97 && (r / top) * tall >= 30; // the number goes inside its bar, unless that would put it on the dotted line
  const h = (r) => `${(Math.min(2, r) / top) * 100}%`;
  const box = useRef();
  return html`<div class="bars" ref=${box} style=${{ '--tall': `${tall}px`, '--cap': h(1) }} role=${pick ? 'group' : 'img'} aria-label=${pick ? 'حمل الأيام' : `حمل الأيام: ${days.filter((d) => d.mins).slice(0, 12).map((d) => `${relDay(d.date, today)} ${loadWords(d)}`).join('، ')}`} tabindex=${pick ? null : 0}>
    ${days.map((d, i) => {
      const old = before?.[i]; const st = stateOf(d);
      const body = html`<span class="bar-col" aria-hidden="true">
          ${old && old.mins > 0 && html`<i class="old" style=${{ height: h(old.full) }}></i>`}
          ${d.mins > 0 && html`<i class=${`new ${st} ${inside(d.full) ? 'in' : ''}`} style=${{ height: h(d.full) }} data-n=${d.lecs || null}>${d.mins > d.todo && html`<u style=${{ height: `${(1 - d.todo / d.mins) * 100}%` }}></u>`}</i>`}
          ${d.off && !d.mins && html`<em title="راحة"></em>`}
        </span>
        <span class="bar-day" aria-hidden="true">${dayName(d, i, today)}</span> <span class=${`bar-num ${d.exams.length ? 'exam' : d.dues.length ? 'hand' : ''}`} aria-hidden="true">${d.exams.length || d.dues.length ? html`<${Icon} name=${d.exams.length ? 'flag' : markOf(d.dues)} size=${15} />` : +d.date.slice(8)}</span>`;
      const words = `${dayName(d, i, today)} ${d.exams.length ? '' : +d.date.slice(8)}${diff(today, d.date) === 1 ? '، بكرة' : ''}: ${d.off && !d.mins ? 'راحة' : loadWords(d)}${d.exams.length ? `، اختبار ${d.exams.map((s) => s.name).join(' و')}` : ''}${d.dues.length ? `، ${handIn(d.dues)}` : ''}`;
      return pick
        ? html`<button key=${d.date} type="button" class=${`bar ${picked === d.date ? 'picked' : ''}`} aria-pressed=${picked === d.date} aria-label=${words} title=${words} onClick=${() => pick(d.date)}>${body}</button>`
        : html`<span key=${d.date} class="bar" title=${words}>${body}</span>`;
    })}
  </div>`;
}

export function CapEditor({ cap, off, set, idp = 'cap' }) {
  return html`<div class="caps">${[6, 0, 1, 2, 3, 4, 5].map((d) => {
    const rest = off.includes(d);
    const mins = rest ? 0 : cap[d];
    const put = (m) => {
      const c = [...cap]; if (m > 0) c[d] = m;
      const o = off.filter((x) => x !== d);
      set({ cap: c, off: m > 0 ? o : o.length >= 6 ? o : [...o, d] });
    };
    return html`<div key=${d} class=${`cap-row ${rest ? 'rest' : ''}`}><span id=${`${idp}-${d}`}>${DAYS[d]}</span>
      <div class="stepper" role="group" aria-labelledby=${`${idp}-${d}`}>
        <button type="button" aria-label=${`زيادة وقت ${DAYS[d]}`} disabled=${mins >= 720} onClick=${() => put(rest ? Math.max(30, 60) : Math.min(720, (Math.floor(mins / 30) + 1) * 30))}><${Icon} name="plus" size=${18} /></button>
        <output>${rest ? 'راحة' : duration(mins)}</output>
        <button type="button" aria-label=${`إنقاص وقت ${DAYS[d]}`} disabled=${rest} onClick=${() => put(mins <= 30 ? 0 : (Math.ceil(mins / 30) - 1) * 30)}><${Icon} name="minus" size=${18} /></button>
      </div></div>`;
  })}</div>`;
}
// `fast`: Ramadan is among the days it is said of.
export function capWords(prefs, fast = false) {
  const by = new Map();
  for (const d of [0, 1, 2, 3, 4, 5, 6]) { const m = prefs.off.includes(d) ? 0 : prefs.cap[d]; by.set(m, [...(by.get(m) || []), d]); }
  const list = [...by].sort((a, b) => b[1].length - a[1].length);
  return list.map(([m, ds], i) => (i === 0 && ds.length > 1 ? `${m ? duration(m) : 'راحة'} في اليوم` : `${ds.map((d) => DAYS[d]).join(' و')} ${m ? duration(m) : 'راحة'}`)).join('، ') + (fast && prefs.fast && prefs.fastCap ? `، وفي رمضان ${duration(prefs.fastCap)}` : '');
}

// Choose a day while seeing how full each one is.
// One day to choose; or, with `parts` (day -> minutes), the days a task is spread over, each pressed and with its own part: its time, or
// what `say` calls it.
export function DayStrip({ days, today, value, set, add = 0, label = 'اختر اليوم', id, parts = null, say = null }) {
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, []);
  return html`<div class="strip" role="group" aria-label=${label} ref=${ref} id=${id}>${days.map((d) => {
    const part = parts?.get(d.date) || 0; const size = part && (say ? say(d.date) : duration(part)); const mine = parts ? part > 0 : d.date === value; const load = d.todo + part;
    const r = d.cap ? (load + (mine ? 0 : add)) / d.cap : 9;
    const st = d.cap ? state(r) : 'off'; const none = isOver(d) ? 'خالص' : 'فاضي'; const day = relDay(d.date, today).split(' ')[0];
    return html`<button key=${d.date} type="button" class=${st} aria-pressed=${mine} onClick=${() => set(d.date)} aria-label=${`${day} ${dayMonth(d.date)} ${part ? `${size} منها` : d.off ? 'راحة' : d.todo ? `${duration(d.todo)}، ${d.todoLecs ? lectures(d.todoLecs) : tasksCount(d.open)}، ${STATE_WORD[st] || ''}` : none}`}>
      <b>${day}</b> <small>${dayMonth(d.date)}</small> <i><u style=${{ height: `${Math.min(100, (d.cap ? load / d.cap : 0) * 100)}%` }}></u></i><small>${part ? size : d.off ? 'راحة' : d.todo ? duration(d.todo) : none}</small></button>`;
  })}</div>`;
}

export const Toasts = ({ list, drop }) => html`<div class="toasts" role="status" aria-live="polite">${list.map((t) => html`<div key=${t.id} class=${`toast ${t.acts.length > 1 ? 'asks' : ''}`}><span>${t.text}</span>${t.acts.length > 1 ? html`<div class="toast-acts">${t.acts.map(([label, act]) => html`<button key=${label} type="button" onClick=${() => { drop(t.id); act(); }}>${label}</button>`)}</div>` : t.acts.map(([label, act]) => html`<button key=${label} type="button" onClick=${() => { act(); drop(t.id); }}>${label}</button>`)}<${IconBtn} icon="x" size=${18} label="إخفاء" onClick=${() => drop(t.id)} /></div>`)}</div>`;
