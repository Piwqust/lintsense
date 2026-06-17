// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.

import type {
  ApplyOptions,
  ApplyProgress,
  ApplyResult,
  DesignSystem,
  Inventory,
  LegacyTypographyCleanupPreview,
  LegacyTypographyCleanupResult,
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
  | { type: 'load-snapshots' }
  | { type: 'save-snapshot'; system: DesignSystem; inventory?: Inventory; policyExceptionCount?: number }
  | { type: 'delete-snapshot'; id: string }
  | { type: 'preview-legacy-typography-cleanup' }
  | { type: 'apply-legacy-typography-cleanup'; ids: string[] }
  | { type: 'get-selection-count' }
  | { type: 'resize'; width: number; height: number }
  | { type: 'reveal'; target: 'primitives' | 'semantic' }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory; generation?: number }
  | { type: 'scan-cancelled'; generation?: number }
  | { type: 'apply-result'; result: ApplyResult; verify?: VerifySnapshot; requestId?: number; draftFingerprint?: string }
  | { type: 'apply-progress'; progress: ApplyProgress; requestId?: number; draftFingerprint?: string }
  | { type: 'preview-result'; result: PreviewResult; nonce?: number }
  | { type: 'merge-impact-result'; suggestionId: string; result: MergeDocumentImpact; nonce: number }
  | { type: 'scan-progress'; done: number; total: number; generation?: number }
  | { type: 'settings'; settings: Partial<PluginSettings> | null }
  | { type: 'snapshots-result'; operation: SnapshotOperation; history: SnapshotHistory }
  | { type: 'snapshots-error'; operation: SnapshotOperation; code: SnapshotStorageErrorCode }
  | { type: 'legacy-typography-cleanup-preview'; preview: LegacyTypographyCleanupPreview }
  | { type: 'legacy-typography-cleanup-result'; result: LegacyTypographyCleanupResult }
  | { type: 'selection-count'; count: number }
  | { type: 'error'; message: string }
