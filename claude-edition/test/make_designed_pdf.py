# python3 claude-edition/test/make_designed_pdf.py <out.pdf> — slides MADE IN A TEMPLATE, the way real lectures look (invented content): a coloured background
# with the content in white boxes (a list beside a drawing), a drawing with its parts named around it under a title in a coloured box, a dark slide with a
# stripe at its foot, a white slide with a coloured bar down its side. For the shared explanation: written on the slide itself, the slide left as it is.
import sys
from reportlab.lib.pagesizes import landscape, A4
from reportlab.pdfgen import canvas
out = sys.argv[1]; c = canvas.Canvas(out, pagesize=landscape(A4)); W, H = landscape(A4)
c.setFont('Helvetica-Bold', 24); c.drawString(60, H - 70, 'Cover: The Digestive System'); c.showPage()
# 1) teal background, a white title box with a small square at its side, a white box: a list on the left, a drawing on the right
c.setFillColorRGB(0.16, 0.6, 0.62); c.rect(0, 0, W, H, fill=1, stroke=0)
c.setFillColorRGB(1, 1, 1); c.rect(170, H - 92, 500, 56, fill=1, stroke=0); c.setFillColorRGB(0.1, 0.45, 0.47); c.rect(160, H - 92, 10, 56, fill=1, stroke=0)
c.setFillColorRGB(0.05, 0.1, 0.6); c.setFont('Helvetica', 26); c.drawString(185, H - 74, 'Organs of the Digestive Tract')
c.setFillColorRGB(1, 1, 1); c.rect(170, 40, 500, H - 150, fill=1, stroke=0)
items = ['Mouth', 'Esophagus', 'Stomach', 'Small intestine', 'Large intestine', 'Rectum']
for i, t in enumerate(items):
    y = H - 150 - i * 52; c.setFillColorRGB(0.95, 0.45, 0.1); c.circle(195, y + 7, 5, fill=1, stroke=0); c.setFillColorRGB(0.1, 0.1, 0.1); c.setFont('Helvetica', 22); c.drawString(212, y, t)
for k in range(14):      # (a drawing: rings of colour, filling the height of the list)
    r = 150 - k * 9; c.setFillColorRGB(0.95 - k * 0.02, 0.7 - k * 0.03, 0.65 - k * 0.02); c.ellipse(450 - r * 0.6, 260 - r, 450 + r * 0.6, 260 + r, fill=1, stroke=0)
c.setStrokeColorRGB(0.2, 0.2, 0.2); c.setFont('Helvetica', 9); c.setFillColorRGB(0.1, 0.1, 0.1)
for i, (lx, ly, t) in enumerate([(560, 380, 'Upper part'), (580, 300, 'Middle part'), (575, 200, 'Lower part'), (560, 120, 'Outlet')]): c.line(lx - 4, ly + 3, 470, ly - 10 * i); c.drawString(lx, ly, t)
c.showPage()
# 2) white, a title in a light blue box (not the whole width), a large drawing with its parts named on both sides, arrows to it
c.setFillColorRGB(0.78, 0.85, 0.95); c.rect(150, H - 80, 420, 46, fill=1, stroke=0); c.setFillColorRGB(0, 0, 0); c.setFont('Helvetica-Bold', 24); c.drawCentredString(360, H - 66, 'THE UPPER TRACT')
for k in range(16):
    r = 190 - k * 10; c.setFillColorRGB(0.98 - k * 0.01, 0.85 - k * 0.025, 0.75 - k * 0.03); c.ellipse(420 - r * 0.7, 250 - r, 420 + r * 0.7, 250 + r, fill=1, stroke=0)
c.setFont('Helvetica', 12); c.setStrokeColorRGB(0.3, 0.4, 0.7)
for (x, y, t, tx) in [(170, 400, 'Oral cavity', 330), (190, 330, 'Tongue', 340), (180, 260, 'Salivary gland', 320), (560, 380, 'Pharynx', 470), (580, 300, 'Epiglottis', 480), (585, 210, 'Esophagus', 470), (200, 150, 'Larynx', 350)]:
    c.setFillColorRGB(0, 0, 0); c.drawString(x, y, t); c.line(x + (len(t) * 6.5 if x < 400 else -6), y + 4, tx, y + 4)
c.showPage()
# 3) a dark slide, white lines, a stripe of colour at its foot with the page number
c.setFillColorRGB(0.1, 0.16, 0.29); c.rect(0, 0, W, H, fill=1, stroke=0); c.setFillColorRGB(0.95, 0.64, 0.23); c.rect(0, 0, W, 28, fill=1, stroke=0)
c.setFillColorRGB(1, 1, 1); c.setFont('Helvetica-Bold', 28); c.drawString(60, H - 80, 'What the stomach does')
c.setFont('Helvetica', 18)
for i, t in enumerate(['It stores food for a few hours.', 'Its acid kills most bacteria that are swallowed.', 'Its muscles mix food into a thick liquid called chyme.']): c.drawString(80, H - 160 - i * 70, '-  ' + t)
c.setFillColorRGB(0.1, 0.16, 0.29); c.setFont('Helvetica', 11); c.drawString(W - 40, 9, '4')
c.showPage()
# 4) white, a coloured bar down its left side, a title, three lines with room between them
c.setFillColorRGB(0.06, 0.36, 0.31); c.rect(0, 0, 26, H, fill=1, stroke=0)
c.setFillColorRGB(0.1, 0.1, 0.1); c.setFont('Helvetica-Bold', 26); c.drawString(70, H - 80, 'Enzymes in digestion')
c.setFont('Helvetica', 18)
for i, t in enumerate(['Amylase breaks starch into sugars.', 'Pepsin breaks proteins in the stomach.', 'Lipase breaks fats into fatty acids.']): c.drawString(90, H - 170 - i * 95, '•  ' + t)
c.showPage(); c.save(); print(out)
