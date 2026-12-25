/* Quizzy · Claude edition host: claude.ai `db` (per-person), `sample` (the viewer's Claude), `user`. Falls back to device-local mode. */
(() => {
const { Mem, idbStore } = window.QZ_STORES; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let PL = null, STORE = null;
// at most POOL store calls at once over the whole page (the store refuses «too many concurrent writes»); the rest wait their turn, in order
const POOL = 6; let busy = 0; const waiting = [];
const lane = async (f) => { if (busy >= POOL) await new Promise((r) => waiting.push(r)); busy++; try { return await f(); } finally { busy--; const n = waiting.shift(); if (n) n(); } };
async function platform() {
  if (PL) return PL;
  const c = window.claude; const use = async (n) => { try { return c && c.use ? await c.use(n) : null; } catch { return null; } };
  const [db, user, sample, perms] = await Promise.all([use('db'), use('user'), use('sample'), use('permissions')]);      // permissions: built in (never declared)
  let uid = null; try { uid = user && user.id ? await user.id() : null; } catch { /* ignore */ }
  let owner = false; try { owner = !!(user && user.isOwner && (await user.isOwner())); } catch { /* not told: not the owner */ }      // the development track is the owner's page
  // WHO MAY SAVE HERE: on claude.ai a visitor who opens the shared link holds the `view` level - they read and write nothing, their own space included (every
  // save of theirs was refused: a student could not even upload a file). Their files and quizzes stay on their own device; the owner, an editor and a Contributor
  // save in the claude.ai store as before. Decided from what the platform says up front; a write it still refuses moves that visitor to the device (store()).
  let canWrite = null, editor = false; try { canWrite = user && user.can ? await user.can('data.write') : null; } catch { canWrite = null; }
  try { editor = !!(user && user.canEdit && (await user.canEdit())); } catch { /* not told */ }
  const signedIn = !!(db && uid && (owner || editor || canWrite === true));
  // A VISITOR OF SOMEONE ELSE'S PAGE HAS NO CLAUDE HERE: claude.ai runs the parts of a shared page that use Claude for its owner (and the owner's organization)
  // only - «the parts that use Claude don't work for them». A student can still have all of Quizzy: their own copy of the page (the copy is theirs, so Claude
  // works in it and their files are kept in their account). Known up front (no Claude offered, or its permission «unavailable»), and said plainly with the steps.
  let ps = null; try { ps = perms && sample && perms.state ? await perms.state('sample') : null; } catch { ps = null; }
  // (a link visitor with no identity on the page is NOT stopped here: on personal plans claude.ai lets anyone signed in use the Claude parts of a shared page,
  //  on their own usage - only a refusal says otherwise, and then the page says so with the platform's own reason)
  const needCopy = !owner && (!sample || ps === 'unavailable');
  // the development track is the page author's, not every copy owner's: the author's page carries the mark (meta/dev in its own shared store; a copy starts without it)
  let devMark = false; if (owner && db) { try { const m = await db.doc('meta/dev').get(); devMark = !!(m && !(m.exists === false || (typeof m.exists === 'function' && !m.exists()))); } catch { devMark = false; } }
  PL = { db: signedIn ? db : null, shared: db || null, uid, sample, perms, signedIn, owner, needCopy, devOwner: owner && devMark, aiAvailable: !!sample && !needCopy,
    user: signedIn ? { id: uid, email: '', name: 'حسابي في Claude', role: 'student' } : { id: 'local', email: '', name: 'زائر (بياناتك على هذا الجهاز)', role: 'student' } };
  return PL;
}
// this browser gave the page no storage that lasts (it refused it, or never answered): the files and quizzes of this visit are kept in memory - and the student is told
// at once, on the banner, instead of finding everything gone after a reload
let VOLATILE = false;
const VOLATILE_TEXT = 'تنبيه: متصفحك لم يسمح لهذه الصفحة بالحفظ على جهازك الآن، فما ترفعه وتنشئه في هذه الزيارة لا يبقى بعد إغلاقها. حدّث الصفحة لتعود مساحة الحفظ، أو افتح الرابط في متصفح آخر.';
function volatile() { VOLATILE = true; const show = (n = 0) => { const b = document.getElementById('ce-banner'); if (!b) { if (n < 100) setTimeout(() => show(n + 1), 50); return; } b.textContent = VOLATILE_TEXT; b.style.display = ''; b.classList.add('warn'); }; show(); }
async function store() {
  if (STORE) return STORE;
  const p = await platform();
  if (!p.db) { try { STORE = await idbStore(); } catch { STORE = new Mem(); volatile(); } return STORE; }   // not signed in: this device only
  // claude.ai delivers a document FROZEN (its snapshot and data() alike): the app edits what it reads (a quiz's status, what the forms learned), so every read is a copy
  // of its own - edited in place, a frozen document threw «Attempted to assign to readonly property» (the development track, a quiz resumed after a reload)
  const own = (v) => (v == null ? null : JSON.parse(JSON.stringify(v)));
  const col = p.db.collection('data/users/' + p.uid), data = (s) => own(s && typeof s.data === 'function' ? s.data() : s);
  // The claude.ai store answers every call over the network. Many documents (a lecture's pages, a quiz and its attempts) are read, written and deleted SIDE BY
  // SIDE - at most POOL calls at once over the whole page, as it refuses «too many concurrent writes» - and a call refused for that, or by a passing hiccup, is
  // tried again after a short pause. (A 40-slide file was 41 calls one after the other: 9 s to upload, 9 s to delete.)
  const one = {
    async get(k) { const s = await col.doc(k).get(); return s && (s.exists === false || (typeof s.exists === 'function' && !s.exists())) ? null : data(s); },
    async set(k, v) { try { await col.doc(k).set(JSON.parse(JSON.stringify(v))); } catch (e) { if (e && e.code === 'quota_exceeded') { const f = new Error('storage full'); f.code = 'storage_full'; throw f; } throw e; } },
    async del(k) { await col.doc(k).delete(); },
  };
  const call = (f) => lane(async () => { for (let a = 0; ; a++) { try { return await f(); } catch (e) { if (a >= 4 || !(e && (e.code === 'resource_exhausted' || e.code === 'unavailable'))) throw e; await sleep(250 * 2 ** a + Math.random() * 250); } } });
  const each = (items, f) => Promise.all(items.map((x) => call(() => f(x))));
  const cloud = {
    get: (k) => call(() => one.get(k)), set: (k, v) => call(() => one.set(k, v)), del: (k) => call(() => one.del(k)),
    async list(kind) { const s = await call(() => col.where('kind', '==', kind).get()); const docs = s && s.docs ? s.docs : Array.isArray(s) ? s : []; return docs.map((d) => data(d)).filter(Boolean); },
    async listBy(field, value) { const s = await call(() => col.where(field, '==', value).get()); const docs = s && s.docs ? s.docs : Array.isArray(s) ? s : []; return docs.map((d) => data(d)).filter(Boolean); },      // (one lecture's documents: see xcacheOf)
    async getMany(keys) { const out = {}; await each(keys, async (k) => { const v = await one.get(k); if (v) out[k] = v; }); return out; },
    async setMany(entries) { await each(entries, ([k, v]) => one.set(k, v)); },
    async delMany(keys) { await each(keys, (k) => one.del(k)); },
  };
  // a save the claude.ai store refuses for this viewer (their level writes nothing): from then on their data stays on this device, and that save is made there
  let local = null; const refused = (e) => !!e && (e.code === 'invalid_argument' || e.code === 'permission_denied' || e.code === 'not_granted');
  const toLocal = async () => { if (!local) { let x; try { x = await idbStore(); } catch { x = new Mem(); volatile(); } local = { ...x, get: x.get.bind(x), set: x.set.bind(x), del: x.del.bind(x), list: x.list.bind(x),
    listBy: async () => null, getMany: async (keys) => { const out = {}; for (const k of keys) { const v = await x.get(k); if (v) out[k] = v; } return out; }, setMany: async (es) => { for (const [k, v] of es) await x.set(k, v); }, delMany: async (ks) => { for (const k of ks) await x.del(k); } };
    p.signedIn = false; p.db = null; p.user = { id: 'local', email: '', name: 'زائر (بياناتك على هذا الجهاز)', role: 'student' }; } return local; };
  const guard = (name, write) => async (...a) => { if (local) return local[name](...a); try { return await cloud[name](...a); } catch (e) { if (write && refused(e)) return (await toLocal())[name](...a); throw e; } };
  STORE = { get: guard('get'), set: guard('set', true), del: guard('del', true), list: guard('list'), listBy: guard('listBy'), getMany: guard('getMany'), setMany: guard('setMany', true), delMany: guard('delMany', true) };
  return STORE;
}
/* An ADAPTIVE gate in front of the viewer's Claude: up to LANES requests at once (the quiz is written in many small batches side by side instead of a few long ones);
 * when Claude says "too many" the gate halves itself at once and then grows back by one after a run of answers - so the viewer's account is never hammered, and a
 * quiz goes as fast as that account allows. The requests and their content are unchanged: only how many wait their turn. */
const LANES = 12;
/* The viewer's account has its OWN limit of requests at once (measured on a real account: 92 requests and 302 s for 30 questions, most of them refused and waited
 * for). So the gate LEARNS it: when Claude refuses, the number that was running minus one is what this account takes; the gate stays there (no more refusals,
 * no 8-16 s waits), and the quiz is written in fewer, larger batches to match. The learned number is kept on this device for the next quizzes; after a long
 * run of answers it tries one more, and steps back if refused. */
/* ...but a refusal is a LIMIT ONLY when several were running. When the account's quota runs out, Claude refuses even a single request - and the gate used to "learn"
 * from that that the account takes one request at a time, kept it on the device, and every later quiz ran its 50 requests one after another (a real 30-question quiz:
 * 331 s, each request 4-11 s). So: a refusal teaches a limit only with MIN_LANES or more running, the gate never goes below MIN_LANES, it climbs back to the measured
 * limit after a few answers, refusals that turn out to be the quota leave the limit as it was, and a number kept by the earlier gate below MIN_LANES is forgotten. */
const LANES_KEY = 'qz_claude_lanes_v3', DEF_LANES = 7, MIN_LANES = 3;      // DEF_LANES: the limit measured on a real account (7 at once)
/* THE QUIZ IS WRITTEN BY AT MOST GEN_LANES WRITERS AT ONCE. The account TAKES 7 requests at once, but it ANSWERS about two at a time: in the timings of two real quizzes
 * (83 and 175 requests) the answers come one pair after another - six writers sent together ended at 7.5, 11.4 | 18.6, 22.4 | 29.7, 34.9 s - and a model of two
 * requests answered at once fits every request of both quizzes (one at a time does not; three wastes time). So writers beyond a few do not write faster: they wait in
 * line, and each wrote blind to what the others were writing - the first seven batches of a quiz were all written knowing no question at all, and most of the
 * drafts the checks refused (a question that gives away or repeats another) came from there. Four writers keep the account busy (two answered, two waiting) and
 * every later batch is written knowing the questions before it. */
const GEN_LANES = 4;
/* HOW MANY THE ACCOUNT ANSWERS AT ONCE, read from this device's own answer times (the numbers above are its value on the real account, 2). The answers of the last
 * requests are replayed as if k requests were answered at once, first come first answered: with k too small, some request would have been answered in under a
 * second after its turn came - impossible for Claude - so the smallest k with (almost) none is how many the account answers at once. It needs 30 answers, is kept
 * on this device, and is only ever read from what was sent: at most a few more than it can be sent at once, so a larger number shows itself and is learnt.
 * Until it is known (a new device), everything runs as before: a 50-question quiz learns it within its first 30 answers, and the next quizzes use it. */
const SERVED_KEY = 'qz_claude_served_v1';
let served = (() => { try { const v = +localStorage.getItem(SERVED_KEY); return v >= 1 && v <= LANES ? v : DEF_LANES; } catch { return DEF_LANES; } })();      // not known yet: as before (all that the account takes); known from the 30th answer on
function servedAtOnce(log) { const calls = log.slice(-120).filter((c) => c.e > c.a).sort((p, r) => p.e - r.e); if (calls.length < 30) return null;
  const d = calls.map((c) => c.e - c.a).sort((x, y) => x - y), tiny = d[d.length >> 1] / 10;      // «impossible»: answered in a tenth of a usual request's time after its turn (real: under ~2 s)
  for (let k = 1; k < LANES; k++) { const free = new Array(k).fill(-1e15); let bad = 0; for (const c of calls) { free.sort((x, y) => x - y); if (c.e - Math.max(c.a, free[0]) < tiny) bad++; free[0] = c.e; } if (bad <= Math.floor(calls.length / 60)) return k; }
  return LANES; }
const servedLog = [];      // [sent, answered] in ms of the last requests (the report's log is rounded to tenths of a second)
const learnServed = (a) => { servedLog.push({ a, e: Date.now() }); if (servedLog.length > 120) servedLog.shift(); if (servedLog.length % 10) return; const k = servedAtOnce(servedLog); if (k && k !== served) { served = k; try { localStorage.setItem(SERVED_KEY, String(k)); } catch { /* private mode */ } } };
/* ...and so only a few more than that are SENT at once (what is prepared in the background, and the quiz's own requests): the rest wait here, not in the account's
 * line, where the slide the student opens used to wait behind seven requests already sent (each about 10 s). A request the student is waiting for (the slide on
 * screen, an answer being written) still goes at once, up to the account's limit. */
const bgCap = () => Math.max(MIN_LANES, served + 2);
let learned = (() => { try { const v = +localStorage.getItem(LANES_KEY); if (v >= MIN_LANES && v <= LANES) return v; const old = +localStorage.getItem('qz_claude_lanes_v2'); return old >= MIN_LANES && old <= LANES ? old : DEF_LANES; } catch { return DEF_LANES; } })();
const remember = () => { try { localStorage.setItem(LANES_KEY, String(learned)); } catch { /* private mode */ } };
const gate = { cap: learned, busy: 0, ok: 0, q: [], pq: [], lq: [], lowBusy: 0, before: null };      // pq: requests the student is waiting for (served first)      // before: the limit when the current run of refusals began (given back if they were the quota)
/* The viewer's Claude USAGE LIMIT. claude.ai answers "too many" both for a short burst and when the account's quota is used up. A burst passes in seconds; a used-up quota
 * does not - waiting minutes for it (7 retries, up to 90 s each) only looked like a lecture that never finished. So: a reply that names the quota/limit, or a THIRD "too many"
 * in a row for the same request (about 25 s of waiting), is treated as the quota: every request stops at once (the other lanes too, for a minute), the student is told
 * plainly, and the quiz is completed from the lecture's own text. The short waits before that are shown on the progress screen. */
const QUOTA_RX = /quota|usage[_ ]?limit|limit[_ ]?(reached|exceeded)|exceeded|exhausted|out of (credits|messages|usage)|insufficient|billing/i;
let quotaAt = 0, waitNote = null; const stats = { calls: 0, waits: 0, wait_ms: 0, log: [], errs: [] };      // log: [task, start s, seconds] of every answered request (the quiz's own report keeps its part)
function quotaError(cause) { quotaAt = Date.now(); if (gate.before != null) { gate.cap = learned = Math.max(gate.before, MIN_LANES); gate.before = null; remember(); }      // those refusals were the quota, not a limit
  const e = new Error('نفدت حصة Claude في حسابك الآن (أو بلغت حد الاستخدام المؤقت).'); e.code = 'quota'; e.cause = cause; return e; }
/* THE VIEWER'S PERMISSION FOR CLAUDE: claude.ai asks it at the first request of a view, and that request WAITS while the viewer decides - a student who did not see
 * the dialog (a phone, another tab) saw a quiz that never moved. It is read without asking (`permissions`, built in): while a request waits on that dialog the
 * progress screen says «press Allow», and a student who declined is shown the way back (the Permissions panel) instead of a quiz that fails. */
let permState = null, answered = 0, asking = 0, lastAnswer = 0, offline = false, firstAsk = 0;      // firstAsk: when this view first asked Claude
async function claudePermission() { const p = await platform(); if (!p.perms || !p.sample) return null; try { permState = await p.perms.state('sample'); } catch { permState = null; } return permState; }
async function askPermission() { const p = await platform(); if (!p.perms || !p.perms.request || !p.sample) return claudePermission();      // the dialog, from the student's tap
  try { const r = await p.perms.request(['sample']); permState = (r && r.sample) || (await claudePermission()); } catch { await claudePermission(); }
  if (permState === 'unavailable' && !p.owner) { p.needCopy = true; p.needCopyCode = 'unavailable'; p.aiAvailable = false; } return permState; }
async function managePermission() { const p = await platform(); if (!p.perms || !p.perms.manage) throw Object.assign(new Error('افتح قائمة الأذونات (Permissions) لهذه الصفحة في claude.ai وفعّل Claude.'), { code: 'unavailable' });
  try { await p.perms.manage(); } catch (e) { throw Object.assign(new Error('تعذّر فتح لوحة الأذونات من هنا: افتح قائمة الأذونات (Permissions) لهذه الصفحة في claude.ai وفعّل Claude.'), { code: 'unavailable' }); } return claudePermission(); }
// NO CONNECTION (a phone between two networks): a request is not spent on it - the quiz waits for the connection to come back (the screen says so), then goes on
const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const backOnline = (ms) => new Promise((r) => { if (isOnline()) { r(true); return; } offline = true; const done = (v) => { clearTimeout(t); window.removeEventListener('online', on); offline = false; r(v); }; const on = () => done(true); const t = setTimeout(() => done(false), ms); window.addEventListener('online', on); });
/* What claude.ai answers when Claude cannot be used at all in this view: said at once, in Arabic, and not asked again (asking again only meets the same answer).
 * The other failures keep their code; their message, which can reach the student, is Arabic too (claude.ai's own message is developer English). */
const FINAL = { session_expired: 'انتهت جلستك في claude.ai: سجّل الدخول من جديد، ثم أعد المحاولة.', sampling_disabled: 'Claude غير متاح لحسابك (أو لمؤسستك) الآن، فلا يمكن أن يكتب الأسئلة هنا.',
  not_declared: 'استخدام Claude غير متاح في هذه الصفحة الآن: حدّث الصفحة.', capability_disabled: 'استخدام Claude غير متاح في هذا العرض: افتح الرابط من تطبيق Claude أو من المتصفح وأنت مسجّل الدخول.',
  capability_removed: 'إصدار تطبيق Claude عندك لا يدعم ما تحتاجه هذه الصفحة: حدّث التطبيق، أو افتح الرابط في المتصفح.', invalid_request: 'طلب غير صالح إلى Claude.', transform_error: 'طلب غير صالح إلى Claude.', queue_overflow: 'طلبات كثيرة جدًا دفعة واحدة إلى Claude: حدّث الصفحة.' };
const AR_FAIL = { refused: 'امتنع Claude عن كتابة هذا الجزء.', empty_completion: 'لم يُرجع Claude نصًا.', invalid_json: 'جاء ردّ Claude بصيغة غير صالحة.', upstream_error: 'انقطع الاتصال بـClaude لحظةً.' };
const arFail = (e) => Object.assign(new Error((e && (AR_FAIL[e.code] || (e.code === 'cancelled' ? 'أُلغي الطلب.' : ''))) || (isOnline() ? 'تعذّر الوصول إلى Claude الآن.' + (e && e.code ? ` (${e.code})` : '') : 'لا يوجد اتصال بالإنترنت.')),      /* (the platform's own code said: what refused, never a guess) */ { code: (e && e.code) || 'llm_error', cause: e });
const SITE = 'https://sasfas18-eng.github.io/quizzy/';
const COPY_MSG = 'تعذّر إنشاء الكويز من هذا الحساب هنا.';
const SIGNIN_MSG = 'كويزي هنا يكتب أسئلته بـClaude: افتح هذه الصفحة من داخل claude.ai (تطبيق Claude) وأنت مسجّل الدخول، ووافق على استخدام Claude عند الطلب.';
function copyBanner() { /* no banner */ }
const needCopyErr = (cause) => Object.assign(new Error(COPY_MSG + (cause && cause.code ? ` (${cause.code})` : '')), { code: 'need_copy', cause });      // the platform's own code, said: what refused, never a guess
/** the JSON value of an answer received as text (a fenced block or text around it is tolerated); refused like sample.json's own invalid_json */
function jsonOf(text) { const t = String(text || '').replace(/^```(?:json)?\s*|\s*```\s*$/g, '').trim(); try { return JSON.parse(t); } catch (_) { const a = t.indexOf('{'), z = t.lastIndexOf('}'); if (a >= 0 && z > a) { try { return JSON.parse(t.slice(a, z + 1)); } catch (_) { /* below */ } } throw { code: 'invalid_json', message: 'not JSON' }; } }
let noStream = false; const STREAM_KEEP = new Set(['not_granted', 'quota', 'rate_limited', 'capability_disabled', 'sampling_disabled', 'not_declared', 'images_unavailable', 'image_rejected', 'prompt_too_large', 'refused']);
/* THE QUIZ BEFORE WHAT IS PREPARED IN THE BACKGROUND (low). The account answers about two requests at once (see GEN_LANES), and a quiz keeps both busy - but the
 * whole lecture's explanation, prepared in the background once its page was opened (minutes of requests for a long lecture: it goes on after the student leaves the
 * page), used to share them with the quiz in one line, first come first served: the quiz waited behind it. Now, while a quiz is being made in this page (foreground),
 * a low request goes only into the account's idle capacity - fewer than two requests out, nothing else waiting, one low at most - and so takes no turn from the quiz;
 * without a quiz it goes as before. The same requests, only their order: what the quiz asks is unchanged, and the explanations are all still prepared, after it.
 * A slide the student is looking at that waits on one of them lifts them all (boostLow). Classes: 'first' (the student waits: a slide being read), 'normal', 'low'. */
const fg = () => { try { const H = window.QZ_HOST; return !!(H && H.foreground && H.foreground()); } catch (_) { return false; } };
const lowOk = () => !gate.pq.length && !gate.q.length && (fg() ? gate.busy < Math.max(1, served) && gate.lowBusy < 1 : gate.busy < Math.min(gate.cap, bgCap()));
const pumpLow = () => { while (gate.lq.length && lowOk()) { gate.busy++; gate.lowBusy++; gate.lq.shift()('low'); } };
let lowTimer = null; const armLow = () => { if (lowTimer) return; lowTimer = setInterval(() => { pumpLow(); if (!gate.lq.length) { clearInterval(lowTimer); lowTimer = null; } }, 1000); };      // (a quiz that ended lets them go at once)
const acquire = (cls) => {      // resolves with the class it was admitted as (a lifted low request goes as normal)
  if (cls === 'low') { if (lowOk()) { gate.busy++; gate.lowBusy++; return Promise.resolve('low'); } return new Promise((r) => { gate.lq.push(r); armLow(); }); }
  const first = cls === 'first';      // first: the slide the student is looking at goes ahead of what is prepared in the background
  if (gate.busy < (first ? gate.cap : Math.min(gate.cap, bgCap())) && !(!first && gate.pq.length)) { gate.busy++; return Promise.resolve(cls); }
  return new Promise((r) => (first ? gate.pq.push(r) : gate.q.push(r))); };
const release = (cls) => { gate.busy--; if (cls === 'low') gate.lowBusy--;
  while (gate.busy < gate.cap && gate.pq.length) { gate.busy++; gate.pq.shift()('first'); }
  while (gate.busy < Math.min(gate.cap, bgCap()) && gate.q.length) { gate.busy++; gate.q.shift()('normal'); }
  pumpLow(); };
const boostLow = () => { while (gate.lq.length) gate.q.push(gate.lq.shift()); while (gate.busy < Math.min(gate.cap, bgCap()) && gate.q.length) { gate.busy++; gate.q.shift()('normal'); } };
const llm = {
  async json(task, system, prompt, opts) {      // opts.images: pictures Claude sees with the prompt (the figure reader)
    const p = await platform(); if (p.needCopy) throw needCopyErr(); if (!p.sample) { const e = new Error('خدمة Claude غير متاحة: سجّل الدخول إلى claude.ai ووافق على الاستخدام.'); e.code = 'llm_not_configured'; throw e; }
    let last;
    if (quotaAt && Date.now() - quotaAt < 60000) throw quotaError();      // the quota was just reached by another request: do not queue behind it
    if (!answered && permState !== 'granted') claudePermission();      // (read again until a first answer: the screen says «press Allow» only while it is asked)
    let away = 0;      // waits for a lost connection (a request is not spent on them)
    for (let a = 0; a < 7; a++) {
      opts?.admit?.();if (!isOnline() && away < 3) { away++; await backOnline(120000); }
      const tq = Date.now(); const got = await acquire(opts && opts.low && fg() ? 'low' : opts && (opts.onText || opts.priority) ? 'first' : 'normal'); let limited = false;try{opts?.admit?.();}catch(e){release(got);throw e;} stats.calls++;      // (low only while a quiz is being made: otherwise as it always went)
      const tc = Date.now(); asking++; if (!firstAsk) firstAsk = tc;
      try { const input = system + '\n\n' + prompt + '\n\nReturn ONLY one valid JSON value, no prose.', o = { modelTier: 'default', cache: false, ...(opts && opts.images && opts.images.length ? { images: opts.images } : {}) };
        // opts.onText: the answer is followed AS IT IS WRITTEN (the slide explanation shows its idea and points while the rest is still coming), then parsed whole
        const r = opts && opts.mend ? await (async () => { const { text } = await p.sample(input, o); try { return opts.mend(text); } catch (_) { throw { code: 'invalid_json', message: 'not JSON' }; } })()      /* (read here as text: an answer whose brackets were closed once too often is mended instead of asked again) */
          : opts && opts.onText && !noStream ? jsonOf((await p.sample(input, { ...o, onText: ({ text }) => opts.onText(text) })).text) : await p.sample.json(input, o); answered++; lastAnswer = Date.now(); permState = 'granted'; stats.log.push([task, Math.round(tc / 100) / 10, Math.round((Date.now() - tc) / 100) / 10, Math.round((tc - tq) / 100) / 10, input.length, (() => { try { return JSON.stringify(r).length; } catch (_) { return 0; } })(), a, got]);      /* [task, start s, seconds, seconds waited here before it was sent, characters sent, characters answered, attempt] */ if (stats.log.length > 400) stats.log.splice(0, 100); learnServed(tc); gate.before = null; ++gate.ok; if (gate.busy >= gate.cap && gate.cap < LANES && gate.ok >= (gate.cap < DEF_LANES ? 6 : 25)) { gate.cap++; learned = gate.cap; gate.ok = 0; remember(); } return r; }      // back to the measured limit after a few answers; beyond it, one more only after a long calm run
      catch (e) { last = e; stats.errs.push([task, (e && e.code) || 'error', Math.round(Date.now() / 100) / 10]); if (stats.errs.length > 100) stats.errs.splice(0, 50);
        // the answer followed as it is written was refused for a reason that is not the viewer's or the quota's: the same request without following it, and never followed again this visit
        if (opts && opts.onText && !noStream && !(e && STREAM_KEEP.has(e.code))) { noStream = true; a--; continue; }
        // a visitor of someone else's page whom claude.ai gives no Claude (not a permission they declined - that one has its own way back): their own copy is the way
        if (e && !p.owner && ['capability_disabled', 'sampling_disabled', 'not_declared'].includes(e.code)) { p.needCopy = true; p.needCopyCode = e.code; p.aiAvailable = false; copyBanner(); throw needCopyErr(e); }
        if (e && e.code === 'not_granted' && !p.owner && (await claudePermission()) !== 'denied') { p.needCopy = true; p.needCopyCode = e.code; p.aiAvailable = false; copyBanner(); throw needCopyErr(e); }      // refused without the visitor declining anything: not theirs to allow here
        if (e && e.code === 'not_granted') { permState = 'denied'; throw e; }
        if (e && e.code === 'image_rejected') throw Object.assign(new Error('رفض Claude صورة الشريحة (لم يستطع فتحها).'), { code: e.code, cause: e });      // the same picture is refused again: the caller asks without it
        if (e && e.code === 'images_unavailable') throw Object.assign(new Error('لا يمكن إرسال الصور إلى Claude من هذه الصفحة.'), { code: e.code, cause: e });
        if (e && FINAL[e.code]) throw Object.assign(new Error(FINAL[e.code]), { code: e.code, cause: e });
        if (e && e.code === 'prompt_too_large') throw Object.assign(new Error('الطلب أطول مما يقرؤه Claude مرة واحدة.'), { code: 'too_large', cause: e });      // the engine writes it again in two halves
        if (e && (e.code === 'refused' || e.code === 'empty_completion')) throw arFail(e);      // the same request would get the same answer
        if (e && (e.code === 'quota' || QUOTA_RX.test(String(e.code || '') + ' ' + String(e.message || '')))) throw quotaError(e);
        if (e && e.code === 'rate_limited') { if (a >= 3) throw quotaError(e); limited = true; gate.ok = 0; if (gate.before == null) gate.before = gate.cap;
          if (gate.busy >= MIN_LANES) { gate.cap = Math.max(MIN_LANES, Math.min(gate.cap, gate.busy - 1)); learned = gate.cap; remember(); } }      // with fewer running, a refusal is a passing burst or the quota: wait, but learn nothing
        else if (!isOnline() && away < 3) { a--; continue; }      // the connection went: not an attempt - wait for it at the top of the loop
        else if (a >= 2) break; }
      finally { asking--; release(got); }
      const ms = limited ? [2000, 5000, 12000][Math.min(a, 2)] : 1500;      // a refusal for too many at once passes quickly once fewer run: 2 s, 5 s, 12 s - then it is the quota (about 20 s in all)
      if (limited) { stats.waits++; stats.wait_ms += ms; waitNote = { until: Date.now() + ms }; }
      await sleep(ms); if (limited) waitNote = null;
    }
    throw arFail(last);
  },
};
/* THE SHARED FORMS PROFILE (the development track): one document in the artifact's shared store, written by the owner («حدّث للجميع» on #/dev) and read by every
 * viewer's quiz - so what the owner's quizzes taught the forms reaches every student at once, without a new version of the page. */
const SHARED_FORMS = 'forms/shared';
async function sharedGet(path) { const p = await platform(); if (!p.shared) return null; try { const s = await p.shared.doc(path).get(); const ok = s && !(s.exists === false || (typeof s.exists === 'function' && !s.exists())); return ok ? JSON.parse(JSON.stringify(typeof s.data === 'function' ? s.data() : s)) : null; } catch { return null; } }      // (a copy: delivered frozen)
async function sharedSet(path, v) { const p = await platform(); if (!p.shared || !p.owner) throw Object.assign(new Error('للمالك فقط.'), { code: 'forbidden' }); await p.shared.doc(path).set(JSON.parse(JSON.stringify(v))); }
/* THE FIGURE READER can run: Claude is there for this viewer and this page may send it pictures (the manifest declares sample images) */
async function figuresReady() { const p = await platform(); if (!p.sample || p.needCopy || !p.aiAvailable) return false; try { const l = p.sample.limits ? await p.sample.limits() : null; return !!(l && l.images); } catch { return false; } }
/* what this view may send Claude as pictures: { maxCount, maxInputBytes, mediaTypes } or null */
async function imageLimits() { const p = await platform(); if (!p.sample || p.needCopy || !p.aiAvailable) return null; try { const l = p.sample.limits ? await p.sample.limits() : null; return (l && l.images) || null; } catch { return null; } }
/* THE LECTURES' OWN FILES, IN THE ACCOUNT: the page's `assets` store, which claude.ai gives only to who may edit it (the owner's page declares it; a student has none
 * and keeps their files on their device). A file goes in parts of 14 MB, each a JSON text (base64): such a file is kept and given back byte for byte, whatever the
 * lecture is. Whose parts they are is told by the account's own documents (shared/api-core.js); a part is removed with its lecture, or when its file did not get
 * through whole. */
const PART = 14 * 1048576, BITE = 24576;      // (BITE: a multiple of 3, so the pieces of base64 join as one)
let ASSETS = null; const assets = () => (ASSETS ||= (async () => { const p = await platform(); if (!p.db) return null; try { return (await window.claude.use('assets')) || null; } catch { return null; } })());
const twice = async (f) => { try { return await f(); } catch (e) { if (!e || !['store_unavailable', 'rate_limited', 'network'].includes(e.code)) throw e; await sleep(e.code === 'rate_limited' ? 20000 : 1500); return f(); } };      // (once more, never in a loop)
const files = {
  ready: async () => !!(await assets()),
  /** the numbers its parts are kept under, in order */
  async put(buf) { const a = await assets(); if (!a) return null; const all = new Uint8Array(buf), ids = [];
    try { for (let at = 0; at < all.length; at += PART) { const part = all.subarray(at, at + PART), text = ['{"b64":"']; for (let i = 0; i < part.length; i += BITE) text.push(btoa(String.fromCharCode.apply(null, part.subarray(i, i + BITE)))); text.push('"}');
      const blob = new Blob(text, { type: 'application/json' }); ids.push((await twice(() => a.upload(blob, { type: 'application/json' }))).id); } return ids; } catch (e) { await files.drop(ids); throw e; } },
  /** the file again, whole; an error with code 'gone': it is not there any more */
  async get(ids) { const parts = []; for (const id of ids) { const t = await twice(async () => { let r; try { r = await fetch('/_blob/' + encodeURIComponent(id)); } catch (_) { throw Object.assign(new Error('network'), { code: 'network' }); } if (r.status === 404 || r.status === 410) throw Object.assign(new Error('gone'), { code: 'gone' }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { code: 'network' }); return (await r.json()).b64; });
      const u = new Uint8Array((t.length / 4) * 3 - (t.endsWith('==') ? 2 : t.endsWith('=') ? 1 : 0)); for (let i = 0, k = 0; i < t.length; i += 32768) { const b = atob(t.slice(i, i + 32768)); for (let j = 0; j < b.length; j++) u[k++] = b.charCodeAt(j); } parts.push(u); }
    if (parts.length === 1) return parts[0].buffer; const all = new Uint8Array(parts.reduce((n, u) => n + u.length, 0)); let at = 0; for (const u of parts) { all.set(u, at); at += u.length; } return all.buffer; },
  /** true: none of them is there any more */
  async drop(ids) { const a = await assets(); if (!a) return false; let all = true; for (const id of ids || []) { try { await twice(() => a.delete(id)); } catch (_) { all = false; } } return all; },
};
window.QZ_HOST = {
  figuresReady, imageLimits, boostLow, files,      // (foreground: set by the app - a quiz is being made in this page)
  sharedForms: { get: () => sharedGet(SHARED_FORMS), set: (v) => sharedSet(SHARED_FORMS, v) },
  waitState: () => (offline ? { kind: 'offline' } : waitNote && waitNote.until > Date.now() ? { kind: 'busy', seconds: Math.ceil((waitNote.until - Date.now()) / 1000) } : !answered && asking > 0 && (permState === 'prompt' || (permState == null && firstAsk && Date.now() - firstAsk > 15000)) ? { kind: 'consent', sure: permState === 'prompt' } : null),      // (a viewer that cannot tell: after 15 s without a first answer, said as a possibility)
  lastAnswerAt: () => lastAnswer, claudePermission, managePermission, isVolatile: () => VOLATILE,
  quotaSince: (t) => quotaAt >= t, llmStats: () => ({ ...stats, log: stats.log.slice(), errs: stats.errs.slice(), served, cap: gate.cap, learned }),
  aiOnly: true,      /* every question, plan and analysis is Claude's: the local generator is not part of this edition */
  platform, store, llm, requireAuth: false, get concurrency() { return learned; }, get genConcurrency() { return Math.min(learned, Math.max(GEN_LANES, served + 2)); }, get served() { return served; }, _servedAtOnce: servedAtOnce, analysisChunkChars: 2500,      /* the lecture analysed in parts of ~2500 characters side by side: the planner waits for the slowest part, not for one long answer */ generatorLabel: 'claude (sample)',
  get aiMissingMessage() { return PL && PL.needCopy ? COPY_MSG : SIGNIN_MSG; },
  devTrack: true,      // #/dev: the owner runs the corpus of study files (dist/corpus) through Claude until the forms have learned what they can (shared/api-core.js)
  printPdf: true,      // the quiz as paper (the owner's template): printed, or saved as a PDF file through claude.ai's `downloads` capability
  interactiveSummary: true,      // «الملخص التفاعلي» (lab.js, loaded when one is made)
  async capabilities(pl) { return { lab: true, local: !pl.signedIn, edition: 'claude', claude_ok: !!pl.aiAvailable, need_copy: !!pl.needCopy, need_copy_code: pl.needCopyCode || (pl.needCopy ? (pl.sample ? 'unavailable' : 'no_sample') : null), site_url: SITE, ai_missing: pl.needCopy ? COPY_MSG : SIGNIN_MSG, claude_permission: pl.sample && !pl.needCopy ? await claudePermission() : null }; },      // granted | prompt | denied (read without asking)
  // «السماح لـClaude»: the Permissions panel of claude.ai, the way back for a student who declined (asked only from that button)
  async handle(method, path, qs, body) { if (path !== '/api/claude/permission' || method !== 'POST') return null;
    try { if (body && body.ask) return { body: { state: await askPermission() } }; return { body: { state: await managePermission() } }; } catch (e) { return { status: 409, body: { code: e.code || 'unavailable', message: e.message } }; } },
  bannerText: () => (VOLATILE ? VOLATILE_TEXT : ''),      // no explanatory banner (the owner asked for none); only the warning that nothing will be kept
};
})();
