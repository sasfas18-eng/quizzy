import test from 'node:test';
import assert from 'node:assert/strict';

// A stand-in for the account's database: merges updates the way the real one does, and can be cut off.
function server() {
  const docs = new Map(); const listeners = new Set(); const state = { down: false, writes: 0 };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const deep = (a, b) => { for (const [k, v] of Object.entries(b)) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? deep(a[k], v) : clone(v); return a; };
  const snap = () => ({ metadata: { fromCache: false }, docs: [...docs].map(([id, d]) => ({ id, exists: true, data: () => clone(d) })) });
  const send = () => { for (const l of listeners) queueMicrotask(() => l(snap())); };
  const guard = (body) => { if (state.down) throw Object.assign(new Error('down'), { code: 'unavailable' }); if (JSON.stringify(body).includes('undefined')) throw new Error('undefined'); state.writes++; };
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
