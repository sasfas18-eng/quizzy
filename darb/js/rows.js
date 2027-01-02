// The steps of a task in its window: a row for each, with its name, its minutes and the days it falls on. They come filled in, by the
// kind of work the task's name says, and the student changes them or writes others.
import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Icon, IconBtn, Stepper } from './ui.js';
import { duration, relDay } from './dates.js';
import { aiTrouble } from './eye.js';
import { helper } from './files.js';
import { numbered, overOf } from './jobs.js';
import { STEPS } from './say.js';
import { LEAST, pasted, row, suggest } from './steps.js';

const focus = (id) => setTimeout(() => document.getElementById(id)?.focus(), 0); // once it is drawn
// «بكرة»، «بكرة والثلاثاء»، «من بكرة إلى الخميس»
const daysOf = (parts, n, today) => { const on = [...new Set(parts.filter((p) => p.n === n).map((p) => p.date))].sort().map((d) => relDay(d, today)); return on.length > 2 ? `من ${on[0]} إلى ${on[on.length - 1]}` : on.join(' و'); };

function Row({ r, i, last, only, when, put, drop, lift, next, back, paste }) {
  const box = useRef(); useLayoutEffect(() => { const e = box.current; e.style.height = 'auto'; e.style.height = `${e.scrollHeight + 2}px`; }, [r.name]);
  const who = r.name.trim() ? `«${r.name.trim()}»` : `الخطوة ${r.n}`;
  return html`<li class="step-line"><b class="step-n" aria-hidden="true">${r.n}</b>
    <div class="step-name"><textarea ref=${box} id=${`st-${r.key}`} rows="1" maxlength="120" enterkeyhint=${last ? 'done' : 'next'} autocomplete="off" aria-label=${`الخطوة ${r.n}`} placeholder="مثال: أجمع المصادر" value=${r.name} onInput=${(e) => put({ name: e.target.value.replace(/\n/g, ' ') })}
      onPaste=${(e) => { const text = e.clipboardData?.getData('text') || ''; if (/\S\s*\n\s*\S/.test(text)) { e.preventDefault(); paste(text); } }}
      onKeyDown=${(e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); next(); } else if (e.key === 'Backspace' && !r.name && !only) { e.preventDefault(); back(); } }}></textarea>${when && html`<small>${when}</small>`}</div>
    <${Stepper} label=${`دقائق ${who}`} value=${r.mins} set=${(mins) => put({ mins })} min=${LEAST} max=${600} step=${15} unit="د" />
    ${i > 0 ? html`<${IconBtn} id=${`up-${r.key}`} icon="arrow-up" label=${`قدّم ${who}`} onClick=${lift} />` : html`<span></span>`}
    <${IconBtn} icon="trash-2" label=${`شيل ${who}`} disabled=${only} onClick=${drop} />
  </li>`;
}

// `own` says that the rows are the student's, and not the ready ones they came with; `about` is the task, for whoever asks Claude.
export function Steps({ rows, own, set, job, parts, today, about, wrong }) {
  const [ai, setAi] = useState(null); const [busy, setBusy] = useState(false); const [fail, setFail] = useState(''); const [former, setFormer] = useState(null); const now = useRef(); now.current = { rows, own };
  useEffect(() => { let on = true; helper().then((h) => { if (on) setAi(() => h || null); }); return () => { on = false; now.current = null; }; }, []);
  const over = overOf(job, rows); const shown = numbered(rows, job); const named = numbered(rows.filter((r) => r.name.trim()), job); const begun = new Set((job?.parts || []).filter((t) => t.done).map((t) => t.n));
  const change = (l) => { setFormer(null); set(l); }; const room = rows.length < STEPS;
  const at = (i, fresh) => { const l = [...rows]; l.splice(i, 0, ...fresh); change(l.slice(0, STEPS)); if (fresh.length) focus(`st-${fresh[fresh.length - 1].key}`); };
  const ask = async () => {
    setBusy(true); setFail('');
    try { const got = await suggest(ai, about); if (now.current) { const was = now.current; set(got.map(row)); setFormer(was.own && was.rows.some((r) => r.name.trim()) ? was.rows : null); } } catch (e) { if (now.current) setFail(aiTrouble(e)); }
    if (now.current) setBusy(false);
  };
  return html`<div class="field"><span class="lbl">خطواتها: ${duration(rows.reduce((n, r) => n + r.mins, 0))}</span>
    ${!own && html`<p class="muted">هذي خطوات جاهزة، غيّرها مثل ما تبي.</p>`}
    <ol class="step-lines">${over.map((s) => html`<li key=${`over-${s.n}`} class="step-line did"><b class="step-n"><${Icon} name="check" size=${16} /><span class="sr">خلصت</span></b><span>${s.name}</span></li>`)}
      ${shown.map((r, i) => { const day = daysOf(parts, named.find((x) => x.key === r.key)?.n, today); return html`<${Row} key=${r.key} r=${r} i=${i} last=${i === rows.length - 1} only=${rows.length === 1} when=${day && r.ids.length && begun.has(rows[i].n) ? `الباقي ${day}` : day}
        put=${(o) => change(rows.map((x, j) => (j === i ? { ...x, ...o } : x)))} drop=${() => { change(rows.filter((x, j) => j !== i)); focus(`st-${(rows[i + 1] || rows[i - 1]).key}`); }}
        lift=${() => { const l = [...rows]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; change(l); focus(i > 1 ? `up-${r.key}` : `st-${r.key}`); }}
        next=${() => { const to = rows[i + 1]; if (to) focus(`st-${to.key}`); else if (r.name.trim() && room) at(i + 1, [row()]); }} back=${() => { change(rows.filter((x, j) => j !== i)); focus(`st-${(rows[i - 1] || rows[i + 1]).key}`); }}
        paste=${(text) => { const fresh = pasted(text).map(row); if (!r.name.trim() && !r.ids.length) { const l = [...rows]; l.splice(i, 1, ...fresh); change(l.slice(0, STEPS)); focus(`st-${fresh[fresh.length - 1].key}`); } else at(i + 1, fresh); }} />`; })}</ol>
    ${wrong && html`<small class="err" role="alert">اكتب خطوة وحدة على الأقل.</small>`}
    <div class="acts">${room && html`<button type="button" class="chip" onClick=${() => at(rows.length, [row()])}><${Icon} name="plus" size=${18} />خطوة</button>`}${!own && html`<button type="button" class="chip" onClick=${() => { const r = row(); set([r]); focus(`st-${r.key}`); }}>أكتبها بنفسي</button>`}
      ${former && html`<button type="button" class="chip" onClick=${() => { set(former); setFormer(null); }}>رجّع خطواتي</button>`}${ai && html`<${Btn} kind="soft" icon="sparkles" disabled=${busy || !about.title.trim()} onClick=${ask}>${busy ? 'يكتب خطواتها' : 'خطوات من Claude'}</${Btn}>`}</div>
    ${ai && html`<small role="status">${fail || 'Claude يقترحها من اسم مهمتك وملاحظاتك، وتُحسب من استخدامك.'}</small>`}</div>`;
}
