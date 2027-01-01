import test from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the account's database: merges updates the way the real one does, and can be cut off.
function server() {
  const docs = new Map(); const listeners = new Set(); const state = { down: false, writes: 0 };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], v) : clone(v); return a; };
  const snap = () => ({ metadata: { fromCache: false }, docs: [...docs].map(([id, d]) => ({ id, exists: true, data: () => clone(d) })) });
  const send = () => { for (const l of listeners) queueMicrotask(() => l(snap())); };
  const guard = (body) => { if (state.closed || (state.max && JSON.stringify(body).length > state.max)) throw Object.assign(new Error('refused'), { code: 'invalid_argument' }); if (state.down) throw Object.assign(new Error('down'), { code: 'unavailable' }); if (JSON.stringify(body).includes('undefined')) throw new Error('undefined'); state.writes++; };
  const col = {
    doc: (id) => ({
      async set(b) { guard(b); docs.set(id, clone(b)); send(); },
      async update(b) { guard(b); if (!docs.has(id)) throw Object.assign(new Error('missing'), { code: 'invalid_argument' }); deep(docs.get(id), b); send(); },
    }),
    onSnapshot(f) { listeners.add(f); queueMicrotask(() => f(snap())); return () => listeners.delete(f); },
  };
  return { state, docs, use: async (n) => (n === 'db' ? { collection: () => col } : { id: async () => 'u1' }) };
}
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const fast = (f) => setTimeout(f, 0);
globalThis.localStorage = undefined;
const { createStore, shardOf } = await import('../js/store.js');

const task = (id, o = {}) => ['tasks', { id, kind: 'own', title: id, date: '2027-01-03', mins: 30, ...o }];

test('two devices end up with the same book, even after one was cut off', async () => {
  const s = server();
  const phone = createStore({ use: s.use, schedule: fast }); const laptop = createStore({ use: s.use, schedule: fast });
  await phone.connect(); await laptop.connect(); await wait();
  phone.apply([task('a'), task('b')]); await wait(20);
  assert.equal(laptop.book.tasks.a.title, 'a');
  s.state.down = true;
  phone.apply([task('a', { done: 1 })]);
  laptop.apply([task('b', { title: 'ب' }), task('c')]);
  await wait(20);
  assert.equal(phone.status, 'offline');
  s.state.down = false;
  await phone.flush(); await laptop.flush(); await wait(20);
  assert.ok(laptop.book.tasks.a.done); assert.equal(phone.book.tasks.b.title, 'ب'); assert.ok(phone.book.tasks.c);
  const strip = (b) => JSON.stringify(Object.keys(b.tasks).sort().map((k) => b.tasks[k]));
  assert.equal(strip(phone.book), strip(laptop.book));
  assert.equal(phone.status, 'synced');
});

test('work done before the account answers is kept and sent, and the account is never wiped', async () => {
  const s = server();
  const first = createStore({ use: s.use, schedule: fast });
  await first.connect(); await wait(); first.apply([task('old')]); await wait(20);
  const second = createStore({ use: s.use, schedule: fast });
  second.apply([task('early')]);
  await second.connect(); await wait(20);
  assert.ok(second.book.tasks.old && second.book.tasks.early);
  assert.ok(first.book.tasks.early && first.book.tasks.old);
});

test('what a task no longer has is gone from the account too, also when it was taken back before the account answered', async () => {
  const s = server(); const phone = createStore({ use: s.use, schedule: fast }); await phone.connect(); await wait(10);
  const lec = (o = {}) => ['tasks', { id: 'l', kind: 'lec', subj: 's', lec: 'l', n: 0, title: '', date: '2027-01-03', mins: 30, done: 1, doneOn: '2027-01-03', ...o }]; const there = async () => { const tablet = createStore({ use: s.use, schedule: fast }); await tablet.connect(); await wait(20); return tablet.book.tasks.l; };
  phone.apply([lec()]); await wait(20); phone.apply([lec({ lv: 1, lvOn: '2027-01-03', was: '2027-01-05' })], {}, 'صعبة'); await wait(20);
  let t = await there(); assert.equal(t.lv, 1); assert.equal(t.was, '2027-01-05');
  phone.takeBack(); await wait(20); t = await there(); assert.ok(!('lv' in t) && !('lvOn' in t) && !('was' in t), JSON.stringify(t)); assert.ok(!('lv' in phone.book.tasks.l));
  s.state.down = true; phone.apply([lec({ lv: 2, lvOn: '2027-01-03' })], {}, 'نص'); await wait(20); s.state.down = false; await phone.flush(); phone.takeBack(); await phone.flush(); await wait(20); t = await there(); assert.ok(!('lv' in t), JSON.stringify(t));
  // another device, which has only heard of it
  phone.apply([lec({ lv: 3, lvOn: '2027-01-03' })]); await wait(20); const laptop = createStore({ use: s.use, schedule: fast }); await laptop.connect(); await wait(20); laptop.apply([lec()]); await wait(20); assert.ok(!('lv' in phone.book.tasks.l), 'the first one hears that it is gone'); assert.ok(!('lv' in await there()));
});

test('nothing is written when nothing changed', async () => {
  const s = server();
  const a = createStore({ use: s.use, schedule: fast }); await a.connect(); await wait(10);
  assert.equal(s.state.writes, 0, 'opening the page writes nothing');
  a.apply([task('x')]); await wait(20);
  const n = s.state.writes;
  const b = createStore({ use: s.use, schedule: fast }); await b.connect(); await wait(20);
  assert.equal(s.state.writes, n);
});

test('taking a change back restores the records, removes new ones, and reaches the other device', async () => {
  const s = server();
  const a = createStore({ use: s.use, schedule: fast }); const b = createStore({ use: s.use, schedule: fast });
  await a.connect(); await b.connect(); await wait();
  a.apply([task('x')]);
  a.apply([task('x', { title: 'جديد' }), task('y')], { prefs: { goal: 90 } }, 'تعديل');
  assert.equal(a.undoLabel, 'تعديل');
  assert.equal(a.takeBack(), 'تعديل'); await wait(20);
  assert.equal(a.book.tasks.x.title, 'x'); assert.ok(a.book.tasks.y.x); assert.equal(a.book.prefs.goal, 120);
  assert.equal(b.book.tasks.x.title, 'x'); assert.ok(b.book.tasks.y.x);
  assert.equal(a.takeBack(), null);
});

test('a page with no account works on the device alone', async () => {
  const a = createStore({ use: async () => null }); await a.connect();
  a.apply([task('x')]); assert.equal(a.status, 'device'); assert.ok(a.book.tasks.x);
});

test('a record always lives in the same document, and records spread out', () => {
  assert.equal(shardOf('tasks', 'abc'), shardOf('tasks', 'abc'));
  const used = new Set(Array.from({ length: 400 }, (_, i) => shardOf('tasks', `A:${i}`)));
  assert.equal(used.size, 16);
});

test('one document the account refuses does not stop the others', async () => {
  const s = server(); s.state.max = 3000;
  const a = createStore({ use: s.use, schedule: fast }); await a.connect(); await wait();
  a.apply([task('big', { note: 'ن'.repeat(3500) }), task('b'), task('c'), ['subjects', { id: 's1', name: 'التشريح', exam: '2027-02-01' }]]); await wait(30);
  assert.equal(a.status, 'full');
  assert.ok(s.docs.get('subjects').items.s1 && s.docs.get(shardOf('tasks', 'b')).items.b);
  a.apply([task('big', { note: 'قصيرة' })]); await wait(30);
  assert.equal(a.status, 'synced', 'goes up once it is small enough');
  assert.equal(s.docs.get(shardOf('tasks', 'big')).items.big.note, 'قصيرة');
});

test('a document removed from the account behind our back is written again whole', async () => {
  const s = server();
  const a = createStore({ use: s.use, schedule: fast }); await a.connect(); await wait();
  a.apply([task('a')]); await wait(20);
  s.docs.delete(shardOf('tasks', 'a'));
  a.apply([task('a', { title: 'بعد' })]); await wait(20);
  assert.equal(a.status, 'synced'); assert.equal(s.docs.get(shardOf('tasks', 'a')).items.a.title, 'بعد');
});

test('someone who may only look keeps their own copy on the device', async () => {
  const s = server(); s.state.closed = true;
  const a = createStore({ use: s.use, schedule: fast }); await a.connect(); await wait();
  a.apply([task('a')]); await wait(20);
  assert.equal(a.status, 'device'); assert.ok(a.book.tasks.a);
});

// One device's own line to the account: it can be cut, and what it missed arrives when it is back.
function line(s) {
  const me = { down: false, held: null };
  const cut = () => { if (me.down) throw Object.assign(new Error('down'), { code: 'unavailable' }); };
  me.use = async (n) => {
    const real = await s.use(n); if (n !== 'db') return real;
    const col = real.collection('');
    return { collection: () => ({
      doc: (id) => ({ set: async (b) => { cut(); return col.doc(id).set(b); }, update: async (b) => { cut(); return col.doc(id).update(b); } }),
      onSnapshot: (f) => col.onSnapshot((snap) => { if (me.down) me.held = () => f(snap); else f(snap); }),
    }) };
  };
  me.back = () => { me.down = false; };
  return me;
}

test('a device whose clock is behind still has the last word when it is the last to change something', async () => {
  const s = server(); let t = 9e8; const tick = () => (t += 10);
  const phone = createStore({ use: s.use, schedule: fast, now: tick }); const laptop = createStore({ use: s.use, schedule: fast, now: () => tick() - 5 * 60e3 }); // five minutes behind
  await phone.connect(); await laptop.connect(); await wait();
  phone.apply([task('a')], { prefs: { focus: 40 }, timer: { mode: 'focus', length: 25, left: 0, until: t + 1e6, task: 'a' } }); await wait(20);
  assert.equal(laptop.book.prefs.focus, 40);
  laptop.apply([task('a', { done: 1 })], { prefs: { focus: 50 }, timer: null }); await wait(20);
  assert.ok(phone.book.tasks.a.done, 'the tick arrives'); assert.equal(phone.book.prefs.focus, 50); assert.ok(phone.book.timer.x, 'and the timer stops on both');
  phone.apply([task('a', { done: 0 })]); await wait(20);
  assert.ok(!laptop.book.tasks.a.done, 'and the other way round');
});

// What the page moves by itself as the days pass is written quietly: `apply(changes, {}, '', true)`.
async function pair() {
  const s = server(); const phone = createStore({ use: s.use, schedule: fast }); const laptop = createStore({ use: s.use, schedule: fast });
  await phone.connect(); await laptop.connect(); await wait(); phone.apply([task('a')]); await wait(20);
  const apart = async (f) => { s.state.down = true; f(); await wait(20); s.state.down = false; await phone.flush(); await laptop.flush(); await wait(20); assert.deepEqual(phone.book.tasks.a, laptop.book.tasks.a, 'both show the same'); return phone.book.tasks.a; };
  const moved = (store, date) => [['tasks', { ...store.book.tasks.a, date }]];
  return { phone, laptop, apart, moved };
}
test('what the page moved by itself never buries what the student did on another device, in either order', async () => {
  for (const turn of [0, 1]) {
    const { phone, laptop, apart, moved } = await pair(); const auto = () => phone.apply(moved(phone, '2027-01-09'), {}, '', true); const tick = () => laptop.apply([['tasks', { ...laptop.book.tasks.a, done: 5, doneOn: '2027-01-03' }]]);
    const a = await apart(() => { for (const f of turn ? [auto, tick] : [tick, auto]) f(); }); assert.equal(a.done, 5); assert.equal(a.date, '2027-01-03');
  }
});
test('of two devices that moved it, the one that saw the later day wins; and day by day comes to the same as at once', async () => {
  const one = await pair(); const a = await one.apart(() => { one.laptop.apply(one.moved(one.laptop, '2027-01-07'), {}, '', true); one.phone.apply(one.moved(one.phone, '2027-01-04'), {}, '', true); }); assert.equal(a.date, '2027-01-07');
  const two = await pair(); const u = two.phone.book.tasks.a.u; const b = await two.apart(() => { for (const d of ['2027-01-04', '2027-01-05', '2027-01-06']) two.phone.apply(two.moved(two.phone, d), {}, '', true); two.laptop.apply(two.moved(two.laptop, '2027-01-06'), {}, '', true); });
  assert.equal(b.date, '2027-01-06'); assert.equal(b.u, u + 3);
});
test('a quiet change is not one the student can take back', async () => {
  const { phone, moved } = await pair(); phone.apply([task('b')], {}, 'إضافة'); phone.apply(moved(phone, '2027-01-04'), {}, '', true); assert.equal(phone.takeBack(), 'إضافة');
  assert.ok(phone.book.tasks.b.x, 'the last thing the student did is taken back'); assert.equal(phone.book.tasks.a.date, '2027-01-04');
});

test('an old change that arrives late does not bury a newer one', async () => {
  const s = server(); let t = 9e8; const now = () => (t += 10); const wire = line(s);
  const phone = createStore({ use: wire.use, schedule: fast, now }); const laptop = createStore({ use: s.use, schedule: fast, now });
  await phone.connect(); await laptop.connect(); await wait();
  phone.apply([task('a')]); await wait(20);
  wire.down = true;
  phone.apply([task('a', { title: 'old' })]); laptop.apply([task('a', { title: 'new' })]); await wait(20);
  wire.back(); await phone.flush(); await wait(40); // the phone speaks before it listens
  const kept = () => Object.values([...s.docs].find(([id]) => id.startsWith('tasks'))[1].items)[0].title;
  assert.equal(laptop.book.tasks.a.title, 'new'); assert.equal(kept(), 'new', 'the account has the newer one again'); assert.equal(phone.book.tasks.a.title, 'new', 'and so does the phone');
  const writes = s.state.writes; await wait(40); assert.equal(s.state.writes, writes, 'and nobody goes on writing');
});

// ---- the short schedule that the page leaves for the iPad's widget ----
const plan = (day, ...ids) => ({ newDay: 240, items: ids.map((id) => ({ id, kind: 'study', day, title: id })), days: [{ day, load: '' }] });
const left = (s) => s.docs.get('widget');

test('the schedule goes up beside the book, once, and never as an empty one that nobody needs', async () => {
  const s = server(); const a = createStore({ use: s.use, schedule: fast });
  a.leave(plan('2027-01-03', 'x')); await a.connect(); await wait(20);
  assert.deepEqual(left(s).items.map((x) => x.id), ['x'], 'what was left before the account answered goes up after it'); assert.match(left(s).at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  const n = s.state.writes; a.leave(plan('2027-01-03', 'x')); await wait(20); assert.equal(s.state.writes, n, 'the same schedule is not sent again');
  const b = createStore({ use: s.use, schedule: fast }); await b.connect(); b.leave({ days: [{ load: '', day: '2027-01-03' }], items: [{ title: 'x', day: '2027-01-03', kind: 'study', id: 'x' }], newDay: 240 }); await wait(20);
  assert.equal(s.state.writes, n, 'nor by another device, in whatever order its parts come');
  a.leave(plan('2027-01-03')); await wait(20); assert.deepEqual(left(s).items, [], 'an emptied schedule does go up');
  const t = server(); const c = createStore({ use: t.use, schedule: fast }); await c.connect(); c.leave(plan('2027-01-03')); await wait(20); assert.equal(t.state.writes, 0, 'a visitor with nothing writes nothing');
});

test('two devices that see different days do not answer each other for ever', async () => {
  const s = server(); const a = createStore({ use: s.use, schedule: fast }); const b = createStore({ use: s.use, schedule: fast }); await a.connect(); await b.connect(); await wait();
  a.leave(plan('2027-01-03', 'x')); b.leave(plan('2027-01-04', 'x')); await wait(60);
  const n = s.state.writes; assert.ok(n <= 3, `${n} writes`); await wait(60); assert.equal(s.state.writes, n);
});

test('a schedule that does not get through is no unsaved work, and goes up with the next change', async () => {
  const s = server(); const a = createStore({ use: s.use, schedule: fast }); await a.connect(); await wait(20);
  s.state.down = true; a.leave(plan('2027-01-03', 'x')); await wait(20);
  assert.equal(a.status, 'synced'); assert.equal(a.pending, 0); assert.equal(left(s), undefined);
  s.state.down = false; a.apply([task('y')]); await wait(20);
  assert.deepEqual(left(s).items.map((x) => x.id), ['x']); assert.equal(a.status, 'synced'); assert.ok(!('widget' in a.book) && a.book.tasks.y);
});

test('the newest schedule wins when one is still on its way', async () => {
  const s = server(); const real = s.use; let open; const gate = new Promise((r) => { open = r; });
  const slow = async (n) => { const x = await real(n); if (n !== 'db') return x; const col = x.collection(''); return { collection: () => ({ doc: (id) => ({ set: async (v) => { if (id === 'widget') await gate; return col.doc(id).set(v); }, update: (v) => col.doc(id).update(v) }), onSnapshot: (f) => col.onSnapshot(f) }) }; };
  const a = createStore({ use: slow, schedule: fast }); await a.connect(); await wait(10);
  a.leave(plan('2027-01-03', 'x')); await wait(5); a.leave(plan('2027-01-03', 'x', 'y')); await wait(5); open(); await wait(20);
  assert.deepEqual(left(s).items.map((x) => x.id), ['x', 'y']);
});
