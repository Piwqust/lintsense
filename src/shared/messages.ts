// Message contract between the UI iframe and the sandbox (code.ts).
// Both sides import these types so the postMessage payloads stay in sync.

import type { ApplyOptions, ApplyResult, DesignSystem, Inventory } from './types'

/** Messages sent from the UI iframe -> sandbox (code.ts). */
export type UIToPlugin =
  | { type: 'scan' }
  | { type: 'apply'; system: DesignSystem; options?: ApplyOptions }
  | { type: 'close' }

/** Messages sent from the sandbox (code.ts) -> UI iframe. */
export type PluginToUI =
  | { type: 'inventory'; inventory: Inventory }
  | { type: 'apply-result'; result: ApplyResult }
  | { type: 'error'; message: string }
