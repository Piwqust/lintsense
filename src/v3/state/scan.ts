// Pure scan state + reducer. The generation counter is the async-safety spine:
// every scan bumps it, and any inventory/progress/cancel for an older generation
// is ignored, so a stale or cancelled scan can never replace a current result.
// Kept pure (no React, no figma) so the guard is directly unit-testable.

import type { PluginToUI } from '../../shared/messages'
import type { Inventory } from '../../shared/types'

export interface ScanState {
  status: 'idle' | 'scanning' | 'done'
  generation: number
  progress: { done: number; total: number } | null
  inventory: Inventory | null
  emptyReason: NonNullable<Inventory['meta']['reason']> | null
  error: string | null
}

export const initialScanState: ScanState = {
  status: 'idle',
  generation: 0,
  progress: null,
  inventory: null,
  emptyReason: null,
  error: null,
}

/** Begin a new scan: bump the generation so any in-flight result for the prior
 *  generation is ignored, and clear prior output. */
export function beginScan(state: ScanState): ScanState {
  return {
    status: 'scanning',
    generation: state.generation + 1,
    progress: null,
    inventory: null,
    emptyReason: null,
    error: null,
  }
}

/** Abandon the current scan. Bumping the generation means a late inventory for
 *  the cancelled scan is now stale and will be dropped by the reducer. */
export function cancelScan(state: ScanState): ScanState {
  if (state.status !== 'scanning') return state
  return { ...state, status: 'idle', generation: state.generation + 1, progress: null }
}

/** A scan can succeed but find nothing usable: the sandbox sets an empty reason,
 *  or there were simply no colors and no text. */
export function isEmptyInventory(inventory: Inventory): boolean {
  return !!inventory.meta.reason || (inventory.colors.length === 0 && inventory.type.length === 0)
}

/** Fold a sandbox message into scan state under the generation guard. Messages
 *  that aren't scan-related (or are stale) return the state unchanged. */
export function reduceScanMessage(state: ScanState, message: PluginToUI): ScanState {
  switch (message.type) {
    case 'scan-progress':
      if (state.status !== 'scanning' || (message.generation ?? 0) !== state.generation) return state
      return { ...state, progress: { done: message.done, total: message.total } }
    case 'scan-cancelled':
      if ((message.generation ?? 0) !== state.generation) return state
      return { ...state, status: 'idle', progress: null }
    case 'inventory':
      if ((message.generation ?? 0) !== state.generation) return state
      return {
        ...state,
        status: 'done',
        progress: null,
        inventory: message.inventory,
        emptyReason: message.inventory.meta.reason ?? null,
        error: null,
      }
    case 'error':
      if (state.status !== 'scanning') return state
      return { ...state, status: 'idle', progress: null, error: message.message }
    default:
      return state
  }
}
