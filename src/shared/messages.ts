// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.

import type { ApplyOptions, ApplyResult, DesignSystem, Inventory, PluginSettings, ScanScope } from './types'

/** Messages sent from the UI iframe -> sandbox (code.ts). */
export type UIToPlugin =
  | { type: 'scan'; scope?: ScanScope }
  | { type: 'apply'; system: DesignSystem; options?: ApplyOptions }
  | { type: 'load-settings' }
  | { type: 'save-settings'; settings: PluginSettings }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory }
  | { type: 'apply-result'; result: ApplyResult }
  | { type: 'settings'; settings: PluginSettings | null }
  | { type: 'error'; message: string }
