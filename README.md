# LintSense

A Figma plugin that scans a page, extracts its **colors and typography**, and turns
them into a ready-to-use **design system** — Figma variables + color/text styles —
with optional AI assistance. It clusters near-duplicates, names tokens by _purpose_
(not just size), and can rebind existing layers to the new tokens.

> **Status (v3 development branch):** provider matrix, reversible merge intelligence,
> token health, and local snapshots are implemented and covered by the automated
> suite. The in-Figma write paths and live provider calls still require the documented
> human walkthrough before release verification.
> See [Limitations](#limitations).

## What it does

1. **Scan** a whole page, the current selection, or the whole file (hidden layers skipped).
2. **Review** the extracted palette (grouped into hue ramps) and type specimens, with
   suggested merges for near-duplicates. **Tap a color to mark it as your brand.**
3. **Generate** the system three ways:
   - **Live AI** — generate in-plugin with **Anthropic** (your API key), **Ollama**
     on `localhost:11434`, or **LM Studio** on `localhost:1234`. No copy-paste round trip.
   - **Copy-paste AI** — copy a compact prompt into any AI chat, paste the JSON back.
     No API key, no network access — always works.
   - **Instant draft** — a deterministic, no-AI generator.
4. **Refine** — rename tokens (or pick from **context-aware name ideas** per token),
   **repoint or swap** which color each semantic role uses, curate **merge suggestions**
   (recommended vs optional, fully reversible), and pick a **theme**: a single mode, or an
   auto-derived **Light + Dark** pair you can edit per mode. The global **naming scale +
   neutral family** live in Settings.
5. **Apply** — creates a two-collection system and (optionally) rebinds page layers:
   - **Primitives** (hidden) — raw colors on a Tailwind 50–950 scale + typography axes.
   - **Semantic** (published) — role-named aliases (`brand/primary`, `text/default`, …)
     and text styles, with a role for _every_ color. With Light + Dark, the Semantic
     collection gets both modes; each role resolves to a different primitive per mode.
6. **Export** the system as [DTCG](https://www.designtokens.org/) JSON.
7. **Audit health** in Refine and Done with separate coverage, naming, contrast, and
   drift metrics rather than an opaque composite score.
8. **Track versions** by explicitly saving up to 10 local snapshots and comparing
   added, removed, renamed, value-changed, and alias-changed tokens.

### Highlights

- **Light + Dark in one pass** — auto-derives a dark theme by mirroring neutral
  lightness steps (light canvas → dark canvas, dark text → light text) while keeping
  brand/feedback hues constant. Editable per mode; degrades to Light-only if your
  Figma plan caps variable modes.
- **Live AI, bring-your-own-key** — generate in-plugin with Anthropic or Local
  directly, or use hosted providers through the fixed loopback relay. Credentials
  stay only in the open plugin session and are never persisted.
- **Brand color is yours to choose** — pick it in Review; both generators honor it.
- **Purpose-based naming** — reads the component, the layer's own name, and the frame a
  token lives in, so an input's text becomes `body/*` not `heading/*`, an "Error" layer's
  color becomes `feedback/danger`, a CTA becomes `brand/*`.
- **Names your way** — a global naming preset (color scale **Tailwind 50–950 / numeric
  100–900 / radix 1–12** and a neutral family **neutral·gray·slate·zinc·stone**), plus a
  per-token **name picker** in Refine that offers context-aware alternatives (e.g.
  `brand/primary · action/primary · accent/primary`, or `blue/500 · indigo/500`).
- **Opacity-aware** — the same hue at different opacities becomes distinct tokens
  (`neutral/1000` + `neutral/1000-a60`).
- **Style-safe rebinding** — layers using a paint _style_ keep it; the style is bound
  to a variable instead of being detached. Remote/library styles are left untouched.
- **Font-safe** — never silently merges across font family/weight/italic, and resolves
  weights to whatever variant you actually have installed.
- **Reversible merge review** — each suggestion shows rationale, structural impact,
  conflicts, and read-only document-binding estimates before Apply. Any active
  suggestion can be undone through deterministic replay.
- **Local change history** — snapshots remain in Figma `clientStorage`; saving is
  explicit, retention is capped at 10, and no cloud service is involved.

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

## AI backends & network access

Figma plugin iframes run with a `null` origin and Figma does **not** proxy requests, so an
upstream must either allow null-origin CORS or be reached through a local relay. The
Generate step gives you three classes of provider:

| Provider                                                                 | Reach                                                                           | Requires           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------ |
| **Copy-paste**                                                           | none (browser → clipboard → any chat → back)                                    | —                  |
| **Anthropic**                                                            | direct — uses the documented `anthropic-dangerous-direct-browser-access` header | your Anthropic key |
| **Local (OpenAI-compatible)**                                            | direct — Ollama on `localhost:11434` or LM Studio on `localhost:1234`           | server + model     |
| **OpenAI · Cerebras · Gemini · Groq · xAI Grok · DeepSeek · OpenRouter** | fixed **LintSense relay** at `http://localhost:8787`                            | your provider key  |

### CORS / hosted providers — the relay

Hosted providers refuse null-origin requests on the CORS preflight, so LintSense ships a
tiny zero-dep Node relay in [`relay/`](relay/README.md). Run it once and the plugin can
call any hosted provider through `http://localhost:8787`:

```bash
node relay/index.js
```

Then in the plugin: **Generate → pick a hosted provider → Generate.**
The relay binds loopback only, validates provider-specific upstreams, never logs request
bodies or headers, and redacts upstream error bodies. See
[`relay/README.md`](relay/README.md) for the full security posture.

The relay address, port, and upstream provider endpoints are fixed. The **Local** provider
supports only the two loopback origins already listed in `manifest.json`.

### Local servers — CORS tips

| Server    | How to enable CORS                |
| --------- | --------------------------------- |
| Ollama    | `OLLAMA_ORIGINS="*" ollama serve` |
| LM Studio | Server tab → toggle "CORS" on     |

### Network allowlist

`manifest.json` allowlists only direct plugin destinations: Anthropic, the fixed relay,
and the supported Local development ports. Hosted upstream domains are owned by the relay
contract and are not Figma plugin permissions. All AI is opt-in; Copy-paste and Instant
Draft make no network requests.

## Publishing

`manifest.json` uses the local development id `lintsense-dev-0001`. When you submit to the
Figma Community, Figma assigns the real plugin id — update `manifest.json` at that point.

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

| Path                             | Role                                                                        |
| -------------------------------- | --------------------------------------------------------------------------- |
| `src/code.ts`                    | sandbox message router                                                      |
| `src/sandbox/extract.ts`         | page → `Inventory` (colors + typography + context)                          |
| `src/sandbox/apply.ts`           | `DesignSystem` → variables, styles, layer rebinding                         |
| `src/core/color.ts`              | hex→OKLCH, hex→Lab, CIEDE2000, WCAG contrast                                |
| `src/core/cluster.ts`            | union-find merge grouping                                                   |
| `src/core/heuristic.ts`          | no-AI design-system generator                                               |
| `src/core/prompt.ts`             | AI prompt builder + response parser/validator                               |
| `src/core/ai.ts`                 | live-AI request builders + response extractors (pure)                       |
| `src/core/naming.ts`             | naming presets (scales + neutral family) + per-token name candidates (pure) |
| `src/core/modes.ts`              | auto-derive a Dark mode from a single-mode system (pure)                    |
| `src/core/merge.ts`              | deterministic, reversible merge-suggestion application                      |
| `src/core/audit.ts`              | token-health metrics and grouped findings                                    |
| `src/core/snapshot.ts`           | local snapshot validation, retention, and deterministic diffs                |
| `src/core/export.ts`             | DTCG token export                                                           |
| `src/ui/aiClient.ts`             | live-AI `fetch` + error/CORS mapping                                        |
| `src/ui.tsx`, `src/ui/`          | React app + components + i18n (EN/RU)                                       |
| `src/shared/{types,messages}.ts` | shared contracts                                                            |
| `test/sanity.ts`                 | pure-logic checks (`npm test`)                                              |

## Limitations

- **Scope:** color + typography (no spacing/radii/effects yet); gradients are
  intentionally not tokenized.
- **Theme modes:** Light + Dark only (no >2 modes / brand theming). Dark is auto-derived
  and editable. Adding a second mode needs a Figma plan that allows multiple variable
  modes (Starter is capped at one) — LintSense degrades to Light-only with a message.
  DTCG export currently emits the Light mode.
- **AI backends:** Anthropic and Local are direct. OpenAI, Cerebras, Gemini, Groq,
  xAI, DeepSeek, and OpenRouter require the bundled fixed loopback relay (see
  [AI backends & network access](#ai-backends--network-access)).
- The live in-Figma apply (variable/style writes, rebinding, multi-mode writes) and the
  live `fetch` calls run against real files but aren't covered by automated tests (the
  pure logic includes request builders, response extractors, merge replay, health
  metrics, and snapshot storage/diffs).
- Snapshot history is local to the current Figma installation, capped at 10, and is not
  a cloud backup or restore mechanism.

## License

[MIT](LICENSE) © Piwqust
