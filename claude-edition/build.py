#!/usr/bin/env python3
"""Build the Claude edition (static files for a claude.ai artifact): python3 build.py [out]  (run from claude-edition/)"""
import shutil, sys
from pathlib import Path
here = Path(__file__).resolve().parent; root = here.parent
out = Path(sys.argv[1] if len(sys.argv) > 1 else here / "dist")
if out.exists(): shutil.rmtree(out)
shutil.copytree(root / "frontend", out)
for f in ("engine.js", "lab.js", "host.js"): shutil.copy(here / f, out / f)      # no rules.js: in this edition every question is Claude's (the local generator is not shipped)
for f in ("stores.js", "owner_rules.js", "forms_profile.js", "api-core.js"): shutil.copy(root / "shared" / f, out / f)
shutil.copytree(root / "corpus" / "files", out / "corpus")      # the development track's study files (corpus/build_files.py): read by the owner's #/dev page only
# a claude.ai artifact serves no PowerPoint file: the deck's own bytes go in a JSON file ({"b64": ...}) that the page decodes and reads with the same PPTX reader
import base64, json
idx_p = out / "corpus" / "index.json"; corpus_idx = json.loads(idx_p.read_text())
for lec in corpus_idx:
    if lec["file"].endswith(".pptx"):
        src = out / "corpus" / lec["file"]; packed = lec["file"] + ".json"
        (out / "corpus" / packed).write_text(json.dumps({"name": lec["file"], "b64": base64.b64encode(src.read_bytes()).decode()})); src.unlink(); lec["src"] = packed
idx_p.write_text(json.dumps(corpus_idx, ensure_ascii=False, indent=1) + "\n")
for f in ("pdf.min.js", "pdf.worker.min.js", "jszip.min.js", "jspdf.umd.min.js", "html2canvas.min.js"): shutil.copy(here / "vendor" / f, out / f)      # jsPDF 2.5.1 + html2canvas 1.4.1 (MIT, from npm): the quiz as a PDF file, loaded only when one is saved
css = out / "css" / "app.css"; css.write_text(css.read_text().replace("/static/fonts/", "../fonts/"))
idx = out / "index.html"; h = idx.read_text().replace('"/static/', '"./')      # (pdf.min.js and jszip.min.js are NOT put in the page: api-core loads them when a file is uploaded - 418 KB less on every visit, measured)
h = h.replace('<script src="./vendor/katex/katex.min.js">', '<script src="./engine.js"></script>\n  <script src="./stores.js"></script>\n  <script src="./owner_rules.js"></script>\n  <script src="./host.js"></script>\n  <script src="./forms_profile.js"></script>\n  <script src="./api-core.js"></script>\n  <script src="./vendor/katex/katex.min.js">')
banner = """
  <script>window.addEventListener('DOMContentLoaded',function(){var b=document.createElement('div');b.id='ce-banner';b.className='noprint';b.textContent='نسخة Claude';b.style.cssText='background:#e3f3f1;color:#0b5e4e;padding:.45rem 1rem;text-align:center;font:600 .82rem system-ui;border-bottom:1px solid #9bd0c8';(document.getElementById('col')||document.body).prepend(b);});</script>"""
h = h.replace("</body>", banner + "\n</body>")
# KaTeX (~280 KB) is loaded the first time a text with $…$ is shown (frontend/js/core.js typeset), as on the web edition - not on every visit (measured)
h = h.replace('<script src="./vendor/katex/katex.min.js"></script>', '').replace('<script src="./vendor/katex/auto-render.min.js"></script>', '')
import hashlib, datetime
bid = hashlib.sha1(b"".join((out / f).read_bytes() for f in ("engine.js", "api-core.js", "host.js", "js/pages_quiz.js"))).hexdigest()[:8]
h = h.replace("<head>", '<head>\n  <script>window.QZ_BUILD="' + bid + '";</script>', 1)      # which code made a quiz (the owner's report)
ABOUT = "Quizzy (كويزي) is an Arabic study site with an English switch: a student uploads a lecture as PDF or PowerPoint and gets a quiz in which every question shows the lecture line it came from. The same lecture can become flashcards, a slide-by-slide explanation, an exam simulator and an interactive summary on its own pictures. It looks like a calm cream and green web app with a menu, and has a dark mode. Other names: quiz maker, question generator, study helper, lecture summary, كويزات."
h = h.replace("</title>", '</title>\n  <meta name="claude:search" content="' + ABOUT + '">', 1)      # what claude.ai searches when someone looks for the page among their own
idx.write_text(h)
print("built", out, bid)
