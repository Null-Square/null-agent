/*
 * The Null AI film, as code. Everything on screen is made of cells that are on or off, on one grid of
 * 40 pixels, and one yellow square leads from every picture to the next. window.renderAt(seconds) draws
 * any moment of it, always the same.
 */
const W = 1920,
  H = 1080,
  P = 40;
const C = {
  bg: '#000',
  fg: '#f5f5f7',
  mut: 'rgba(245,245,247,.62)',
  dim: 'rgba(245,245,247,.34)',
  line: 'rgba(245,245,247,.16)',
  y: '#f5d13a',
  red: '#e5484d',
  green: '#2fb27a',
};

// Every beat of the film, in seconds.
const T = {
  type: 0.55,
  perKey: 0.105,
  enter: 1.75,
  greet: 2.0,
  find: 3.35,
  findOut: 5.0,
  tag: 5.75,
  logoOut: 7.75,
  cmd: 8.25,
  perCmdKey: 0.042,
  run: 9.35,
  tools: 10.75,
  toolsOut: 12.55,
  pick: 12.7,
  finds: 13.05,
  findsOut: 14.35,
  pan: 16.95,
  lines: 17.45,
  proves: 19.6,
  provesOut: 20.9,
  down: 22.2,
  writes: 24.5,
  writesOut: 26.1,
  push: 26.5,
  mark: 29.0,
  home: 29.55,
  homeOut: 29.9,
  end: 30.55,
  endOut: 33.5,
};
window.TOTAL = 34.2;

const cv = document.getElementById('c'),
  g = cv.getContext('2d');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (k) => k * k * k * (k * (6 * k - 15) + 10),
  out = (k) => 1 - Math.pow(1 - k, 4);
const hash = (x, y = 0, s = 0) => {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(s + 1, 2147483647 % 1e9);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const rect = (x, y, w, h, c) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
const frame = (x, y, w, h, c, s = 2) => {
  rect(x, y, w, s, c);
  rect(x, y + h - s, w, s, c);
  rect(x, y, s, h, c);
  rect(x + w - s, y, s, h, c);
};

let FONT, TOOLS;
const IMG = {},
  LINES = {};

/* ---------- words made of cells ---------- */
const cellsOf = (text) => {
  let x = 0;
  const cells = [];
  for (const ch of text) {
    if (ch === ' ') {
      x += 3;
      continue;
    }
    FONT[ch].forEach((row, y) => [...row].forEach((v, i) => v === '#' && cells.push([x + i, y])));
    x += FONT[ch][0].length + 1;
  }
  return { cells, w: x - 1 };
};
/** Switches a line of cells on from left to right, and off again. The newest cells are yellow. */
const cellText = (text, cx, top, size, t, on, off = 1e9, { span = 0.45, color = C.fg, gap = 1 } = {}) => {
  const { cells, w } = cellsOf(text),
    x0 = Math.round(cx - (w * size) / 2);
  for (const [x, y] of cells) {
    const j = hash(x, y, 7) * 0.12,
      a = on + (x / w) * span + j,
      z = off + (x / w) * span * 0.6 + j;
    if (t < a || t >= z) continue;
    rect(x0 + x * size, top + y * size, size - gap, size - gap, t - a < 0.09 ? C.y : color);
  }
};
/** Shows a finished picture cell by cell, from left to right. */
const reveal = (draw, x, y, w, h, t, on, off = 1e9, { size = 20, span = 0.4 } = {}) => {
  if (t < on || t > off + span + 0.2) return;
  const done = on + span + 0.22;
  if (t >= done && t < off) return draw();
  g.save();
  g.beginPath();
  const fresh = [];
  for (let i = 0; i * size < w; i++)
    for (let j = 0; j * size < h; j++) {
      const n = hash(i, j, 3) * 0.12,
        a = on + ((i * size) / w) * span + n,
        z = off + ((i * size) / w) * span * 0.6 + n;
      if (t < a || t >= z) continue;
      if (t - a < 0.07) fresh.push([i, j]);
      else g.rect(x + i * size, y + j * size, size, size);
    }
  g.clip();
  draw();
  g.restore();
  for (const [i, j] of fresh) if (hash(i, j, 5) < 0.35) rect(x + i * size, y + j * size, size - 1, size - 1, C.y);
};
const word = (text, x, y, font, color, align = 'left') => {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(text, x, y);
};
const phrase = (text, y, size, weight, color, t, on, off) => {
  const font = `${weight} ${size}px Inter`;
  g.font = font;
  g.letterSpacing = `${-size * 0.015}px`;
  const w = Math.ceil(g.measureText(text).width) + 20;
  reveal(
    () => {
      g.letterSpacing = `${-size * 0.015}px`;
      word(text, W / 2, y, font, color, 'center');
      g.letterSpacing = '0px';
    },
    (W - w) / 2,
    y - size,
    w,
    size * 1.35,
    t,
    on,
    off,
  );
  g.letterSpacing = '0px';
};

/* ---------- the yellow that leads from one picture to the next ---------- */
const COLS = W / P,
  ROWS = H / P;
const far = (x, y) =>
  Math.max(
    ...[
      [0, 0],
      [W, 0],
      [0, H],
      [W, H],
    ].map(([a, b]) => Math.hypot(a - x, b - y)),
  );
const flood = (t, { on, off, from, to, text = [], speed = 0.42 }) => {
  if (t < on - 0.25 || t > off + speed + 0.2) return;
  const letters = new Set();
  const tall = text.length * 9 - 2,
    top = Math.floor((ROWS - tall) / 2);
  text.forEach((line, n) => {
    const { cells, w } = cellsOf(line),
      left = Math.round((COLS - w) / 2);
    for (const [x, y] of cells) letters.add(`${left + x},${top + n * 9 + y}`);
  });
  const A = far(...from),
    B = far(...to);
  for (let i = 0; i < COLS; i++)
    for (let j = 0; j < ROWS; j++) {
      const cx = (i + 0.5) * P,
        cy = (j + 0.5) * P,
        n = hash(i, j, 11);
      const a = on + (Math.hypot(cx - from[0], cy - from[1]) / A) * speed + n * 0.09,
        z = off + (1 - Math.hypot(cx - to[0], cy - to[1]) / B) * speed + n * 0.09;
      const early = hash(i, j, 13) < 0.08 && t > a - 0.2 && t < a - 0.13,
        late = hash(i, j, 17) < 0.05 && t > z + 0.05 && t < z + 0.1;
      if (!((t >= a && t < z) || early || late)) continue;
      const letter = letters.has(`${i},${j}`);
      let c = letter ? '#000' : C.y;
      // while the words stand, a few cells far from them go off and on again
      if (!letter && text.length && (j < top - 2 || j > top + tall + 1)) {
        const beat = Math.floor(t * 8);
        if (hash(i, j, 100 + beat) < 0.007) c = '#000';
      }
      rect(i * P, j * P, P, P, c);
    }
};

/* ---------- pictures of the app ---------- */
/** Draws the part of a picture the camera looks at. cam = [left, top, width] in the page's own pixels. */
const look = (name, [x, y, w], scale = 3, left = 0, top = 0) => {
  const k = W / w;
  g.imageSmoothingQuality = 'high';
  g.drawImage(IMG[name], (left - x) * k, (top - y) * k, (IMG[name].width / scale) * k, (IMG[name].height / scale) * k);
};
const at = ([x, y, w], px, py) => [((px - x) * W) / w, ((py - y) * W) / w];
/** Lets lines of text appear as if they were just written: covers what is not there yet. */
const write = (name, cam, area, t, on, perLine, bg = '#000') => {
  const [ax, ay, aw, ah] = area;
  const k = W / cam[2];
  const rows = LINES[name]
    .filter(([x, y, w, h]) => x >= ax && x + w <= ax + aw + 2 && y >= ay && y + h <= ay + ah + 2)
    .sort((a, b) => Math.round(a[1] / 6) - Math.round(b[1] / 6) || a[0] - b[0]);
  const lines = new Map();
  for (const r of rows) {
    const key = Math.round(r[1] / 6);
    (lines.get(key) ?? lines.set(key, []).get(key)).push(r);
  }
  let last = null;
  [...lines.values()].forEach((parts, n) => {
    const p = clamp((t - on - n * perLine) / perLine);
    const l = parts[0][0],
      r = Math.max(...parts.map(([x, , w]) => x + w)),
      cutX = p === 0 ? 0 : lerp(l, r, p);
    if (p > 0) last = [cutX, parts[0][1], parts[0][3]];
    if (p >= 1) return;
    for (const [x, y, w, h] of parts) {
      const from = Math.max(x - 6, cutX);
      if (from >= x + w) continue;
      const [sx, sy] = at(cam, from, y);
      rect(sx, sy - 3 * k, (x + w + 6 - from) * k, h * k + 6 * k, bg);
    }
  });
  return last;
};
const mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

/* ---------- the pictures ---------- */
const MARK = [480, 480, 120, 120];
const field = (t) => {
  // the sign-in form of a shop, somewhere
  const on = (d) => t >= d;
  const typed = "' OR 1=1--";
  const n = clamp(Math.floor((t - T.type) / T.perKey), 0, typed.length);
  const box = seg(t, 0.12, 0.42),
    sent = on(T.enter);
  const x = 400,
    y = 440,
    w = 1120,
    h = 200;
  const c = sent && t < T.enter + 0.12 ? C.y : C.line;
  if (box > 0) {
    const m = (w / 2) * out(box);
    rect(W / 2 - m, y, 2 * m, 2, c);
    rect(W / 2 - m, y + h - 2, 2 * m, 2, c);
    if (box >= 1) {
      rect(x, y, 2, h, c);
      rect(x + w - 2, y, 2, h, c);
    }
  }
  reveal(() => word('E-mail', 400, 412, '500 34px Inter', C.mut), 396, 376, 130, 50, t, 0.3);
  for (let i = 0; i < n; i++) word(typed[i], 480 + i * 80, 584, '700 130.7px Mono', C.fg);
  const typing = t > T.type && t < T.enter - 0.1,
    blink = typing || Math.floor((t - T.enter + 10) / 0.42) % 2 === 0;
  if (blink || t < 0.5) rect(480 + n * 80, 480, 80, 120, C.y);
  cellText('Welcome back, admin.', W / 2, 748, 15, t, T.greet, 1e9, { span: 0.42 });
  if (t > T.greet) {
    reveal(
      () => {
        rect(400, 906, 22, 22, C.green);
        word('200 OK', 442, 928, '400 32px Mono', C.mut);
      },
      396,
      890,
      300,
      60,
      t,
      T.greet + 0.5,
    );
    reveal(() => word('No password needed.', 1520, 928, '400 32px Mono', C.mut, 'right'), 1100, 890, 440, 60, t, T.greet + 0.6);
  }
};
const logo = (t, on, off) => {
  const s = 120 / 26,
    w = 206.4061 * s,
    h = 44 * s,
    y = 540 - 22 * s;
  rect(...MARK, C.y);
  reveal(
    () => {
      g.save();
      g.beginPath();
      g.rect(608, y, w, h);
      g.clip();
      g.drawImage(IMG.logo, 480, y, w, h);
      g.restore();
    },
    620,
    y,
    w - 130,
    h,
    t,
    on,
    off,
    { size: 20, span: 0.32 },
  );
};
const title = (t) => {
  logo(t, T.findOut + 0.42, T.logoOut);
  phrase('The AI pentester that runs on your own computer.', 752, 46, 500, C.fg, t, T.tag, T.logoOut);
};
const TW = 160,
  TH = 200,
  tileAt = (n) => [80 + (n % 11) * TW, 40 + Math.floor(n / 11) * TH];
const icon = (name, x, y, s, t, c) => {
  const seed = [...name].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) | 0, 7) >>> 0;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 5; j++) {
      const v = hash(i + (seed % 997), j, seed % 89),
        on = v < 0.52;
      for (const k of new Set([i, 4 - i])) {
        const flip = hash(k + (seed % 97), j, Math.floor(t * 5 + v * 5)) < 0.03;
        if (on !== flip) rect(x + k * s, y + j * s, s - 2, s - 2, c);
      }
    }
};
const terminal = (t) => {
  const text = 'docker compose up -d',
    n = clamp(Math.floor((t - T.cmd) / T.perCmdKey), 0, text.length);
  if (t < T.run + 0.1) {
    // the square of the logo becomes the cursor
    const k = seg(t, T.logoOut + 0.2, T.logoOut + 0.42),
      typing = t > T.cmd && n < text.length;
    if (t > T.logoOut + 0.3) word('$', 400, 566, '400 78.4px Mono', C.dim);
    word(text.slice(0, n), 480, 566, '700 78.4px Mono', C.fg);
    const w = lerp(120, 48, smooth(k)),
      h = lerp(120, 88, smooth(k));
    if (typing || Math.floor((t - T.cmd) / 0.3) % 2 === 0 || t < T.cmd)
      rect(480 + n * 48, 540 - h / 2 - (n || k === 1 ? 2 : 0), w, h, C.y);
  }
  if (t < T.run) return;
  const words = t > T.tools - 0.15 && t < T.toolsOut + 0.3;
  TOOLS.forEach((name, i) => {
    const [x, y] = tileAt(i),
      d = Math.hypot(x + TW / 2 - 1440, y + TH / 2 - 540) / 1500,
      a = T.run + d * 0.75 + hash(i, 1, 2) * 0.12;
    if (t < a) return;
    const middle = Math.floor(i / 11) === 2,
      gone = middle && t > T.tools - 0.15 + (i % 11) * 0.02 && t < T.toolsOut + 0.12 + (10 - (i % 11)) * 0.02;
    if (gone) return;
    const fresh = t - a < 0.1,
      picked = name === 'sqlmap' && t > T.pick;
    if (fresh || picked) rect(x + 1, y + 1, TW - 2, TH - 2, C.y);
    else frame(x + 1, y + 1, TW - 2, TH - 2, 'rgba(245,245,247,.10)', 1);
    const quiet = words || t > T.pick;
    const c = fresh || picked ? '#000' : quiet ? C.dim : C.fg;
    icon(name, x + 45, y + 40, 14, t, c);
    const [first, second] = name === 'interactsh-client' ? ['interactsh', '-client'] : [name],
      size = Math.min(22, 138 / (first.length * 0.612));
    if (second)
      word(second, x + TW / 2, y + 182, `400 ${size}px Mono`, fresh || picked ? '#000' : quiet ? C.dim : C.mut, 'center');
    word(first, x + TW / 2, y + 160, `400 ${size}px Mono`, fresh || picked ? '#000' : quiet ? C.dim : C.mut, 'center');
  });
  cellText('55 tools. One sealed sandbox.', W / 2, 540 - 39, 11, t, T.tools, T.toolsOut, { span: 0.6 });
  // the wall around them
  const wall = seg(t, T.tools + 0.55, T.tools + 1.15);
  if (wall > 0) {
    const L = 2 * (1800 + 1040),
      step = 20;
    for (let d = 0; d < L * wall; d += step) {
      let x, y;
      if (d < 1800) [x, y] = [60 + d, 20];
      else if (d < 2840) [x, y] = [1860 - 10, 20 + d - 1800];
      else if (d < 4640) [x, y] = [1860 - (d - 2840) - 10, 1060 - 10];
      else [x, y] = [60, 1060 - (d - 4640) - 10];
      rect(x, y, 10, 10, d > L * wall - 160 && wall < 1 ? C.y : C.fg);
    }
  }
};
const CHAT = [246, 286, 676],
  SHELL = [890, 212, 404];
const workbench = (t) => {
  const k = smooth(seg(t, T.pan, T.pan + 0.85)),
    drift = (t - T.findsOut) * 3;
  const cam = mix(
    [CHAT[0] + drift * 0.6, CHAT[1] + drift, CHAT[2] - drift * 2],
    [SHELL[0] + drift * 0.3, lerp(SHELL[1], 244, smooth(seg(t, T.lines + 0.7, T.lines + 1.9))), SHELL[2] - drift * 0.6],
    k,
  );
  look('workbench', cam);
  if (cam[2] < 560) look('console', cam, 5, 640, 90);
  {
    const [x, y] = at(cam, 242, 624);
    rect(x, y, (663 * W) / cam[2], (170 * W) / cam[2], '#000');
  }
  write('workbench', cam, [290, 395, 620, 25], t, T.findsOut + 0.35, 0.5);
  write('workbench', cam, [300, 440, 600, 108], t, T.findsOut + 0.85, 0.14, '#050507');
  write('workbench', cam, [290, 560, 620, 60], t, T.findsOut + 1.5, 0.3);
  write('workbench', cam, [920, 228, 352, 80], t, T.lines, 0.12);
  write('workbench', cam, [920, 312, 352, 152], t, T.lines + 0.55, 0.12);
};
const RISK = [246, 92, 636];
const risk = (t) => {
  const k = smooth(seg(t, T.down, T.down + 1.3)),
    drift = (t - T.provesOut) * 3;
  const cam = [RISK[0] + drift * 0.4, lerp(RISK[1] + drift * 0.3, 372, k), RISK[2] - drift];
  look('evidence', cam);
  if (t < T.provesOut + 0.75) {
    const [x, y] = at(cam, 358.5, 109.5);
    if (Math.floor(t * 10) % 2 === 0) rect(x, y, (70 * W) / cam[2], (23 * W) / cam[2], C.y);
  }
  write('evidence', cam, [300, 495, 560, 110], t, T.down + 0.7, 0.22);
};
const report = (t) => {
  // three pages of the report, then closer to the first proof, which is the request the film began with
  const k = smooth(seg(t, T.push, T.push + 2.0)),
    slow = (t - T.writesOut) * 4;
  const w = lerp(560 + slow, 1960, k),
    h = (w * 1871) / 1324,
    cx = lerp(W / 2, W / 2 + w * 0.0, k),
    focus = lerp(0.5, 0.262, k),
    y = H / 2 - h * focus + lerp(26 - slow * 2, 0, k),
    gap = lerp(56, 200, k);
  rect(0, 0, W, H, '#000');
  g.imageSmoothingQuality = 'high';
  [
    ['report-summary', -1],
    ['report-finding', 0],
    ['report-steps', 1],
  ].forEach(([name, n]) => {
    const x = cx - w / 2 + n * (w + gap);
    if (x > W || x + w < 0) return;
    g.drawImage(IMG[name], x, y, w, h);
  });
  if (t > T.mark && (t > T.mark + 0.25 || Math.floor((t - T.mark) * 12) % 2 === 0))
    rect(cx - w / 2 + w * 0.0725, y + h * 0.2995 - w * 0.006, w * 0.012, w * 0.012, C.y);
};
const ending = (t) => {
  logo(t, T.homeOut + 0.42, T.endOut);
  phrase('Your computer. Your model. Your rules.', 752, 46, 500, C.fg, t, T.end, T.endOut);
  reveal(
    () => word('github.com/Null-Square/null-agent', W / 2, 852, '400 36px Mono', C.mut, 'center'),
    560,
    812,
    800,
    60,
    t,
    T.end + 0.35,
    T.endOut,
  );
  if (t > T.endOut + 0.35) {
    rect(0, 0, W, H, '#000');
    rect(480, 480, lerp(120, 80, smooth(seg(t, T.endOut + 0.4, T.endOut + 0.6))), 120, C.y);
  }
};

window.renderAt = (t) => {
  rect(0, 0, W, H, C.bg);
  if (t < T.findOut) field(t);
  else if (t < T.logoOut + 0.2) title(t);
  else if (t < T.findsOut) terminal(t);
  else if (t < T.provesOut) workbench(t);
  else if (t < T.writesOut) risk(t);
  else if (t < T.homeOut) report(t);
  else ending(t);
  const spot = (cam, x, y) => at(cam, x, y);
  flood(t, { on: T.find, off: T.findOut, from: [1240, 540], to: [540, 540], text: ['Find it', 'first.'] });
  flood(t, { on: T.finds, off: T.findsOut, from: [960, 540], to: spot(CHAT, 269, 388), text: ['Finds it.'] });
  flood(t, {
    on: T.proves,
    off: T.provesOut,
    from: spot([SHELL[0], 244, SHELL[2]], 930, 440),
    to: spot(RISK, 394, 121),
    text: ['Proves it.'],
  });
  flood(t, { on: T.writes, off: T.writesOut, from: [960, 760], to: [960, 540], text: ['Writes it', 'down.'] });
  flood(t, { on: T.home, off: T.homeOut, from: [120, 640], to: [540, 540], speed: 0.32 });
};
window.ready = (async () => {
  [FONT, TOOLS] = await Promise.all(['font.json', 'tools.json'].map((f) => fetch(f).then((r) => r.json())));
  await Promise.all(
    [['workbench'], ['console'], ['evidence'], ['report-summary'], ['report-finding'], ['report-steps'], ['logo', 'svg']].map(
      async ([n, e = 'webp']) => {
        const i = new Image();
        i.src = `screens/${n}.${e}`;
        await i.decode();
        IMG[n] = i;
      },
    ),
  );
  await Promise.all(
    ['workbench', 'evidence'].map(async (n) => {
      LINES[n] = await fetch(`screens/${n}.json`).then((r) => r.json());
    }),
  );
  await Promise.all(
    ['400 30px Mono', '700 30px Mono', '400 30px Inter', '500 30px Inter', '600 30px Inter'].map((f) => document.fonts.load(f)),
  );
  const q = new URLSearchParams(location.search);
  if (q.has('t')) window.renderAt(+q.get('t'));
  else if (q.has('play')) {
    const s = performance.now();
    const f = () => {
      window.renderAt(((performance.now() - s) / 1000) % window.TOTAL);
      requestAnimationFrame(f);
    };
    f();
  }
})();
