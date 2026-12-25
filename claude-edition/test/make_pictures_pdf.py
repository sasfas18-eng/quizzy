# python3 claude-edition/test/make_pictures_pdf.py <out.pdf> [<dark.pdf> [<charts.pdf> [<pond.pdf>]]] - a lecture whose slides carry pictures, and some that are nothing but a picture (invented content: a garden lesson), on one template
# (a band at the head, a thin bar at the foot): a photograph beside its lines; a drawing with fine names in small letters round it (lines and letters, no photograph); one picture alone
# in the middle of its slide; one that fills its slide; two pictures and not a word; a slide of the template with nothing on it; words only; a photograph of few dots.
# <dark.pdf>: a second one, on dark slides whose colour changes from head to foot: a drawing on white that begins and ends between two dots; four charts on the same white panel - so that it reads as the lecture's template -, each with its axes.
import io, sys, random
from PIL import Image, ImageDraw, ImageFilter
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
out = sys.argv[1]; W, H = 960, 540; c = canvas.Canvas(out, pagesize=(W, H)); random.seed(5)
def photo(w, h, base, ink, n=26):      # leaves over each other, softly shaded: a photograph as far as a reader can tell
    im = Image.new('RGB', (w, h), base); d = ImageDraw.Draw(im)
    for k in range(n * 6):
        x, y, r = random.randrange(w), random.randrange(h), random.randrange(w // 14, w // 5); s = random.uniform(.55, 1.25); d.ellipse((x - r, y - r // 2, x + r, y + r // 2), fill=tuple(min(255, int(v * s)) for v in ink), outline=tuple(int(v * s * .7) for v in ink))
    im = im.filter(ImageFilter.GaussianBlur(1)); d = ImageDraw.Draw(im)
    for k in range(w // 6): x = k * 6; d.line((x, h - 30, x + 3, h - 8), fill=(250, 250, 240), width=1)      # (fine blades along its foot)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=92); b.seek(0); return ImageReader(b)
def slide(title=None):
    c.setFillColorRGB(1, 1, 1); c.rect(0, 0, W, H, fill=1, stroke=0); c.setFillColorRGB(.12, .36, .27); c.rect(0, H - 26, W, 26, fill=1, stroke=0); c.setFillColorRGB(.85, .75, .3); c.rect(0, 0, W, 10, fill=1, stroke=0)
    if title: c.setFillColorRGB(.1, .1, .1); c.setFont('Helvetica-Bold', 30); c.drawString(50, H - 80, title)
def lines(rows, x=50, y=H - 140, size=20):
    c.setFillColorRGB(.12, .12, .12); c.setFont('Helvetica', size)
    for t in rows: c.drawString(x, y, '•  ' + t); y -= size * 2
def turn(): c.showPage()
slide('The Garden in Spring'); c.setFont('Helvetica', 18); c.drawString(50, H - 130, 'Garden School'); turn()
slide('Leaves in the shade'); lines(['Leaves in the shade grow broad and thin.', 'They catch what little light there is.', 'Their colour is a deeper green.']); c.drawImage(photo(1800, 1300, (40, 80, 40), (90, 160, 70)), 500, 90, 410, 296); turn()
# a drawing of a flower, its parts named in small letters: only lines and letters
slide('The parts of a flower'); lines(['Each part has its own work.', 'The petals call the bees.'], y=H - 130)
cx, cy = 640, 235; c.setStrokeColorRGB(.55, .1, .25); c.setLineWidth(1)
for k in range(8): c.saveState(); c.translate(cx, cy); c.rotate(k * 45); c.setFillColorRGB(.97, .78, .84); c.ellipse(24, -22, 118, 22, fill=1, stroke=1); c.setLineWidth(.35); [c.line(34, y, 106, y * .5) for y in (-12, -6, 0, 6, 12)]; c.setLineWidth(1); c.restoreState()
c.setFillColorRGB(.95, .8, .25); c.circle(cx, cy, 26, fill=1, stroke=1); c.setFillColorRGB(.1, .1, .1); c.setFont('Helvetica', 7.5); c.setStrokeColorRGB(.3, .3, .3); c.setLineWidth(.5)
for (x, y, t, tx, ty) in [(800, 330, 'Petal', 722, 290), (815, 235, 'Anther', 666, 236), (800, 130, 'Filament', 655, 220), (440, 330, 'Stigma', 632, 246), (430, 235, 'Style', 622, 234), (440, 130, 'Ovary', 634, 215)]: c.line(x - 4 if x > cx else x + 30, y + 3, tx, ty); c.drawString(x, y, t)
turn()
slide(); c.drawImage(photo(1600, 1000, (60, 50, 40), (170, 120, 70)), 200, 70, 560, 350); turn()                              # one picture alone
c.drawImage(photo(1920, 1080, (30, 60, 90), (80, 140, 180)), 0, 0, W, H); turn()                                                 # one that fills its slide
slide(); c.drawImage(photo(900, 900, (90, 40, 60), (210, 90, 130)), 90, 90, 340, 340); c.drawImage(photo(900, 900, (70, 70, 20), (200, 190, 70)), 530, 90, 340, 340); turn()      # two, and not a word
slide(); turn()                                                                                                                   # nothing on it
slide('Watering'); lines(['Water in the early morning.', 'A little every day is better than much once a week.', 'Leave the soil to dry between two waterings.']); turn()
slide('A bee at work'); lines(['It carries the pollen from flower to flower.', 'One bee visits a thousand flowers a day.']); c.drawImage(photo(330, 240, (200, 190, 120), (230, 170, 40), 9), 540, 100, 360, 262); turn()      # few dots
slide('What we saw today'); lines(['Leaves, flowers and bees need each other.', 'The garden wakes in spring.']); turn()
c.save(); print(out)

if len(sys.argv) > 2:
    c = canvas.Canvas(sys.argv[2], pagesize=(W, H))
    def dark(title, rows=(), y=H - 140):
        [(c.setFillColorRGB(.03 + .035 * k / 63, .07 + .13 * k / 63, .2 + .27 * k / 63), c.rect(0, k * H / 64, W, H / 64 + 1, fill=1, stroke=0)) for k in range(64)]; c.setFillColorRGB(1, .85, .4); c.setFont('Helvetica-Bold', 30); c.drawString(50, H - 80, title); c.setFillColorRGB(1, 1, 1); c.setFont('Helvetica', 18)
        for t in rows: c.drawString(50, y, '•  ' + t); y -= 38
    dark('The Garden at Night', ['Garden School']); turn()
    dark('Moths and the moon', ['They find the pale flowers.', 'The moon is their lamp.']); im = Image.new('RGB', (1300, 900), (255, 255, 255)); d = ImageDraw.Draw(im)
    for k in range(9): a = 180 + k * 105; d.ellipse((a, 300 + (k % 3) * 60, a + 150, 420 + (k % 3) * 60), fill=(120 + k * 9, 100, 160), outline=(40, 30, 60), width=4); d.arc((a - 40, 180, a + 160, 420), 200, 330, fill=(60, 60, 60), width=3)
    b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0); c.drawImage(ImageReader(b), 470.37, 77.61, 431.3, 298.6); turn()
    for title, rows, months, up in [('How cold it gets', ['The nights grow warmer', 'toward the summer.'], ('March', 'April', 'May'), 170), ('How long it is dark', ['The nights grow shorter', 'week after week.'], ('June', 'July', 'August'), 110), ('How loud it is', ['The crickets are heard', 'when it is warm.'], ('Dusk', 'Midnight', 'Dawn'), 60), ('How much dew falls', ['The dew is heaviest', 'before the sun comes up.'], ('Monday', 'Tuesday', 'Friday'), 140)]:
        dark(title, rows); c.setFillColorRGB(1, 1, 1); c.rect(420, 60, 500, 360, fill=1, stroke=0); c.setStrokeColorRGB(.1, .1, .1); c.setLineWidth(1.2); c.line(454, 86, 454, 410); c.line(454, 86, 910, 86)
        c.setStrokeColorRGB(.75, .2, .15); c.setLineWidth(2.4); p = c.beginPath(); p.moveTo(456, 250); p.curveTo(560, 250 + up, 620, 250 - up, 700, 240); p.curveTo(760, 240 + up * .8, 820, 240 - up * .8, 902, 180); c.drawPath(p, stroke=1, fill=0)
        c.setFillColorRGB(.1, .1, .1); c.setFont('Helvetica', 9); [c.drawString(x, 70, t) for x, t in zip((464, 670, 866), months)]; turn()
    dark('What to bring', ['A lamp with a red glass.', 'A warm coat and a flask of tea.']); turn(); dark('Before we leave', ['Close the gate behind you.', 'The moths come back tomorrow.']); turn(); c.save(); print(sys.argv[2])

if len(sys.argv) > 3:      # charts drawn alike, on every other slide or so: bars between ruled lines with their numbers, and a curve between two axes; both on one white panel, on one line at the foot. And a photograph cut to an oval
    c = canvas.Canvas(sys.argv[3], pagesize=(W, H)); random.seed(7); X0, Y0, X1, Y1 = 454, 86, 910, 410; DAYS = ['Rain', 'Wind', 'Snow', 'Sun', 'Hail', 'Fog', 'Frost', 'Dew']
    def plain(title, rows=()): c.setFillColorRGB(.1, .27, .33); c.rect(0, 0, W, H, fill=1, stroke=0); c.setStrokeColorRGB(.9, .7, .3); c.setLineWidth(2); c.line(50, H - 92, 910, H - 92); c.line(50, 30, 910, 30); c.setFillColorRGB(1, 1, 1); c.setFont('Helvetica-Bold', 28); c.drawString(50, H - 72, title); c.setFont('Helvetica', 18); [c.drawString(50, H - 140 - 38 * i, t) for i, t in enumerate(rows)]
    for k in range(12):
        day = DAYS[k % 8]; plain('The Weather Book' if not k else f'{day} over the {["hills", "sea", "town", "plain"][k % 4]}', ['Garden School'] if not k else ['•  It comes from the west in the early months.', '•  It is measured in a glass every morning at seven.', '•  The school keeps the numbers since many years.'] if k in (1, 4, 9) else [f'•  {day} on many days', '•  Most of it at night'])
        if k not in (0, 1, 4, 9):
            c.setFillColorRGB(1, 1, 1); c.rect(400, 60, 530, 380, fill=1, stroke=0); c.setStrokeColorRGB(.1, .1, .1); c.setLineWidth(1); c.line(X0, Y0, X1, Y0); c.setFillColorRGB(.1, .1, .1); c.setFont('Helvetica', 10); [c.drawString(X0 + 28 + i * 90, 68, DAYS[(k + i) % 8]) for i in range(5)]
            if k in (2, 5, 7, 10): c.setStrokeColorRGB(.6, .6, .6); c.setLineWidth(.8); [(c.line(X0, Y0 + i * 54, X1, Y0 + i * 54) if i else None, c.drawRightString(X0 - 6, Y0 + i * 54 - 3, str(i * 10))) for i in range(7)]; c.setFillColorRGB(.25, .45, .7); [c.rect(X0 + 25 + i * 90, Y0, 42, random.randrange(60, 260), fill=1, stroke=0) for i in range(5)]
            else: c.setLineWidth(2.6); c.line(X0, Y0, X0, Y1); u = random.randrange(60, 170); c.setStrokeColorRGB(.75, .2, .15); c.setLineWidth(2.4); p = c.beginPath(); p.moveTo(456, 240); p.curveTo(560, 240 + u, 620, 240 - u, 700, 240); p.curveTo(760, 240 + u * .8, 820, 240 - u * .8, 902, random.randrange(120, 220)); c.drawPath(p)
        if k == 4: c.saveState(); p = c.beginPath(); p.ellipse(560, 80, 300, 240); c.clipPath(p, stroke=0, fill=0); c.drawImage(photo(1200, 960, (40, 80, 40), (90, 160, 70)), 560, 80, 300, 240); c.restoreState()      # a photograph cut to an oval
        turn()
    c.save(); print(sys.argv[3])

if len(sys.argv) > 4:      # titles that stand on a green band, higher or lower, wider or narrower on every slide - so that it is no template; a photograph that reaches into one; a title hidden under its own drawing; names in green boxes of one size round a photograph, and no title; sentences set two lines apart
    W, H = 720, 540; c = canvas.Canvas(sys.argv[4], pagesize=(W, H)); random.seed(9)
    def pond(title=None, y=440, h=0, x=0, w=W, at=60, rows=(), step=46):
        c.setFillColorRGB(1, 1, 1); c.rect(0, 0, W, H, fill=1, stroke=0)
        if h: c.setFillColorRGB(.227, .659, .455); c.rect(x, y, w, h, fill=1, stroke=0)
        if title: c.setFillColorRGB(*((1, 1, 1) if h else (.1, .1, .1))); c.setFont('Helvetica-Bold', 30); c.drawString(at, y + h / 2 - 10, title)
        c.setFillColorRGB(.12, .12, .12); c.setFont('Helvetica', 20); [c.drawString(70 if t.startswith('•') else 88, 360 - step * i, t) for i, t in enumerate(rows)]
    pond('The Pond', rows=['Garden School']); turn()
    pond('What lives in the pond', 420, 96, at=190, rows=['•  Frogs, herons and dragonflies.', '•  Small fish that eat the weed.', '•  Snails under every stone.']); turn()
    pond('The heron', 440, 64, 40, 640); c.drawImage(photo(1200, 1500, (70, 80, 110), (110, 130, 200)), 390, 80, 290, 372); c.setFillColorRGB(.12, .12, .12); c.setFont('Helvetica', 20); [c.drawString(50, 360 - 46 * i, t) for i, t in enumerate(['•  It stands without moving.', '•  Then it strikes at a fish.'])]; turn()
    pond(); c.setFillColorRGB(.1, .1, .1); c.setFont('Helvetica-Bold', 26); c.drawString(210, 300, 'Duckweed on the water'); im = Image.new('RGB', (1500, 1050), (250, 250, 246)); d = ImageDraw.Draw(im)
    for k in range(40): u, v = 40 + (k % 10) * 145, (60, 200, 700, 850)[k // 10] + (k * 37) % 50; d.ellipse((u, v, u + 118, v + 96), fill=(200, 110 + k % 4 * 6, 60), outline=(90, 40, 20), width=5); d.line((u + 59, v + 48, u + 66, v + 150), fill=(90, 40, 20), width=4)
    b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0); c.drawImage(ImageReader(b), 60, 70, 600, 420); turn()
    pond(); c.drawImage(photo(1300, 1100, (60, 60, 90), (90, 90, 140), 3), 200, 90, 325, 275)
    for x, y, t, u, v in [(40, 345, 'Feeler', 260, 330), (560, 345, 'Wing', 470, 330), (40, 80, 'Eye', 260, 125), (560, 80, 'Leg', 470, 125)]: c.setStrokeColorRGB(.2, .2, .2); c.setLineWidth(1.4); c.line(x + 120 if x < 200 else x, y + 18, u, v); c.setFillColorRGB(.227, .659, .455); c.rect(x, y, 120, 36, fill=1, stroke=0); c.setFillColorRGB(1, 1, 1); c.setFont('Helvetica-Bold', 17); c.drawCentredString(x + 60, y + 12, t)
    turn()
    pond('Frogs and their eggs', 400, 124, 0, 600, 90, ['•  A frog lays her eggs in the still water at the edge of the', 'pond.', '•  The eggs open after a week or two, and out of them the', 'tadpoles swim.'], 60); turn()
    pond('The pond in winter', 462, 50, 60, 600, 230, ['•  The ice is thin near the reeds.', '•  The frogs sleep in the mud.']); turn()
    pond('Plants of the water', rows=['•  Reeds hold the bank.', '•  Lilies give shade to the fish.']); turn()
    pond('What we saw today', 410, 84, 130, 590, 240, ['•  The pond is full of life.', '•  Each needs the others.']); turn()
    c.save(); print(sys.argv[4])
