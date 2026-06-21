# V3 AI-native disposable-file walkthrough

Run this only after the V3 build is green and with a disposable Figma file.
Real provider calls and relay startup require a human to operate the local
environment and enter their own key.

## Fixture

Create a throwaway page with:

- three close but distinct blue fills used for the same action;
- one opacity variant that must not be merged with its opaque sibling;
- two compatible body text variants and two incompatible type variants; and
- one user-owned Variable or Text Style that LintSense must leave untouched.

## Flow

1. Build the plugin, import `manifest.json` in Figma desktop, and open it.
2. Scan a selection, a page, and the whole file. Cancel one scan and verify its
   result never replaces the next scan.
3. Use copy-paste with a valid model reply. Verify malformed JSON, an unknown
   source, and an invalid confidence return clear errors without reaching the
   verdict.
4. Have the human start the relay and use the Cerebras path. Verify a relay or
   provider error is actionable and no key remains after reopening the plugin.
5. Read the verdict. Confirm every merge has a source, survivor, reason,
   confidence, and preview impact. Turn one merge off, restore it, and confirm
   the validated base did not change.
6. Preview the draft. Confirm its binding counts are plausible for the fixture.
7. Apply. Confirm that Variables, modes, Text Styles, and rebound layers match
   the result; the user-owned item remains untouched; and the UI seals while
   writing.
8. Start a new scan and confirm the prior draft cannot receive stale preview or
   Apply results.
9. Verify keyboard use, reduced motion, light/dark appearance, and the 360×480
   minimum layout.

Record pass/fail per step. Any unexpected Figma write, stale result, persisted
credential, or mismatch between Preview and Apply blocks merge.
