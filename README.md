<div align="center">

# LintSense

### A focused design-system manager for Figma

Turn scattered colors and typography into a compact, reusable system of
**color Variables** and **literal Text Styles**.

[![CI](https://github.com/Piwqust/lintsense/actions/workflows/ci.yml/badge.svg)](https://github.com/Piwqust/lintsense/actions/workflows/ci.yml)
[![Figma Plugin](https://img.shields.io/badge/Figma-plugin-F24E1E?logo=figma&logoColor=white)](manifest.json)
[![Node.js 20](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-111827.svg)](LICENSE)

[Quick start](#quick-start) · [How it works](#how-it-works) ·
[AI options](#ai-options) · [Architecture](#architecture) ·
[Changelog](CHANGELOG.md)

</div>

---

## The short version

LintSense scans a Figma file, finds repeated colors and text treatments, and
helps a designer turn them into a smaller, safer design system.

It is deliberately opinionated:

| Domain | What LintSense creates |
| --- | --- |
| Color | Primitive and semantic Figma Variables, including Light and Dark modes |
| Typography | Figma Text Styles with literal font values |
| Spacing and radius | Nothing |
| Shadows, effects, gradients | Nothing |

Typography stays where designers actually use it: inside Text Styles. LintSense
does **not** create Variables for font family, weight, size, line height, or
letter spacing.

> The core workflow is deterministic and works without AI. AI is an optional
> reviewer for ambiguous naming decisions, never the authority that writes to
> the document.

## Why LintSense

Design systems usually do not collapse because a team lacks tokens. They
collapse because tokens multiply faster than anyone can understand them.

LintSense is built around a different goal:

> Coverage should grow faster than the number of managed colors and Text Styles.

That means the plugin favors reuse, explains conflicts, limits uncontrolled
growth, and shows only new drift after a system has been approved.

## How it works

```mermaid
flowchart LR
    A["Scan the Figma file"] --> B["Normalize colors and typography"]
    B --> C["Build a compact local draft"]
    C --> D["Review deviations and ambiguity"]
    D --> E["Preview document impact"]
    E --> F["Apply Variables and Text Styles"]
    F --> G["Save an approved snapshot"]
    G --> H["Report only new drift next time"]
```

### 1. Scan

Scan the current selection, page, or file. Hidden layers are skipped. LintSense
collects colors, opacity, typography, usage counts, context, bindings, local
Variables, and local Text Styles.

Large scans can be cancelled. A cancelled or stale result never replaces the
last valid inventory.

### 2. Build

The local engine clusters compatible values, preserves meaningful differences,
and creates a draft immediately. No account, API key, or model is required.

### 3. Review

The Refine workspace combines:

- token health and coverage;
- growth-policy findings;
- a Deviation Inbox;
- existing-library reconciliation;
- reversible merge suggestions;
- compact AI review for ambiguous semantic roles;
- changes since the latest approved snapshot.

### 4. Apply

Before writing anything, LintSense shows the expected impact. Apply then:

- creates or reuses color Variables;
- creates or reuses literal Text Styles;
- preserves same-named user-owned items;
- gives managed conflicts stable `/lintsense` names;
- optionally rebinds layers and local paint styles;
- reports separate writing and rebinding progress.

### 5. Maintain

Save an explicit local snapshot after approval. The next scan compares the
current file with that baseline and highlights only new or changed raw values,
token-count trends, and policy exceptions.

## Core capabilities

### Compact color system

- Primitive color Variables arranged into predictable scales.
- Semantic aliases such as `brand/primary`, `text/default`, and
  `background/canvas`.
- Light and Dark modes in one semantic collection.
- Opacity-aware tokens: an opaque color and its 60% version stay distinct.
- WCAG contrast checks for semantic text roles.
- DTCG export with semantic color aliases.

### Typography without Variable sprawl

- Literal Figma Text Styles.
- Font family, style, weight, size, line height, letter spacing, case, and
  decoration are preserved.
- Consolidation never crosses incompatible family, weight, italic, case, or
  decoration boundaries.
- Near-size suggestions remain reversible and are accepted only when their
  typography structure is compatible.
- DTCG typography exports literal values without `primitive.font.*` aliases.

### Deviation Inbox

The Inbox turns repeated scans into a manageable review queue:

- uncovered colors and text treatments;
- unbound layers;
- duplicate or unsupported semantic roles;
- unused LintSense-managed items;
- missing Dark-mode targets;
- policy-limit warnings.

Each item includes evidence and impact. A designer can accept, map, merge,
review, ignore, or approve a reasoned exception. Ignored items return only when
their evidence changes.

### Existing-system reconciliation

LintSense manages the library that is already in the file instead of blindly
creating another one.

- Exact compatible user-owned items may be reused without modification.
- Same-named user-owned conflicts are never overwritten.
- Existing LintSense-managed items are reused by canonical identity.
- Repeated Apply does not create suffix chains.
- Managed items missing from the new draft are marked deprecated, not deleted.

### Controlled growth

Projects can set explicit limits for:

- primitive colors;
- semantic color roles;
- steps inside a color family;
- Text Styles;
- allowed semantic vocabulary.

Limits create findings, not destructive actions. Exceptions require a written
reason and affect only the matching policy finding.

### Safe cleanup

Old typography Variables can be removed only through a separate cleanup flow:

1. preview candidates;
2. enable explicit confirmation;
3. run cleanup;
4. inspect removed, skipped, and failed counts.

Cleanup accepts only Variables carrying both a LintSense marker and a known
legacy `font/*` prefix. Similar user-owned Variables are outside its scope.

## AI options

AI is optional and intentionally narrow. The recommended lightweight paths are:

| Path | Network | Best use |
| --- | --- | --- |
| Instant Draft | None | Full deterministic workflow |
| Copy-paste | None from the plugin | Review with any available chat model |
| Local OpenAI-compatible | Loopback only | GPT-OSS 120B, Ollama, or LM Studio |

The compact reviewer sends only unresolved semantic clusters, up to two short
context samples, usage counts, and an allowlist of valid targets. It does not
send the full document or the typography inventory.

Responses pass a shared parser and deterministic validator. Invented roles,
duplicate decisions, invalid confidence values, and unsafe actions are rejected.
Unchanged decisions are cached by fingerprint.

LintSense also retains the existing optional provider integrations:

| Provider | Connection |
| --- | --- |
| Anthropic | Direct opt-in request |
| OpenAI, Cerebras, Gemini, Groq, xAI, DeepSeek, OpenRouter | Bundled fixed loopback relay |
| Ollama | `http://localhost:11434` |
| LM Studio | `http://localhost:1234` |

Credentials live only in the open plugin session. Hosted providers use the
zero-dependency relay described in [`relay/README.md`](relay/README.md).

## Quick start

### Requirements

- Node.js 20
- Figma Desktop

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

### Development

```bash
npm run watch
```

The watcher rebuilds the sandbox and UI bundle. Reload the development plugin in
Figma after a change.

## Quality checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

CI runs type checking, linting, tests, and a production build for every pull
request. Pure logic is covered outside Figma; document-writing behavior still
requires the disposable-file walkthrough before release approval.

## Architecture

LintSense uses Figma's standard two-context plugin model.

```mermaid
flowchart TB
    subgraph Figma["Figma sandbox"]
        Router["src/code.ts"]
        Extract["Inventory extraction"]
        Apply["Variables, styles, rebinding"]
        Cleanup["Confirmed legacy cleanup"]
    end

    subgraph UI["React UI iframe"]
        Review["Review and Refine"]
        Inbox["Deviation Inbox"]
        AI["Optional AI client"]
        History["Snapshots and drift"]
    end

    subgraph Core["Pure TypeScript core"]
        Normalize["Clustering and normalization"]
        Policy["Policy and reconciliation"]
        Merge["Merge safety and replay"]
        Export["Audit, snapshots, DTCG export"]
    end

    Figma <--> |"typed postMessage contract"| UI
    UI --> Core
    Figma --> Core
```

| Path | Responsibility |
| --- | --- |
| `src/code.ts` | Sandbox message router |
| `src/sandbox/extract.ts` | Figma document to normalized inventory |
| `src/sandbox/apply.ts` | Variables, Text Styles, and layer rebinding |
| `src/sandbox/cleanup.ts` | Confirmed legacy typography cleanup |
| `src/core/deviations.ts` | Unified Deviation Inbox |
| `src/core/library.ts` | Existing-library reconciliation |
| `src/core/continuous.ts` | Snapshot baseline and delta-only drift |
| `src/core/policy.ts` | Growth budgets and reasoned exceptions |
| `src/core/aiReview.ts` | Compact allowlisted AI review |
| `src/core/merge.ts` | Deterministic merge preview, apply, and undo |
| `src/core/snapshot.ts` | Local history, retention, and diffs |
| `src/core/export.ts` | DTCG export |
| `src/ui.tsx` | Main React workflow |
| `src/shared/` | Shared types and message contracts |
| `test/sanity.ts` | Pure-logic regression suite |

## Safety model

| Risk | Protection |
| --- | --- |
| User-owned Variable or style overwritten | Ownership and compatibility checks before reuse |
| Duplicate managed items after reapply | Stable canonical markers and deterministic conflict names |
| AI invents a token | Allowlisted targets and schema validation |
| Cancelled scan replaces valid state | Generation IDs and stale-result rejection |
| Cleanup removes user data | Marker + legacy-prefix checks, preview, confirmation, revalidation |
| Token system grows silently | Budgets, vocabulary checks, Inbox findings, snapshot trends |
| Credentials leak into storage | Session-only provider credentials |

## Current status

The Design System Manager implementation and automated verification are
complete on the feature branch. The remaining release gate is the documented
manual walkthrough in a disposable Figma file:

- [`features/07-design-system-manager-fast-core.md`](features/07-design-system-manager-fast-core.md)
- [`docs/walkthroughs/feature-07-design-system-manager-fast-core.md`](docs/walkthroughs/feature-07-design-system-manager-fast-core.md)
- [`CHANGELOG.md`](CHANGELOG.md)

## Known limits

- Only color and typography are managed.
- Gradients are scanned for color evidence but are not published as gradient
  tokens.
- Theme support is Light and Dark; Figma plans limited to one mode fall back to
  Light only.
- DTCG export currently emits the Light semantic mode.
- Snapshot history is local to the current Figma installation, capped at ten,
  and is not a cloud backup.
- Real Figma writes and live provider calls cannot be fully covered by the
  pure-logic test suite.

## License

Released under the [MIT License](LICENSE).

<div align="center">

Built for designers who want fewer tokens, clearer decisions, and a system that
stays understandable after the first cleanup.

</div>
