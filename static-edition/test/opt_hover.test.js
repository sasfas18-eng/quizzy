// node static-edition/test/opt_hover.test.js — a chosen option must stay readable while the pointer (or a finger on a tablet) is still on it.
// On a touch screen the browser keeps :hover on the element last tapped until the next touch elsewhere, so a hover rule that outranks .opt.sel
// put the hover background (dark in the dark theme) under the chosen option's dark text: the answer seemed not to change until the page was scrolled.
const fs = require('fs'), path = require('path'), assert = require('assert');
const css = fs.readFileSync(path.join(__dirname, '../../frontend/css/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const hoverOpt = rules.filter((r) => r.sel.split(',').some((s) => /\.opt\b/.test(s) && /:hover/.test(s)) && /background/.test(r.body));
assert(hoverOpt.length, 'the option hover rule is found');
for (const r of hoverOpt) for (const s of r.sel.split(',').filter((x) => /\.opt\b/.test(x) && /:hover/.test(x)))
  assert(/:not\(\.sel\)/.test(s), `a hover background must not reach the chosen option: ${s}`);
const sel = rules.find((r) => /^\.opt\.sel$/.test(r.sel)); assert(sel && /background:var\(--mark-soft\)/.test(sel.body) && /color:#12302B/.test(sel.body), 'the chosen option: light yellow with dark text');
assert(/@media\s*\(hover:\s*hover\)\s*\{[^{}]*\.opt:hover/.test(css), 'the hover tint is for devices with a real pointer only');
console.log('opt hover ok: the chosen option keeps its yellow background under a finger or a pointer');
