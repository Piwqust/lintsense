// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.

import type {
  ApplyOptions,
  ApplyResult,
  DesignSystem,
  Inventory,
  MergeDocumentImpact,
  PluginSettings,
  PreviewResult,
  ScanScope,
  SnapshotHistory,
  SnapshotOperation,
  SnapshotStorageErrorCode,
  VerifySnapshot,
} from './types'

/** Messages sent from the UI iframe -> sandbox (code.ts). */
export type UIToPlugin =
  | { type: 'scan'; scope?: ScanScope }
  | { type: 'apply'; system: DesignSystem; options?: ApplyOptions }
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
  | { type: 'load-snapshots' }
  | { type: 'save-snapshot'; system: DesignSystem }
  | { type: 'delete-snapshot'; id: string }
  | { type: 'get-selection-count' }
  | { type: 'resize'; width: number; height: number }
  | { type: 'reveal'; target: 'primitives' | 'semantic' }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory }
  | { type: 'apply-result'; result: ApplyResult; verify?: VerifySnapshot }
  | { type: 'preview-result'; result: PreviewResult; nonce?: number }
  | { type: 'merge-impact-result'; suggestionId: string; result: MergeDocumentImpact; nonce: number }
  | { type: 'scan-progress'; done: number; total: number }
  | { type: 'settings'; settings: Partial<PluginSettings> | null }
  | { type: 'snapshots-result'; operation: SnapshotOperation; history: SnapshotHistory }
  | { type: 'snapshots-error'; operation: SnapshotOperation; code: SnapshotStorageErrorCode }
  | { type: 'selection-count'; count: number }
  | { type: 'error'; message: string }
