// Keeps the book: at once on this device, and in the student's own Claude account when the page is
// opened there, so a phone and a laptop show the same thing. Works offline and catches up later.
import { diff } from './dates.js';
import { KINDS, cleanBook, cleanPrefs, cleanRecord, cleanTimer, emptyBook, merge } from './model.js';
import { cleanLink } from './widget.js';

const KEY = 'darb:1';
const LAST = 'darb:last';
const SOME = ['again', 'lv', 'lvOn', 'rep', 'src', 'was', 'pos', 'job', 'due']; // what only some tasks have
const SHARDS = 16; // documents per kind, so that none comes near the 256 KB a document may hold

// The same words for the same thing: the account may give the parts of a record back in another order.
const textOf = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

// Every record always lives in the same document, whichever device writes it.
export function shardOf(kind, id) {
  if (kind === 'subjects' || kind === 'skips' || kind === 'classes') return kind;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `${kind}-${h % SHARDS}`;
}

export function createStore({ now = Date.now, schedule = setTimeout, use = null } = {}) {
  let who = read(LAST) || 'guest';
  const keyFor = (id) => (id === 'guest' ? KEY : `${KEY}:${id}`);
  const load = (id) => {
    try { return cleanBook(JSON.parse(read(keyFor(id)) || 'null')); } catch { return emptyBook(); }
  };
  let book = load(who);
  let status = 'device'; // device | temporary | connecting | saving | synced | offline | full
  let col = null;
  let heard = false; // the account's own copy has been read at least once
  const exists = new Set();
  let wrote = false; // the account has taken at least one change from this page
  const dirty = new Map(); // document id -> Set of record ids, or true for prefs and timer
  const again = new Map(); // what was sent up a second time, and which version of it: once each, never in circles
  const has = new Map(); // task id -> which of SOME the account's copy may have
  const subs = new Set();
  let undo = [];
  let busy = false;
  let feed = ''; // the short schedule for the iPad's widget that has still to go up, and the one the account has
  let fed = '';
  let feeding = false;
  let link = null; // the student's own widget, where there is one: see js/widget.js
  let retry = 0;
  let timer = null;
  let saveTimer = null;
  let last = 0;

  // Two changes in the same millisecond still have an order. And a change is later than what it changes, even where this
  // device's clock is behind the one that wrote it; the odd milliseconds keep two such devices from a tie.
  const stamp = (was) => { last = Math.max(last + 1, now()); const u = was?.u || 0; return last > u ? last : u + 1 + Math.floor(Math.random() * 999); };
  // What the page moves by itself as the days pass counts as just after what it changes, by a step for each day it moves.
  // So whatever the student did meanwhile, on any device, is stronger; and of two devices the later day wins.
  const hush = (was, rec) => (was?.u || 0) + Math.max(1, was?.date ? diff(was.date, rec.date) : 1);
  const tell = () => { for (const f of subs) f(); };
  const setStatus = (s) => { if (s !== status) { status = s; tell(); } };

  function keepLocal() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushLocal, 60);
  }
  function flushLocal() {
    clearTimeout(saveTimer); saveTimer = null;
    const ok = write(keyFor(who), JSON.stringify(book));
    if (!ok && !col) setStatus('temporary');
  }

  const mark = (doc, id) => {
    if (id === true) { dirty.set(doc, true); return; }
    const set = dirty.get(doc);
    if (set instanceof Set) set.add(id); else dirty.set(doc, new Set([id]));
  };

  function commit(next, touched) {
    book = next;
    for (const [doc, id] of touched) mark(doc, id);
    keepLocal();
    if (col) { setStatus('saving'); push(500); }
    tell();
  }

  // changes: [[kind, record]], patch: {prefs, timer}. `label` makes the change one the student can take back. `quiet` is for
  // what the page moved by itself.
  function apply(changes, patch = {}, label = '', quiet = false) {
    const next = { ...book };
    const touched = []; const before = [];
    for (const [kind, rec] of changes) {
      const ok = rec && cleanRecord(kind, rec.id, rec);
      if (!ok) continue;
      if (next[kind] === book[kind]) next[kind] = { ...book[kind] };
      before.push([kind, book[kind][ok.id] || { ...ok, x: 1 }]);
      next[kind][ok.id] = { ...ok, u: (quiet ? hush : stamp)(book[kind][ok.id], ok) };
      touched.push([shardOf(kind, rec.id), rec.id]);
    }
    let prefsBefore = null;
    if (patch.prefs) {
      prefsBefore = book.prefs;
      next.prefs = cleanPrefs({ ...book.prefs, ...patch.prefs, u: stamp(book.prefs) });
      touched.push(['prefs', true]);
    }
    if ('timer' in patch) {
      next.timer = patch.timer ? { ...patch.timer, x: 0, u: stamp(book.timer) } : { x: 1, id: book.timer?.id || '', w: book.timer?.w || '', u: stamp(book.timer) };
      touched.push(['timer', true]);
    }
    if (!touched.length) return;
    if (label) { undo = [...undo.slice(-19), { label, before, prefs: prefsBefore }]; }
    commit(next, touched);
  }

  function takeBack() {
    const step = undo[undo.length - 1];
    if (!step) return null;
    undo = undo.slice(0, -1);
    apply(step.before, step.prefs ? { prefs: step.prefs } : {});
    return step.label;
  }

  // ---- the account ----
  const noted = (id, r) => { const now = SOME.filter((k) => r[k] !== undefined && r[k] !== null); if (now.length) has.set(id, new Set([...(has.get(id) || []), ...now])); };
  // `update` merges field by field, so what a task no longer has is sent as null. Without that it would stay in the account.
  const outgoing = (kind, id) => {
    const r = book[kind][id]; if (kind !== 'tasks') return r;
    const gone = [...(has.get(id) || [])].filter((k) => !(k in r)); noted(id, r);
    return gone.length ? { ...r, ...Object.fromEntries(gone.map((k) => [k, null])) } : r;
  };
  const payload = (doc) => {
    if (doc === 'prefs') return { prefs: book.prefs };
    if (doc === 'timer') return { timer: book.timer || { x: 1, u: 1 } };
    const kind = doc.split('-')[0];
    const items = {};
    for (const id of Object.keys(book[kind])) if (shardOf(kind, id) === doc) items[id] = outgoing(kind, id);
    return { items };
  };
  const patchFor = (doc, ids) => {
    if (ids === true) return payload(doc);
    const kind = doc.split('-')[0];
    const items = {};
    for (const id of ids) if (book[kind][id]) items[id] = outgoing(kind, id);
    return { items };
  };

  function push(wait = 500) {
    clearTimeout(timer);
    timer = schedule(flush, wait);
  }
  async function flush() {
    if (!col || busy || !heard) return;
    if (!dirty.size) { setStatus('synced'); hand(); return; }
    busy = true;
    setStatus('saving');
    const refused = new Map(); // documents the account will not take as they are, such as one that has grown too big
    try {
      while (dirty.size && col) {
        const [doc, ids] = dirty.entries().next().value;
        dirty.delete(doc);
        try {
          // `update` merges record by record, so another device's records in the same document stay.
          if (exists.has(doc)) await col.doc(doc).update(patchFor(doc, ids)).catch((e) => { if (e?.code !== 'invalid_argument') throw e; return col.doc(doc).set(payload(doc)); });
          else { await col.doc(doc).set(payload(doc)); exists.add(doc); }
          wrote = true;
        } catch (e) {
          if (e?.code === 'invalid_argument') { refused.set(doc, ids); continue; }
          const again = dirty.get(doc);
          dirty.set(doc, ids === true || again === true ? true : new Set([...ids, ...(again || [])]));
          throw e;
        }
      }
      retry = 0;
      hand();
      for (const [doc, ids] of refused) if (!dirty.has(doc)) dirty.set(doc, ids); // tried again with the next change
      if (refused.size && !wrote) { col = null; setStatus('device'); } else setStatus(refused.size ? 'full' : 'synced'); // nothing taken at all: this person may only look
    } catch (e) {
      for (const [doc, ids] of refused) if (!dirty.has(doc)) dirty.set(doc, ids);
      const code = e?.code;
      if (code === 'quota_exceeded') setStatus('full');
      else if (['revoked', 'not_granted', 'capability_disabled', 'capability_removed'].includes(code)) { col = null; setStatus('device'); } else {
        setStatus('offline');
        retry = Math.min(retry + 1, 6);
        push(1500 * 2 ** retry);
      }
    } finally { busy = false; }
  }

  // The widget's schedule is worked out from the book, so it is never merged and never counts as unsaved work: if it does
  // not get through, the next change brings it again. It goes up when the book or the day of this device has changed, and
  // never in answer to another device's: two that see different days would answer each other for ever.
  async function hand() {
    if (!feed || !col || !heard || feeding || (dirty.size && !busy)) return;
    const text = feed; const schedule = JSON.parse(text);
    if (text === fed || (!fed && !schedule.items.length)) { feed = ''; return; }
    feeding = true;
    try { await col.doc('widget').set({ at: new Date(now()).toISOString().replace(/\.\d+/, ''), ...schedule }); fed = text; } catch { /* no word of it to the student */ }
    feeding = false;
    if (fed === text) { if (feed === text) feed = ''; else hand(); }
  }

  function hear(snap) {
    const incoming = emptyBook(); incoming.prefs = null; incoming.timer = null; let mine = null; let given = 0;
    for (const d of snap.docs) {
      const data = d.data() || {};
      if (!snap.metadata.fromCache) exists.add(d.id);
      if (d.id === 'prefs') incoming.prefs = data.prefs ? cleanPrefs(data.prefs) : null;
      else if (d.id === 'timer') incoming.timer = cleanTimer(data.timer);
      else if (d.id === 'widget') { const { at, ...rest } = data; fed = textOf(rest); given = Date.parse(at) || 0; }
      else if (d.id === 'link') mine = cleanLink(data);
      else {
        const kind = d.id.split('-')[0];
        if (!KINDS.includes(kind)) continue;
        for (const [id, r] of Object.entries(data.items || {})) {
          const ok = cleanRecord(kind, id, r);
          if (ok) { incoming[kind][id] = ok; if (kind === 'tasks') noted(id, r); }
        }
      }
    }
    const merged = merge(book, incoming); const linked = mine ? { ...mine, fed: Math.max(mine.fed, link?.fed || 0), given } : snap.metadata.fromCache ? link : null;
    const news = merged !== book || textOf(linked) !== textOf(link); link = linked;
    if (merged !== book) { book = merged; keepLocal(); }
    if (news) tell();
    if (snap.metadata.fromCache) return;
    const first = !heard; heard = true;
    if (!first && (busy || dirty.size)) return; // this device's own changes are still on their way
    // What this device has and the account does not, or has older, goes up: at the start, and when another device that was
    // cut off has just sent an old change over a newer one.
    const behind = (doc, id, mine, theirs) => {
      const u = mine?.u || 0; if (u <= (theirs?.u || 0)) return;
      if (!first) { const key = `${doc} ${id}`; if (again.get(key) === u) return; again.set(key, u); }
      mark(doc, id);
    };
    for (const kind of KINDS) for (const r of Object.values(book[kind])) behind(shardOf(kind, r.id), r.id, r, incoming[kind][r.id]);
    behind('prefs', true, book.prefs, incoming.prefs); behind('timer', true, book.timer, incoming.timer);
    if (dirty.size) push(first ? 0 : 500); else { if (first) setStatus('synced'); hand(); }
  }

  async function connect() {
    const claude = use || globalThis.claude?.use;
    if (!claude) return;
    setStatus('connecting');
    const slow = setTimeout(() => { if (!heard) setStatus('offline'); }, 8000);
    let db = null; let user = null;
    try { [db, user] = await Promise.all([claude('db'), claude('user')]); } catch { /* handled below */ }
    const id = await Promise.resolve(user?.id?.()).catch(() => null);
    if (!db || !id) { clearTimeout(slow); setStatus('device'); return; }
    if (id !== who) {
      // A different person on the same browser gets their own copy. Work done before signing in moves over.
      const mine = load(id);
      const guest = who === 'guest' ? book : emptyBook();
      flushLocal();
      who = id; write(LAST, id);
      book = merge(mine, guest);
      if (guest !== book) write(KEY, '');
      flushLocal();
      tell();
    }
    col = db.collection(`data/users/${id}`);
    col.onSnapshot((snap) => { if (!snap.metadata.fromCache) clearTimeout(slow); hear(snap); }, () => { clearTimeout(slow); col = null; setStatus('device'); });
  }

  if (typeof addEventListener === 'function') {
    addEventListener('pagehide', () => { flushLocal(); if (dirty.size) flush(); });
    addEventListener('online', () => { retry = 0; push(0); });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) { flushLocal(); if (dirty.size) push(0); } });
    // Another tab of the same page.
    addEventListener('storage', (e) => {
      if (e.key !== keyFor(who) || !e.newValue) return;
      try { const m = merge(book, cleanBook(JSON.parse(e.newValue))); if (m !== book) { book = m; tell(); } } catch { /* a half-written copy is ignored */ }
    });
  }

  return {
    get book() { return book; },
    get status() { return status; },
    get undoLabel() { return undo.length ? undo[undo.length - 1].label : ''; },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    apply, takeBack, connect, flushLocal, flush,
    leave(schedule) { feed = textOf(schedule); hand(); }, // for the widget
    get link() { return link; },
    sent(at) { if (!col || !link || at <= link.fed) return; link = { ...link, fed: at }; tell(); col.doc('link').update({ fed: at }).catch(() => {}); }, // the student has just sent the schedule over
    replace(raw) { // a restored backup: its records are stamped now, so that they win everywhere
      const next = cleanBook(raw);
      const changes = KINDS.flatMap((k) => Object.values(next[k]).map((r) => [k, r]));
      apply(changes, { prefs: next.prefs }, 'استرجاع النسخة');
    },
    get pending() { return dirty.size; },
  };
}
