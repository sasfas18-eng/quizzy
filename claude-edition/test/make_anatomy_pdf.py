"""python3 make_anatomy_pdf.py <out.pdf> < slides.json - the invented lecture of lab_fixture.js as a file that is uploaded (run_lab_photo.js). slides.json: {"slides": [{page_no, text}],
 "shapes": {page: {w, h, parts: [[name, frame, outline, colour]]}}} on the fixture's grid of 0..1000 over the slide.
 page 2: a picture whose names are the file's own text (two of them stand at one height); page 4: words with a picture that carries no names; page 7: nothing but a picture, its names drawn in it."""
import io, json, sys
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

data = json.load(sys.stdin); W, H = 1000, 600; c = canvas.Canvas(sys.argv[1], pagesize=(W, H))
def picture(f, names, back='white', scale=2):
    im = Image.new('RGB', (f['w'] * scale, f['h'] * scale), back); d = ImageDraw.Draw(im); at = lambda q: (q[0] * im.width / 1000, q[1] * im.height / 1000)
    for name, frame, edge, colour in f['parts']:
        if edge: d.polygon([at(q) for q in edge], fill=colour)
        if names and frame: d.text(at(frame[:2]), name, fill='black', font=ImageFont.load_default(int((frame[3] - frame[1]) * im.height / 1000 * .8)))
    b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0); return ImageReader(b)
for s in data['slides']:
    n, lines = s['page_no'], [l for l in s['text'].split('\n') if l]; f = data['shapes'].get(str(n))
    if n == 2:      # the whole slide is the picture; the title and the names are text on it
        c.drawImage(picture(f, False), 0, 0, W, H); c.setFont('Helvetica-Bold', 22); c.drawString(60, H - 34, lines[0])
        for name, frame, _, _ in f['parts']: size = (frame[3] - frame[1]) / 1000 * H * .8; c.setFont('Helvetica', size); c.drawString(frame[0] / 1000 * W, H - (frame[3] - 8) / 1000 * H, name)
    elif f and not lines: c.drawImage(picture(f, True), 0, 0, W, H)
    else:
        c.setFont('Helvetica-Bold', 30); c.drawString(60, H - 80, lines[0]); c.setFont('Helvetica', 20)
        for k, l in enumerate(lines[1:]): c.drawString(60, H - 140 - k * 40, l)
        if f: c.drawImage(picture(f, False, '#e8b9a0'), 560, 40, 400, 300)
    c.showPage()
c.save()
