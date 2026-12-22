# @null-ai/design-tokens

How Null AI looks: its colours, its type, its logo, and the components drawn with them. The web app
(`services/frontend`) uses all of it from source, so there is nothing to build.

| File | What it is |
| --- | --- |
| `base.css` | Colours and type, for the dark and the light theme, and the names Tailwind knows them by |
| `ui-styles.css` | The rules and animations of the components that Tailwind has no class for |
| `src/` | The React components, imported from `@null-ai/design-tokens/ui` |
| `assets/` | The logo as SVG, on dark and on light |

```css
@import "tailwindcss";
@source "../../../packages/design-tokens/src";
@import "@null-ai/design-tokens/base.css";
@import "@null-ai/design-tokens/ui-styles.css";
```

`ThemeProvider` puts `data-theme="dark"` or `"light"` on the page. An element that has its own
`data-theme` keeps that theme, which is how a full-screen moment stays dark on a light page.

## Rules

- **Colours come from `base.css`.** Use `text-muted-foreground` or `var(--ns-border)`, and never a hex
  value or one of Tailwind's greys. A new colour needs a value for both themes.
- **Yellow means one of two things:** something is at work right now, or this is the one action the page
  is about. In the light theme the accent is black.
- **Severity has its own colours** and nothing else uses them for decoration. Each one is readable as text
  on both grounds (contrast 4.5 or more), so check that when you change one.
- **Everything is square and flat.** No rounded corners, shadows or gradients. Lines are one pixel.
- **One animation:** a cell is on or off. Nothing fades in and out, spins or bounces. People who asked their
  computer for less motion get marks that stand still.
- **Inter for what people read, Space Mono for what machines are called:** addresses, versions, commands.
- **Sentence case.** Capitals only for the small labels above a section.
- **Icons** are drawn from cells (`CellIcon`). For a plain arrow or cross, use Lucide.
