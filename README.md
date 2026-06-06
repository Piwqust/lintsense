# LintSense

A Figma plugin that scans a page, extracts its colors and typography, and — with
AI assistance — turns them into a ready-to-use design system: Figma variables and
color/text styles, with suggestions for merging near-duplicate tokens.

## Status

**v1 feature-complete.** Full pipeline implemented and the pure logic is
unit-tested (`npm test`): scan → review extraction & merge suggestions →
generate (AI copy-paste **or** heuristic) → review/rename tokens → apply →
DTCG export. Still needs a real in-Figma run to confirm the UI render and the
variable/style writes against a live document.

## Roadmap (v1)

1. **Scaffold** ✅ — manifest, build, messaging, React shell
2. **Extraction + inventory** ✅ — per-segment typography, color usage roles, samples
3. **Deterministic clustering** ✅ — ΔE2000 < 2.0 colors; type grouping → merge groups
4. **Apply engine** ✅ — variable collection, primitive + semantic-alias variables, paint & text styles
5. **Copy-paste AI layer** ✅ — prompt builder + JSON parse/validate; heuristic no-AI fallback
6. **Review / merge-approval UX** ✅ — Extracted/Merges tabs, token review with rename
7. **DTCG export** ✅ — Design Tokens Community Group JSON

## Source map

- `src/code.ts` — sandbox message router
- `src/sandbox/extract.ts` — page traversal → `Inventory`
- `src/sandbox/apply.ts` — `DesignSystem` → variables + styles
- `src/core/color.ts` — hex→OKLCH, hex→Lab, CIEDE2000
- `src/core/cluster.ts` — union-find merge grouping
- `src/core/heuristic.ts` — no-AI design-system generator
- `src/core/prompt.ts` — AI prompt builder + response parser/validator
- `src/core/export.ts` — DTCG token export
- `src/ui.tsx` — React app (full step flow)
- `src/shared/{types,messages}.ts` — shared contracts
- `test/sanity.ts` — pure-logic checks (`npm test`)

**v1 scope:** color + typography · `category/scale` naming · two-tier
primitive→semantic tokens · single default mode. **Deferred to v2:** light/dark
modes, existing-node rebinding, spacing/radii/effects, API + local AI backends.

## Develop

```bash
npm install
npm run build      # one-off build -> dist/
npm run watch      # rebuild on change
npm run typecheck  # tsc --noEmit
```

## Load in Figma

1. Run a build (`npm run build`) so `dist/code.js` and `dist/ui.html` exist.
2. Figma desktop → **Plugins → Development → Import plugin from manifest…**
3. Select `manifest.json` in this folder.
4. Run **LintSense** from **Plugins → Development**.

## Architecture

Two contexts, as with every Figma plugin:

- **`src/code.ts`** — sandbox. The only context with `figma.*` access. Traverses
  the page and (later) writes variables/styles. No `fetch` / DOM.
- **`src/ui.tsx`** — iframe (React). Owns the review UI, AI calls, and key storage.
  No `figma` access.

They communicate over `postMessage`; the payload contract lives in
`src/shared/messages.ts`. `build.mjs` bundles both with esbuild and inlines the UI
bundle into a single `dist/ui.html` (Figma's iframe can't load external scripts).
