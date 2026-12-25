// Arabic written around English terms, cut into its runs: whatever is not Arabic - a term, «Na⁺», «4-9 mm Hg», «[H⁺]», «15-20%», «↓↓ BP» - is one run, kept whole and read left to right,
// as it stands on the slide (left to itself a browser shows «+Na», «2-0», «i[Na⁺]»). What belongs to the Arabic sentence stays out of the run and is read with it, from the right: a bracket
// whose other half is in the Arabic, a bracket around a whole term («(filtration rate)» over two lines opens at the right of «filtration» and closes at the left of «rate») with what follows
// it («(limb leads): I» is the bracket, then «I» at its left), straight quotation marks around a term or left over from the Arabic before it, and a sign that stands between a term and an Arabic
// word («Dengue = فيروسي», «معدل القلب = 1500 ÷ عدد المربعات», «ضوء ← ATP»): it is read between them.
const WORDS = /[A-Za-z\d\u0370-\u03ff\u2070-\u209c↑↓]/, OPEN = '([', SHUT = ')]', SIGN = '[+=×÷·→←↔⇒⇐⇔&<>≤≥≈~−]+', FIRST = new RegExp(`^${SIGN}\\s+`), LAST = new RegExp(`\\s${SIGN}$`);
/** the first bracket opened in s and not closed in it */
const lone = (s) => { const up = []; for (let i = 0; i < s.length; i++) { if (OPEN.includes(s[i])) up.push(i); else if (SHUT.includes(s[i])) up.pop(); } return up.length ? up[0] : -1; };
/** where the bracket that opens s closes */
const shut = (s) => { let n = 0; for (let i = 0; i < s.length; i++) { if (OPEN.includes(s[i])) n++; else if (SHUT.includes(s[i]) && !--n) return i; } return -1; };
/** after a bracket the sentence goes on: not «(A-B)/A», «(ADP + Pi) → ATP», «(Na⁺)i», one term each */
const goesOn = (s) => !s || /^(?:[.,:;!?]+(?:\s|$)|\s+[\p{L}\p{N}("'“])/u.test(s);

/** t → [{ t, en }]: its runs in order, nothing lost */
export function runs(t) { const text = String(t || ''), out = [], put = (s, en) => { if (!s) return; const l = out[out.length - 1]; if (l && !l.en && !en) l.t += s; else out.push({ t: s, en }); };
  const open = (s, o, c) => { let n = 0; for (const ch of s) n += ch === o ? 1 : ch === c ? -1 : 0; return n; };
  let pre = false, post = false;      // (is there Arabic before the part being cut, and after it)
  const cut = (s) => { if (!WORDS.test(s)) { put(s, false); return; } let a = '', b = '';
    for (let go = true; go;) { go = false; const m = s.match(/^(?:\s+|[)\]]|[-–—:,.;|/"'”’]+\s+)/) || s.match(/^\((?=[^)]*$)|^\[(?=[^\]]*$)/) || (pre && s.match(FIRST)); if (m) { a += m[0]; s = s.slice(m[0].length); go = true; }
      const e = s.match(/(?:\s+|[(\[]|\s[-–—|/"'“‘]+|[.,:;!?]+)$/) || (open(s, '(', ')') < 0 && s.match(/\)$/)) || (open(s, '[', ']') < 0 && s.match(/\]$/)) || (post && s.match(LAST)); if (e) { b = e[0] + b; s = s.slice(0, -e[0].length); go = true; } }
    const z = s[0] === '(' || (s[0] === '[' && /\s/.test(s)) ? shut(s) : /^(["'])[^"']+\1$/.test(s) ? s.length - 1 : -1;      // («[H⁺]», one word, keeps its own: it is the term)
    if (z > 1 && goesOn(s.slice(z + 1))) { const inner = s.slice(1, z); put(a + s[0], false); put(inner, WORDS.test(inner)); put(s[z], false); cut(s.slice(z + 1) + b); return; }
    put(a, false); put(s, true); put(b, false); };
  // (a bracket closed in another run than it was opened in is the Arabic's between them)
  const apart = new Set(), up = []; let run = 0; for (let i = 0; i < text.length; i++) { if (/[\u0600-\u06ff«»]/.test(text[i])) run++; else if (OPEN.includes(text[i])) up.push([i, run]); else if (SHUT.includes(text[i]) && up.length) { const [, r] = up.pop(); if (r !== run) apart.add(i); } }
  let at = 0; text.split(/([^\u0600-\u06ff«»]+)/).forEach((part, i) => { const from = at; at += part.length; if (!(i % 2)) { put(part, false); return; } pre = from > 0; post = at < text.length;
    const one = (s) => { const k = lone(s); if (k < 0) { cut(s); return; } cut(s.slice(0, k)); put(s[k], false); one(s.slice(k + 1)); };
    let a = 0; for (let j = 0; j < part.length; j++) if (apart.has(from + j)) { one(part.slice(a, j)); put(part[j], false); a = j + 1; } one(part.slice(a)); });
  return out; }
