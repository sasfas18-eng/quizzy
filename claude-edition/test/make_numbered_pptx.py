# python3 claude-edition/test/make_numbered_pptx.py <out.pptx> - a deck whose lists use PowerPoint's own Numbering (the numbers are drawn, not typed): a lecturer's
# question with options A.-D. and its answer slide, the steps of a procedure 1.-4. with a plain bullet under step 2 and a lettered sub-list a) b), and an Arabic
# list أ- ب- (invented content: a water-testing lesson).
import sys
from pptx import Presentation
from pptx.oxml.ns import qn
from lxml import etree
out = sys.argv[1]; prs = Presentation()
def numbered(par, kind, lvl=0):
    pPr = par._p.get_or_add_pPr(); pPr.set('lvl', str(lvl)) if lvl else None
    for t in ('a:buNone', 'a:buChar', 'a:buAutoNum'):
        for x in pPr.findall(qn(t)): pPr.remove(x)
    if kind: etree.SubElement(pPr, qn('a:buAutoNum')).set('type', kind)
def slide(title, rows):
    s = prs.slides.add_slide(prs.slide_layouts[1]); s.shapes.title.text = title; tf = s.placeholders[1].text_frame
    for k, (text, kind, lvl) in enumerate(rows):
        par = tf.paragraphs[0] if k == 0 else tf.add_paragraph(); par.text = text; numbered(par, kind, lvl)
slide('Water Testing', [('Tests show whether water is safe to drink', None, 0), ('Samples are tested within a day of collection', None, 0)])
slide('Clicker Question', [('Which test shows whether a disinfectant is still active in tap water?', None, 0), ('Turbidity', 'alphaUcPeriod', 0), ('Hardness', 'alphaUcPeriod', 0),
                           ('Chlorine residual', 'alphaUcPeriod', 0), ('Conductivity', 'alphaUcPeriod', 0)])
slide('Answer', [('Correct Answer: C. Chlorine residual', None, 0), ('Free chlorine left in the water shows that the disinfectant is still working in the pipes', None, 0)])
slide('Sampling Steps', [('Rinse the bottle with the sample water', 'arabicPeriod', 0), ('Fill the bottle to the shoulder', 'arabicPeriod', 0), ('Leave a small air space', None, 1),
                         ('Label the bottle with the site and time', 'arabicPeriod', 0), ('Site name', 'alphaLcParenR', 1), ('Collection time', 'alphaLcParenR', 1),
                         ('Cool the sample to four degrees', 'arabicPeriod', 0)])
slide('خطوات الفحص', [('غسل القارورة بماء العينة', 'arabicAlphaDash', 0), ('ملء القارورة حتى الكتف', 'arabicAlphaDash', 0), ('تبريد العينة', 'arabicAlphaDash', 0)])
prs.save(out); print(out)
