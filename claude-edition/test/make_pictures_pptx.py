# python3 claude-edition/test/make_pictures_pptx.py <out.pptx> - a deck of pictures as PowerPoint keeps them (invented content: a garden lesson): one with the note PowerPoint writes beside
# a picture by itself (<a:extLst>, whose own «a:ext» comes before the picture's size), two side by side with their names under them, two in a group that is scaled, one turned by a quarter,
# one cropped, one in the layout's own frame, one shown again on the slide after it - and, on every slide, the deck's background picture and its small logo.
import io, sys
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.util import Inches, Emu, Pt
from pptx.oxml.ns import qn
from lxml import etree
out = sys.argv[1]; prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
def pic(w, h, ground, ink, mark):      # a flat picture that is told by its colours: rings, and a square in one corner (which way it is turned)
    im = Image.new('RGB', (w, h), ground); d = ImageDraw.Draw(im); m = min(w, h) // 2
    for k in range(5): r = m - 12 - k * (m // 6); d.ellipse((w // 2 - r, h // 2 - r, w // 2 + r, h // 2 + r), outline=ink, width=9)
    d.rectangle((0, 0, w // 7, h // 7), fill=mark); b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0); return b
note = lambda p: p._element.find('.//' + qn('a:blip')).append(etree.fromstring('<a:extLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:ext uri="{28A0092B-C50C-407E-A947-70E740481C1C}"><a14:useLocalDpi xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" val="0"/></a:ext></a:extLst>'))
back, logo = pic(1600, 900, (246, 248, 240), (238, 242, 230), (246, 248, 240)), pic(300, 300, (20, 90, 60), (240, 240, 240), (20, 90, 60)); leaf = pic(1500, 1000, (225, 240, 215), (40, 120, 50), (200, 30, 30))
def slide(title, lines=(), at=None):
    s = prs.slides.add_slide(prs.slide_layouts[5]); back.seek(0); b = s.shapes.add_picture(back, 0, 0, prs.slide_width, prs.slide_height); s.shapes._spTree.remove(b._element); s.shapes._spTree.insert(2, b._element)
    logo.seek(0); s.shapes.add_picture(logo, Inches(12.3), Inches(0.2), Inches(0.8), Inches(0.8)); s.shapes.title.text = title
    if lines:
        x, y, w, h = at or (0.7, 1.7, 5, 4); f = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame; f.word_wrap = True
        for k, t in enumerate(lines): p = f.paragraphs[0] if k == 0 else f.add_paragraph(); p.text = t; p.font.size = Pt(22)
    return s
def label(s, t, x, y, w): f = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(0.5)).text_frame; f.text = t; f.paragraphs[0].font.size = Pt(18)
slide('Lecture 4: The Garden Year', ['Garden School'])
s = slide('A leaf under the lens', ['The upper side of a leaf is waxy and keeps its water in.', 'Small openings under it let the air pass.']); note(s.shapes.add_picture(leaf, Inches(6.4), Inches(1.7), Inches(6.3), Inches(4.2)))
s = slide('Two kinds of flower', ['Both open in the morning, and close when it is dark.'], (0.7, 6.3, 11, 0.8))
note(s.shapes.add_picture(pic(1000, 800, (250, 225, 225), (190, 40, 70), (30, 60, 200)), Inches(1), Inches(1.6), Inches(5), Inches(4))); note(s.shapes.add_picture(pic(1000, 800, (225, 230, 250), (50, 60, 170), (230, 160, 20)), Inches(7.2), Inches(1.6), Inches(5), Inches(4))); label(s, 'Rose', 3.1, 5.65, 2); label(s, 'Iris', 9.4, 5.65, 2)
s = slide('Parts of a seed', ['The coat protects the seed until it is wet.']); g = s.shapes.add_group_shape(); g.shapes.add_picture(pic(900, 900, (250, 240, 205), (150, 100, 20), (0, 130, 130)), 0, 0, Inches(8), Inches(8)); g.shapes.add_picture(pic(900, 900, (230, 215, 200), (90, 50, 20), (160, 0, 160)), Inches(9), 0, Inches(8), Inches(8))
g.left, g.top, g.width, g.height = Inches(6.2), Inches(2.2), Inches(6.8), Inches(3.2)
s = slide('Soil in its layers', ['The dark layer on top feeds the roots.', 'Water runs down to the stones.']); p = s.shapes.add_picture(pic(1200, 700, (235, 220, 200), (110, 70, 40), (250, 200, 0)), Inches(6.2), Inches(2), Inches(6), Inches(3.5)); p.rotation = 90
slide('Watering', ['Water in the early morning, before the sun is high.', 'A little every day is better than much once a week.', 'Leave the soil to dry between two waterings.'])
s = slide('A pot on the wall', ['Clay lets the roots breathe.', 'A hole under it lets the water out.']); p = s.shapes.add_picture(pic(1400, 1000, (255, 235, 215), (200, 90, 40), (0, 0, 0)), Inches(6.5), Inches(1.8), Inches(5), Inches(5)); p.crop_left = p.crop_right = 1 / 7; s.shapes.add_picture(pic(500, 400, (215, 245, 250), (0, 110, 140), (0, 110, 140)), Inches(0.8), Inches(4.6), Inches(2.2), Inches(1.76))
for t in ('The leaf once more', 'The same leaf in autumn'): s = slide(t, ['Its veins carry the water from the root.' if t[4] == 'l' else 'The green is lost, and the yellow is seen.']); leaf.seek(0); s.shapes.add_picture(leaf, Inches(6.4), Inches(1.7), Inches(6.3), Inches(4.2))
s = prs.slides.add_slide(prs.slide_layouts[8]); s.shapes.title.text = 'A frame of the layout'; s.placeholders[1].insert_picture(pic(1000, 1000, (240, 230, 250), (110, 50, 160), (60, 200, 60))); s.placeholders[2].text = 'The frame gives the picture its place.'
for x in s._element.iter(qn('p:pic')):
    f = x.find(qn('p:spPr')).find(qn('a:xfrm'))
    if f is not None: x.find(qn('p:spPr')).remove(f)
prs.save(out); print(out)
