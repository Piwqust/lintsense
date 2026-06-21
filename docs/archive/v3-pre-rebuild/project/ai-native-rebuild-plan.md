# LintSense — AI-native rebuild plan

> Companion to [`v2.5-foundation.md`](./v2.5-foundation.md) (the abstract
> concept). This file is the **actionable build plan**: what we cut, what we
> keep, the UX, the screens, the milestones, and the gates.
>
> Branch: `codex/v3-ai-native`. This document is plan-only; no `src/**` is
> changed by the planning pass.

---

## 0. Locked decisions (from the kickoff)

| Decision | Choice |
| --- | --- |
| Output of the planning pass | **Plan + concept only.** Stop for review before any code. |
| AI dependency | **AI is strictly required.** No offline/deterministic system. Copy-paste *is* the no-key AI path; without AI there is no result. |
| Existing UI code | **True clean slate.** Treat `src/ui2/**` (and any prior surfaces) as gone. Rebuild the interface from scratch against the message contract + the kept substrate. |
| UI/UX reference | `design-taste-frontend` skill (Mobbin MCP not connected in this environment). |

**Product north star:** *scan → ask the AI → read a simple summary → apply a
finished design system.* Four beats, one screen at a time, no manager surface.

---

## 1. Goals and non-goals

**Goals**

- A linear, four-phase flow with no tabs, routes, inbox, or dashboards.
- The AI is the engine: it sets names, scale, roles, light/dark, typography
  tokens, and the merges between near-identical tokens.
- A genuinely *simple* summary: what the system is, what merged into what and
  why, and where in the document it lands — readable in under a minute.
- A finished system the user can accept as-is, with only light optional tweaks.
- Both AI paths first-class: **copy-paste** (no key) and **provider API**
  (session-only key).

**Non-goals (explicitly cut)**

- Offline/deterministic generation, the heuristic builder as a user-facing path.
- Deviation inbox, policy budgets, token-health dashboard, snapshots, continuous
  drift, standalone reconciliation/legacy-cleanup screens, the agent-console
  identity and its perpetual "core" animation.
- Any new scope of tokens (still **colors + typography only**).

---

## 2. Architecture: keep / cut

### 2.1 Keep (the substrate — physics + safety, untouched)

- `src/code.ts`, `src/sandbox/**` — extraction + apply; the only Figma access.
- `src/shared/messages.ts`, `src/shared/types.ts` — the typed seam + data model.
- `src/core/ai.ts` — provider matrix + relay transport + security posture.
- `src/core/prompt.ts` — compact prompt builder (`buildPrompt`). May be trimmed
  to the new flow but reused, not rewritten from zero.
- `src/core/validate.ts` (`parseSystem` / `validateSystem`) — strict
  untrusted-reply validation. **Load-bearing; never bypass.**
- `build.mjs` single-inlined-file pipeline (esbuild → one `dist/ui.html`).

### 2.2 Keep as quiet internals (no UI), evaluate during build

- `src/core/color.ts`, `naming.ts`, `ramp.ts`, `normalize.ts` — useful for
  rendering swatches, validating names, and normalizing the AI's semantic layer
  even though the AI now drives decisions.
- `src/core/export.ts` (DTCG) — small, may be kept behind a single "Export"
  affordance later. Not in the v1 critical path.

### 2.3 Cut (delete with the old UI, or stop calling)

- All of `src/ui2/**` (surfaces, components, styles, state, lib UI glue).
- `src/core/heuristic.ts` as a *primary* path, `cluster.ts`, `deviations.ts`,
  `policy.ts`, `audit.ts`, `reconcile.ts`, `library.ts`, `snapshot.ts`,
  `continuous.ts`, `modes.ts`/`overlay.ts`/`merge.ts`/`aiReview.ts`/`aiMerge.ts`
  **as user-facing machinery.** Some logic (e.g. dark-mode derivation, merge
  replay) may be folded into how we *apply the AI's decisions*; the plan's M2/M3
  decide per-module whether to keep a function or delete the file. Default
  posture: **delete unless a kept path imports it.**
- Retired message handlers (snapshots, merge-impact-as-screen, legacy cleanup)
  and their `PluginSettings` fields once no surface uses them.

> Rule for the executor: a `src/core` file survives only if something on the
> kept critical path (scan → prompt → validate → preview → apply) imports it.
> Everything else goes, and the test suite shrinks to match.

---

## 3. UX design direction (taste-informed)

**Design read:** *a compact Figma plugin panel for designers, with a calm,
confident, editorial-tool language, leaning toward native CSS + a neutral
system-grotesque + restrained motion.* This is product UI, so the taste skill's
landing-page mechanics don't apply, but its discipline does.

**Dials:** `VARIANCE 4 / MOTION 4 / DENSITY 5`. Calm, dense-but-breathing, motion
only where it communicates.

**Principles enforced:**

- **The chrome never competes with the user's palette.** The panel is neutral
  (one cool-grey base) so the scanned swatches are the only saturated color on
  screen. One single locked accent for primary actions and focus.
- **Type:** system-grotesque stack (`ui-sans-serif, "SF Pro Text", "Segoe UI
  Variable", Roboto, system-ui`) for body; the summary headline gets slightly
  tighter tracking and heavier weight for a "finished report" feel. No bundled
  webfont (single-file + size budget); Inter is acceptable as a fallback per the
  skill's tool-UI override, but it is not the design intent.
- **Shape:** one radius scale (8px cards, 6px controls, full-pill nothing). Lock
  it everywhere.
- **Motion (MOTION 4, all reduced-motion-safe):** scan progress bar; a calm,
  single "working" indicator while the AI is consulted (not the old pulsing
  agent core); a 150-200ms reveal when the summary lands. Nothing loops forever.
  Every animation must answer "what does this communicate?" (progress, waiting,
  arrival). Under `prefers-reduced-motion` all collapse to instant.
- **Full state cycles, always:** empty (nothing to scan), loading (scan + AI),
  error (scan failed / no selection / AI unreachable / reply rejected), and the
  happy verdict. Skeletons matching final shape, not spinners, where possible.
- **Dark + light parity** from the start (Figma themes both exist); same
  hierarchy and contrast in both. WCAG AA on all text and controls.
- **Copy rules:** plain functional language; **zero em-dashes** in any visible
  string (use periods, commas, or a spaced hyphen); no "agent"/hype words; one
  label per intent. The summary reads like a colleague's note, not telemetry.

---

## 4. The four phases (screen specs)

One panel, one phase visible at a time, with a slim persistent header (wordmark +
current scope + settings affordance). A back-affordance returns to the previous
phase; a new scan resets to Phase A.

### Phase A — Scan

Pick a scope and go. Live selection count drives the default.

```
┌───────────────────────────────────────┐
│ LintSense                          ⚙   │
├───────────────────────────────────────┤
│  Build a design system from…          │
│                                       │
│  ( ) Current selection   (12 layers)  │
│  (•) This page                        │
│  ( ) Whole file                       │
│                                       │
│            [  Scan  ]                  │
│                                       │
│  Nothing selected? Pick a page or     │
│  file scope above.                    │
└───────────────────────────────────────┘
```

- States: idle; scanning (progress + cancel, fed by `scan-progress`); empty
  result (`empty_selection`/`empty_page`/`empty_file` → friendly guidance, not an
  error); error.
- Honors scan `generation`; cancel bumps it.

### Phase B — Consult the AI

After `inventory` arrives, the user chooses how the AI is reached and runs it.

```
┌───────────────────────────────────────┐
│ ← Scan of "Marketing"   142 colors,   │
│                          18 text       │
├───────────────────────────────────────┤
│  How should the AI build this?        │
│                                       │
│  [ Paste into a chat model ]  (default│
│  [ Use a provider API     ]   if key) │
│                                       │
│  ── Paste path ──────────────────     │
│  1. Copy the prompt     [ Copy ]      │
│  2. Paste the model's reply below:    │
│  ┌─────────────────────────────────┐  │
│  │ (paste here)                    │  │
│  └─────────────────────────────────┘  │
│            [  Build system  ]          │
│                                       │
│  ── Provider path ───────────────     │
│  Provider [Anthropic ▾]  Model [▾]    │
│  API key (this session only) [······] │
│            [  Build system  ]          │
│  ⓘ Hosted providers need the local    │
│    relay running. Anthropic & local   │
│    are direct.                        │
└───────────────────────────────────────┘
```

- Paste path: `buildPrompt(inventory, …)` → copyable prompt; reply textarea →
  `parseSystem` → validated `DesignSystem` or specific per-error feedback.
- Provider path: session-only key; `generateSystem` via `core/ai.ts`; same
  validator. Calling state shows the single calm "working" indicator + cancel.
- Errors are actionable: network/relay/HTTP mapped messages; parse rejections
  list exactly what was wrong (bad name, alias to missing primitive, etc.).

### Phase C — The summary (the centerpiece)

The screen the user actually reads. A specialist's note, top to bottom.

```
┌───────────────────────────────────────┐
│ ← Your design system            ✓ ready│
├───────────────────────────────────────┤
│  A 9-color system with light + dark,   │
│  6 semantic roles, and 5 text styles.  │
│  18 raw colors merged down to 9.       │
│                                       │
│  Palette                              │
│  ▢▢▢▢▢  ▢▢▢▢  ▢▢   (primitive swatches)│
│  brand/ text/ bg/ surface/ border/…   │
│                                       │
│  What I merged            (9 changes)  │
│  • #3B82F6 + #3C84F7 → blue/500        │
│    near-identical, 0.4 ΔE   ·  98%     │
│  • Inter 15/16/17 → body/md            │
│    one body size   ·  92%              │
│  • … (collapsible, full list)         │
│                                       │
│  Where this lands                     │
│  214 fills · 38 text · 6 styles change │
│                                       │
│  Light tweaks (optional)  ▸           │
│                                       │
│            [  Apply to document  ]     │
└───────────────────────────────────────┘
```

- **At a glance:** one or two plain sentences summarizing the system + the
  consolidation win (token-count reduction).
- **Palette + type preview:** real swatches (honor the M8 swatch-render fix:
  block-level fill, inline-block container) and a small type specimen.
- **What I merged:** the AI's consolidations as `from → to` with a one-line
  reason and confidence. Collapsible; the *whole* list is reachable (no hidden
  rows), even if the AI payload was capped.
- **Where this lands:** the `preview` dry-run counts (`PreviewResult`,
  nonce-guarded) so "where/how much" is honest before Apply.
- **Light tweaks (optional, collapsed by default):** rename a role, or toggle a
  single merge off. Applied as a reversible overlay re-derived from the validated
  base. Kept deliberately minimal; the default is "accept."

### Phase D — Apply + done

```
┌───────────────────────────────────────┐
│  Applying…  tokens ▰▰▰▰▱  rebinding ▱  │
│  ────────────────────────────────────  │
│  ✓ Done. 9 variables, 5 styles,        │
│    214 layers rebound.                 │
│            [ Scan again ]   [ Export ] │
└───────────────────────────────────────┘
```

- `apply` with `requestId` + `draftFingerprint`; render `apply-progress` then
  `apply-result`. Seal curation the moment apply begins.
- Done state offers a fresh scan (and optional DTCG export if kept).

---

## 5. State & data flow

- **Validated base + reversible overlay.** The AI reply, once through
  `parseSystem`, is the immutable base `DesignSystem`. Any Phase-C tweak (rename,
  un-merge) composes deterministically on top and re-derives cleanly; never
  mutate the base.
- **Async guards (all kept):** scan `generation`; preview `nonce`; apply
  `requestId` + `draftFingerprint`; settings load-once on mount.
- **Credentials session-only:** provider key held in component state, never sent
  to `save-settings`, never logged.
- **Persisted (non-secret) settings** shrink to what the new flow needs:
  last scope, provider + per-provider model, naming preference (if exposed),
  theme, locale. Everything tied to cut features is removed from `PluginSettings`
  (and `sanitizePersistedSettings` updated).

---

## 6. Module layout (new UI)

```
src/ui.tsx                 # entry: createRoot + message loop + async guards
src/ui2/                   # rebuilt from scratch (old contents deleted)
  app.tsx                  # phase state machine: scan → consult → summary → apply
  phases/
    Scan.tsx
    Consult.tsx
    Summary.tsx
    Apply.tsx
  components.tsx           # small primitive set: Swatch, TypeSpecimen, Button,
                           #   Field, Progress, Collapsible, ErrorNote
  lib/
    messaging.ts           # typed postMessage send/receive (re-derived)
    ai.ts                  # thin caller over core/ai.ts (paste + provider)
    clipboard.ts           # copy helper (lift if trivial)
    i18n.ts                # makeT mechanism re-used; strings re-authored
    settings.ts            # load/save the slimmed PluginSettings
  styles.css               # new tokens + the four-phase layout, light/dark
```

> "Clean slate" means new authorship of every surface, component, and style.
> Purely mechanical helpers (clipboard, the `makeT` i18n mechanism, the typed
> message wrapper) may be re-derived rather than reinvented for novelty's sake,
> but no old screen, component, or stylesheet is carried over.

---

## 7. Milestones (each gated on typecheck · lint · format:check · test · build)

- **M0 — Demolition + scaffold.** Delete old `src/ui2/**`; prune cut `src/core`
  files and their tests; trim the message contract + `PluginSettings` to the kept
  set; stand up an empty four-phase shell that compiles and ships a blank
  `dist/ui.html`. Gates green on an intentionally minimal app.
- **M1 — Design system + primitives.** New tokens, the neutral chrome, one locked
  accent, light/dark, the small component set (Swatch with the render fix,
  TypeSpecimen, Button, Field, Progress, Collapsible, ErrorNote), motion + reduced
  motion. No business logic yet; a primitives gallery for visual QA.
- **M2 — Phase A (Scan).** Scope select + live selection count + scan + progress
  + cancel + empty/error states, wired to `scan`/`inventory` with `generation`.
- **M3 — Phase B (Consult).** Both AI paths: paste (prompt copy + reply →
  `parseSystem`) and provider (`generateSystem`), session-only key, model pick,
  calling/cancel, mapped errors + per-error parse feedback.
- **M4 — Phase C (Summary).** The verdict: at-a-glance sentences, palette + type
  preview, "what I merged" (full list, confidence + reason), "where this lands"
  via `preview` dry run, and the minimal optional tweaks as reversible overlays.
- **M5 — Phase D (Apply) + settings + i18n + a11y + resize.** `apply` with
  request/fingerprint guards, progress + result + error, seal-on-apply; slimmed
  settings; en/ru strings re-authored; keyboard/focus/contrast pass; resize ≥
  360×480; optional DTCG export.
- **M6 — Polish + verification.** Headless-browser render of all four phases in
  light + dark at 360 / 420 / 920 with a mock inventory and a mock AI reply
  (verify swatches actually paint, not just a11y snapshot). New pure tests for
  the phase machine + overlay re-derivation, modeled on the old `test/sanity.ts`
  harness. Separate-lane code-review + security-review (session-only creds,
  never-trust-blind, fixed network posture, single inlined file).

Human gate retained from prior milestones: the disposable-file **Figma
walkthrough** of the real flow (agents cannot verify document writes), and the
branch merge decision.

---

## 8. AI specifics

- **Prompt:** reuse `buildPrompt` (compact, columnar; omits line-height /
  letter-spacing / case / decoration and node-name samples to cut input tokens;
  key colors authoritative). Trim any fields tied to cut features.
- **Decisions we ask the model for:** primitive + semantic naming and scale,
  semantic roles, light/dark behavior, typography tokens, and the merge set with
  per-merge rationale + confidence. The merge rationale + confidence feed the
  "what I merged" list directly, so the prompt must request them in a
  parseable shape the validator already enforces (or extend the validator
  minimally and add a test).
- **Validation:** `parseSystem` stays the single gate. If the merge-rationale
  shape needs a field the current parser doesn't cover, extend it with strict
  rules (reject invented ids, non-boolean apply, out-of-range confidence,
  non-kebab reason codes) and a unit test. Never trust a reply blind.
- **Transport:** unchanged. Anthropic + local direct; all hosted via the fixed
  `localhost:8787` relay; manifest allowlist unchanged; keys session-only.

---

## 9. Risks & open questions

1. **Merge metadata in the AI reply.** The new summary leans on per-merge reason
   + confidence. Confirm `parseSystem` already carries these (the old aiMerge
   path had them) or budget a small, tested validator extension. *(M3/M4.)*
2. **Single-file size budget.** Prior builds shipped ~325 KB. A fresh stylesheet
   + React is fine; do not add a bundled webfont. Watch the budget at M1/M6.
3. **No offline result.** With AI strictly required, a user with no key who
   won't copy-paste gets nothing. Phase B must make the copy-paste path
   obviously the zero-setup default, with clear instructions.
4. **Pruning `src/core` safely.** Deleting modules risks breaking a kept import.
   M0 must compile after each deletion; keep a function (not the whole file) only
   when a kept path needs it.
5. **Locale surface.** Re-authoring en/ru for a much smaller UI is cheap; ensure
   no orphaned strings remain (a known prior cleanup item).

---

## 10. Definition of done (for the eventual build, not this pass)

- The four phases work end to end against the real sandbox in Figma.
- AI is required and both paths (paste + provider) produce a validated system.
- The summary is genuinely simple and explains merges with reasons + confidence.
- All invariants hold: single inlined file, no `figma` in UI, no persisted
  secrets, fixed network posture, min 360×480, untrusted-AI validation,
  reversible-until-apply.
- Five gates green; headless render verified in light + dark; separate-lane
  reviews clean; Figma walkthrough done; branch ready for the human merge call.

---

*Next step after approval: execute M0 (demolition + scaffold) on this branch.*
