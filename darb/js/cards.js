// Flash cards: question, answer, and a date to see each one again.
import { html, useEffect, useMemo, useRef, useState } from './vendor/htm-preact.js';
import { Btn, Empty, Icon, IconBtn, Tag, useApp } from './ui.js';
import { Hoopoe } from './art.js';
import { cardsCount, daysCount, duration } from './dates.js';
import { gradeCard, live, subjectsOf } from './model.js';
import { subjectOf } from './actions.js';
import { dirOf } from './lecfiles.js';

const waitWords = (ms) => { const m = Math.round(ms / 6e4); if (m < 60) return `بعد ${duration(m)}`; const h = Math.round(m / 60); if (h < 24) return `بعد ${duration(h * 60)}`; return `بعد ${daysCount(Math.round(h / 24))}`; };
const GRADES = [['نسيت', 'x', 'crunch'], ['تردّدت', 'repeat', 'full'], ['أتقنت', 'check', 'calm']];

// Reads a card aloud with a voice that lives on the device, so that its words go nowhere.
const letters = (s, set) => (s.match(set) || []).length;
function Aloud({ text }) {
  const [on, setOn] = useState(false); const [say, setSay] = useState(''); const mine = useRef(null); const late = useRef(0);
  const stop = () => { clearTimeout(late.current); if (!mine.current) return; mine.current = null; try { speechSynthesis.cancel(); } catch { /* nothing to stop */ } setOn(false); };
  useEffect(() => { try { speechSynthesis.getVoices(); } catch { /* asked early: some browsers only then start to look for them */ } return stop; }, []);
  const read = () => {
    if (on) { stop(); return; }
    const arabic = letters(text, /[\u0621-\u064a]/g) >= letters(text, /[a-z]/gi); const none = `ما لقيت صوت ${arabic ? 'عربي' : 'إنجليزي'} في جهازك. فعّله من إعدادات الجهاز، أو اقرأ البطاقة بنفسك.`;
    const fail = () => { stop(); setSay(none); };
    try {
      const all = speechSynthesis.getVoices(); const fit = all.filter((v) => v.localService !== false && v.lang.toLowerCase().startsWith(arabic ? 'ar' : 'en'));
      if (all.length && !fit.length) { setSay(none); return; }
      const u = new SpeechSynthesisUtterance(text); const v = fit.find((x) => /^(ar.sa|en.us)$/i.test(x.lang)) || fit[0]; if (v) u.voice = v;
      u.lang = v ? v.lang : arabic ? 'ar-SA' : 'en-US'; u.rate = 0.95; let heard = false;
      u.onstart = () => { heard = true; }; u.onend = () => { if (mine.current === u) stop(); }; u.onerror = (e) => { if (mine.current === u && !/interrupted|canceled/.test(e.error)) fail(); };
      speechSynthesis.cancel(); mine.current = u; setSay(''); setOn(true); speechSynthesis.speak(u);
      late.current = setTimeout(() => { if (!heard && mine.current === u) fail(); }, 4000); // some devices have no voice and say nothing about it
    } catch { fail(); }
  };
  return html`<${IconBtn} icon=${on ? 'square' : 'volume-2'} label=${on ? 'وقّف القراءة' : 'اسمع'} onClick=${read} />${say && html`<p class="no-voice" role="status">${say}</p>`}`;
}

function Session({ ids, onEnd }) {
  const app = useApp(); const { book } = app;
  const [queue, setQueue] = useState(ids); const [shown, setShown] = useState(false); const [tally, setTally] = useState([0, 0, 0]);
  const card = book.cards[queue[0]]; const box = useRef();
  useEffect(() => { box.current?.focus(); }, [queue[0], queue.length]);
  const total = ids.length; const done = total - new Set(queue).size;
  const grade = (g) => {
    const s = subjectOf(book, card.subj);
    app.store.apply([['cards', gradeCard(card, g, Date.now(), s?.exam || '')]]);
    setTally((t) => t.map((n, i) => n + (i === g ? 1 : 0))); setShown(false);
    // A forgotten card returns before the session ends.
    setQueue((q) => (g === 0 ? [...q.slice(1, 4), q[0], ...q.slice(4)] : q.slice(1)));
  };
  useEffect(() => {
    const key = (e) => {
      if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter') && e.target.tagName !== 'BUTTON') { e.preventDefault(); setShown(true); }
      if (shown && ['1', '2', '3'].includes(e.key)) { e.preventDefault(); grade(+e.key - 1); }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  if (!card || card.x) {
    if (queue.length && (!card || card.x)) { setTimeout(() => setQueue((q) => q.slice(1)), 0); return null; }
    return html`<div class="card-end"><${Hoopoe} size=${128} /><h2>ثبّتّ ${cardsCount(total)}</h2><p>أتقنت ${tally[2]}، تردّدت في ${tally[1]}، ونسيت ${tally[0]}. كل بطاقة ترجع لك في وقتها.</p><${Btn} kind="pri lg" onClick=${onEnd}>تمام</${Btn}></div>`;
  }
  const s = subjectOf(book, card.subj);
  return html`<section class="review" aria-label="مراجعة البطاقات"><h1 class="sr">مراجعة البطاقات</h1>
    <div class="review-top"><${Btn} kind="soft" icon="x" onClick=${onEnd}>أنهِ المراجعة</${Btn}><span>${done + 1} من ${total}</span></div>
    <article class=${`flash t${s ? s.tone : 0}`} ref=${box} tabindex="-1">${s && html`<${Tag} s=${s} />`}<h2 dir=${dirOf(card.q)}>${card.q}</h2>
      ${shown ? html`<p class="answer" dir=${dirOf(card.a)}>${card.a}</p>` : html`<p class="think">جاوبها في بالك أول.</p>`}
      ${globalThis.speechSynthesis && html`<${Aloud} key=${`${card.id} ${shown}`} text=${shown ? card.a : card.q} />`}
    </article>
    ${shown ? html`<div class="grades">${GRADES.map(([name, ic, cls], g) => html`<button key=${g} type="button" class=${`grade ${cls}`} onClick=${() => grade(g)}><${Icon} name=${ic} /><b>${name}</b><small>${waitWords(gradeCard(card, g, Date.now(), s?.exam || '').due - Date.now())}</small></button>`)}</div>`
      : html`<div class="grades one"><${Btn} kind="go lg" icon="eye" onClick=${() => setShown(true)}>أظهر الجواب</${Btn}></div>`}
  </section>`;
}

export function Cards() {
  const app = useApp(); const { book } = app;
  const [run, setRun] = useState(null); const [subj, setSubj] = useState(''); const [q, setQ] = useState('');
  const cards = live(book.cards); const now = Date.now();
  const mine = useMemo(() => cards.filter((c) => (!subj || c.subj === subj) && (!q || `${c.q} ${c.a}`.includes(q.trim()))).sort((a, b) => a.due - b.due), [cards, subj, q]);
  const due = cards.filter((c) => c.due <= now && (!subj || c.subj === subj)).sort((a, b) => a.due - b.due);
  const used = subjectsOf(book).filter((s) => cards.some((c) => c.subj === s.id));
  const strong = cards.filter((c) => c.level >= 4).length;
  if (run) return html`<${Session} key=${run.key} ids=${run.ids} onEnd=${() => setRun(null)} />`;
  const head = html`<div class="page-head"><div><h1>البطاقات</h1><p>${cards.length ? `${cardsCount(cards.length)}${strong ? `، ثابت منها ${strong}` : ''}` : 'سؤال وجواب من كل محاضرة، وترجع لك قبل ما تنساها'}</p></div><div class="acts"><${Btn} kind="pri" icon="plus" onClick=${() => app.open('card')}>أضف بطاقات</${Btn}></div></div>`;
  if (!cards.length) return html`${head}<${Empty} art=${html`<${Hoopoe} size=${132} />`} level="h2" title="ابدأ ببطاقة وحدة" act=${html`<div class="acts"><${Btn} kind="go lg" icon="plus" onClick=${() => app.open('card')}>أضف بطاقات</${Btn}></div>`}>بعد كل محاضرة اكتب سؤالين أو ثلاثة. أذكّرك بها بعد يوم، ثم ثلاثة، ثم أسبوع. وإذا لها اختبار، ترجع لك قبله.</${Empty}>`;
  return html`${head}
    <section class=${`due ${due.length ? '' : 'none'}`}><${Hoopoe} size=${104} asleep=${!due.length} /><div><h2>${due.length ? `${cardsCount(due.length)} تنتظرك` : 'ما فيه شي مستحق الآن'}</h2><p>${due.length ? `تاخذ منك حوالي ${duration(Math.max(1, Math.round(due.length * 0.3)))}` : mine.length ? `أقربها ${waitWords(Math.max(6e4, mine[0].due - now))}` : ''}</p></div>
      ${due.length > 0 ? html`<${Btn} kind="go lg" icon="play" onClick=${() => setRun({ key: now, ids: due.slice(0, 60).map((c) => c.id) })}>راجعها</${Btn}>` : mine.length > 0 && html`<${Btn} kind="soft lg" onClick=${() => setRun({ key: now, ids: mine.slice(0, 20).map((c) => c.id) })}>راجع على أي حال</${Btn}>`}</section>
    <div class="card-tools"><div class="search"><${Icon} name="search" size=${18} /><input id="card-q" type="search" aria-label="ابحث في البطاقات" placeholder="ابحث في البطاقات" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      ${used.length > 0 && html`<div class="chips" role="group" aria-label="المادة"><button type="button" class="chip" aria-pressed=${!subj} onClick=${() => setSubj('')}>الكل</button>${used.map((s) => html`<button key=${s.id} type="button" class="chip" aria-pressed=${subj === s.id} onClick=${() => setSubj(s.id)}>${s.name}</button>`)}</div>`}</div>
    ${mine.length ? html`<ul class="card-list">${mine.slice(0, 200).map((c) => { const s = subjectOf(book, c.subj); return html`<li key=${c.id}><button type="button" onClick=${() => app.open('card', { id: c.id })}><strong dir=${dirOf(c.q)}>${c.q}</strong><span dir=${dirOf(c.a)}>${c.a}</span><small>${s && html`<${Tag} s=${s} />`}<span class="pips" aria-label=${`ثباتها ${Math.min(6, c.level)} من 6`}>${[0, 1, 2, 3, 4, 5].map((i) => html`<i class=${i < c.level ? 'on' : ''}></i>`)}</span><span>${c.due <= now ? 'مستحقة' : waitWords(c.due - now)}</span></small></button></li>`; })}</ul>${mine.length > 200 && html`<p class="muted">تظهر أول 200 بطاقة. ابحث لتصل للباقي.</p>`}`
      : html`<p class="muted">ما لقيت بطاقة بهذا البحث.</p>`}`;
}
