# Project Brief — V3 AI-native

## Status

Active product direction for branch `codex/v3-ai-native`. This brief and
[`ai-native-rebuild-plan.md`](./ai-native-rebuild-plan.md) are the active
product documents. The manager roadmap, feature specs, follow-ups, and
walkthroughs are historical material in
[`../archive/v2.5-manager/`](../archive/v2.5-manager/).

## Product intent

LintSense turns colors and typography found in a Figma selection, page, or file
into a finished design system. The user scans a scope, asks an AI to make the
design decisions, reads a plain-language verdict, previews document impact, and
applies it.

The product is a short specialist engagement, not a design-system manager. Its
only token domains are color Variables and literal Figma Text Styles.

## Primary workflow

1. **Scan.** Extract an inventory from a selection, page, or file.
2. **Consult AI.** Use copy-paste or a provider API to produce one validated
   `DesignSystem`.
3. **Read the verdict.** See the palette and typography, every merge with its
   reason and confidence, and the dry-run impact on the document.
4. **Apply.** Create or reuse managed items and, by default, rebind matching
   layers. Report exactly what changed.

The full scan is the only inventory extraction. Preview and Apply may each
re-read the document to calculate or perform bindings; neither replaces the
scanned inventory.

## Scope and non-goals

In scope:

- Color Variables, semantic modes, and literal Figma Text Styles.
- AI naming, role assignment, light/dark values, and safe consolidations.
- A compact, reversible pre-Apply adjustment for a name or merge decision.
- A dry-run preview and an explicit Apply gate.

Out of scope:

- Spacing, radius, shadows, effects, gradient tokens, typography Variables,
  dashboards, inboxes, policies, snapshots, drift tracking, change history,
  reconciliation workspaces, and legacy-cleanup screens.
- Automatic deletion, renaming, or mutation of user-owned Figma variables and
  styles.
- A hosted backend, account system, credential storage, or publishing flow.

## AI and provider policy

- **Required paths:** copy-paste and the **Cerebras API**. Cerebras is the
  required live-provider path and always uses the bundled fixed loopback relay
  at `http://localhost:8787`.
- **Optional paths:** Anthropic, OpenAI, Gemini, Groq, Grok, DeepSeek,
  OpenRouter, and approved local OpenAI-compatible servers may be exposed after
  they meet the same request, parsing, error, privacy, and test contract. They
  are not V3 acceptance criteria.
- API credentials exist only in UI session memory. They are never saved,
  logged, exported, or included in a sandbox message.
- Every reply, regardless of transport, must pass the shared strict parser
  before it can reach Preview or Apply.

## Merge and Apply contract

A selected merge is represented in the final `DesignSystem` by one surviving
primitive or Text Style plus source IDs that map to it. The default Apply:

1. creates or reuses only matching LintSense-managed Variables and Text Styles;
2. rebinds matching scanned layers to the surviving item when rebinding is on;
3. leaves user-owned items and unrelated document content untouched; and
4. never deletes the source item just because it is absent from this draft.

Preview reports the resulting binding counts before the user applies. A merge
can be turned off before Apply; document writes are sealed once Apply begins.

## Architecture boundary

V3 preserves behavioral contracts, not the previous UI or manager
implementation. The Figma sandbox, typed messages, inventory/design-system
types, single-file build, and untrusted-reply boundary define the compatibility
surface. V3 UI code is authored in a new `src/v3/` tree and may use a small
adapter only after the adapter is covered by a focused test. Previous UI and
manager modules are reference material, not a dependency target.

`parseSystem` currently lives in `src/core/prompt.ts`; `src/core/validate.ts`
currently validates names. The V3 implementation must either retain that exact
boundary or move parsing into a dedicated module with unchanged tests. It must
not describe `validate.ts` as the parser until that move actually happens.

## Migration and safety

On first V3 launch, persisted settings are reduced to scope, provider/model,
locale, theme, and rebind preference. Retired policy, inbox, cache, snapshot,
and manager settings are discarded without exposing old credentials. Existing
snapshot storage is left intact but V3 neither reads nor writes it; it is never
deleted automatically.

Human approval remains required before real provider calls, starting the relay,
changing domains or provider transport, publishing, or modifying a real Figma
document outside a disposable walkthrough.

## Definition of done

- Copy-paste and Cerebras both produce a strictly validated system.
- The four-phase flow works with generation, nonce, request-ID, and fingerprint
  stale-response guards.
- Preview and Apply report accurate effects on a disposable Figma file.
- The build is one inlined `dist/ui.html`; UI code has no `figma` access; no
  secrets persist; all automated checks pass.
- The V3 walkthrough passes before a human decides whether to merge the branch.
