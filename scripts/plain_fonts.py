#!/usr/bin/env python3
"""python3 scripts/plain_fonts.py [--check]        (pip install fonttools brotli)

The site's fonts as plain files: frontend/fonts/<name>.ttf beside <name>.woff2, for the explanation's PDF. A PDF holds its letters as TrueType,
and a page cannot unpack a woff2 for that; the page fetches these only when a file is made (frontend/js/explain_file.js), and puts in the file
only the letters it uses. Every letter and every rule of the font stays (joining, marks, kerning); what a PDF has no use for is left out: hints,
names other than its own and its licence (SIL OFL), tables of an operating system. The same woff2 always gives the same bytes: --check says
whether the files that are here are the ones it would make."""
import io, sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parent.parent / 'frontend' / 'fonts'
# what the pages of the file are set in (SETS in explain_file.js)
USED = {'ibm-plex-sans-arabic': ['arabic-400-normal', 'latin-400-normal', 'arabic-600-normal', 'latin-600-normal', 'arabic-700-normal', 'latin-700-normal'],
        'ibm-plex-serif': ['latin-400-normal', 'latin-400-italic', 'latin-600-normal'], 'reem-kufi': ['arabic-700-normal', 'latin-700-normal']}


def plain(woff2):
    """the bytes of the plain file of a woff2"""
    o = subset.Options()
    o.hinting = False; o.layout_features = ['*']; o.glyph_names = False; o.notdef_outline = True; o.legacy_kern = False
    o.name_IDs = [0, 1, 2, 13, 14]; o.name_languages = [0x409]; o.retain_gids = False; o.recalc_bounds = False; o.recalc_timestamp = False
    o.drop_tables += ['OS/2', 'post', 'DSIG', 'gasp', 'meta', 'STAT', 'MVAR', 'avar', 'HVAR']
    font = TTFont(woff2, recalcTimestamp=False); cut = subset.Subsetter(o); cut.populate(glyphs=font.getGlyphOrder()); cut.subset(font)
    font.flavor = None; out = io.BytesIO(); font.save(out); return out.getvalue()


def main():
    check, odd, size = '--check' in sys.argv[1:], [], 0
    for family, sets in USED.items():
        for one in sets:
            to = FONTS / f'{family}-{one}.ttf'; b = plain(to.with_suffix('.woff2')); size += len(b)
            if check: odd += [] if to.exists() and to.read_bytes() == b else [to.name]
            else: to.write_bytes(b)
    if odd: raise SystemExit('not what this script makes: ' + ', '.join(odd))
    print(f'{sum(map(len, USED.values()))} fonts, {size:,} bytes' + (', as they are here' if check else ''))


if __name__ == '__main__': main()
