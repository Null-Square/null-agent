/* The pictures of the README, in the style of the film: a yellow word made of cells, dissolving into the real screen. */
const picture = async (src) => {
  const i = new Image();
  i.src = src;
  await i.decode();
  return i;
};
const sized = (w, h) => {
  cv.width = w;
  cv.height = h;
  g.imageSmoothingQuality = 'high';
  rect(0, 0, w, h, '#000');
};
/** A poster of 2400 × 1000: the words on the left or on the right, the screen beside them. */
const poster = ({ text, step, right = false, draw, seed = 0 }) => {
  const Q = 25,
    cols = 96,
    rows = 40,
    wide = 37.5;
  sized(cols * Q, rows * Q);
  const px = right ? 0 : 1000;
  g.save();
  g.beginPath();
  g.rect(px, 0, 1400, 1000);
  g.clip();
  draw(px);
  g.restore();
  const side = (i) => (right ? cols - 1 - i : i);
  for (let i = 0; i < 52; i++)
    for (let j = 0; j < rows; j++) {
      const edge = wide + (hash(j, seed, 31) - 0.5) * 3;
      const d = i - edge;
      const on = d < 0 || (i < 40 && hash(i, j, 41 + seed) < 0.42 * Math.exp(-d / 2.4));
      if (on) rect(side(i) * Q, j * Q, Q, Q, C.y);
    }
  const tall = text.length * 9 - 2,
    top = Math.round((rows - tall) / 2),
    left = right ? Math.round(cols - wide + 3) : 2;
  text.forEach((line, n) => {
    for (const [x, y] of cellsOf(line).cells) rect((left + x) * Q, (top + n * 9 + y) * Q, Q, Q, '#000');
  });
  for (let n = 0; n < 4; n++) {
    const x = (left + n * 2) * Q,
      y = 3 * Q;
    if (n < step) rect(x, y, Q, Q, '#000');
    else frame(x, y, Q, Q, '#000', 3);
  }
};
const screen =
  (img, top, zoom = 2, x0 = 0) =>
  (px) =>
    g.drawImage(img, px - x0 * zoom, -top * zoom, (img.width / 3) * zoom, (img.height / 3) * zoom);
window.draw = async (name) => {
  await window.ready;
  const img = (n) => picture(`screens/${n}.webp`);
  if (name === 'plans') {
    const i = await img('plan-narrow');
    poster({ text: ['Plans', 'it.'], step: 1, draw: screen(i, 178) });
  }
  if (name === 'finds') {
    const i = await img('workbench-narrow');
    poster({ text: ['Finds', 'it.'], step: 2, right: true, seed: 1, draw: screen(i, 446) });
  }
  if (name === 'proves') {
    const i = await img('evidence-narrow');
    poster({ text: ['Proves', 'it.'], step: 3, seed: 2, draw: screen(i, 138) });
  }
  if (name === 'writes') {
    const [b, c] = await Promise.all(['report-summary', 'report-finding'].map(img));
    poster({
      text: ['Writes', 'it', 'down.'],
      step: 4,
      right: true,
      seed: 3,
      draw: (px) => {
        rect(px, 0, 1400, 1000, '#000');
        const page = (i, x, y, w) => {
          const h = (w * i.height) / i.width;
          g.drawImage(i, x, y, w, h);
          frame(x, y, w, h, 'rgba(245,245,247,.22)', 2);
        };
        page(b, px + 60, 230, 760);
        rect(px + 498, 70, 1100, 1000, '#000');
        page(c, px + 510, 82, 900);
      },
    });
  }
  if (name === 'workbench') {
    // the whole app, one page in both themes: the text runs on across the edge between them
    const [dark, light, lines] = await Promise.all([
      ...['workbench', 'workbench-light'].map(img),
      fetch('screens/workbench.json').then((r) => r.json()),
    ]);
    const Q = 25,
      cols = 96,
      rows = 60;
    sized(cols * Q, rows * Q);
    g.drawImage(dark, 0, 0, cv.width, cv.height);
    const edge = (j) => Math.round(62 - (j / rows) * 26 + (hash(j, 5, 61) - 0.5) * 3);
    g.save();
    g.beginPath();
    for (let j = 0; j < rows; j++) g.rect(edge(j) * Q, j * Q, cv.width, Q);
    g.clip();
    g.drawImage(light, 0, 0, cv.width, cv.height);
    g.restore();
    const s = cv.width / 1280;
    const isText = (x, y) => lines.some(([l, t, w, h]) => x < (l + w) * s && x + Q > l * s && y < (t + h) * s && y + Q > t * s);
    for (let j = 0; j < rows; j++)
      for (let d = -4; d < 4; d++) {
        const x = (edge(j) + d) * Q;
        const on = d === 0 || hash(d + 9, j, 71) < 0.5 * Math.exp(-Math.abs(d) / 1.1);
        if (on && !isText(x, j * Q)) rect(x, j * Q, Q, Q, C.y);
      }
    frame(0, 0, cv.width, cv.height, 'rgba(128,128,132,.45)', 2);
  }
  if (name === 'tools') {
    const s = 1.25;
    sized(1920 * s, 1040 * s);
    g.save();
    g.scale(s, s);
    g.translate(0, -20);
    terminal(T.tools - 0.3);
    g.restore();
  }
  if (name === 'social') {
    // what a link to the repository shows: 1280 × 640, drawn twice as large
    const Q = 40,
      cols = 64,
      rows = 32;
    sized(cols * Q, rows * Q);
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const d = j - (21.5 + (hash(i, 3, 9) - 0.5) * 2);
        if (d < 0 || (j < 24 && hash(i, j, 51) < 0.4 * Math.exp(-d / 2))) rect(i * Q, j * Q, Q, Q, C.y);
      }
    ['Find it first.'].forEach((line) => {
      const { cells, w } = cellsOf(line);
      const left = Math.round((cols - w) / 2);
      for (const [x, y] of cells) rect((left + x) * Q, (7 + y) * Q, Q, Q, '#000');
    });
    const s = 9.2,
      w = 206.4061 * s * 0.42,
      h = 44 * s * 0.42;
    g.drawImage(IMG.logo, 240, 1040, w, h);
    word('The AI pentester that runs on your own computer.', 2320, 1040 + h / 2 + 17, '500 48px Inter', C.fg, 'right');
  }
  return cv.toDataURL('image/png');
};
