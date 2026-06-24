<div align="center">

# LintSense

### Turn a Figma file's colors and type into a real design system — with AI

Scan a selection, page, or file. Let an AI name it, group it, and make the
calls. Read a plain-language verdict, preview the impact, and apply it as
**color Variables** and **literal Text Styles**.

[![CI](https://github.com/Piwqust/lintsense/actions/workflows/ci.yml/badge.svg)](https://github.com/Piwqust/lintsense/actions/workflows/ci.yml)
[![Figma Plugin](https://img.shields.io/badge/Figma-plugin-F24E1E?logo=figma&logoColor=white)](manifest.json)
[![Node.js 20](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-111827.svg)](LICENSE)

[**Quick start**](#quick-start) · [How it works](#how-it-works) ·
[AI paths](#ai-paths) · [Project layout](#project-layout) ·
[Safety](#safety) · [Docs](#docs)

</div>

---

## What it does

LintSense reads the raw colors and text styles already in your Figma file and
turns them into a finished, named design system. An AI makes the design
decisions — names, semantic roles, light/dark values, and safe merges — and you
stay in control: every decision is shown with its reasoning, previewed against
the document, and only written when you press **Apply**.

It is deliberately focused. LintSense is a short specialist engagement, not a
sprawling design-system manager.

| LintSense creates | LintSense leaves alone |
| --- | --- |
| Color **Variables** — primitive scales + semantic roles, Light & Dark, opacity-aware | Spacing, radius, shadows, effects, gradient tokens |
| Literal **Text Styles** — family, weight, size, line height, spacing, case | Variables for font family, weight, or size |
| | Your own existing Variables and styles |

> Colors live in Variables. Typography lives in Text Styles. LintSense never
> creates Variables for fonts, spacing, or radii — and never touches items you
> own.

## How it works

A single linear flow, four steps:

```mermaid
flowchart LR
    A["1 · Scan"] --> B["2 · Consult AI"]
    B --> C["3 · Review"]
    C --> D["4 · Apply"]
```

### 1 · Scan

Pick a **selection**, the current **page**, or the whole **file**. LintSense
collects every color and text treatment with usage counts and context. Hidden
layers are skipped, large scans can be cancelled, and a stale scan never
replaces a newer one.

### 2 · Consult AI

LintSense builds a compact prompt from the scan and hands it to an AI to produce
one design system. Two paths, [described below](#ai-paths) — both run the reply
through the **same strict parser**, so a verdict is only ever built from
validated data.

### 3 · Review

Read the verdict in plain language: the proposed palette and type, every merge
with its **reason and confidence**, and a dry-run of exactly what will change in
the document. Toggle any merge off or rename a role — the change is reversible
and re-previews instantly, working from an immutable validated base.

### 4 · Apply

Nothing is written until you apply. Then LintSense:

- creates or **reuses** matching LintSense-managed Variables and Text Styles;
- optionally **rebinds** matching layers to the surviving token;
- leaves user-owned items and unrelated content untouched; and
- reports exactly what it created, reused, and rebound.

## AI paths

AI is required — it makes the design decisions — but how it runs is up to you.
Both paths share one validation boundary, so an invalid or invented reply can
never reach Review or Apply.

| Path | Network | Best for |
| --- | --- | --- |
| **Copy & paste** | None from the plugin | Any chat model you already use — copy the prompt, paste the reply |
| **Cerebras** | Loopback relay only | A live, in-plugin generation |

- **Copy & paste** asks for no key and makes no network request. LintSense
  copies a ready-made prompt; you paste the model's JSON reply back in.
- **Cerebras** runs a live generation through the bundled loopback relay. Start
  it with `node relay/index.js` from the repo before generating.

Your API key lives **only in the open plugin session** — it is never saved,
logged, exported, or sent anywhere but the provider through the local relay.
The request/parse/error contract is provider-agnostic, so additional providers
can be added behind the same boundary. See [`relay/README.md`](relay/README.md)
for the relay's allowlisted, zero-dependency design.

## Quick start

### Requirements

- **Node.js 20**
- **Figma Desktop**

### Build

```bash
npm install
npm run build
```

### Load in Figma

1. Open Figma Desktop.
2. Go to **Plugins → Development → Import plugin from manifest…**
3. Select [`manifest.json`](manifest.json).
4. Run **LintSense** from **Plugins → Development**.

### Develop

```bash
npm run watch          # rebuild dist/ui.html + dist/code.js on change
node relay/index.js    # optional: only for the live Cerebras path
```

Reload the development plugin in Figma after each rebuild.

## Quality checks

```bash
npm run typecheck      # tsc --noEmit, strict
npm run lint           # eslint
npm run format:check   # prettier
npm test               # pure-logic regression suite
npm run build          # production bundle
```

CI runs all of these on every pull request. Pure logic is fully covered outside
Figma; behavior that writes to a real document is verified through the
[disposable-file walkthrough](docs/walkthroughs/v3-ai-native.md) before release.

## Project layout

LintSense uses Figma's two-context model: a sandbox with `figma` access and a
sandboxed React UI that talks to it over a typed `postMessage` contract.

```mermaid
flowchart TB
    subgraph Sandbox["Figma sandbox · src/code.ts"]
        Extract["extract — document → inventory"]
        Apply["apply — Variables, styles, rebinding"]
    end
    subgraph UI["React UI · src/v3"]
        Phases["Scan · Consult · Review · Apply"]
        AIc["AI client + strict parser"]
    end
    subgraph Core["Pure core · src/core"]
        Logic["color · cluster · merge · naming · prompt"]
    end
    UI <-->|"typed postMessage"| Sandbox
    UI --> Core
    Sandbox --> Core
```

| Path | Responsibility |
| --- | --- |
| `src/code.ts` | Sandbox entry — the only context with `figma` access; routes messages |
| `src/sandbox/extract.ts` | Figma document → normalized inventory |
| `src/sandbox/apply.ts` | Create/reuse Variables & Text Styles, rebind layers, preview impact |
| `src/core/color.ts` | OKLCH conversion, ΔE2000 distance, WCAG contrast |
| `src/core/cluster.ts` · `normalize.ts` | Perceptual clustering and normalization |
| `src/core/heuristic.ts` · `naming.ts` | Deterministic baseline system and token naming |
| `src/core/merge.ts` | Reversible merge replay + system fingerprinting |
| `src/core/prompt.ts` · `validate.ts` | Prompt builder, strict `parseSystem`, name validation |
| `src/core/ai.ts` | Provider request builders/extractors + relay transport |
| `src/shared/` | Shared types and the typed message contract |
| `src/ui.tsx` → `src/v3/` | UI iframe entry and the four-phase app |
| `src/v3/phases/` | Scan · Consult · Verdict (Review) · Apply · Settings |
| `src/v3/state/` · `ai/` | Per-phase state with stale-result guards; prompt/parse/refine/Cerebras |
| `relay/` | Zero-dependency loopback relay for hosted providers |
| `test/` | Pure-logic regression suite (`sanity.ts` + `v3-*.ts`) |

## Safety

| Risk | Protection |
| --- | --- |
| A user-owned Variable or style is overwritten | Ownership + compatibility checks before any reuse |
| The AI invents a token or role | Strict schema parser + allowlisted targets; invalid replies are rejected |
| A credential leaks into storage | Keys live only in session memory — never persisted, logged, or messaged |
| A cancelled or stale async result lands | Generation / nonce / request-ID / fingerprint guards on every phase |
| The UI reaches the document directly | UI has no `figma` access; all writes go through the sandbox |
| Apply does something you didn't expect | Dry-run preview + explicit Apply gate; writes seal once Apply begins |

## Docs

- [Product brief](docs/project/brief.md) — what V3 is and isn't
- [Implementation plan](docs/project/ai-native-rebuild-plan.md)
- [Decision log](docs/project/decision-log.md)
- [Disposable-file walkthrough](docs/walkthroughs/v3-ai-native.md) — the manual release gate
- [Changelog](CHANGELOG.md)
- Historical material lives in [`docs/archive/`](docs/archive/)

## Status

The **V3 AI-native** build is feature-complete with all automated checks green
(typecheck, lint, format, pure-logic tests, and production build). The remaining
release gate is the human-operated
[disposable-file Figma walkthrough](docs/walkthroughs/v3-ai-native.md), which
covers real document writes and live provider calls that automated tests cannot.

## License

Released under the [MIT License](LICENSE).

<div align="center">

Built for designers who want fewer tokens, clearer decisions, and a system that
still makes sense after the first cleanup.

</div>
