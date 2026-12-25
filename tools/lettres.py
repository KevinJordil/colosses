# Lettres de plaque de locomotive : hautes, serrées, une graisse constante, un petit ergot de graveur au bout des traits.
import math, sys
# Une forme = une liste de contours : pleins dans un sens, trous dans l'autre. Les pleins peuvent se chevaucher.
area = lambda r: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))
def Polygon(p): p = list(p); return [p if area(p) > 0 else p[::-1]]
def box(a, b, c, d): return Polygon([(a, b), (c, b), (c, d), (a, d)])
def U(*g): return [r for q in g for r in q]
def stroke(p, t):  # un trait d'épaisseur t, coins vifs
    p = [q for i, q in enumerate(p) if i == 0 or math.dist(q, p[i - 1]) > 0.5]; L_, R_ = [], []
    for i, (x, y) in enumerate(p):
        d = []
        for a, b in ((i - 1, i), (i, i + 1)):
            if a < 0 or b >= len(p): continue
            l = math.dist(p[a], p[b]); d.append(((p[a][1] - p[b][1]) / l, (p[b][0] - p[a][0]) / l))
        nx, ny = sum(q[0] for q in d) / len(d), sum(q[1] for q in d) / len(d); k = min(2.5, 1 / (nx * nx + ny * ny)) * t / 2
        L_.append((x + nx * k, y + ny * k)); R_.append((x - nx * k, y - ny * k))
    return Polygon(L_ + R_[::-1])
flip = lambda g, w: [[(w - x, y) for x, y in r][::-1] for r in g]
turn = lambda g, w: [[(w - x, H - y) for x, y in r] for r in g]
move = lambda g, dx: [[(x + dx, y) for x, y in r] for r in g]
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
H, T = 700, 92; h = T / 2
def arc(cx, cy, r, a, b, n=14, ry=None):
    ry = ry or r
    return [(cx + r * math.cos(math.radians(a + (b - a) * i / n)), cy + ry * math.sin(math.radians(a + (b - a) * i / n))) for i in range(n + 1)]
def s(*p, t=T): return stroke(p, t)
def spur(x, y, up, w=T, k=15, d=30):  # l'ergot : une lèvre fine au bout du trait
    e = -1 if up else 1
    return Polygon([(x - w/2 - k, y), (x + w/2 + k, y), (x + w/2 + k, y + e*9), (x + w/2, y + e*d), (x - w/2, y + e*d), (x - w/2 - k, y + e*9)])
def stem(x, a=0, b=H, lo=True, hi=True):
    o = [box(x - h, a, x + h, b)]
    if lo: o.append(spur(x, a, False))
    if hi: o.append(spur(x, b, True))
    return U(*o)
def bar(x0, x1, y, end=True, k=34):  # traverse avec un ergot vertical au bout
    o = [box(x0, y - 40, x1, y + 40)]
    if end: o.append(Polygon([(x1 - 24, y - 40), (x1, y - 40 - k), (x1, y + 40 + k), (x1 - 24, y + 40)]))
    return U(*o)
R = 114  # rayon des panses, dans l'axe
def ring(x0, x1, y0=h, y1=H - h, r=R, t=T):
    def rr(e):
        q = max(2, min(r, (x1 - x0) / 2, (y1 - y0) / 2) + e); a, b, c, d = x0 - e, y0 - e, x1 + e, y1 + e
        return arc(c - q, d - q, q, 0, 90) + arc(a + q, d - q, q, 90, 180) + arc(a + q, b + q, q, 180, 270) + arc(c - q, b + q, q, 270, 360)
    return [rr(t / 2), rr(-t / 2)[::-1]]
L, W = 74, 306  # premier et dernier fût
G = {}
def g(c, w, *p): G[c] = (w, U(*p))
O = ring(L, W)
def half(y0, y1, x1=W, r=R):  # une panse accrochée au fût de gauche
    r = min(r, (y1 - y0) / 2)
    return s((L, y1), *arc(x1 - r, y1 - r, r, 90, 0), *arc(x1 - r, y0 + r, r, 0, -90), (L, y0), t=84)
def cs(x, y, up): return Polygon([(x - h, y), (x + h, y), (x + h + 14, y + (0)), (x + h + 14, y + (10 if up else -10)), (x + h, y + (30 if up else -30)), (x - h, y + (30 if up else -30))])
g('A', 410, Polygon([(150, H), (260, H), (386, 0), (290, 0), (205, 560), (120, 0), (24, 0)]), box(105, 148, 305, 226), spur(72, 0, False), spur(338, 0, False))
g('B', 385, stem(L), half(42, 368), half(368, H - 42, W - 12))
g('C', 375, stroke([(W, 468), *arc(W - R, H - h - R, R, 0, 90), *arc(L + R, H - h - R, R, 90, 180), *arc(L + R, h + R, R, 180, 270), *arc(W - R, h + R, R, 270, 360), (W, 232)], T), cs(W, 232, False), cs(W, 468, True))
g('D', 385, stem(L), half(42, H - 42, W, 130))
g('E', 345, stem(L), bar(L, 316, H - 40), bar(L, 280, 360, True, 24), bar(L, 322, 40))
g('F', 335, stem(L), bar(L, 316, H - 40), bar(L, 276, 350, True, 24))
g('G', 385, stroke([(W, 468), *arc(W - R, H - h - R, R, 0, 90), *arc(L + R, H - h - R, R, 90, 180), *arc(L + R, h + R, R, 180, 270), *arc(W - R, h + R, R, 270, 360), (W, 330)], T), cs(W, 468, True), box(205, 270, W + h, 350), box(W - h, 0, W + h, 340))
g('H', 390, stem(L), stem(W + 10), box(L, 312, W, 392))
g('I', 150, stem(75))
g('J', 320, stem(246, 160, H, lo=False), s((246, 200), (246, 164), *arc(136, 156, 110, 0, -180), (26, 215)))
g('K', 390, stem(L), Polygon([(120, 300), (268, H), (366, H), (205, 330)]), Polygon([(160, 400), (232, 462), (380, 0), (280, 0)]), spur(318, H, True), spur(330, 0, False))
g('L', 325, stem(L), bar(L, 306, 40))
g('M', 500, stem(L), stem(426), Polygon([(L - h, H), (L + 50, H), (250, 250), (376, H), (426 + h, H), (290, 40), (210, 40)]))
g('N', 405, stem(L, hi=False), stem(331, lo=False), Polygon([(28, H), (130, H), (377, 0), (275, 0)]), spur(74, H, True))
g('O', 380, O)
g('P', 370, stem(L), half(300, H - 42))
g('Q', 380, O, Polygon([(195, 190), (262, 230), (378, -62), (290, -62)]))
g('R', 390, stem(L), half(322, H - 42), Polygon([(180, 330), (272, 330), (374, 0), (276, 0)]), spur(325, 0, False))
sp = [(W - 8, 480), *arc(W - 8 - 108, H - h - 108, 108, 0, 90), *arc(L + 4 + 108, H - h - 108, 108, 90, 180), *arc(L + 4 + 108, 478, 108, 180, 236, 6), *arc(W - 116, 222, 108, 56, 0, 6), *arc(W - 4 - 108, h + 108, 108, 0, -90), *arc(L + 108, h + 108, 108, -90, -180), (L, 222)]
g('S', 375, stroke(sp, T), cs(W - 8, 480, True), Polygon([(L - h - 14, 222), (L + h, 222), (L + h, 192), (L - h, 192), (L - h - 14, 212)]))
g('T', 360, stem(180, hi=False), bar(180, 342, H - 40), flip(bar(180, 342, H - 40), 360))
g('U', 390, s((L, H), (L, h + R), *arc(L + R, h + R, R, 180, 270), *arc(W + 8 - R, h + R, R, 270, 360), (W + 8, H)), spur(L, H, True), spur(W + 8, H, True))
g('V', 400, Polygon([(22, H), (122, H), (200, 170), (278, H), (378, H), (250, 0), (150, 0)]), spur(72, H, True), spur(328, H, True))
g('W', 580, Polygon([(22, H), (118, H), (174, 190), (248, H), (332, H), (406, 190), (462, H), (558, H), (456, 0), (364, 0), (290, 440), (216, 0), (124, 0)]), spur(70, H, True), spur(510, H, True))
g('X', 400, Polygon([(26, H), (134, H), (374, 0), (266, 0)]), Polygon([(266, H), (374, H), (134, 0), (26, 0)]), *[spur(x, y, y > 0) for x in (80, 320) for y in (0, H)])
g('Y', 390, Polygon([(16, H), (118, H), (241, 290), (149, 290)]), Polygon([(272, H), (374, H), (241, 290), (149, 290)]), stem(195, 0, 330, hi=False), spur(66, H, True), spur(324, H, True))
g('Z', 350, bar(60, 322, 40), Polygon([(206, 620), (318, 620), (144, 80), (32, 80)]), box(32, 0, 200, 80), turn(bar(60, 322, 40), 350), box(150, 620, 318, H))
g('0', 380, O)
g('1', 240, stem(150, hi=False), Polygon([(104, H), (104, 590), (30, 540), (30, 630), (120, H)]))
g('2', 370, stroke([(L, 485), (L, H - h - 114), *arc(L + 114, H - h - 114, 114, 180, 90), *arc(W - 116, H - h - 114, 114, 90, 0), *arc(W - 116, 480, 114, 0, -34, 6), (80, 40)], T), bar(34, 340, 40))
g('3', 370, stroke([(L, 500), *arc(L + 112, H - h - 112, 112, 180, 90), *arc(W - 118, H - h - 112, 112, 90, 0), *arc(W - 118, 366 + 112, 112, 0, -90), (170, 366)], T), stroke([(170, 366), *arc(W - 112, 366 - 112, 112, 90, 0), *arc(W - 112, h + 112, 112, 0, -90), *arc(L + 112, h + 112, 112, -90, -180), (L, 210)], T))
g('4', 385, stem(270, 0, H, hi=False), Polygon([(196, H), (310, H), (124, 230), (20, 230), (20, 200)]), box(20, 150, 368, 230))
g('5', 370, box(60, 620, 326, H), box(60, 330, 146, H), stroke([(70, 372), (110, 408), *arc(W - 116, 408 - 114, 114, 90, 0), *arc(W - 116, h + 114, 114, 0, -90), *arc(L + 114, h + 114, 114, -90, -180), (L, 205)], T))
six = U(ring(L, W, h, 384, 114), s((L, 200), (L, H - h - R), *arc(L + R, H - h - R, R, 180, 90), *arc(W - R, H - h - R, R, 90, 0), (W, 500)))
g('6', 380, six)
g('9', 380, turn(six, 380))
g('7', 340, box(28, 620, 322, H), box(28, 560, 80, H), Polygon([(222, 640), (322, 640), (322, 610), (190, 0), (88, 0)]))
g('8', 380, ring(L, W, h, 372, 114), ring(L + 8, W - 8, 356, H - h, 110))
dot = lambda x, y=0: box(x - 48, y, x + 48, y + 96)
g('.', 150, dot(75)); g('…', 420, dot(75), dot(210), dot(345)); g(':', 150, dot(75, 60), dot(75, 390))
tail = lambda x: Polygon([(x - 48, 96), (x + 48, 96), (x + 48, 20), (x, -110), (x - 50, -110), (x - 12, 0), (x - 48, 0)])
g(',', 150, tail(75)); g(';', 150, tail(75), dot(75, 390))
g('!', 160, dot(80), Polygon([(30, H), (130, H), (112, 190), (48, 190)]))
g('?', 350, dot(165), stroke([(L - 12, 490), *arc(L + 100, H - h - 112, 112, 180, 90), *arc(W - 134, H - h - 112, 112, 90, 0), *arc(W - 134, 470, 112, 0, -50, 6), (165, 330), (165, 180)], T))
ap = lambda x: Polygon([(x - 42, H), (x + 42, H), (x + 42, 620), (x + 2, 500), (x - 42, 500), (x - 10, 600), (x - 42, 600)])
g("'", 130, ap(65)); g('’', 130, ap(65))
g('-', 240, box(36, 290, 204, 374)); g('–', 340, box(36, 290, 304, 374)); g('—', 440, box(36, 290, 404, 374)); g('−', 330, box(30, 290, 300, 374))
g('+', 350, box(25, 290, 325, 374), box(133, 182, 217, 482)); g('×', 330, *[stroke([(45, 212 + d), (285, 452 - d)], 84) for d in (0, 240)])
g('/', 320, Polygon([(210, H + 40), (300, H + 40), (110, -40), (20, -40)]))
pa = stroke(arc(330, 330, 230, 122, 238, 12, 440), 84); g('(', 230, pa); g(')', 230, flip(pa, 230))
sm = lambda x, y: ring(x, x + 124, y, y + 230, 62, 74)
g('%', 600, sm(66, 424), sm(410, 46), Polygon([(396, H), (478, H), (204, 0), (122, 0)]))
chev = lambda x, d: stroke([(x - 45 * d, 510), (x + 45 * d, 330), (x - 45 * d, 150)], 76)
g('«', 330, chev(95, -1), chev(235, -1)); g('»', 330, chev(95, 1), chev(235, 1))
ar = U(box(40, 291, 420, 373), stroke([(300, 520), (455, 332), (300, 144)], 84)); g('→', 540, ar)
g('←', 540, flip(ar, 540)); g('°', 230, ring(66, 164, 520, 630, 49, 66))

AC = {'aigu': Polygon([(-60, 745), (20, 745), (110, 880), (0, 880)]), 'grave': Polygon([(60, 745), (-20, 745), (-110, 880), (0, 880)]), 'circ': Polygon([(-120, 745), (-45, 745), (0, 805), (45, 745), (120, 745), (45, 880), (-45, 880)]), 'trema': U(box(-105, 755, -20, 850), box(20, 755, 105, 850)), 'cedille': Polygon([(-30, 30), (44, 30), (44, -40), (-12, -165), (-70, -165), (-30, -40)])}
for c, b, a in [('É','E','aigu'),('È','E','grave'),('Ê','E','circ'),('Ë','E','trema'),('À','A','grave'),('Â','A','circ'),('Ç','C','cedille'),('Ô','O','circ'),('Ö','O','trema'),('Î','I','circ'),('Ï','I','trema'),('Û','U','circ'),('Ù','U','grave'),('Ü','U','trema')]:
    w, p = G[b]; G[c] = (w, U(p, move(AC[a], w / 2 + (10 if b == 'E' else 0))))
G['Œ'] = (600, U(O, move(G['E'][1], 262), box(180, 0, 300, 84), box(180, 616, 300, 700)))
def draw(p):
    pen = TTGlyphPen(None)
    for r in p:
        c = [(round(x), round(y)) for x, y in r]; c = [q for i, q in enumerate(c) if q != c[i - 1]][::-1]
        pen.moveTo(c[0]); [pen.lineTo(z) for z in c[1:]]; pen.closePath()
    return pen.glyph()
names = ['.notdef', 'space']; cmap = {32: 'space', 0xa0: 'space', 0x202f: 'space', 0x2009: 'space'}; gl = {n: TTGlyphPen(None).glyph() for n in names}; mt = {'.notdef': 300, 'space': 190}
for c, (w, p) in G.items():
    n = f'u{ord(c):04X}'; names.append(n); cmap[ord(c)] = n; gl[n] = draw(p); mt[n] = w + 8
    if c.lower() != c: cmap[ord(c.lower())] = n
fb = FontBuilder(1000, isTTF=True); fb.setupGlyphOrder(names); fb.setupCharacterMap(cmap); fb.setupGlyf(gl)
fb.setupHorizontalMetrics({n: (mt[n], getattr(gl[n], 'xMin', 0) or 0) for n in names}); fb.setupHorizontalHeader(ascent=920, descent=-220)
fb.setupNameTable({'familyName': 'Plaque Colosses', 'styleName': 'Regular'}); fb.setupOS2(sTypoAscender=920, sTypoDescender=-220, usWinAscent=920, usWinDescent=220, sCapHeight=700, sxHeight=700); fb.setupPost()
for n in names:
    q = fb.font['glyf'][n]
    if q.numberOfContours > 0: q.flags[0] |= 0x40
fb.save(sys.argv[1].replace('.woff', '.ttf')); fb.font.flavor = 'woff'; fb.save(sys.argv[1])
