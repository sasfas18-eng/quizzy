// Arabic written around English terms, cut into its runs: whatever is not Arabic - a term, «Na⁺», «4-9 mm Hg», «[H⁺]», «15-20%», «↓↓ BP» - is one run, kept whole and read left to right,
// as it stands on the slide (left to itself a browser shows «+Na», «2-0», «i[Na⁺]»). A bracket the run closes without opening it, or opens and the Arabic closes, stays the Arabic's.
const lone = (s) => { const up = []; for (let i = 0; i < s.length; i++) { if ('(['.includes(s[i])) up.push(i); else if (')]'.includes(s[i])) up.pop(); } return up.length ? up[0] : -1; };
export function runs(t) { const out = [], put = (text, en) => { if (!text) return; const l = out[out.length - 1]; if (l && !l.en && !en) l.t += text; else out.push({ t: text, en }); };
  const open = (s, o, c) => { let n = 0; for (const ch of s) n += ch === o ? 1 : ch === c ? -1 : 0; return n; };
  const cut = (s) => { if (!/[A-Za-z\d\u0370-\u03ff\u2070-\u209c↑↓]/.test(s)) { put(s, false); return; } let a = '', b = '';
    for (let go = true; go;) { go = false; const m = s.match(/^(?:\s+|[)\]]|[-–—:,.;|/]+\s+)/) || s.match(/^\((?=[^)]*$)|^\[(?=[^\]]*$)/); if (m) { a += m[0]; s = s.slice(m[0].length); go = true; }
      const e = s.match(/(?:\s+|[(\[]|\s[-–—|/]+|[.,:;!?]+)$/) || (open(s, '(', ')') < 0 && s.match(/\)$/)) || (open(s, '[', ']') < 0 && s.match(/\]$/)); if (e) { b = e[0] + b; s = s.slice(0, -e[0].length); go = true; } }
    put(a, false); put(s, true); put(b, false); };
  String(t || '').split(/([^\u0600-\u06ff«»]+)/).forEach((part, i) => { if (!(i % 2)) { put(part, false); return; } const k = lone(part); if (k < 0) { cut(part); return; } cut(part.slice(0, k)); put(part[k], false); cut(part.slice(k + 1)); });
  return out; }
