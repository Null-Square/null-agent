"""The banner of the README: one yellow square floods the banner, and the name stays free of it."""
import json, math, os, sys
here = os.path.dirname(os.path.abspath(__file__)); FONT = json.load(open(here + '/font.json'))
# The name has letters of its own, with strokes two cells wide.
BOLD = {
    'N': '##...## ###..## ###..## ####.## #######  ##.#### ##..### ##..### ##...##',
    'U': '##...## ##...## ##...## ##...## ##...## ##...## ##...## ####### .#####.',
    'L': '##.... ##.... ##.... ##.... ##.... ##.... ##.... ###### ######',
    'A': '.#####. ####### ##...## ##...## ####### ####### ##...## ##...## ##...##',
    'I': '## ## ## ## ## ## ## ## ##',
}
def h(x, y=0, s=0):
    v = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xffffffff; v = ((v ^ (v >> 13)) * 1274126177) & 0xffffffff; return ((v ^ (v >> 16)) & 0xffffffff) / 4294967296
def cells(text, font=FONT, space=3):
    x = 0; out = []
    for ch in text:
        if ch == ' ': x += space; continue
        for y, row in enumerate(font[ch]): out += [(x + i, y) for i, v in enumerate(row) if v == '#']
        x += len(font[ch][0]) + 1
    return out, x - 1
def runs(points):  # neighbours in a row become one bar
    rows = {}
    for x, y in points: rows.setdefault(y, []).append(x)
    out = []
    for y, xs in sorted(rows.items()):
        xs.sort(); a = b = xs[0]
        for x in xs[1:]:
            if x == b + 1: b = x
            else: out.append((a, y, b - a + 1)); a = b = x
        out.append((a, y, b - a + 1))
    return out
P, COLS, ROWS = 28, 46, 15; W, H = COLS * P, ROWS * P; TOP = 2
name, w = cells('NULL AI', {k: v.split() for k, v in BOLD.items()}, 2); left = (COLS - w) // 2; letters = {(left + x, TOP + y) for x, y in name}
line, lw = cells('The AI pentester that runs on your own computer.'); s = 4; lx, ly = (W - lw * s) / 2, 12 * P + 14
from_ = (left - 0.5, TOP + 8.5); far = max(math.hypot(a - from_[0], b - from_[1]) for a in (0, COLS) for b in (0, ROWS))
groups = {}
for i in range(COLS):
    for j in range(ROWS):
        d = math.hypot(i + .5 - from_[0], j + .5 - from_[1]) / far * .62 + h(i, j, 11) * .14
        groups.setdefault(round(d / .03), []).append((i, j))
css, body = [], []
for n, pts in sorted(groups.items()):
    css.append(f'.f{n}{{animation-delay:{.35 + n * .03:.2f}s}}')
    y = ''.join(f'M{a*P} {b*P}h{c*P}v{P}h-{c*P}z' for a, b, c in runs([p for p in pts if p not in letters])) if any(p not in letters for p in pts) else ''
    k = ''.join(f'M{a*P} {b*P}h{c*P}v{P}h-{c*P}z' for a, b, c in runs([p for p in pts if p in letters])) if any(p in letters for p in pts) else ''
    if y: body.append(f'<path class="c f{n}" fill="#f5d13a" d="{y}"/>')
    if k: body.append(f'<path class="c f{n}" d="{k}"/>')
free = [(i, j) for i in range(COLS) for j in (0, 14) if h(i, j, 21) < .2]
twinkle = ''.join(f'<rect class="t" style="animation-duration:{5 + h(i, j, 5) * 7:.1f}s;animation-delay:{1.4 + h(i, j, 6) * 6:.1f}s" x="{i*P}" y="{j*P}" width="{P}" height="{P}"/>' for i, j in free)
name_path = ''.join(f'M{a*P} {b*P}h{c*P}v{P}h-{c*P}z' for a, b, c in runs(letters))
words = ''.join(f'M{lx + a*s:g} {ly + b*s:g}h{c*s}v{s}h-{c*s}z' for a, b, c in runs(line))
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="Null AI. The AI pentester that runs on your own computer."><title>Null AI. The AI pentester that runs on your own computer.</title><style>.c,.all{{animation:on .01s steps(1) both}}.all{{animation-delay:1.3s}}.t{{opacity:0;animation:off 8s steps(1) infinite}}@keyframes on{{from{{opacity:0}}to{{opacity:1}}}}@keyframes off{{0%{{opacity:0}}96%{{opacity:1}}98%{{opacity:0}}}}{''.join(css)}@media (prefers-reduced-motion:reduce){{.c,.all,.t{{animation:none}}}}</style><g shape-rendering="crispEdges"><rect width="{W}" height="{H}"/><rect x="{(left-1)*P}" y="{(TOP+8)*P}" width="{P}" height="{P}" fill="#f5d13a"/>{''.join(body)}<g class="all"><rect width="{W}" height="{H}" fill="#f5d13a"/><path d="{name_path}"/><path d="{words}"/>{twinkle}</g></g></svg>'''
open(sys.argv[1], 'w').write(svg); print(len(svg), 'bytes', 'name', w, 'line', lw, 'at', lx)
