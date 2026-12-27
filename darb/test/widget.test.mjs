// The page's side of the iPad's widget, and the widget's own code reading what the page wrote.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { add } from '../js/dates.js';
import { exampleChanges } from '../js/example.js';
import { leftOf, pause, sessionOf } from '../js/timer.js';
import { answerTo, askedBy, cleanLink, feedOf, isBehind, sessionFrom, short, timerOf } from '../js/widget.js';

const T = '2027-01-03'; const NOON = +new Date(`${T}T12:00:00`);
const put = (book, changes) => M.withChanges(book, changes.map(([k, r]) => [k, M.cleanRecord(k, r.id, { u: 1, ...r })]));
const example = () => A.replan(M.emptyBook(), T, 720, { also: exampleChanges(T, NOON) }).book;
const lec = (id, n, date, o = {}) => ['tasks', { id, lec: id, kind: 'lec', subj: 's', n, o: 0, t: null, title: '', mins: 50, date, ...o }];
const subject = ['subjects', { id: 's', name: 'الإحصاء', tone: 3, exam: add(T, 12), examAt: 540 }];

// ---- the short schedule ---------------------------------------------------------------------------
test('the schedule: today first, then what was missed, then the coming days and the exam', () => {
  const b = put(M.emptyBook(), [subject, lec('s:0', 0, add(T, -2)), lec('s:1', 1, T, { at: 1050 }), lec('s:2', 2, add(T, 1)), lec('s:3', 3, add(T, 30)), lec('s:4', 4, T, { done: 5, doneOn: T }), ['tasks', { id: 'own', kind: 'own', title: 'شراء دفتر', date: T, mins: 20 }]]);
  const f = feedOf(b, T);
  assert.deepEqual(f.items.map((x) => [x.kind, x.day, x.subject, x.title, x.mins, x.tone]), [
    ['study', T, 'الإحصاء', 'محاضرة 2', 50, 3], ['task', T, '', 'شراء دفتر', 20, 0], ['study', add(T, -2), 'الإحصاء', 'محاضرة 1', 50, 3], ['study', add(T, 1), 'الإحصاء', 'محاضرة 3', 50, 3], ['exam', add(T, 12), 'الإحصاء', 'اختبار', 0, 3],
  ]);
  assert.equal(f.items.find((x) => x.title === 'محاضرة 2').time, '5:30 م', 'a plain space, not the kind that never breaks');
  assert.equal(f.items[f.items.length - 1].time, '9:00 ص');
  assert.equal(f.days.length, 10); assert.equal(f.days[0].day, T);
  assert.deepEqual(f.days[0].load.split(' ').sort(), ['0-20', '3-50']); assert.equal(f.days[1].load, '3-50'); assert.equal(f.days[2].load, '');
});

test('what has no exam ahead is of a kind of its own, with its reviews, and so are the tasks of the student', () => {
  const b = put(M.emptyBook(), [['subjects', { id: 's', name: 'التاريخ', tone: 2 }], lec('s:0', 0, T), ['tasks', { id: 'r', kind: 'rev', subj: 's', date: add(T, 1), mins: 10, refs: [{ lec: 's:0', stage: 0 }] }], ['tasks', { id: 'o', kind: 'own', subj: 's', title: 'واجب', date: add(T, 2), mins: 20 }]]);
  assert.deepEqual(feedOf(b, T).items.map((x) => [x.kind, x.title]), [['free', 'محاضرة 1'], ['free', 'مراجعة 1'], ['task', 'واجب']]);
});

test('the schedule names a part, a review and a long title in few words', () => {
  const long = 'محاضرة طويلة جدا عن تاريخ الاقتصاد السعودي الحديث وتحولاته';
  const b = put(M.emptyBook(), [subject, lec('s:0', 0, T, { done: 5, doneOn: add(T, -1) }), lec('s:1', 1, T, { title: 'الانحراف المعياري' }), lec('s:2', 2, T, { title: long }), lec('s:3:0', 3, T, { lec: 's:3', o: 0, t: 90, mins: 45 }), lec('s:3:45', 3, add(T, 1), { lec: 's:3', o: 45, t: 90, mins: 45 }),
    ['tasks', { id: 'r', kind: 'rev', subj: 's', date: T, mins: 15, refs: [{ lec: 's:0', stage: 0 }] }], ['tasks', { id: 'f', kind: 'fin', subj: 's', date: add(T, 2), mins: 60 }], ['tasks', { id: 'o', kind: 'own', title: long, date: T, mins: 30 }]]);
  const titles = feedOf(b, T).items.map((x) => x.title);
  for (const t of ['الانحراف المعياري', 'محاضرة 3', 'محاضرة 4 (جزء 1)', 'محاضرة 4 (جزء 2)', 'مراجعة 1', 'مراجعة ختامية']) assert.ok(titles.includes(t), `${t} in ${titles.join(' | ')}`);
  const own = titles.find((t) => t.endsWith('…')); assert.ok(own && own.length <= 40 && long.startsWith(own.slice(0, -1)), own);
});

test('the schedule stays small, whatever the term holds', () => {
  const many = []; for (let s = 0; s < 6; s++) { many.push(['subjects', { id: `s${s}`, name: `مادة طويلة الاسم كثيرا رقم ${s} من مواد الترم الثاني`, tone: s, exam: add(T, 5 + s), examAt: 540 }]); for (let n = 0; n < 40; n++) many.push(lec(`s${s}:${n}`, n, add(T, n - 3), { subj: `s${s}`, title: 'اسم محاضرة متوسط الطول' })); }
  const f = feedOf(put(M.emptyBook(), many), T);
  assert.equal(f.items.length, 20); assert.equal(f.items.filter((x) => x.kind === 'exam').length, 4); assert.ok(new TextEncoder().encode(JSON.stringify(f)).length < 16384);
  assert.equal(new Set(f.items.map((x) => x.id)).size, 20); assert.ok(f.items.every((x) => /^[0-9a-z]{1,7}$/.test(x.id)));
  assert.ok(f.items.some((x) => x.day < T), 'what was missed is still there'); assert.ok(f.items.filter((x) => x.kind === 'study').every((x) => x.day <= add(T, 9)));
});

test('an empty book gives an empty schedule, and deleted things leave it', () => {
  assert.deepEqual(feedOf(M.emptyBook(), T).items, []);
  const b = put(M.emptyBook(), [subject, lec('s:1', 1, T)]); const gone = put(b, [['subjects', { ...b.subjects.s, x: 1 }], ['tasks', { ...b.tasks['s:1'], x: 1 }]]);
  assert.deepEqual(feedOf(gone, T).items, []); assert.ok(feedOf(gone, T).days.every((d) => d.load === ''));
});

// ---- its links ------------------------------------------------------------------------------------
const min36 = (ms) => Math.round(ms / 6e4).toString(36); const sec36 = (ms) => Math.ceil(ms / 1000).toString(36);
test('links: what counts as one, and what does not', () => {
  assert.deepEqual(askedBy('open-1a2b3c'), { open: '1a2b3c' });
  const e = min36(NOON);
  assert.deepEqual(askedBy('add'), { add: true });
  assert.deepEqual(askedBy(`log-50-${e}-abc`, NOON), { log: [{ id: `widget:s${min36(NOON - 50 * 6e4)}`, old: `widget:${e}`, mins: 50, end: NOON, part: 0, key: 'abc' }] });
  assert.equal(askedBy(`log-50px75-${e}-abc`, NOON).log[0].id, `widget:s${min36(NOON - 75 * 6e4)}`, 'a session that was paused is known by its start too');
  const two = askedBy(`log-20p-${e}-0-50-${min36(NOON - 2 * 36e5)}-abc`, NOON).log; assert.deepEqual(two.map((x) => [x.mins, x.part, x.key]), [[20, 1, '0'], [50, 0, 'abc']]);
  for (const bad of ['', 'today', 'open-', 'open-ABC', 'open-../x', 'open-123456789', `log-50-${e}`, `log-4-${e}-0`, `log-301-${e}-0`, `log-50-${min36(NOON + 36e5)}-0`, `log-50-${min36(NOON - 15 * 864e5)}-0`, `log-50-${e}-abc-20`, `log-50-${e}-<b>`, 'log-', `log-50x-${e}-0`, 'adds', 'fed-', `fed-${sec36(NOON + 36e5)}`, `fed-${sec36(NOON - 2 * 864e5)}`, `run-50-${e}-0`, `run-50q-${e}-${sec36(NOON + 6e4)}-0`, `run-0-${e}-${sec36(NOON + 6e4)}-0`, `run-301-${e}-${sec36(NOON + 6e4)}-0`, `run-50-${e}-${sec36(NOON + 56 * 6e4)}-0`, `run-50p-${e}-${sec36(51 * 6e4)}-0`, `run-50p-${e}-0-0`, `run-5b-${e}-${sec36(NOON - 1000)}-0`, `log-${Array(7).fill(`50-${e}-0`).join('-')}`]) assert.equal(askedBy(bad, NOON), null, bad);
  assert.equal(askedBy(`log-50-${e}-0-50-${min36(NOON - 20 * 864e5)}-0`, NOON).log.length, 1, 'an old one is left out, the new one stays');
});

test('a link opens its lecture or its exam, waits for the account, and says when it is gone', () => {
  const b = example(); const t = M.tasksOf(b).find((x) => !x.done && x.kind === 'lec'); const s = M.subjectsOf(b)[0];
  assert.deepEqual(answerTo(b, { open: short(t.id) }, false), ['task', { id: t.id }], 'at once, if it is here');
  const gate = feedOf(b, T).items.find((x) => x.kind === 'exam'); assert.deepEqual(answerTo(b, { open: gate.id }, false), ['subject', { id: s.id }]);
  assert.equal(answerTo(M.emptyBook(), { open: short(t.id) }, false), null); assert.deepEqual(answerTo(M.emptyBook(), { open: short(t.id) }, true), ['gone']);
});

test('sessions from the widget: each is asked about once', () => {
  let b = example(); const t = M.tasksOf(b).find((x) => !x.done && x.kind === 'lec');
  const { log } = askedBy(`log-50-${min36(NOON)}-${short(t.id)}-25p-${min36(NOON - 3 * 36e5)}-0`, NOON);
  assert.equal(answerTo(b, { log }, false), null, 'the account may have them already');
  const [name, { sessions }] = answerTo(b, { log }, true); assert.equal(name, 'logged'); assert.deepEqual(sessions.map((s) => [s.mins, s.part, s.task]), [[50, 0, t.id], [25, 1, '']]);
  const first = sessionFrom(b, sessions[0], sessions[0].task); assert.deepEqual([first.date, first.subj, first.title, first.label], [T, t.subj, A.titleOf(b, t), A.subjectOf(b, t.subj).name]);
  assert.deepEqual({ ...M.cleanRecord('sessions', first.id, first) }, { ...first, u: 0, x: 0 }, 'the store takes it as it is');
  b = put(b, [['sessions', first]]); assert.deepEqual(answerTo(b, { log }, true)[1].sessions.map((s) => s.mins), [25]);
  b = put(b, [['sessions', { ...sessionFrom(b, sessions[1], ''), x: 1 }]]); assert.deepEqual(answerTo(b, { log }, true), ['finished', { id: first.id, review: true }], 'all known: the newest one opens');
  b = put(b, [['sessions', { ...b.sessions[first.id], x: 1, u: 2 }]]); assert.deepEqual(answerTo(b, { log }, true)[1].sessions.map((s) => s.mins), [50], 'the newest can be kept after all');
});

test('its clock goes on here: the same session, the same end', () => {
  const b = example(); const t = M.tasksOf(b).find((x) => !x.done && x.kind === 'lec'); const from = min36(NOON - 20 * 6e4); const until = NOON + 30 * 6e4;
  const asked = askedBy(`run-50-${from}-${sec36(until)}-${short(t.id)}`, NOON); assert.equal(answerTo(b, asked, false), null, 'the account is asked first');
  const [name, { run }] = answerTo(b, asked, true); assert.equal(name, 'run'); const clock = timerOf(b, run);
  assert.deepEqual([clock.id, clock.mode, clock.length, clock.until, clock.task, clock.subj, leftOf(clock, NOON)], [`widget:s${from}`, 'focus', 50, until, t.id, t.subj, 30 * 6e4]);
  assert.deepEqual({ ...M.cleanTimer({ ...clock, u: 7 }) }, { ...clock, u: 7, x: 0 }, 'the store takes it as it is');
  b.timer = { ...clock, u: 7 }; assert.deepEqual(answerTo(b, asked, true), ['same'], 'the same tap again only shows it');
  b.timer = { ...pause(b.timer, NOON), u: 8 }; assert.deepEqual(answerTo(b, asked, true), ['same'], 'and a pause made here stays');
  assert.equal(answerTo(b, askedBy(`run-55-${from}-${sec36(until + 5 * 6e4)}-${short(t.id)}`, NOON), true)[0], 'run', 'five minutes more on the widget come along');
  b.timer = { x: 1, u: 9, id: clock.id, w: clock.w }; assert.equal(answerTo(b, asked, true)[0], 'over', 'ended here: it does not start again by itself');
  b.timer = null; const done = sessionOf({ ...clock, u: 7 }, until, {}); assert.deepEqual([done.id, done.mins, done.part, done.at], [clock.id, 50, 0, until]);
  const kept = put(b, [['sessions', done]]); assert.equal(answerTo(kept, asked, true)[0], 'over'); assert.deepEqual(answerTo(kept, askedBy(`log-50-${min36(until)}-0`, until), true), ['finished', { id: clock.id, review: true }], 'kept here once, so the widget is not asked about it');
});

test('its clock while it waits, its break, and one that ended on the way', () => {
  const b = example(); const from = min36(NOON - 20 * 6e4);
  const waits = timerOf(b, askedBy(`run-50p-${from}-${sec36(33 * 6e4)}-0`, NOON).run); assert.deepEqual([waits.until, waits.left, waits.task], [0, 33 * 6e4, '']);
  const rest = askedBy(`run-15b-${from}-${sec36(NOON + 6e4)}-0`, NOON); assert.equal(timerOf(b, rest.run).mode, 'long'); assert.equal(timerOf(b, { ...rest.run, mins: 5 }).mode, 'short');
  b.timer = M.cleanTimer({ id: 'own', mode: 'focus', length: 50, left: 50 * 6e4, until: NOON + 6e4, u: 1 }); assert.deepEqual(answerTo(b, rest, true), ['same'], 'a break there does not end the work here');
  b.timer = { ...b.timer, id: `widget:s${min36(NOON - 80 * 6e4)}` }; assert.equal(answerTo(b, rest, true)[0], 'run', 'but it follows the widget\'s own session');
  const past = askedBy(`run-50-${min36(NOON - 51 * 6e4)}-${sec36(NOON - 6e4)}-0`, NOON); assert.deepEqual([past.log[0].id, past.log[0].mins, past.log[0].end], [`widget:s${min36(NOON - 51 * 6e4)}`, 50, NOON - 6e4]);
});

test('the widget\'s own word on a session that was kept here with another length', () => {
  const b = example(); const from = NOON - 50 * 6e4; const id = `widget:s${min36(from)}`; const kept = put(b, [['sessions', { id, at: NOON, date: T, mins: 50, part: 0, note: 'فكرة', tree: 2, task: '', subj: '' }]]);
  const asked = askedBy(`log-30p-${min36(from + 30 * 6e4)}-0`, NOON); const [name, { sessions: [s] }] = answerTo(kept, asked, true); assert.deepEqual([name, s.id, s.mins, s.was], ['logged', id, 30, 50]);
  const now = sessionFrom(kept, s, ''); assert.deepEqual([now.mins, now.part, now.note, now.tree], [30, 1, 'فكرة', 2], 'its note and its tree stay');
  assert.equal(answerTo(kept, askedBy(`log-49p-${min36(from + 49 * 6e4)}-0`, NOON), true)[0], 'finished', 'a minute more or less is no question');
  const old = put(b, [['sessions', { id: `widget:${min36(NOON)}`, at: NOON, date: T, mins: 50, part: 0 }]]); assert.deepEqual(answerTo(old, askedBy(`log-50-${min36(NOON)}-0`, NOON), true), ['finished', { id: `widget:${min36(NOON)}`, review: true }], 'one that was kept before sessions had their start is known as well');
});

test('the invitation and the way back from the refresh', () => {
  assert.deepEqual(answerTo(M.emptyBook(), { add: true }, true), ['choose']); assert.deepEqual(answerTo(example(), { add: true }, true), ['added']); assert.equal(answerTo(M.emptyBook(), { add: true }, false), null);
  assert.deepEqual(answerTo(M.emptyBook(), askedBy(`fed-${sec36(NOON)}`, NOON), true), ['fed', { at: NOON }]);
});

test('the student\'s own widget: what the account may say about it, and when it is behind', () => {
  const refresh = 'https://claude.ai/artifact/AbC123xyz'; assert.deepEqual(cleanLink({ v: 1, refresh, daily: 83 }), { refresh, daily: 83, fed: 0 });
  for (const bad of [null, {}, { refresh: 'javascript:alert(1)' }, { refresh: 'https://claude.ai.evil.example/artifact/AbC123xyz' }, { refresh: `${refresh}"onclick=` }, { refresh: 'http://claude.ai/artifact/AbC123xyz' }]) assert.equal(cleanLink(bad), null, JSON.stringify(bad));
  assert.deepEqual(cleanLink({ refresh, daily: 'x', fed: -3 }), { refresh, daily: 0, fed: 0 });
  const at = (s) => +new Date(`${s}:00Z`); const link = { refresh, daily: 83, fed: 0 }; // 1:23 UTC
  assert.equal(isBehind(link, at('2027-01-03T09:00'), at('2027-01-03T10:00')), true); assert.equal(isBehind(link, at('2027-01-03T01:00'), at('2027-01-03T10:00')), false, 'the task has carried it since');
  assert.equal(isBehind(link, at('2027-01-03T01:00'), at('2027-01-03T01:25')), true, 'the task has only just begun'); assert.equal(isBehind({ ...link, fed: at('2027-01-03T09:05') }, at('2027-01-03T09:00'), at('2027-01-03T10:00')), false, 'the student sent it'); assert.equal(isBehind(link, 0, at('2027-01-03T10:00')), false);
});

test('a session that began before the day turned belongs to that day', () => {
  const b = M.emptyBook(); b.prefs = { ...b.prefs, newDay: 240 }; const end = +new Date('2027-01-04T04:20:00');
  assert.equal(sessionFrom(b, { id: 'w', mins: 60, end, part: 0 }, '').date, T); assert.equal(sessionFrom(b, { id: 'w', mins: 10, end, part: 0 }, '').date, '2027-01-04');
});

// ---- the widget's own code --------------------------------------------------------------------------
// It runs in the app with these names around it. Here they only write down what is drawn.
function widgetOf(data) {
  const node = (type) => (...parts) => { const n = { type, props: {}, kids: [] }; for (const p of parts.flat(9)) if (p && typeof p === 'object' && !p.type) Object.assign(n.props, p); else if (p !== null && p !== undefined && p !== false) n.kids.push(p); return n; };
  const box = { storage: { get: (k, d) => (k === 'data' ? data ?? d : d) }, console, Intl, Date, JSON, Math };
  for (const n of ['Text', 'VStack', 'HStack', 'ZStack', 'List', 'Header', 'Button', 'Icon', 'Path', 'RoundedRectangle', 'Circle', 'Spacer']) box[n] = node(n);
  box.Link = (url, ...kids) => ({ type: 'Link', props: { url }, kids: kids.flat(9) });
  vm.createContext(box); vm.runInContext(readFileSync(new URL('../widget/widget.js', import.meta.url), 'utf8'), box);
  const w = box.widget; const state = JSON.parse(JSON.stringify(w.initialState));
  const ctx = (now, family = 'large') => ({ state, now, family, width: 342, height: 358, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: 'ar-SA', units: { hours: 12 } });
  const walk = (n, f) => { if (n && n.type) { f(n); n.kids.forEach((k) => walk(k, f)); } };
  return { state, load: (now) => w.load(ctx(now)), act: (name, now, args = {}) => w.actions[name](ctx(now), args),
    links: (now, family) => { const out = []; walk(w.render(ctx(now, family)), (n) => { if (n.type === 'Link') out.push(n.props.url); }); return out.map((u) => u.split('#')[1]).filter(Boolean); },
    words: (now, family) => { const out = []; walk(w.render(ctx(now, family)), (n) => { if (n.type === 'Text') out.push(...n.kids.map(String)); }); return out.join(' | '); } };
}
const SIZES = ['small', 'medium', 'large', 'extraLarge', 'extraWide'];

test('on the widget only a lecture before an exam is ever late: without one the subject moves on, and a task stays to be done', async () => {
  const day = (i) => add(T, i); const item = (id, kind, i, subject) => ({ id, kind, day: day(i), time: '', subject, tone: 1, title: `محاضرة ${id}`, mins: 40 });
  const w = widgetOf({ at: new Date(NOON).toISOString(), newDay: 240, days: [], items: [item('a', 'free', 0, 'التاريخ'), item('b', 'free', 1, 'التاريخ'), item('c', 'free', 3, 'التاريخ'), item('d', 'study', 0, 'الكيمياء'), item('e', 'free', 2, 'اللغة'), item('f', 'exam', 6, 'الكيمياء'), item('g', 'task', 0, 'اللغة')] }); await w.load(NOON);
  assert.doesNotMatch(w.words(NOON, 'large'), /فاتت/);
  const later = w.words(NOON + 864e5, 'extraLarge').split(' | '); // each row: its day, its minutes, its subject, its title
  const dayOf = (id) => later[later.indexOf(`محاضرة ${id}`) - 3];
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'g'].map(dayOf), ['اليوم', 'بكرة', 'خميس', 'فاتت', 'بكرة', 'باقية'], later.join(' | '));
  assert.equal([...w.state.items].find((x) => x.id === 'a').day, [...w.state.items].find((x) => x.id === 'd').day, 'what it was given stays as it is');
});

test('the widget takes the schedule as the page wrote it, and its links lead back to the same lectures', async () => {
  const b = example(); const feed = feedOf(b, T); const w = widgetOf({ at: new Date(NOON).toISOString(), ...feed }); await w.load(NOON);
  assert.equal(w.state.items.length, feed.items.length); assert.deepEqual([...w.state.items].map((x) => [x.name, x.tone]), feed.items.map((x) => [x.subject || x.title, x.tone]));
  assert.equal(w.state.days.length, 10); assert.equal(w.state.newDay, b.prefs.newDay);
  for (const size of SIZES) {
    const links = w.links(NOON, size).filter((x) => x.startsWith('open-')); assert.ok(links.length, size);
    for (const l of links) { const [name, { id }] = answerTo(b, askedBy(l, NOON), true); assert.ok(name === 'task' ? M.tasksOf(b).some((t) => t.id === id && !t.done) : name === 'subject' && b.subjects[id], `${size} ${l}`); }
  }
});

test('a session of the widget arrives on the page with its lecture, its length and its hour', async () => {
  const b = example(); const feed = feedOf(b, T); const w = widgetOf({ at: new Date(NOON).toISOString(), ...feed }); await w.load(NOON);
  const first = M.tasksOf(b).find((t) => short(t.id) === feed.items[0].id);
  w.act('longer', NOON, { to: 50 }); w.act('go', NOON); const end = NOON + 50 * 6e4;
  for (const size of SIZES) {
    const log = w.links(end + 6e4, size).filter((x) => x.startsWith('log-')); assert.ok(log.length, `${size} offers it`);
    const [name, { sessions }] = answerTo(b, askedBy(log[0], end + 6e4), true); assert.equal(name, 'logged'); assert.deepEqual(sessions.map((s) => [s.mins, s.end, s.part, s.task]), [[50, end, 0, first.id]]);
  }
  // A break and a second session, ended early: the first one is still offered, after the second.
  w.act('rest', end + 6e4); w.act('go', end + 20 * 6e4, { id: feed.items[1].id }); w.act('finish', end + 40 * 6e4);
  const log = w.links(end + 41 * 6e4, 'extraWide').find((x) => x.startsWith('log-')); const [, { sessions }] = answerTo(b, askedBy(log, end + 41 * 6e4), true);
  assert.deepEqual(sessions.map((s) => [s.mins, s.part]), [[20, 1], [50, 0]]); assert.ok(log.length <= 128, 'no longer than a link may be');
  assert.ok(sessionFrom(b, sessions[0], sessions[0].task).title);
});

test('a tap on the widget\'s clock brings the page the very same session', async () => {
  const b = example(); const feed = feedOf(b, T); const w = widgetOf({ at: new Date(NOON).toISOString(), ...feed }); const start = NOON + 23456; await w.load(start); const first = M.tasksOf(b).find((t) => short(t.id) === feed.items[0].id);
  assert.ok(!w.links(start, 'medium').some((x) => /^(run|log)-/.test(x)), 'while nothing runs, the clock opens the page itself');
  w.act('longer', start, { to: 50 }); w.act('go', start); let now = start + 20 * 6e4; const id = `widget:s${min36(start)}`;
  const runs = (at, size) => [...new Set(w.links(at, size).filter((x) => x.startsWith('run-')))].map((x) => askedBy(x, at).run); const near = (a, c) => Math.abs(a - c) < 1000;
  const follow = (at, size) => { const [run, ...more] = runs(at, size); assert.ok(run && !more.length, `${size}: one session`); assert.equal(run.id, id, size); return timerOf(b, run); };
  for (const size of SIZES) { const t = follow(now, size); assert.ok(near(leftOf(t, now), 30 * 6e4), size); assert.equal(t.task, first.id); assert.equal(t.length, 50); }
  w.act('go', now); now += 25 * 6e4; for (const size of SIZES) { const t = follow(now, size); assert.equal(t.until, 0); assert.ok(near(t.left, 30 * 6e4), `${size}: it waits here too`); }
  w.act('go', now); w.act('longer', now); for (const size of SIZES) { const t = follow(now + 6e4, size); assert.equal(t.length, 55); assert.ok(near(leftOf(t, now + 6e4), 34 * 6e4), size); }
  // The page keeps the session at its end. The widget's own word on it names the same one, although it was paused for 25 minutes.
  const mine = follow(now + 6e4, 'large'); const kept = put(b, [['sessions', sessionOf({ ...mine, x: 0 }, mine.until, {})]]); now += 36 * 6e4;
  for (const size of SIZES) assert.deepEqual(answerTo(kept, askedBy(w.links(now, size).find((x) => x.startsWith('log-')), now), true), ['finished', { id, review: true }], size);
  assert.deepEqual(answerTo(b, askedBy(w.links(now, 'large').find((x) => x.startsWith('log-')), now), true)[1].sessions.map((s) => [s.id, s.mins, s.part]), [[id, 55, 0]]);
  // Its break, and a session that is ended early after a pause.
  w.act('rest', now); const rest = runs(now + 6e4, 'large')[0]; assert.deepEqual([rest.rest, rest.mins, rest.id], [true, 5, `widget:s${min36(now)}`]);
  now += 10 * 6e4; w.act('go', now); w.act('go', now + 12 * 6e4); w.act('go', now + 30 * 6e4); w.act('finish', now + 40 * 6e4); const log = askedBy(w.links(now + 41 * 6e4, 'medium').find((x) => x.startsWith('log-')), now + 41 * 6e4).log;
  assert.deepEqual(log.map((x) => [x.id, x.mins, x.part]), [[`widget:s${min36(now)}`, 22, 1], [id, 55, 0]]);
});

test('a session that ran while the widget got its new code is known by its start as well', async () => {
  const w = widgetOf(null); const from = NOON - 10 * 6e4; Object.assign(w.state, { end: NOON + 40 * 6e4, total: 50 * 6e4 }); assert.equal(askedBy(w.links(NOON, 'large').find((x) => x.startsWith('run-')), NOON).run.id, `widget:s${min36(from)}`);
  await w.load(NOON); assert.equal(w.state.from, from); w.act('go', NOON + 6e4); assert.equal(askedBy(w.links(NOON + 36e5, 'large').find((x) => x.startsWith('run-')), NOON + 36e5).run.id, `widget:s${min36(from)}`);
});

test('an empty schedule invites to fill it, and the link leads there', async () => {
  const w = widgetOf({ at: new Date(NOON).toISOString(), ...feedOf(M.emptyBook(), T) }); await w.load(NOON); for (const size of ['medium', 'large', 'extraLarge', 'extraWide']) assert.deepEqual(w.links(NOON, size), ['add'], size);
});

test('six sessions at most travel in one link, the newest first', async () => {
  const w = widgetOf(null); await w.load(NOON); let now = NOON; w.act('longer', now, { to: 180 });
  for (let i = 0; i < 9; i++) { w.act('go', now); now += 181 * 6e4; }
  const log = askedBy(w.links(now, 'large').find((x) => x.startsWith('log-')), now).log; assert.equal(log.length, 6); assert.ok(log.every((x, i) => !i || x.end < log[i - 1].end));
  assert.ok(w.links(now, 'large').find((x) => x.startsWith('log-')).length <= 128);
  // Each of them paused and tied to a lecture with a long key: fewer fit, and the link still counts.
  const long = 'zzzzzzz'; w.state.items = [{ id: long, exam: false, day: 0, time: '', name: 'مادة', title: '', tone: 0, mins: 50 }]; now += 3 * 864e5;
  for (let i = 0; i < 6; i++) { w.act('go', now, { id: long }); w.act('go', now + 100 * 6e4); w.act('go', now + 200 * 6e4); w.act('finish', now + 330 * 6e4 - 60e3); now += 331 * 6e4; }
  const link = w.links(now, 'large').find((x) => x.startsWith('log-')); assert.ok(link.length <= 128, `${link.length}`); const some = askedBy(link, now).log; assert.ok(some.length >= 4, `${some.length}`); assert.ok(some.every((x) => x.key === long));
});
