// Lecture files in the student's own Claude account: sent there one after another while the student goes on,
// and brought back to be read.
import { useEffect, useState } from './vendor/htm-preact.js';
import { cap } from './files.js';
import { typeOf } from './lecfiles.js';
import { uid } from './model.js';

let asked = null;
// The account's file store, or null where the page may not keep files.
export const shelf = () => (asked = asked || cap('assets'));
export function useShelf() {
  const [box, set] = useState(null);
  useEffect(() => { let on = true; shelf().then((b) => { if (on && b) set(() => b); }); return () => { on = false; }; }, []);
  return box;
}

// ---- sending ------------------------------------------------------------------------------------
const OFF = ['not_granted', 'capability_disabled', 'capability_removed'];
const why = (e) => (e?.code === 'too_large' ? 'أكبر من المسموح.' : e?.code === 'unsupported_type' ? e.message || 'نوعه غير مدعوم.'
  : e?.code === 'quota_or_state' ? 'مساحة الملفات في حسابك امتلأت.' : e?.code === 'rate_limited' ? 'الملفات كثيرة على مرة وحدة. انتظر دقيقة ثم كمّل.'
    : OFF.includes(e?.code) ? 'حفظ الملفات غير متاح هنا.' : 'ما ضبط الاتصال.');
export const sending = { now: null, subs: new Set() }; // {done, total} while files are on their way
const tell = (v) => { sending.now = v; for (const f of sending.subs) f(v); };
export function useSending() {
  const [now, set] = useState(sending.now);
  useEffect(() => { sending.subs.add(set); set(sending.now); return () => { sending.subs.delete(set); }; }, []);
  return now;
}
let queue = [];
// `items` are {file, of, subj}. Gives {ok, left, refused, why} once all that is waiting has been tried: `left` can be
// sent again when the student asks, `refused` never will be. Gives null when a run under way takes these too.
export async function send(store, items) {
  queue.push(...items);
  if (sending.now) { tell({ ...sending.now, total: sending.now.total + items.length }); return null; }
  tell({ done: 0, total: queue.length });
  const box = await shelf(); let ok = 0; let left = []; const refused = []; let said = '';
  while (queue.length) {
    const it = queue.shift(); const { file, of, subj } = it; const type = typeOf(file);
    try {
      const up = () => box.upload(file, { type });
      const r = await up().catch(async (e) => { if (e?.code !== 'store_unavailable') throw e; await new Promise((go) => { setTimeout(go, 1500); }); return up(); });
      store.apply([['files', { id: uid(), of, subj, name: file.name.normalize('NFC'), size: file.size, type, asset: r.id, page: 0, made: Date.now(), x: 0 }]]);
      ok++;
    } catch (e) {
      said = why(e);
      if (['too_large', 'unsupported_type', 'invalid_request'].includes(e?.code)) refused.push(file.name);
      else { left.push(it); if (['quota_or_state', 'rate_limited', 'upstream_auth', ...OFF].includes(e?.code) || left.length > 2) { left = [...left, ...queue]; queue = []; } } // no use trying the others now
    }
    tell({ done: sending.now.total - queue.length, total: sending.now.total });
  }
  tell(null);
  return { ok, left, refused, why: said };
}

// ---- bringing back, and removing ----------------------------------------------------------------
export const addressOf = (f) => `/_blob/${encodeURIComponent(f.asset)}`;
export async function bring(f, part = () => {}) {
  const r = await fetch(addressOf(f)).catch(() => { throw Object.assign(new Error('offline'), { code: 'offline' }); });
  if (!r.ok) throw Object.assign(new Error(`status ${r.status}`), { code: [404, 410].includes(r.status) ? 'gone' : 'offline' });
  const total = +r.headers.get('content-length') || f.size || 0;
  if (!r.body?.getReader || !total) return new Blob([await r.arrayBuffer()], { type: f.type });
  const from = r.body.getReader(); const got = []; let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) break; got.push(value); n += value.length; part(Math.min(1, n / total)); }
  return new Blob(got, { type: f.type });
}
// For good: the file leaves the account, and then its record goes. Only ever on the student's own tap.
export async function toss(store, list) {
  const box = await shelf(); if (!box) throw new Error('no shelf');
  let failed = 0;
  for (const f of list) {
    try { await box.delete(f.asset); } catch { failed++; continue; }
    store.apply([['files', { ...f, x: 1 }]]);
  }
  return failed;
}
