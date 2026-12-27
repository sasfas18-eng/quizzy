// درب سعّد: the focus timer under the hoopoe's crest, and the schedule of subjects beside it.
// The seven feathers are the session: one opens at each seventh. In a break they fold again.
// from parts.js, as it is
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o, hidden: undefined })),
    quiet: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o, hidden: undefined })),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, design: "rounded", ...FULL } }; };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));

const P = (light, dark) => ({ light, dark }), CREST = P("#E8772E", "#F59B58"), TIP = P("#2A1F45", "#8A72C8"), MARK = P("#9A4710", "#FFC08F");
const { t, second, main, quiet, round, ground, ink, gray, root } = system({ ground: P("#EFE6FB", "#1B1433"), ink: P("#2A1F45", "#F1EAFB"), gray: P("#2A1F45BF", "#F1EAFBB3"), accent: CREST });
const TONES = ["#6A48B5 #C3A8F5", "#1F6799 #8CC8F2", "#A3500F #FFB27A", "#A8326A #F7A0C6", "#25713F #8BD8A4", "#7D6000 #ECD06A", "#0F6F73 #7FD6D6", "#7B4A3A #E3B5A4"].map(x => P(...x.split(" ")));
const PAGE = "https://claude.ai/artifact/PAGE", MIN = 60000, HOUR = 60 * MIN;
// The run comes once a day: the schedule counts as old after 2 days and an hour. The words "it is done" stay for 6 hours.
const OLD = 2 * DAY + HOUR, STAY = 6 * HOUR, PAUSE_OFFER = 30 * MIN;

// WORDS. Arabic with digits in it stands between two marks of direction, so that its order holds in any language of the app.
const ar = s => "\u200F" + s + "\u200F";
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"], SHORT = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"], LETTER = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const dayMonth = day => partsOf(day).n + " " + MONTHS[partsOf(day).month - 1], dateWords = (day, names = SHORT) => ar(names[partsOf(day).weekday] + " " + dayMonth(day));
// The first words of a title, for the small size: "محاضرة 9 (جزء 1)" is "محاضرة 9" there.
const brief = (s, most) => { const all = s.replace(/ \(.*$/, "").split(" "); while (all.length > 1 && (all.join(" ").length > most || all[all.length - 1].endsWith("،"))) all.pop(); return all.join(" "); };
const daysIn = n => (n === 1 ? "يوم" : n === 2 ? "يومين" : n % 100 > 2 && n % 100 < 11 ? n + " أيام" : n + " يوم");
const length = m => (m < 60 ? m + " د" : Math.floor(m / 60) + " س" + (m % 60 ? " " + (m % 60) + " د" : ""));
const hour = (ms, ctx) => { const [h, m] = formatOf("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: ctx.timeZone }).format(new Date(ms)).split(":").map(Number), mm = String(m).padStart(2, "0"); return ctx.units?.hours === 24 ? h + ":" + mm : (h % 12 || 12) + ":" + mm + (h < 12 ? " ص" : " م"); };
const face = ms => { const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), two = n => String(n).padStart(2, "0"); return (h ? h + ":" : "") + two(Math.floor(s / 60) % 60) + ":" + two(s % 60); };

// THE SESSION. end: when the running one ends, or when the last one ended. left: what a pause keeps. total: the whole of it. from: when it began.
const phaseOf = (s, now) => (s.end > now ? (s.rest ? "rest" : "run") : s.left ? "pause" : s.end && !s.rest && now - s.end < STAY ? "done" : "idle");
const lengthOf = ctx => { const { focusLength } = settingsOf(ctx), s = ctx.state; return s.madeFrom === focusLength ? s.made : focusLength; };
// The student's day turns at the hour of the page (4 at night), not at midnight.
const todayOf = ctx => dayOf(ctx.now - ctx.state.newDay * MIN, ctx.timeZone);
// The finished sessions of the last 2 days for the page's log, the newest first: minutes, the minute it ended, its lecture. A session that was
// paused tells how long it was from its start to its end too: the page knows a session by the minute it began.
const m36 = ms => Math.round(ms / MIN).toString(36), oneOf = s => { const n = Math.round(s.total / MIN), span = s.from ? Math.round(s.end / MIN) - Math.round(s.from / MIN) : n; return n + (s.early ? "p" : "") + (span === n ? "" : "x" + span) + "-" + m36(s.end) + "-" + (s.what || "0"); };
const sessionsOf = (s, now) => [...(s.end && s.end <= now && !s.rest ? [oneOf(s)] : []), ...s.past].filter(x => now - endOf(x) < 2 * DAY).slice(0, 6);
const endOf = x => parseInt(x.split("-")[1], 36) * MIN;
// The page takes the clock over from a link: how long it is, when it began and when it ends (or, while it waits, the seconds left), and its lecture.
const startOf = (s, now) => s.from || (s.left ? now + s.left : s.end) - s.total;
const runOf = (s, now) => "#run-" + Math.round(s.total / MIN) + (s.rest ? "b" : s.left ? "p" : "") + "-" + m36(startOf(s, now)) + "-" + Math.ceil((s.left || s.end) / 1000).toString(36) + "-" + (s.what || "0");
const logOf = (s, now) => { const all = sessionsOf(s, now); while (all.join("-").length > 120) all.pop(); return "#log-" + all.join("-"); };
// A lecture that had its session today is no longer the next one. Its tick is made on the page.
const studied = (ctx, x) => sessionsOf(ctx.state, ctx.now).some(one => one.split("-")[2] === x.id && dayOf(endOf(one) - ctx.state.newDay * MIN, ctx.timeZone) === todayOf(ctx));
// Today first, then what was left behind, then the next 6 days and the exams. An exam that is over goes. A subject with no exam ahead is
// never late: after a day without it all of it moves on, as on the page. A task of the student's own is not late either, it is still to be done.
const scheduleOf = ctx => { const today = todayOf(ctx), rank = x => (x.day === today ? 0 : x.day < today ? 1 : 2), since = {};
  for (const x of ctx.state.items) if (x.free) since[x.name] = Math.min(since[x.name] ?? today, x.day);
  return ctx.state.items.map(x => (x.free ? { ...x, day: x.day + today - since[x.name] } : x)).filter(x => (x.exam ? x.day >= today : x.day < today + 7)).map((x, i) => [x, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || a.day - b.day || i - j).map(([x]) => x); };
const nextOf = ctx => scheduleOf(ctx).find(x => !x.exam && !studied(ctx, x));
const text = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : ""), list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === "object") : []);
const take = (s, x) => { s.what = x?.id ?? ""; s.name = x?.name ?? ""; s.title = x?.title ?? ""; };
const close = ctx => { const s = ctx.state; s.past = sessionsOf(s, ctx.now); s.early = false; };

// THE CREST: 7 feathers in a half circle, in a box of 1.96 x 1, with a light band under each dark tip. They open from the right, as Arabic is read.
const WIDE = 1.96, SIDE = v => 0.04 + 0.11 * (v - 0.28) / 0.57;
const FEATHERS = Array.from({ length: 7 }, (_, k) => { const turn = 78 - 26 * k, a = turn * Math.PI / 180, r = n => Math.round(n * 1000) / 1000, at = (u, v) => [r(0.5 + (v * Math.sin(a) + u * Math.cos(a)) / WIDE), r(1 - v * Math.cos(a) + u * Math.sin(a))];
  return { body: [["M", ...at(-SIDE(0.28), 0.28)], ["L", ...at(-SIDE(0.6), 0.6)], ["Q", ...at(0, 0.69), ...at(SIDE(0.6), 0.6)], ["L", ...at(SIDE(0.28), 0.28)], ["Z"]],
    tip: [["M", ...at(-SIDE(0.64), 0.64)], ["L", ...at(-0.15, 0.85)], ["A", ...at(0, 0.85), 0.15, turn - 180, turn], ["L", ...at(SIDE(0.64), 0.64)], ["Q", ...at(0, 0.73), ...at(-SIDE(0.64), 0.64)], ["Z"]] }; });
const crest = (h, open) => { const width = Math.round(h * WIDE), draw = (some, part, fill, opacity) => (some.length ? Path({ d: some.flatMap(f => f[part]), width, height: h, fill, opacity }) : null), out = FEATHERS.slice(0, open), folded = FEATHERS.slice(open);
  return ZStack({ width, height: h, label: "تقدّم الجلسة" }, draw(folded, "body", CREST, 0.28), draw(folded, "tip", TIP, 0.28), draw(out, "body", CREST), draw(out, "tip", TIP)); };

widget = {
  layout: 2,
  settings: {
    focusLength: { title: "مدة التركيز (دقيقة)", type: "number", min: 5, max: 180, step: 5, default: 180 },
    breakLength: { title: "مدة الاستراحة (دقيقة)", type: "number", min: 1, max: 60, step: 1, default: 5 },
  },
  initialState: { end: 0, left: 0, total: 0, rest: false, early: false, what: "", name: "", title: "", past: [], made: 0, madeFrom: 0, items: [], days: [], newDay: 240, at: 0, from: 0 }, refreshMinutes: 60,
  leftOut: { small: ["longer"] },
  // The iPad puts the newest data.json under "data" and then runs load(). A run can write less than it should, so each level is tested.
  async load(ctx) {
    const d = storage.get("data", null), s = ctx.state, at = Date.parse(d?.at), day = x => dayOf(text(x.day, 10) || NaN, ctx.timeZone);
    if (s.end || s.left) s.from = startOf(s, ctx.now);
    s.at = isNaN(at) ? 0 : at;
    s.newDay = d?.newDay >= 0 && d.newDay < 720 ? d.newDay : 240;
    s.items = list(d?.items).filter(x => day(x) > 0).map(x => ({ id: text(x.id, 12), exam: x.kind === "exam", free: x.kind === "free", own: x.kind === "task", day: day(x), time: text(x.time, 9), name: text(x.subject, 40) || text(x.title, 60), title: x.kind === "exam" ? dayMonth(day(x)) : text(x.subject, 40) ? text(x.title, 60) : "", tone: TONES[x.tone] ? x.tone : 0, mins: x.mins > 0 ? Math.round(x.mins) : 0 })).filter(x => x.name).slice(0, 20);
    s.days = list(d?.days).map(x => ({ day: day(x), load: text(x.load, 120).split(" ").map(p => p.split("-").map(Number)).filter(p => TONES[p[0]] && p[1] > 0) })).filter(x => x.day > 0).slice(0, 10);
  },
  // A picture for each feather, for the end and what follows it, for the turn of the day, and for the day when the schedule is old.
  // The next 8 only: a full schedule is heavy, and the hourly refresh brings the rest.
  timeline(ctx) {
    const s = ctx.state, now = ctx.now, turn = i => { const d = new Date(now - s.newDay * MIN); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 0, s.newDay).getTime() + 1000; };
    const parts = s.end > now ? [1, 2, 3, 4, 5, 6].map(i => Math.ceil(s.end - s.total + i * s.total / 7)) : [];
    return [...new Set([...parts, s.end, ...(s.rest ? [] : [s.end + PAUSE_OFFER, s.end + STAY]), turn(1), ...(s.end > now ? [] : [turn(2), s.at + OLD])])].filter(at => at > now).sort((a, b) => a - b).slice(0, 8).map(at => ({ at, state: {} }));
  },
  relevantNow(ctx) { const s = ctx.state; return s.end > ctx.now || (s.end > 0 && ctx.now - s.end < 10 * MIN); },
  actions: {
    // The one main button: start, pause, go on. With the id of a lecture: the session is for that one, and a running clock runs on.
    go(ctx, a) {
      const s = ctx.state, now = ctx.now, phase = phaseOf(s, now), x = s.items.find(one => one.id === a?.id);
      if ((phase === "run" || phase === "pause") && x && x.id !== s.what) take(s, x);
      else if (phase === "run") { s.left = s.end - now; s.end = 0; }
      else if (phase === "pause") { s.end = now + s.left; s.left = 0; }
      else { close(ctx); take(s, x ?? nextOf(ctx)); s.total = lengthOf(ctx) * MIN; s.from = now; s.end = now + s.total; s.rest = false; }
    },
    // Ends it here. Under 5 minutes it was no session, as on the page.
    finish(ctx) { const s = ctx.state, mins = Math.round((s.total - (s.left || s.end - ctx.now)) / MIN), counts = !s.rest && mins >= 5; s.left = 0; s.end = counts ? ctx.now : 0; s.early = counts; if (counts) s.total = mins * MIN; else take(s); },
    rest(ctx) { const s = ctx.state; close(ctx); take(s); s.total = settingsOf(ctx).breakLength * MIN; s.from = ctx.now; s.end = ctx.now + s.total; s.left = 0; s.rest = true; },
    // The length of the next session. While one runs or waits: 5 minutes more for that one.
    longer(ctx, a) { const s = ctx.state, v = lengthOf(ctx); if (s.end > ctx.now || s.left) { s.total += 5 * MIN; s[s.left ? "left" : "end"] += 5 * MIN; return; } s.made = Math.min(180, Math.max(5, a?.to ?? (a?.by > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5))); s.madeFrom = settingsOf(ctx).focusLength; },
  },
  render(ctx) {
    const f = ctx.family, s = ctx.state, now = ctx.now, today = todayOf(ctx), phase = phaseOf(s, now), rows = scheduleOf(ctx), next = nextOf(ctx), live = phase === "run" || phase === "rest", held = phase === "run" || phase === "pause";
    const WIDTH = { maxWidth: "infinity" }, RIGHT = { ...WIDTH, frameAlign: "trailing", textAlign: "trailing" }, line = { color: { color: ink, opacity: 0.2 }, width: 1 };
    // THE CLOCK, under its crest.
    const left = live ? s.end - now : phase === "pause" ? s.left : lengthOf(ctx) * MIN, part = live || held ? Math.floor((s.total - left) / s.total * 7 + 1e-6) : 0, open = phase === "done" ? 7 : phase === "rest" ? 7 - part : part;
    const clock = (font, still) => { const o = { font, weight: "bold", color: ink, lineLimit: 1, height: Math.ceil(font * 1.2), textAlign: "center", accentable: true, ...WIDTH };
      return live && !still ? Text({ timerInterval: [now, s.end], countsDown: true, monospacedDigit: true, ...o }) : Text(still ?? (phase === "done" ? "خلصت" : face(left)), o); };
    // WORDS: what the clock does now, and for which lecture.
    const old = s.at > 0 && now - s.at >= OLD, until = ar("لين " + hour(s.end, ctx)), whom = (held ? s.name : next?.name) || "تركيز حر", took = ar("ذاكرت " + length(Math.round(s.total / MIN)));
    const state = { run: until, pause: "متوقف", rest: "استراحة", done: took, idle: old ? ar("جدول من " + daysIn(Math.floor((now - s.at) / DAY))) : next ? "التالي" : "جلسة" }[phase], name = phase === "rest" ? until : whom;
    const sentence = { run: ar(whom + "، " + until), pause: whom + "، متوقف", rest: ar("استراحة " + until), done: took, idle: old ? state : next ? "التالي: " + whom : whom }[phase];
    // The clock and its crest lead to the same session on the page, where it goes on. While nothing runs, a small room leaves the crest out of it.
    const log = PAGE + logOf(s, now), there = phase === "done" ? log : PAGE + (phase === "idle" ? "" : runOf(s, now)), dial = (part, spare) => (spare && phase === "idle" ? part : Link(there, part));
    // BUTTONS. The main one is in the same place in each state.
    const [icon, word, does] = phase === "run" ? ["pause", "وقّف", "go"] : phase === "pause" ? ["play", "كمّل", "go"] : phase === "done" && now - s.end < PAUSE_OFFER ? ["coffee", "استراحة", "rest"] : ["play", "ابدأ", "go"];
    const disc = args => Button({ action: does, args }, Icon(icon, { label: word, font: 17, style: "fill", color: ground, width: 40, height: 40, background: ink, clip: "circle" }));
    const big = o => main(word, does, {}, { ...WIDTH, padding: { horizontal: 8 }, ...o }), ring = { color: ink, border: line, clip: "circle", width: 40, height: 40 }, stops = phase === "rest" ? "أنهِ الاستراحة" : "أنهِ الجلسة", CORNER = { color: ink, frameAlign: "topTrailing" }, again = o => round("arrow-counter-clockwise", "جلسة ثانية", "go", {}, o);
    const step = by => round(by > 0 ? "plus" : "minus", phase !== "idle" ? "زد 5 دقائق" : by > 0 ? "زد المدة" : "نقّص المدة", "longer", { by }, { ...ring, hidden: (by > 0 ? (phase === "idle" ? lengthOf(ctx) : s.total / MIN) >= (phase === "idle" ? 180 : 240) : lengthOf(ctx) <= 5) || undefined });
    const ends = Button({ action: "finish" }, t("أنهِ", 15, "semibold", { width: 40, height: 40, border: line, clip: "circle", label: stops }));
    const buttons = o => HStack({ spacing: 8, ...WIDTH }, phase === "done" ? [again(ring), big(o)] : [phase === "idle" ? step(-5) : ends, big(o), step(5)]);
    // Small and medium have 1 more button beside the crest: the length of the next session, or the end of this one.
    const to = [25, 50, 90, 180].find(m => m > lengthOf(ctx)) ?? 25, corner = phase === "done" ? again(CORNER) : phase === "idle" ? round("timer", "غيّر المدة", "longer", { to }, CORNER) : round("stop", stops, "finish", {}, { style: "fill", ...CORNER });
    const top = h => HStack({ align: "top", height: h, ...WIDTH }, dial(crest(h, open), true), Spacer({ minLength: 0 }), corner);
    // A ROW, from the right: the bar of the subject, its name over the lecture, and the day over the minutes. Medium has the day beside the lecture.
    const mark = { color: MARK, weight: "semibold" }, soft = { opacity: 0.74 }, day = x => (x.day === today ? "اليوم" : x.day === today + 1 ? "بكرة" : x.exam ? ar(daysIn(x.day - today)) : SHORT[partsOf(x.day).weekday]);
    const status = x => (held && x.id === s.what ? [phase === "run" ? "الحين" : "متوقف", mark] : !x.exam && studied(ctx, x) ? ["ذاكرتها"] : x.day < today ? [x.own ? "باقية" : "فاتت", mark] : [x.time && x.day === today && !x.exam ? ar(x.time) : day(x)]);
    const linkOf = x => PAGE + "#open-" + x.id, title = x => (x.exam ? "اختبار " + x.name : x.name), under = x => (x.exam ? ar(x.title) : x.title || "مهمة"), bar = (x, height) => RoundedRectangle({ radius: 2, fill: TONES[x.tone], width: 4, height });
    const row = (height, font) => x => { const is = held && x.id === s.what, spacing = font > 13 ? 6 : 4;
      return HStack({ spacing: 4, height, ...WIDTH }, round(is && phase === "run" ? "pause" : "play", is ? word : "ابدأ", "go", { id: x.id }, { hidden: x.exam || undefined, ...(is ? { style: "fill", color: MARK } : { color: undefined, ...soft }) }),
        Link(linkOf(x), HStack({ spacing: 8, height, font, lineLimit: 1, ...WIDTH },
          VStack({ align: "leading", spacing, width: font > 13 ? 70 : 60, frameAlign: "leading" }, Text(...status(x)), Text(x.exam ? (x.time ? ar(x.time) : "") : ar(length(x.mins)), soft)),
          VStack({ align: "trailing", spacing, ...RIGHT }, Text(title(x), { weight: "semibold" }), Text(x.exam ? dateWords(x.day) : under(x), soft)), bar(x, height - 14)))); };
    const lean = x => Link(phase === "done" && x.id === s.what ? log : linkOf(x), HStack({ spacing: 8, height: 47, font: 13, lineLimit: 1, ...WIDTH }, VStack({ spacing: 4, ...WIDTH }, Text(title(x), { weight: "semibold", ...RIGHT }), HStack({ spacing: 8, ...WIDTH }, Text({ fixedSize: true }, ...(phase === "done" && x.id === s.what ? ["سجّلها", mark] : status(x))), Text(under(x), { ...soft, ...RIGHT }))), bar(x, 33)));
    const n = rows.length, LIST = { id: "schedule", spacing: 0, minScale: 0.7 }, table = (height, font) => List(LIST, rows.map(row(height, font))), base = { ...root, spacing: 0 };

    if (f === "small") {
      const foot = (button, above, below, o) => { const two = above && below.length <= (button ? 13 : 21); return HStack({ spacing: 8, height: 40, ...WIDTH }, button, VStack({ align: "trailing", spacing: 4, ...RIGHT }, two ? second(above, 13, RIGHT) : null, t(below, 13, "semibold", { ...RIGHT, minScale: 0.7, lineLimit: two ? 1 : 2, ...o }))); };
      const page = (first, below) => VStack({ spacing: 0, height: 84, ...WIDTH }, first, Spacer({ minLength: 0 }), below), hint = x => (old ? "جدول قديم" : brief(x.title, 10)), free = page(clock(28), foot(disc({}), old ? "جدول قديم" : "", "تركيز حر"));
      const pages = [next || !rows.length ? null : free, ...rows.map(x => (x.exam ? page(clock(28, day(x)), Link(linkOf(x), foot(null, dateWords(x.day), title(x)))) : page(clock(28), foot(disc({ id: x.id }), hint(x), x.name))))].filter(Boolean);
      if (phase === "idle" && pages.length > 1) return List({ ...base, id: "schedule" }, Header({ height: 38 }, crest(36, 0)), pages);
      return VStack({ ...base, spacing: 2 }, top(36), phase === "idle" ? pages[0] ?? free : page(dial(clock(28)), phase === "done" ? HStack({ spacing: 8, ...WIDTH }, disc({}), Link(log, foot(null, ar(length(Math.round(s.total / MIN))), "سجّلها", { color: MARK }))) : foot(disc({}), phase === "pause" ? state : phase === "run" ? brief(s.title, 10) : "", phase === "rest" ? state : whom)));
    }
    if (f === "medium") {
      const two = (above, below, url) => Link(url, VStack({ align: "trailing", spacing: 6, ...FULL, frameAlign: "trailing" }, t(above, 15, "semibold", RIGHT), t(below, 15, "regular", { color: MARK, ...RIGHT })));
      const notice = old ? HStack({ height: 47, ...WIDTH }, second(state, 13, RIGHT)) : null;
      return HStack({ ...base, spacing: 14 }, rows.length ? List(LIST, notice, rows.map(lean)) : phase === "done" ? two(took, "سجّلها في الصفحة", log) : two(old ? state : "جدولك فاضي", old ? "افتح درب سعّد" : "أضف مهمة أو مادة", old ? PAGE : PAGE + "#add"), VStack({ spacing: 0, width: 114, maxHeight: "infinity" }, top(40), dial(clock(28)), Spacer({ minLength: 0 }), big({ icon })));
    }

    // The next 7 days: a block for each lecture, in the color of its subject. With no lectures: the dates.
    const week = h => { const all = Array.from({ length: 7 }, (_, i) => ({ day: today + 6 - i, load: s.days.find(d => d.day === today + 6 - i)?.load ?? [] })), most = Math.max(120, ...all.map(d => d.load.reduce((m, p) => m + p[1], 0)));
      return HStack({ spacing: 4, height: h, font: 13, ...WIDTH, label: "توزيع الأسبوع" }, all.map(d => VStack({ spacing: 4, ...(d.day === today ? { width: 48 } : WIDTH) }, VStack({ spacing: 2, height: h - 20, frameAlign: "bottom" }, d.load.length ? d.load.map(([tone, m]) => RoundedRectangle({ radius: 3, fill: TONES[tone], width: 30, height: Math.max(4, Math.floor(m / most * (h - 20)) - 2) })) : Circle({ fill: ink, opacity: 0.25, width: 6, height: 6 })),
        d.day === today ? Text("اليوم", { weight: "semibold" }) : Text(LETTER[partsOf(d.day).weekday], soft)))); };
    const dates = HStack({ spacing: 4, height: 48, font: 15, ...WIDTH }, Array.from({ length: 7 }, (_, i) => today + 6 - i).map(d => VStack({ spacing: 8, ...WIDTH, ...(d === today ? { weight: "semibold", color: MARK } : soft) }, Text(LETTER[partsOf(d).weekday]), Text(String(partsOf(d).n)))));
    const record = o => Link(log, HStack({ height: 32, ...o }, t("سجّلها في الصفحة", 15, "semibold", { color: MARK, ...o })));
    const hero = HStack({ spacing: 16, height: 94, ...WIDTH }, VStack({ spacing: 4, ...FULL }, second(state, 15, RIGHT), phase === "done" ? record(RIGHT) : t(name, name.length > 16 ? 15 : 20, "semibold", { minScale: 0.7, ...RIGHT }), Spacer({ minLength: 0 }), buttons()), dial(VStack({ spacing: 0, width: 118 }, crest(58, open), clock(28))));
    const tall = (h, last, o) => VStack({ spacing: 0, ...FULL, ...o }, dial(VStack({ spacing: 0, ...WIDTH }, crest(h, open), clock(48))), phase === "done" ? record() : HStack({ height: 32, ...WIDTH }, second(sentence, 15, { minScale: 0.7 })), Spacer({ minLength: 0 }), buttons({ icon }), last ? Spacer({ minLength: 8 }) : null, last);
    const invite = o => Link(PAGE + "#add", HStack({ height: 32, ...o }, t("أضف مهمة أو مادة", 15, "semibold", { color: MARK, ...o }))), empty = VStack({ spacing: 0, ...WIDTH }, second("جدولك فاضي", 15), invite());
    // Few lectures leave room: the crest and the week take it.
    if (f === "large") return VStack({ ...base, spacing: 8 }, n > 2 ? [hero, table(n > 3 ? 48 : 62, 13)] : n ? [tall(180 - 48 * n, null, { height: 310 - 48 * n }), table(48, 13)] : tall(130, empty));
    if (f === "extraLarge") return VStack({ ...base, spacing: 12 }, n > 4 ? [hero, week(72), table(50, 13)] : n ? [tall(Math.min(144, 288 - 50 * n), null, { height: 418 - 50 * n }), week(72), table(50, 13)] : tall(150, VStack({ spacing: 16, ...WIDTH }, dates, empty)));
    const exam = rows.find(x => x.exam), gate = exam && HStack({ height: 40, ...WIDTH }, t(exam.day > today + 1 ? ar("بعد " + daysIn(exam.day - today)) : day(exam), 15, "semibold"), Spacer(), second(title(exam), 15, { minScale: 0.7 }));
    // With no lectures yet the schedule is the month, with today in it.
    const { year, month } = partsOf(today), from = dayAt(year, month, 1) - partsOf(dayAt(year, month, 1)).weekday, line7 = (height, cell) => HStack({ spacing: 4, height, font: 15, ...WIDTH }, [6, 5, 4, 3, 2, 1, 0].map(cell));
    const calendar = VStack({ spacing: 0, ...WIDTH }, line7(24, i => Text(LETTER[i], { ...soft, ...RIGHT })), Array.from({ length: Math.ceil((dayAt(year, month + 1, 1) - from) / 7) }, (_, w) => line7(28, i => { const d = from + 7 * w + i; return Text(String(partsOf(d).n), { ...RIGHT, ...(d === today ? { weight: "bold", color: MARK } : {}), hidden: partsOf(d).month !== month || undefined }); })));
    const first = VStack({ align: "trailing", spacing: 12, ...FULL }, t(dateWords(today, DAYS), 20, "semibold", RIGHT), calendar, VStack({ align: "trailing", spacing: 0, ...RIGHT }, second("جدولك فاضي", 15, RIGHT), invite(RIGHT)));
    return HStack({ ...base, spacing: 32 }, n ? VStack({ spacing: 10, ...FULL }, week(n > 4 ? 60 : Math.min(150, 308 - 56 * n)), table(56, 15)) : first, tall(exam ? 124 : 158, gate));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const s = ctx.state, phase = phaseOf(s, ctx.now), live = phase === "run" || phase === "rest"; return VStack({ spacing: 0 }, Icon(phase === "rest" ? "coffee" : "timer", { font: 17, label: phase === "rest" ? "استراحة" : "تركيز" }), live ? Text({ timerInterval: [ctx.now, s.end], countsDown: true, font: 13, weight: "semibold", lineLimit: 1, minScale: 0.7, textAlign: "center", maxWidth: 50 }) : Text(face(phase === "pause" ? s.left : lengthOf(ctx) * MIN), { font: 13, weight: "semibold", lineLimit: 1, minScale: 0.7 })); },
    rectangular: ctx => { const s = ctx.state, phase = phaseOf(s, ctx.now), live = phase === "run" || phase === "rest", next = nextOf(ctx), RIGHT = { font: 15, lineLimit: 1, minScale: 0.7, maxWidth: "infinity", frameAlign: "trailing", textAlign: "trailing" };
      return VStack({ align: "trailing", spacing: 0, maxWidth: "infinity" }, Text(phase === "rest" ? "استراحة" : (phase === "run" || phase === "pause" ? s.name : next?.name) || "تركيز حر", { ...RIGHT, weight: "semibold" }), live ? Text({ timerInterval: [ctx.now, s.end], countsDown: true, ...RIGHT }) : Text(phase === "pause" ? face(s.left) : ar(length(lengthOf(ctx))), RIGHT), Text(live ? ar("لين " + hour(s.end, ctx)) : phase === "pause" ? "متوقف" : next?.title || "جلسة جديدة", { ...RIGHT, color: "secondary" })); },
    inline: ctx => { const s = ctx.state, phase = phaseOf(s, ctx.now), next = nextOf(ctx); return phase === "run" || phase === "rest" ? HStack(Text(phase === "rest" ? "استراحة" : "تركيز"), Text({ timerInterval: [ctx.now, s.end], countsDown: true })) : Text(phase === "pause" ? "التركيز متوقف" : next ? ar(("التالي: " + next.name).slice(0, 22)) : "ابدأ التركيز"); },
  },
  control: ctx => { const s = ctx.state, phase = phaseOf(s, ctx.now); return { title: "ابدأ أو وقّف", value: phase === "run" || phase === "rest" ? ar("لين " + hour(s.end, ctx)) : phase === "pause" ? "متوقف" : ar(length(lengthOf(ctx))), icon: "timer", action: "go" }; },
};
