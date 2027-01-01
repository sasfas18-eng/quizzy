// Claude, where the page may ask it to read: a photo of a timetable, or the pages of a lecture.
import { useEffect, useState } from './vendor/htm-preact.js';
import { helper } from './files.js';

// What to tell the student when Claude could not answer.
export const aiTrouble = (e) => (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'].includes(e?.code) ? 'Claude غير متاح في هذه الصفحة. اكتبها بنفسك.'
  : e?.code === 'rate_limited' ? 'وصلت حد الاستخدام الآن. جرّب بعد شوي.' : e?.code === 'image_rejected' ? 'ما قدرت أفتح هذه الصورة. جرّب صورة ثانية.' : 'ما ضبطت هذه المرة. جرّب مرة ثانية، أو اكتبها بنفسك.');
export function useEye(wanted = true) {
  const [eye, setEye] = useState(null);
  useEffect(() => { let on = true; if (wanted) helper().then(async (h) => { const l = h && (await h.limits().catch(() => null)); if (on && l?.images) setEye(() => h); }); return () => { on = false; }; }, []);
  return eye;
}
