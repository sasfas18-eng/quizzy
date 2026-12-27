// The page's side of the iPad's widget, and the widget's own code reading what the page wrote.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as A from '../js/actions.js';
import * as M from '../js/model.js';
import { add } from '../js/dates.js';
import { exampleChanges } from '../js/example.js';
import { answerTo, askedBy, feedOf, sessionFrom, short } from '../js/widget.js';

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
    ['study', T, 'الإحصاء', 'محاضرة 2', 50, 3], ['study', T, '', 'شراء دفتر', 20, 0], ['study', add(T, -2), 'الإحصاء', 'محاضرة 1', 50, 3], ['study', add(T, 1), 'الإحصاء', 'محاضرة 3', 50, 3], ['exam', add(T, 12), 'الإحصاء', 'اختبار', 0, 3],
  ]);
  assert.equal(f.items.find((x) => x.title === 'محاضرة 2').time, '5:30 م', 'a plain space, not the kind that never breaks');
  assert.equal(f.items[f.items.length - 1].time, '9:00 ص');
  assert.equal(f.days.length, 10); assert.equal(f.days[0].day, T);
  assert.deepEqual(f.days[0].load.split(' ').sort(), ['0-20', '3-50']); assert.equal(f.days[1].load, '3-50'); assert.equal(f.days[2].load, '');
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
const min36 = (ms) => Math.round(ms / 6e4).toString(36);
test('links: what counts as one, and what does not', () => {
  assert.deepEqual(askedBy('open-1a2b3c'), { open: '1a2b3c' });
  const e = min36(NOON);
  assert.deepEqual(askedBy(`log-50-${e}-abc`, NOON), { log: [{ id: `widget:${e}`, mins: 50, end: NOON, part: 0, key: 'abc' }] });
  const two = askedBy(`log-20p-${e}-0-50-${min36(NOON - 2 * 36e5)}-abc`, NOON).log; assert.deepEqual(two.map((x) => [x.mins, x.part, x.key]), [[20, 1, '0'], [50, 0, 'abc']]);
  for (const bad of ['', 'today', 'open-', 'open-ABC', 'open-../x', 'open-123456789', `log-50-${e}`, `log-4-${e}-0`, `log-301-${e}-0`, `log-50-${min36(NOON + 36e5)}-0`, `log-50-${min36(NOON - 15 * 864e5)}-0`, `log-50-${e}-abc-20`, `log-50-${e}-<b>`, 'log-', `log-${Array(7).fill(`50-${e}-0`).join('-')}`]) assert.equal(askedBy(bad, NOON), null, bad);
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

test('six sessions at most travel in one link, the newest first', async () => {
  const w = widgetOf(null); await w.load(NOON); let now = NOON; w.act('longer', now, { to: 180 });
  for (let i = 0; i < 9; i++) { w.act('go', now); now += 181 * 6e4; }
  const log = askedBy(w.links(now, 'large').find((x) => x.startsWith('log-')), now).log; assert.equal(log.length, 6); assert.ok(log.every((x, i) => !i || x.end < log[i - 1].end));
  assert.ok(w.links(now, 'large').find((x) => x.startsWith('log-')).length <= 128);
});
