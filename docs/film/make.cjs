#!/usr/bin/env node
/*
 * Draws the trailer and the pictures of the README into docs/images.
 *
 *   node docs/film/make.cjs             everything, in about two minutes
 *   node docs/film/make.cjs film        the trailer, as MP4 and as animated WebP
 *   node docs/film/make.cjs pictures    the banner, the posters, the architecture and the link preview
 *   node docs/film/make.cjs still 3.9   one moment of the film, as a PNG in the temporary folder
 *   node docs/film/make.cjs play        an address where the film plays, for as long as this runs
 *
 * Needs `npm ci`, Google Chrome (or CHROME_PATH), ffmpeg, and Python 3 with fonttools and brotli.
 */
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { chromium } = require('playwright-core');

const run = promisify(execFile);
const HERE = __dirname;
const IMAGES = path.join(HERE, '..', 'images');
const FONTS = path.join(HERE, '..', '..', 'node_modules', '@fontsource');
const FPS = 30;
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/** Serves this folder, and the fonts of the app under /fonts, to the browser that draws. */
const serve = async () => {
  const server = http.createServer((request, response) => {
    const name = path.normalize(decodeURIComponent(request.url.split('?')[0]));
    const file = name.startsWith('/fonts/') ? path.join(FONTS, name.slice(7)) : path.join(HERE, name);
    fs.readFile(file, (error, body) => {
      response.writeHead(error ? 404 : 200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
};

const openBrowser = () =>
  chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });

const openPage = async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error) => {
    throw error;
  });
  await page.goto(url);
  await page.evaluate(() => window.ready);
  return page;
};

/** The given moments of the film, in seconds, as PNG files. */
const drawMoments = async (page, moments, fileOf) => {
  const pictures = await page.evaluate(async (list) => {
    const canvas = document.getElementById('c');
    const all = [];
    for (const moment of list) {
      window.renderAt(moment);
      all.push(canvas.toDataURL('image/png').split(',')[1]);
    }
    return all;
  }, moments);
  pictures.forEach((data, index) => fs.writeFileSync(fileOf(index), Buffer.from(data, 'base64')));
};

const makeFilm = async (url) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'null-ai-film-'));
  let total = Infinity;
  let next = 0;
  // Four browsers draw side by side, a dozen pictures at a time.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      const browser = await openBrowser();
      const page = await openPage(browser, `${url}/film.html`);
      total = Math.round((await page.evaluate(() => window.TOTAL)) * FPS);
      while (next < total) {
        const first = next;
        next += 12;
        const frames = Array.from({ length: Math.min(12, total - first) }, (_, index) => first + index);
        await drawMoments(
          page,
          frames.map((frame) => frame / FPS),
          (index) => path.join(folder, `${String(frames[index]).padStart(5, '0')}.png`),
        );
      }
      await browser.close();
    }),
  );
  const input = ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(folder, '%05d.png')];
  await Promise.all([
    run('ffmpeg', [
      ...input,
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '15',
      '-pix_fmt',
      'yuv420p',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-colorspace',
      'bt709',
      '-movflags',
      '+faststart',
      path.join(IMAGES, 'null-ai-trailer.mp4'),
    ]),
    // 1200 pixels keep the cells of the film on whole pixels.
    run('ffmpeg', [
      ...input,
      '-vf',
      'fps=15,scale=1200:-1:flags=area',
      '-c:v',
      'libwebp_anim',
      '-lossless',
      '0',
      '-q:v',
      '72',
      '-compression_level',
      '5',
      '-preset',
      'drawing',
      '-loop',
      '0',
      path.join(IMAGES, 'null-ai-trailer.webp'),
    ]),
  ]);
  fs.rmSync(folder, { recursive: true });
};

const makePictures = async (url) => {
  const browser = await openBrowser();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'null-ai-pictures-'));
  const files = {
    plans: 'plans.webp',
    finds: 'finds.webp',
    proves: 'proves.webp',
    writes: 'writes.webp',
    workbench: 'workbench.webp',
    tools: 'tools.webp',
    social: 'social-preview.png',
  };
  await Promise.all([
    ...Object.entries(files).map(async ([name, file]) => {
      const page = await openPage(browser, `${url}/posters.html`);
      const drawn = path.join(folder, `${name}.png`);
      const data = await page.evaluate((picture) => window.draw(picture), name);
      fs.writeFileSync(drawn, Buffer.from(data.split(',')[1], 'base64'));
      // The same pixels, in a file as small as it gets.
      const packing = file.endsWith('.webp')
        ? ['-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', '-quality', '100']
        : [];
      await run('ffmpeg', ['-loglevel', 'error', '-y', '-i', drawn, ...packing, path.join(IMAGES, file)]);
    }),
    run('python3', [path.join(HERE, 'banner.py'), path.join(IMAGES, 'banner.svg')]),
    run('python3', [path.join(HERE, 'architecture.py'), path.join(IMAGES, 'architecture.svg')]),
  ]);
  await browser.close();
  fs.rmSync(folder, { recursive: true });
};

const makeStill = async (url, moment) => {
  const browser = await openBrowser();
  const file = path.join(os.tmpdir(), `null-ai-film-${moment}.png`);
  await drawMoments(await openPage(browser, `${url}/film.html`), [moment], () => file);
  await browser.close();
  console.log(file);
};

(async () => {
  const [what = 'everything', moment] = process.argv.slice(2);
  const server = await serve();
  if (what === 'play') return console.log(`${server.url}/film.html?play`);
  try {
    if (what === 'still') await makeStill(server.url, Number(moment));
    if (what === 'film' || what === 'everything') await makeFilm(server.url);
    if (what === 'pictures' || what === 'everything') await makePictures(server.url);
  } finally {
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
