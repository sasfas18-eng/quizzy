# python3 claude-edition/test/make_symbol_pdf.py <out.pdf> — slides whose signs come from the Symbol and Wingdings fonts, as a PDF made by slide software
# stores them: each a private-use character (U+F000 + the font's own code), so that only the font's name says which sign it is. (Invented content.)
import sys
SY, WI = 'Symbol', 'Wingdings'
PAGES = [
    ('Water in the Leaf', [[('How a leaf keeps, moves and loses its water during a warm day', None)], [('An overview of pressure, flow and the closing of the pores', None)]]),
    ('Flow Into the Leaf', [
        [('Flow = k ', None), (0xB4, SY), (' (Pv ', None), (0x2D, SY), (' ', None), (0x70, SY), ('v ', None), (0x2B, SY), (' ', None), (0x70, SY), ('c)', None)],      # Flow = k × (Pv − πv + πc)
        [(0x62, SY), ('-carotene gives the leaf its orange colour in autumn', None)],                      # a letter that begins its line
        [('The pores close when the air is ', None), (0xB3, SY), (' 35 degrees or the light is ', None), (0xA3, SY), (' 5 units', None)],
        [(0xB7, SY), (' Roots take the water up from the soil', None)],                                     # Symbol's bullet
        [(0xA7, WI), (' Veins carry it to every cell of the blade', None)],                                 # Wingdings' bullet
        [(0xE8, WI), (' Pores let the rest of it out as vapour', None)],                                    # an arrow used as a bullet
        [('Less water ', None), (0xE0, WI), (' the guard cells close ', None), (0xE0, WI), (' less vapour', None)],
        [('Upper side  ', None), (0x6C, WI), (' Lower side of the same blade', None)]]),                    # a second bullet inside a line: no letter
]
objs = []


def add(body):
    objs.append(body if isinstance(body, bytes) else body.encode('latin-1')); return len(objs)


def stream(data):
    return b'<< /Length %d >>\nstream\n' % len(data) + data + b'\nendstream'


cmap = add(stream(b"/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Signs def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n"
                  b"1 beginbfrange\n<21> <FF> <F021>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend"))
fonts = {None: add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')}
for name, base in ((SY, 'ABCDEE+SymbolMT'), (WI, 'BCDEFF+Wingdings-Regular')):
    desc = add(f'<< /Type /FontDescriptor /FontName /{base} /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 700 /StemV 80 >>')
    fonts[name] = add(f'<< /Type /Font /Subtype /TrueType /BaseFont /{base} /FirstChar 33 /LastChar 255 /Widths [{" ".join(["600"] * 223)}] /FontDescriptor {desc} 0 R /ToUnicode {cmap} 0 R >>')
KEY = {None: 'F1', SY: 'F2', WI: 'F3'}
esc = lambda t: t.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
pages, tree = [], len(objs) + 2 * len(PAGES) + 1
for title, rows in PAGES:
    ops, y = [f'BT /F1 28 Tf 60 510 Td ({esc(title)}) Tj ET'], 440
    for row in rows:
        x = 70
        for what, font in row:
            text = esc(what) if font is None else '\\%03o' % what; width = len(what) * 9.2 if font is None else 11
            ops.append(f'BT /{KEY[font]} 18 Tf {x:.1f} {y} Td ({text}) Tj ET'); x += width
        y -= 44
    body = add(stream('\n'.join(ops).encode('latin-1')))
    pages.append(add(f'<< /Type /Page /Parent {tree} 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 {fonts[None]} 0 R /F2 {fonts[SY]} 0 R /F3 {fonts[WI]} 0 R >> >> /Contents {body} 0 R >>'))
assert add(f'<< /Type /Pages /Kids [{" ".join(f"{p} 0 R" for p in pages)}] /Count {len(pages)} >>') == tree
root = add(f'<< /Type /Catalog /Pages {tree} 0 R >>')
out, at = bytearray(b'%PDF-1.5\n'), []
for i, o in enumerate(objs, 1):
    at.append(len(out)); out += b'%d 0 obj\n' % i + o + b'\nendobj\n'
start = len(out); out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1) + b''.join(b'%010d 00000 n \n' % a for a in at)
out += b'trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, root, start)
open(sys.argv[1], 'wb').write(out); print(sys.argv[1])
