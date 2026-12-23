# The trailer, as code

The trailer and all pictures of the [README](../../README.md) are drawn by the files in this folder. No video editor, no image generator. Change a word or a moment, run one command, and everything is new.

```sh
npm ci
pip install fonttools brotli
node docs/film/make.cjs
```

It needs Google Chrome (or `CHROME_PATH`), ffmpeg and Python 3, and takes about a minute. `make.cjs film` draws only the trailer, `make.cjs pictures` only the pictures, and `make.cjs still 3.9` a single moment. `make.cjs play` prints an address where the film plays while you work on it.

| File | What it draws |
| :--- | :--- |
| `film.js` | The trailer. `T` at the top holds the time of every beat, and `window.renderAt(seconds)` draws any moment, always the same |
| `posters.js` | The four steps, the app in both themes, the board of tools, and the preview that a link to the repository shows |
| `banner.py`, `architecture.py` | The two animated SVG files |
| `font.json` | The letters, five cells wide and seven high |
| `screens/` | The app and a report, with example data. The `.json` files say where the lines of text are, so that they can appear as if they were being written |

One rule holds it together: everything is a cell that is on or off, on one grid of 40 pixels, and one yellow square leads from each picture to the next.
