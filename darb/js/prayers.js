// Prayer times for the student's city, so that no station is set during one. They follow the Umm al-Qura rule:
// dawn with the sun 18.5° below the horizon, and night 90 minutes after sunset (120 in Ramadan). Worked out on the
// device, so they can be a minute or two away from the printed calendar.
import { add, dow, fastDay, num } from './dates.js';

export const CITIES = [
  ['riyadh', 'الرياض', 24.7136, 46.6753], ['makkah', 'مكة المكرمة', 21.4225, 39.8262], ['madinah', 'المدينة المنورة', 24.4686, 39.6142],
  ['jeddah', 'جدة', 21.5433, 39.1728], ['dammam', 'الدمام والخبر', 26.4207, 50.0888], ['ahsa', 'الأحساء', 25.38, 49.587], ['jubail', 'الجبيل', 27.0046, 49.646],
  ['taif', 'الطائف', 21.2703, 40.4158], ['qassim', 'بريدة وعنيزة', 26.3592, 43.9818], ['hail', 'حائل', 27.5219, 41.6907], ['tabuk', 'تبوك', 28.3835, 36.5662],
  ['abha', 'أبها وخميس مشيط', 18.2465, 42.5117], ['jazan', 'جازان', 16.8894, 42.5706], ['najran', 'نجران', 17.5656, 44.2289], ['baha', 'الباحة', 20.0129, 41.4677],
  ['bisha', 'بيشة', 19.9912, 42.6009], ['sakaka', 'سكاكا', 29.9697, 40.2], ['arar', 'عرعر', 30.9753, 41.0381], ['hafar', 'حفر الباطن', 28.4328, 45.9708],
  ['yanbu', 'ينبع', 24.0889, 38.0637], ['kharj', 'الخرج', 24.1554, 47.3346], ['majmaah', 'المجمعة', 25.9039, 45.3456],
];
const ZONE = 3; // the whole country, all year
const rad = Math.PI / 180;
const sin = (d) => Math.sin(d * rad); const cos = (d) => Math.cos(d * rad); const tan = (d) => Math.tan(d * rad);
const turn = (x, n) => ((x % n) + n) % n;

function sun(days) { // days since noon on 1 January 2000, UTC
  const g = 357.529 + 0.98560028 * days; const q = 280.459 + 0.98564736 * days;
  const l = q + 1.915 * sin(g) + 0.02 * sin(2 * g); const e = 23.439 - 0.00000036 * days;
  const ra = Math.atan2(cos(e) * sin(l), cos(l)) / rad;
  return { dec: Math.asin(sin(e) * sin(l)) / rad, eq: (turn(q - ra + 180, 360) - 180) / 15 };
}

// Tells the hour when the sun stands `high` degrees up over a city, before (-1) or after (1) noon.
const sunOver = ([, , lat, lng], date) => (about, high, side) => {
  const s = sun(num(date) - 10957.5 + (about - ZONE) / 24);
  const noon = 12 + ZONE - lng / 15 - s.eq;
  if (!side) return noon;
  const h = typeof high === 'function' ? high(s.dec) : high;
  return noon + (side * Math.acos((sin(h) - sin(s.dec) * sin(lat)) / (cos(s.dec) * cos(lat)))) / rad / 15;
};
// Sunrise and sunset, as minutes of the day. Whoever has given no city gets those of Riyadh.
export const sunTimes = (cityId, date) => { const at = sunOver(CITIES.find((c) => c[0] === cityId) || CITIES[0], date); return [at(6, -0.833, -1), at(18, -0.833, 1)].map((h) => Math.round(h * 60)); };

// [name, minute of the day] for the five prayers.
export function prayers(cityId, date) {
  const city = CITIES.find((c) => c[0] === cityId);
  if (!city) return [];
  const [, , lat] = city; const at = sunOver(city, date);
  const sunset = at(18, -0.833, 1);
  return [['الفجر', at(5, -18.5, -1)], ['الظهر', at(12)], ['العصر', at(15, (dec) => Math.atan(1 / (1 + tan(Math.abs(lat - dec)))) / rad, 1)], ['المغرب', sunset], ['العشاء', sunset + (fastDay(date) ? 2 : 1.5)]]
    .map(([name, h]) => [name === 'الظهر' && dow(date) === 5 ? 'الجمعة' : name, Math.round(h * 60)]);
}
const STAY = 30; // from the call to the end of the prayer
// The stretches of the day's clock to leave empty, from before the call to after it. Friday noon takes longer, and so do the iftar, the
// prayers of a night in Ramadan and the meal before its dawn.
const ROOM = { الجمعة: [20, 50] }; const FAST = { ...ROOM, الفجر: [45, STAY], المغرب: [15, 45], العشاء: [0, 90] };
export const prayerWalls = (cityId, date) => [[date, 0, 5], [add(date, 1), 1440, 1]].flatMap(([day, on, n]) => {
  const room = fastDay(day) ? FAST : ROOM; return prayers(cityId, day).slice(0, n).map(([name, at]) => { const [before, after] = room[name] || [0, STAY]; return [on + at - before, on + at + after]; });
});
// What they are called between the stations of a day.
export const callsOn = (cityId, date) => prayers(cityId, date).map(([name, at]) => [(fastDay(date) && { المغرب: 'الفطور والمغرب', العشاء: 'العشاء والتراويح' }[name]) || name, at]);
