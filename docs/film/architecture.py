"""How Null AI is built, as a picture for the README. Text is drawn as outlines, so it looks the same everywhere."""
import os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
here = os.path.dirname(os.path.abspath(__file__)) + '/../../node_modules/@fontsource/'
F = {k: TTFont(here + v) for k, v in {'b': 'inter/files/inter-latin-600-normal.woff2', 'r': 'inter/files/inter-latin-400-normal.woff2', 'm': 'space-mono/files/space-mono-latin-400-normal.woff2'}.items()}
def text(s, x, y, size, font='r', fill='#f5f5f7', op=1, anchor='l', track=0):
    f = F[font]; g = f.getGlyphSet(); cmap = f.getBestCmap(); k = size / f['head'].unitsPerEm; adv = [g[cmap[ord(c)]].width * k + track for c in s]; w = sum(adv) - track
    x = x - (w / 2 if anchor == 'c' else w if anchor == 'r' else 0); d = ''
    for c, a in zip(s, adv):
        p = SVGPathPen(g, lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')); g[cmap[ord(c)]].draw(TransformPen(p, (k, 0, 0, -k, x, y))); d += p.getCommands(); x += a
    return f'<path d="{d}" fill="{fill}"' + (f' opacity="{op}"' if op < 1 else '') + '/>'
out = []
def box(x, y, w, h, title, lines, tone='#f5f5f7'):
    out.append(f'<rect x="{x+.5}" y="{y+.5}" width="{w-1}" height="{h-1}" fill="#08080a" stroke="{tone}" stroke-opacity=".28"/>')
    out.append(text(title, x + 20, y + 38, 23, 'b')); out.extend(text(l, x + 20, y + 68 + n * 25, 17.5, 'r', op=.66) for n, l in enumerate(lines))
def label(s, x, y, anchor='l', fill='#f5f5f7', op=.5): out.append(text(s, x, y, 15.5, 'm', fill, op, anchor, 1.6))
def wall(x, y, w, h, step=16, c='#f5f5f7'):
    d = ''; n = w // step
    for i in range(n + 1): d += f'M{x+i*step} {y}h6v6h-6zM{x+i*step} {y+h}h6v6h-6z'
    for j in range(1, h // step): d += f'M{x} {y+j*step}h6v6h-6zM{x+w} {y+j*step}h6v6h-6z'
    out.append(f'<path d="{d}" fill="{c}" opacity=".85"/>')
def flow(points, start=0, color='#f5d13a', stop=None, both=False):  # a line of cells with a light that runs along it
    pts = []; step = 14
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        n = max(1, round((abs(x2 - x1) + abs(y2 - y1)) / step)); pts += [(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n) for i in range(n)]
    pts.append(points[-1]); pts = pts[:round(len(pts) * stop)] if stop else pts
    out.append('<path fill="#f5f5f7" opacity=".26" d="' + ''.join(f'M{x-2.5:.1f} {y-2.5:.1f}h5v5h-5z' for x, y in pts) + '"/>')
    for i, (x, y) in enumerate(pts): out.append(f'<rect class="p" style="animation-delay:{start + i * .045:.2f}s" x="{x-3.5:.1f}" y="{y-3.5:.1f}" width="7" height="7" fill="{color}"/>')
    return pts[-1]
W, H = 1280, 660
out.append(f'<rect x="28.5" y="28.5" width="879" height="603" fill="none" stroke="#f5f5f7" stroke-opacity=".2"/>'); label('YOUR COMPUTER', 48, 60)
box(56, 92, 268, 112, 'Your browser', ['127.0.0.1, signed in', 'with your owner key'])
box(56, 268, 268, 166, 'Null AI', ['plans the test', 'proves every finding', 'writes the report'], '#f5d13a')
box(56, 498, 268, 112, 'Your data', ['Postgres, files, reports,', 'encrypted keys'])
wall(400, 108, 480, 496); label('SEALED SANDBOX NETWORK', 424, 146)
box(424, 268, 226, 166, 'Sandbox', ['55 security tools', 'Chromium, Python', 'no way to your host'])
box(424, 498, 226, 82, 'Practice shop', ['juice-shop.lab'])
box(706, 268, 150, 166, 'Gateway', ['firewall,', 'the only', 'way out'])
label('OUTSIDE', 980, 60)
box(980, 92, 272, 112, 'Your model', ['Claude, ChatGPT, others,', 'or one on this computer'])
box(980, 268, 272, 166, 'Your targets', ['public ones only after', 'you have shown that', 'they are yours'])
box(980, 498, 272, 112, 'Your network', ['closed, except for ranges', 'that you name'])
flow([(190, 211), (190, 261)], 0); flow([(190, 441), (190, 491)], .9); flow([(331, 352), (417, 352)], .5); flow([(537, 441), (537, 491)], 1.5); flow([(657, 352), (699, 352)], 1.1); flow([(863, 352), (973, 352)], 1.4)
flow([(331, 292), (362, 292), (362, 82), (942, 82), (942, 146), (973, 146)], .4)
x, y = flow([(863, 412), (942, 412), (942, 552), (973, 552)], 1.6, '#e5484d', .74)
out.append(f'<path fill="#e5484d" d="' + ''.join(f'M{x-13+i*7:.1f} {y+8+j*7:.1f}h7v7h-7z' for i, j in [(0, 0), (3, 0), (1, 1), (2, 1), (1, 2), (2, 2), (0, 3), (3, 3)]) + '"/>')
alt = 'How Null AI is built. On your computer: your browser, Null AI, your data, and a sealed sandbox network with 55 tools, a practice shop and a gateway as the only way out. Outside: your model, your targets, and your own network, which stays closed.'
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{alt}"><title>{alt}</title><style>.p{{opacity:0;animation:p 3.2s steps(1) infinite}}@keyframes p{{0%{{opacity:1}}5%{{opacity:0}}}}@media (prefers-reduced-motion:reduce){{.p{{animation:none}}}}</style><rect width="{W}" height="{H}"/>{"".join(out)}</svg>'
open(sys.argv[1], 'w').write(svg); print(len(svg), 'bytes')
