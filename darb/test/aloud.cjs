// Reading a card aloud on devices with and without a voice for its language.
// Usage: node test/aloud.cjs <url> <shots dir> [width] [height]
const { chromium } = require('playwright'); const [,, url, out, W = 390, H = 844] = process.argv;
let fails = 0; const ok = (n, c, m = '') => { console.log(c ? 'ok' : 'NOT OK', n, c ? '' : m); if (!c) fails++; }; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(40); } return false; };
(async () => {
  const b = await chromium.launch();
  const device = async (voices, talks, q, a) => {
    const c = await b.newContext({ viewport: { width: +W, height: +H }, locale: 'ar-SA', timezoneId: 'Asia/Riyadh' });
    await c.addInitScript(({ voices, talks, q, a }) => {
      window.said = []; let now = null;
      const synth = { getVoices: () => voices, cancel() { if (now) { const u = now; now = null; setTimeout(() => u.onerror?.({ type: 'error', error: 'interrupted' }), 0); window.said.push('stop'); } }, speak(u) { now = u; window.said.push([u.text, u.lang, u.voice?.name || '']); if (talks) setTimeout(() => u.onstart?.({}), 20); } };
      Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      localStorage.setItem('darb:1', JSON.stringify({ v: 1, subjects: {}, tasks: {}, sessions: {}, cards: { a: { id: 'a', u: 1, x: 0, q, a, subj: '', task: '', due: 1, level: 0, seen: 0 } }, skips: {}, files: {}, prefs: {} }));
    }, { voices, talks, q, a });
    const p = await c.newPage(); p.on('pageerror', (e) => ok('no errors', false, e.message)); await p.clock.install({ time: new Date('2027-01-10T16:00:00+03:00') }); await p.goto(`${url}#cards`); await p.getByRole('button', { name: 'راجعها' }).click(); await p.waitForSelector('.flash'); return p;
  };
  const said = (p) => p.evaluate(() => window.said); const press = (p, name) => p.getByRole('button', { name, exact: true }).click(); const note = (p) => p.locator('.no-voice').innerText().catch(() => '');
  const EN = { name: 'Samantha', lang: 'en-US', localService: true }; const AR = { name: 'Majed', lang: 'ar-001', localService: true }; const FAR = { name: 'Online', lang: 'ar-SA', localService: false };
  let p = await device([EN, FAR], true, 'وش قانون فرانك ستارلنغ؟', 'زيادة العائد الوريدي تزيد حجم الضربة'); await press(p, 'اسمع'); ok('an Arabic card with no Arabic voice is said plainly', await until(async () => /ما لقيت صوت عربي في جهازك/.test(await p.locator('.flash').innerText()))); ok('and its words go nowhere', !(await said(p)).length, JSON.stringify(await said(p)));
  const wide = await p.evaluate(() => { const n = document.querySelector('.no-voice').getBoundingClientRect(); const b = document.querySelector('.flash .icon-btn').getBoundingClientRect(); return n.right > b.left && n.left < b.right && n.bottom > b.top && n.top < b.bottom; }); ok('the words and the button do not touch', !wide); if (out) await p.screenshot({ path: `${out}/aloud.png` });
  await press(p, 'أظهر الجواب'); ok('and it goes away with the next side', !(await p.locator('.no-voice').count()));
  p = await device([EN, AR], true, 'وش قانون فرانك ستارلنغ؟', 'زيادة العائد الوريدي تزيد حجم الضربة'); await press(p, 'اسمع'); ok('the question is read with the voice of the device', JSON.stringify((await said(p))[0]) === JSON.stringify(['وش قانون فرانك ستارلنغ؟', 'ar-001', 'Majed']), JSON.stringify(await said(p)));
  await press(p, 'وقّف القراءة'); ok('and can be stopped', (await said(p)).at(-1) === 'stop' && await p.getByRole('button', { name: 'اسمع', exact: true }).count() === 1); await wait(60); ok('stopping is not a failure', !(await note(p)));
  await press(p, 'اسمع'); await press(p, 'أظهر الجواب'); ok('the answer stops the question', await until(async () => (await said(p)).at(-1) === 'stop') && await p.getByRole('button', { name: 'اسمع', exact: true }).count() === 1); await press(p, 'اسمع'); ok('and is read when asked', /^زيادة/.test((await said(p)).at(-1)[0]));
  p = await device([], false, 'وش الربح؟', 'الإيراد ناقص التكلفة'); await press(p, 'اسمع'); await p.clock.runFor(4200); ok('a silent device is noticed', await until(async () => /ما لقيت صوت عربي/.test(await note(p))), await note(p)); ok('and the button is ready again', await p.getByRole('button', { name: 'اسمع', exact: true }).count() === 1);
  p = await device([AR], true, 'What is preload?', 'End diastolic volume'); await press(p, 'اسمع'); ok('an English card asks for an English voice', await until(async () => /صوت إنجليزي/.test(await note(p))), await note(p));
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); await b.close();
})().catch((e) => { console.log('STOPPED', String(e.stack || e).slice(0, 600)); process.exit(1); });
