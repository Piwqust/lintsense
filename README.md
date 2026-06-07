# LintSense

A Figma plugin that scans a page, extracts its **colors and typography**, and turns
them into a ready-to-use **design system** — Figma variables + color/text styles —
with optional AI assistance. It clusters near-duplicates, names tokens by *purpose*
(not just size), and can rebind existing layers to the new tokens.

> **Status:** feature-complete and unit-tested (`npm test`, 80+ pure-logic checks).
> The full pipeline runs; the in-Figma write paths (variable/style creation and
> layer rebinding) work against a real document but are still being hardened —
> see [Limitations](#limitations).

## What it does

1. **Scan** a whole page, the current selection, or the whole file (hidden layers skipped).
2. **Review** the extracted palette (grouped into hue ramps) and type specimens, with
   suggested merges for near-duplicates. **Tap a color to mark it as your brand.**
3. **Generate** the system two ways:
   - **Copy-paste AI** — copy a compact prompt into any AI chat, paste the JSON back.
     No API key, no network access.
   - **Instant draft** — a deterministic, no-AI generator.
4. **Refine** — rename tokens, **repoint or swap** which color each semantic role uses,
   and curate **merge suggestions** (recommended vs optional, fully reversible).
5. **Apply** — creates a two-collection system and (optionally) rebinds page layers:
   - **Primitives** (hidden) — raw colors on a Tailwind 50–950 scale + typography axes.
   - **Semantic** (published) — role-named aliases (`brand/primary`, `text/default`, …)
     and text styles, with a role for *every* color.
6. **Export** the system as [DTCG](https://www.designtokens.org/) JSON.

### Highlights

- **Brand color is yours to choose** — pick it in Review; both generators honor it.
- **Purpose-based naming** — uses the component/frame a token lives in, so an input's
  text becomes `body/*`, not `heading/*`.
- **Opacity-aware** — the same hue at different opacities becomes distinct tokens
  (`neutral/1000` + `neutral/1000-a60`).
- **Style-safe rebinding** — layers using a paint *style* keep it; the style is bound
  to a variable instead of being detached. Remote/library styles are left untouched.
- **Font-safe** — never silently merges across font family/weight/italic, and resolves
  weights to whatever variant you actually have installed.

## Quick start

```bash
npm install
npm run build            # → dist/code.js + dist/ui.html
```

Then in Figma desktop: **Plugins → Development → Import plugin from manifest…** and
select `manifest.json`. Run **LintSense** from **Plugins → Development**.

## Develop

```bash
npm run watch       # rebuild on change (inline sourcemaps; production builds minify)
npm run typecheck   # tsc --noEmit
npm run lint        # eslint (flat config) + react-hooks rules
npm run format      # prettier --write
npm test            # pure-logic checks (no Figma APIs)
```

`build.mjs` bundles both contexts with esbuild and inlines the UI bundle into a single
`dist/ui.html` (Figma's iframe can't load external scripts). CI (`.github/workflows/ci.yml`)
runs typecheck, lint, test, and build on every push/PR.

## Publishing

`manifest.json` uses the local development id `lintsense-dev-0001`. When you submit to the
Figma Community, Figma assigns the real plugin id — update `manifest.json` (and bump
`version` in `package.json`) at that point. The current build makes no network requests
(`networkAccess: none`); adding an API/local AI backend later must declare its domains there.

## Architecture

A standard Figma two-context plugin:

- **Sandbox** (`src/code.ts` router; `src/sandbox/extract.ts`, `src/sandbox/apply.ts`) —
  the only context with `figma.*`. Traverses the page and writes variables/styles.
- **UI iframe** (`src/ui.tsx` + `src/ui/`) — React app: review/refine UX, prompt
  building, clipboard. No `figma` access.

They communicate over `postMessage`; the contract is in `src/shared/messages.ts`.
All value logic lives in `src/core/*` (pure, unit-tested): color math (OKLCH/CIEDE2000),
clustering, the heuristic generator, prompt build/parse, merge application, DTCG export.

### Source map

| Path | Role |
| --- | --- |
| `src/code.ts` | sandbox message router |
| `src/sandbox/extract.ts` | page → `Inventory` (colors + typography + context) |
| `src/sandbox/apply.ts` | `DesignSystem` → variables, styles, layer rebinding |
| `src/core/color.ts` | hex→OKLCH, hex→Lab, CIEDE2000, WCAG contrast |
| `src/core/cluster.ts` | union-find merge grouping |
| `src/core/heuristic.ts` | no-AI design-system generator |
| `src/core/prompt.ts` | AI prompt builder + response parser/validator |
| `src/core/merge.ts` | deterministic, reversible merge-suggestion application |
| `src/core/export.ts` | DTCG token export |
| `src/ui.tsx`, `src/ui/` | React app + components + i18n (EN/RU) |
| `src/shared/{types,messages}.ts` | shared contracts |
| `test/sanity.ts` | pure-logic checks (`npm test`) |

## Limitations

- **v1 scope:** color + typography only (no spacing/radii/effects yet); single mode
  (no light/dark); gradients are intentionally not tokenized.
- **AI backends:** only copy-paste is live; direct API and local (Ollama/LM Studio)
  backends are stubbed for a later version.
- The live in-Figma apply (variable/style writes + rebinding) has been run against real
  files and hardened against the errors found, but isn't covered by automated tests
  (the pure logic is).

## License

[MIT](LICENSE) © Piwqust
