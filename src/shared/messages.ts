// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.
// V3 surface only: the manager messages (snapshots, drift, legacy cleanup,
// reveal, dev-mode verify) were removed with the manager surface in M5.

import type {
  ApplyOptions,
  ApplyProgress,
  ApplyResult,
  DesignSystem,
  Inventory,
  MergeDocumentImpact,
  PluginSettings,
  PreviewResult,
  ScanScope,
} from './types'

/** Messages sent from the UI iframe -> sandbox (code.ts). */
export type UIToPlugin =
  | { type: 'scan'; scope?: ScanScope; generation?: number }
  | { type: 'cancel-scan' }
  | { type: 'apply'; system: DesignSystem; options?: ApplyOptions; requestId?: number; draftFingerprint?: string }
  | { type: 'preview'; system: DesignSystem; options?: ApplyOptions; nonce?: number }
  | {
      type: 'preview-merge-impact'
      suggestionId: string
      before: DesignSystem
      after: DesignSystem
      options?: ApplyOptions
      nonce: number
    }
  | { type: 'load-settings' }
  | { type: 'save-settings'; settings: PluginSettings }
  | { type: 'get-selection-count' }
  | { type: 'resize'; width: number; height: number }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory; generation?: number }
  | { type: 'scan-cancelled'; generation?: number }
  | { type: 'apply-result'; result: ApplyResult; requestId?: number; draftFingerprint?: string }
  | { type: 'apply-progress'; progress: ApplyProgress; requestId?: number; draftFingerprint?: string }
  | { type: 'preview-result'; result: PreviewResult; nonce?: number }
  | { type: 'merge-impact-result'; suggestionId: string; result: MergeDocumentImpact; nonce: number }
  | { type: 'scan-progress'; done: number; total: number; generation?: number }
  | { type: 'settings'; settings: Partial<PluginSettings> | null }
  | { type: 'selection-count'; count: number }
  | { type: 'error'; message: string }
