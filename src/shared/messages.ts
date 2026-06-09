// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.

import type { ApplyOptions, ApplyResult, DesignSystem, Inventory, PluginSettings, PreviewResult, ScanScope, VerifySnapshot } from './types'

/** Messages sent from the UI iframe -> sandbox (code.ts). */
export type UIToPlugin =
  | { type: 'scan'; scope?: ScanScope }
  | { type: 'apply'; system: DesignSystem; options?: ApplyOptions }
  | { type: 'preview'; system: DesignSystem; options?: ApplyOptions; nonce?: number }
  | { type: 'load-settings' }
  | { type: 'save-settings'; settings: PluginSettings }
  | { type: 'get-selection-count' }
  | { type: 'resize'; width: number; height: number }
  | { type: 'reveal'; target: 'primitives' | 'semantic' }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory }
  | { type: 'apply-result'; result: ApplyResult; verify?: VerifySnapshot }
  | { type: 'preview-result'; result: PreviewResult; nonce?: number }
  | { type: 'scan-progress'; done: number; total: number }
  | { type: 'settings'; settings: PluginSettings | null }
  | { type: 'selection-count'; count: number }
  | { type: 'error'; message: string }
