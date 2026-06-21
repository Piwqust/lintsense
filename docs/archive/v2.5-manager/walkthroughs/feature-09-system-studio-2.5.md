# Feature 09 Walkthrough: System Studio (2.5 UI)

## Purpose

Verify the clean-slate 2.5 "System Studio" interface end to end on a disposable
Figma file: scan → curate (rename / repoint / swap / merge toggle / key colors /
dark mode) → review (inbox, health, policy, suggestions) → preview → apply →
snapshot/rescan-drift, plus AI copy-paste, RU localization, and the 360×480 fit.
This walkthrough does not approve publishing, provider live calls, or any
destructive cleanup outside a disposable file.

## Expected Inputs

- Roadmap: `docs/project/v2.5-foundation.md` (blueprint) and the M0–M8 roadmap.
- Branch or commit: the 2.5 cut-over commit on `codex/ui-redesign-mobbin`.
- Required environment: Figma desktop with `manifest.json` imported as a
  development plugin (`dist/ui.html` + `dist/code.js` built via `npm run build`).
- Required accounts or services: none for the core flow. AI live calls are
  optional and human-operated; copy-paste needs no network.
- Human actions expected: run the plugin against a disposable Figma file.

Never paste secrets, tokens, magic links, database URLs, or provider keys into
chat or docs.

## 0. Disposable file fixture

Build a throwaway file with:

- ≥3 near-duplicate colors (within the merge ΔE window) plus one clearly
  distinct action color.
- Compatible type variants 1–2px apart (a safe consolidation) and one
  incompatible pair (different family/weight).
- At least one already-managed/protected variant if testing reconciliation.

## 1. Verify worktree

```bash
git status --short --branch
git rev-parse HEAD
npm run build
```

Expected: clean build prints `LintSense: build complete`; `dist/ui.html` is the
single inlined 2.5 UI (no `src/ui/` tree remains).

## 2. Scan → draft

1. Open the plugin → empty state with a **Scan** primary action.
2. Pick scope (Page / Selection / File). For Selection, the live count updates.
3. Scan → progress shows, then the **System canvas** renders primitives,
   semantic roles, and type specimens. State chip reads **Draft**.
4. Confirm a stale/cancelled scan never replaces a valid system.

## 3. Curate (all reversible)

1. Click a primitive swatch / role row / specimen → the **Inspector** drawer.
2. Rename via the field or a name-idea chip; for a role, repoint per mode, swap
   with another role, and read the contrast badge.
3. Toggle **Dark mode** in the state bar → roles show Light + Dark swatches.
4. Open **Key colors** → reassign brand/background/text → the base rebuilds.
5. In the attention panel, toggle a **merge suggestion**: applied/blocked state
   and the dry-run conflict appear; **Check impact** shows the doc-impact counts.
6. Resolve / dismiss / restore a deviation in place.
7. Confirm every edit is reversible — clearing it returns the canvas to the base.

## 4. Review surfaces

Confirm the attention panel shows the deviation inbox, consolidation
suggestions, token health (coverage + contrast), growth policy findings, and
existing-library reconciliation — each with evidence/impact.

## 5. Preview → Apply → seal

1. **Preview & apply** → the drawer shows paints/text/styles that would change.
2. Any naming-validation issue blocks Apply with a listed reason.
3. **Apply** → live progress (tokens → rebind) → result counts (Variables, Text
   Styles, modes, bound paints/text). With Developer verification on, the
   VerifySnapshot summary appears with zero value mismatches.
4. The applied draft is **sealed**: Apply is disabled until the draft changes;
   state chip reads **Applied — monitoring**. Editing unseals it.
5. Confirm in Figma: the Primitives + Semantic collections and Text Styles exist
   with the expected counts and values.

## 6. Maintenance + drift

1. **History & maintenance** → save a snapshot; it lists with counts.
2. Re-scan after a small change → **Drift since baseline** reports new
   colors/text and the token trend.
3. Legacy typography cleanup: preview → confirm → run (only managed leftovers).
4. **Copy DTCG JSON** → valid W3C DTCG tokens on the clipboard.

## 7. AI (optional, copy-paste)

1. Sparkle button → **AI assist** → Generate (copy-paste): copy the prompt,
   paste a model reply → live `parseSystem` validation (valid → "Use this
   system"; malformed → per-error feedback). Using a system re-bases the draft.
2. **Review** tab: copy the review prompt, paste decisions → ambiguous roles are
   renamed and cached by fingerprint.
3. Confirm no credential is ever persisted (reopen the plugin → key fields empty).

## 8. Localization, a11y, resize

- Switch locale to **Русский** in Settings → labels localize.
- Keyboard: Tab is trapped inside open drawers; Escape closes; alerts announce.
- Drag the corner grip (or arrow-key it) → the window resizes, clamped to the
  360×480 minimum, and the layout holds at 360px wide.

## Result

Record pass/fail per section. Any document-write discrepancy (wrong counts,
value mismatches, controls not locking post-apply, stale results accepted) blocks
release until resolved.
