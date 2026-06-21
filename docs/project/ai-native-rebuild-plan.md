# LintSense — V3 AI-native rebuild plan

> **Status:** active plan for `codex/v3-ai-native`. This document supersedes
> the manager/System Studio direction. Historical plans and walkthroughs are in
> [`../archive/v2.5-manager/`](../archive/v2.5-manager/) and are not
> implementation requirements.

## 1. Locked decisions

| Decision | V3 choice |
| --- | --- |
| Product shape | One short specialist flow: scan → consult AI → read verdict → apply. |
| AI dependency | Required. There is no deterministic or offline system generator. Copy-paste is the no-key AI path. |
| Required live API | **Cerebras**, through the bundled fixed loopback relay at `http://localhost:8787`. |
| Other providers | Optional. They ship only after they satisfy the same transport, parsing, privacy, error, and test contract as Cerebras. |
| Existing UI | Not reused. V3 is written in a new `src/v3/**` tree. |
| Existing core | A source of behavioral evidence only. Import a legacy helper only through a small tested V3 adapter. |
| Token scope | Color Variables and literal Figma Text Styles only. |
| Safety | The AI cannot write to Figma. A validated draft, preview, and human Apply gate remain mandatory. |

## 2. Product contract

The user chooses a Figma selection, page, or file. LintSense extracts the color
and type inventory, asks an AI to propose a complete system, and presents a
short verdict. The user can accept it or make a narrow reversible adjustment,
then explicitly applies the result.

The verdict must answer four questions in under a minute:

1. What system will exist: primitive colors, semantic roles, modes, and Text
   Styles.
2. What was consolidated: each source → survivor decision, reason, and
   confidence.
3. Where it lands: the dry-run counts for layers, styles, Variables, and Text
   Styles.
4. What will not be touched: user-owned and unrelated Figma content.

No routes, tabs, inboxes, health scores, policy budgets, snapshots, drift
tracking, reconciliation workspace, or cleanup flow survive in V3.

### Truth about document reads

Scan is the only full inventory extraction. `preview` reads enough of the
document to calculate its binding plan; `apply` reads it again while writing.
Neither result may replace a newer scanned inventory. All three operations keep
their stale-response guards.

### Merge and apply semantics

A merge has one survivor and one or more sources. The final draft maps each
merged source ID to its survivor and stores a non-empty rationale plus a
confidence in `[0, 1]`.

- A selected merge produces one surviving Variable or Text Style in the draft.
- Preview reports every binding that would move to that survivor.
- Apply creates or reuses matching LintSense-managed items and rebinds matching
  scanned layers by default.
- Apply never deletes a source Variable or Text Style merely because the V3
  draft omits it, and never renames, deletes, or mutates user-owned items.
- The user may turn off one merge or rename one role before Apply. These changes
  are overlays over an immutable validated base, never mutations of the AI
  reply.

## 3. Architecture boundaries

V3 keeps only the contracts that let a new interface safely work with Figma:

- **Sandbox contract.** `src/code.ts` and the needed `src/sandbox/**` behavior:
  scan, preview, apply, settings, selection count, resize, and close. The UI
  never gets `figma` access.
- **Shared contract.** `Inventory`, `DesignSystem`, `PreviewResult`,
  `ApplyResult`, and the typed postMessage seam. M0 reduces them to V3-only
  fields after the new shell compiles.
- **AI boundary.** One strict parser is the only route from untrusted text to a
  `DesignSystem`. Today `parseSystem` lives in `src/core/prompt.ts`, while
  `src/core/validate.ts` validates names. M0 either preserves that boundary or
  moves parsing to `src/v3/ai/parse.ts` with equivalent tests; it must not claim
  that `validate.ts` is the parser before such a move.
- **Build boundary.** `dist/ui.html` remains one inlined file. No external
  scripts, fonts, or stylesheets load at runtime.

V3 must not import `src/ui2/**`, manager state, the heuristic pipeline, policy,
inbox, audit, snapshot, drift, reconciliation, or AI-review machinery. A legacy
pure helper can enter only through a V3 adapter with a direct test that proves
its V3 behavior. The default is to re-derive a smaller helper.

## 4. AI and provider design

### Required paths

1. **Copy-paste.** Build a compact prompt, copy it, paste a model reply, and
   parse it through the same strict gate.
2. **Cerebras.** Present Cerebras as the required live-provider choice. The V3
   client creates an OpenAI-compatible request, sends it only to the bundled
   relay at `http://localhost:8787/proxy`, extracts text, and passes it through
   the same parser. The key stays in component memory only.

The existing relay already has a Cerebras allowlist. M3 verifies the request
shape and provider routing in tests; it does not make a real network request.

### Optional providers

Anthropic, OpenAI, Gemini, Groq, Grok, DeepSeek, OpenRouter, and approved local
OpenAI-compatible servers are optional adapters. The V3 UI does not need to
expose them in its first usable release. An adapter may be enabled only when it
has a request builder, response extractor, relay/direct transport policy,
actionable error mapping, session-only credentials, and focused tests. Adding a
domain or changing transport remains a human decision gate.

### Validation and prompt schema

The prompt requests one complete `DesignSystem` plus merge entries containing
kind, sources, survivor, rationale, and confidence. The strict parser rejects:

- unknown source IDs or names;
- missing survivors, invalid aliases, cycles, duplicate names, and malformed
  color or typography values;
- empty rationale, non-finite confidence, or confidence outside `[0, 1]`;
- a color merge across opacity or a typography merge across family, weight,
  italic, case, decoration, line-height, or letter spacing.

Rejected replies return exact field-level errors. They never reach preview,
settings, or the sandbox.

## 5. Data, settings, and migration

The V3 settings shape contains only last scope, provider/model choice, locale,
theme, and the rebind preference. Provider keys are excluded by type and runtime
sanitization.

The first V3 load sanitizes the previous settings object and writes only those
allowed non-secret fields. Manager-only policy, cache, inbox, snapshot, and
drift fields are discarded. Existing snapshot storage is neither read nor
deleted; V3 simply does not surface it. This prevents surprise destruction while
removing it from the product.

## 6. Target module layout

```
src/ui.tsx                 # V3 bootstrap only
src/v3/
  App.tsx                  # four-phase state machine and stale guards
  phases/
    Scan.tsx
    Consult.tsx
    Verdict.tsx
    Apply.tsx
  ai/
    prompt.ts              # compact V3 prompt
    parse.ts               # strict untrusted-reply gate
    cerebras.ts            # relay request, extraction, error mapping
  state/
    draft.ts               # immutable base + reversible small overlays
    settings.ts            # V3 settings migration and sanitization
  components.tsx           # Button, Field, Progress, Swatch, TypeSpecimen,
                           # Collapsible, ErrorNote
  messaging.ts             # typed UI ↔ sandbox wrapper
  styles.css               # light/dark tokens and four-phase layout
```

The old `src/ui2/**` tree is deleted only after `src/ui.tsx` imports the V3
shell and the automated gates are green. No UI code is copied across unchanged.

## 7. Delivery milestones

Every milestone ends with `typecheck`, `lint`, `format:check`, `test`, and
`build`.

### M0 — contracts and empty V3 shell

- Add the `src/v3/` shell and switch `src/ui.tsx` to it.
- Define the reduced message/settings contract and settings migration.
- Lock the parser location and write baseline valid/invalid parser tests.
- Keep the old UI present only until the empty shell builds; then remove it and
  prune unreachable manager handlers in small compilable commits.

**Exit:** a single inlined blank V3 UI builds, no V3 import reaches `src/ui2`.

### M1 — visual foundation and Scan

- Implement restrained light/dark design tokens, accessible controls, reduced
  motion, and the empty, scanning, cancelled, empty-result, and error states.
- Wire scope, selection count, `scan`, `scan-progress`, `inventory`, and
  `cancel-scan` with generation guards.

**Exit:** a stale or cancelled scan cannot replace the current inventory.

### M2 — Consult AI

- Implement the copy-paste path and strict reply errors.
- Implement the Cerebras relay client, session-only key field, model choice,
  loading/cancel state, and mapped relay/HTTP errors.
- Add pure tests for the Cerebras proxy payload, text extraction, and malformed
  provider responses. No live call or relay start occurs in automation.

**Exit:** copy-paste and Cerebras produce the same validated draft boundary.

### M3 — Verdict and preview

- Render the concise system summary, swatches, type specimens, full merge list,
  reasons, confidence, and narrow reversible adjustments.
- Send nonce-tagged previews and ignore stale preview results.
- Verify that every visible consolidation has a valid source, survivor, reason,
  confidence, and preview impact.

**Exit:** the default verdict needs no editing, while a single safe adjustment
can be reversed without modifying the validated base.

### M4 — Apply and done state

- Wire request ID and draft fingerprint through Apply progress/result.
- Seal curation when Apply begins; accurately handle success and partial errors.
- Set default rebinding, show its impact, and preserve user-owned Figma items.

**Exit:** the V3 apply contract is covered by pure tests and ready for a manual
disposable-file walkthrough.

### M5 — quality and removal audit

- Complete keyboard/focus handling, 360×480 minimum layout, localized copy,
  light/dark contrast, and reduced motion.
- Render all states at 360, 420, and 920 px with mocked inventory, parser
  success, parser failure, relay failure, preview, and Apply progress.
- Remove unreachable manager modules, messages, settings fields, and tests only
  after the V3 replacement is proven.

**Exit:** no active document or source path treats archived manager behavior as
V3 functionality.

### M6 — human verification

- Build and import the plugin into Figma desktop.
- Run the V3 disposable-file walkthrough for all scan scopes, copy-paste,
  Cerebras only with a human-operated relay/key, invalid reply, preview, Apply,
  and a second scan.

**Exit:** the human records pass/fail and decides whether the branch may merge.

## 8. Acceptance matrix

| Area | Required evidence |
| --- | --- |
| Parser | Valid complete reply; invalid JSON; unknown IDs; bad alias; invalid confidence; unsafe merge. |
| Async safety | Superseded scan, cancelled scan, superseded preview, stale Apply response. |
| Cerebras | Relay proxy payload and extractor unit tests; human-run live check only after approval. |
| Document impact | Preview counts agree with Apply result on a disposable Figma file. |
| Safety | No key in settings, storage, messages, logs, or exports; no UI `figma` import. |
| Compatibility | One inline UI file; 360×480 layout; keyboard, contrast, light/dark, and reduced-motion checks. |

## 9. Human gates

Humans approve real provider calls, relay startup, any transport/domain change,
the disposable Figma write walkthrough, publishing, remotes, pushes, and merge.
Agents never request or handle a provider key.

## 10. Definition of done

V3 is complete when the four-phase AI-native flow works end to end; copy-paste
and Cerebras both return strictly validated systems; the verdict exposes every
merge and its effect; Apply is explicit and safe; the five automated gates pass;
and the human Figma walkthrough passes. No manager feature remains active or
required.
