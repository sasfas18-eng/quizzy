// The light on the farm is the light outside: day, the glow around sunrise and sunset, night. Or always the one the student chose.
// And how far the tree of a session has come.
import { sunTimes } from './prayers.js';

// `minute` is the page's own clock, which runs on past midnight while the student is still up.
export function lightAt(prefs, date, minute) {
  if (prefs.scene !== 'auto') return prefs.scene;
  const [rise, set] = sunTimes(prefs.city, date); const m = ((minute % 1440) + 1440) % 1440;
  if ((m >= rise - 25 && m < rise + 35) || (m >= set - 40 && m < set + 25)) return 'dusk';
  return m >= rise && m < set ? 'day' : 'night';
}

// How a tree looks `p` of the way through a session, 0 to 1. It gains height at an even pace from the first of its ages to the last
// (each ends with left, top, width and height on the view, in ten-thousandths), and each age is drawn as large as that asks for. Near
// the end of its stretch the next one comes through it, just as tall. `foot` is how far down the view the tree stands.
export function growAt(ages, foot, p) {
  if (!ages) return []; const end = ages.length - 1; const a = Math.min(1, Math.max(0, p || 0)) * end; const j = Math.min(end - 1, Math.floor(a)); const f = a - j;
  const tall = (k) => foot * 1e4 - ages[k][5]; const now = tall(0) * (tall(end) / tall(0)) ** (a / end);
  return [{ j, scale: now / tall(j), show: f > 0.9 ? (1 - f) * 10 : 1 }, { j: j + 1, scale: now / tall(j + 1), show: Math.max(0, (f - 0.65) / 0.35) }];
}
