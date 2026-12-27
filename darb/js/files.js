// Saving a file to the student's device: through Claude when the page is opened there, otherwise the usual way.
export const cap = async (name) => { try { return (await globalThis.claude?.use?.(name)) || null; } catch { return null; } };
let dl = null;
// Asked for when the settings open, so that the save itself happens inside the student's tap.
export const readyToSave = async () => { dl = dl || await cap('downloads'); };
export async function saveFile(filename, data, type = 'application/json') {
  if (globalThis.claude?.use) {
    if (!dl) await readyToSave();
    if (!dl) return 'none';
    try { await dl.save({ filename, data }); return 'ok'; } catch (e) { return e?.code === 'declined' ? 'cancelled' : e?.code === 'host_unavailable' ? 'browser' : 'failed'; }
  }
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'ok';
}
export const readFile = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsText(f); });
export const helper = () => cap('sample');
// What to tell the student about a file they asked for.
export const saved = (r, ok) => (r === 'ok' ? ok : r === 'none' ? 'التنزيل غير متاح هنا.' : r === 'browser' ? 'تطبيقك ما يقدر يحفظ الملفات. افتح الصفحة من المتصفح ونزّلها.' : r === 'failed' ? 'ما قدرت أنزّل الملف. جرّب مرة ثانية.' : '');
