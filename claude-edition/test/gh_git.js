// A fake of GitHub's git-data API over a folder standing for the site's share/sim/e: the branch head, the folder's listing, a tree whose null entries take
// files away, a commit on it, the branch moved - the files leave only then, all in that one move. With { race: true } the first move is answered «not a fast
// forward» (another hand moved the branch first), as GitHub does. handle() answers what it knows (a route.fulfill() argument) or null.
const fs = require('fs'), path = require('path'), assert = require('assert');
module.exports = function gitData(dir, opts = {}) {
  const st = { head: 1, n: 0, made: {}, raced: false, takedowns: [] };
  const json = (status, o) => ({ status, contentType: 'application/json', body: JSON.stringify(o) });
  st.handle = (req, u) => {
    const p = u.pathname.replace(/^\/repos\/sasfas18-eng\/quizzy/, ''), M = req.method();
    if (M === 'GET' && p === '/git/ref/heads/gh-pages') return json(200, { object: { sha: 'c' + st.head } });
    if (M === 'GET' && p === '/contents/share/sim/e') return fs.existsSync(dir) ? json(200, fs.readdirSync(dir).map((name) => ({ name, path: 'share/sim/e/' + name, sha: 'b' + name, type: 'file' }))) : json(404, { message: 'Not Found' });
    if (M === 'GET' && /^\/git\/commits\/c\d+$/.test(p)) return json(200, { tree: { sha: 't' + p.split('/').pop() } });
    if (M === 'POST' && p === '/git/trees') { const b = JSON.parse(req.postData()); assert(b.base_tree && b.tree.length && b.tree.every((e) => e.sha === null && e.type === 'blob' && e.mode === '100644' && /^share\/sim\/e\/[^/]+$/.test(e.path)), 'a tree that only takes files of share/sim/e away');
      const id = 'nt' + (++st.n); st.made[id] = b.tree.map((e) => path.basename(e.path)); return json(201, { sha: id }); }
    if (M === 'POST' && p === '/git/commits') { const b = JSON.parse(req.postData()); assert(st.made[b.tree] && b.parents.length === 1 && b.message, 'a commit on that tree'); const id = 'nc' + (++st.n); st.made[id] = { files: st.made[b.tree], parent: b.parents[0] }; return json(201, { sha: id }); }
    if (M === 'PATCH' && p === '/git/refs/heads/gh-pages') { const c = st.made[JSON.parse(req.postData()).sha];
      if (opts.race && !st.raced) { st.raced = true; st.head++; return json(422, { message: 'Update is not a fast forward' }); }
      if (!c || c.parent !== 'c' + st.head) return json(422, { message: 'Update is not a fast forward' });
      for (const f of c.files) fs.rmSync(path.join(dir, f), { force: true }); st.head++; st.takedowns.push(c.files); return json(200, { object: { sha: 'c' + st.head } }); }
    return null;
  };
  return st;
};
