// Async-safety checks for the V3 scan reducer (src/v3/state/scan.ts): a stale or
// cancelled scan must never replace the current inventory.

import type { PluginToUI } from '../src/shared/messages'
import type { Inventory } from '../src/shared/types'
import { beginScan, cancelScan, initialScanState, isEmptyInventory, reduceScanMessage } from '../src/v3/state/scan'

function inventory(generation: number, colors = 1): PluginToUI {
  return {
    type: 'inventory',
    generation,
    inventory: {
      meta: { pageName: 'Demo', nodesScanned: colors, scope: 'page' },
      colors: Array.from({ length: colors }, (_, i) => ({
        id: `c${i}`,
        hex: '#2d6cdf',
        opacity: 1,
        usage: { fill: 1, stroke: 0, text: 0 },
        samples: [],
      })),
      type: [],
    } as Inventory,
  }
}

export function runV3ScanChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  // A superseded scan's inventory is dropped; the current one is accepted.
  const gen1 = beginScan(initialScanState)
  const gen2 = beginScan(gen1)
  check('v3 scan: superseded scan inventory is ignored', reduceScanMessage(gen2, inventory(gen1.generation)).inventory === null)
  const accepted = reduceScanMessage(gen2, inventory(gen2.generation))
  check('v3 scan: current-generation inventory is accepted', accepted.status === 'done' && accepted.inventory?.colors.length === 1)

  // A cancelled scan ignores a late inventory for the abandoned generation.
  const cancelled = cancelScan(gen1)
  check('v3 scan: cancel returns to idle', cancelled.status === 'idle')
  check('v3 scan: cancelled scan ignores its late inventory', reduceScanMessage(cancelled, inventory(gen1.generation)).inventory === null)

  // Progress for a stale generation is ignored.
  const staleProgress = reduceScanMessage(gen2, { type: 'scan-progress', done: 5, total: 10, generation: gen1.generation })
  check('v3 scan: stale progress is ignored', staleProgress.progress === null)
  const liveProgress = reduceScanMessage(gen2, { type: 'scan-progress', done: 5, total: 10, generation: gen2.generation })
  check('v3 scan: live progress is recorded', liveProgress.progress?.done === 5)

  // An error during scanning surfaces and returns to idle.
  const errored = reduceScanMessage(gen2, { type: 'error', message: 'boom' })
  check('v3 scan: scan error surfaces and resets to idle', errored.status === 'idle' && errored.error === 'boom')

  // Empty-result detection.
  const emptyByReason: Inventory = { meta: { pageName: 'P', nodesScanned: 0, scope: 'page', reason: 'empty_page' }, colors: [], type: [] }
  const emptyByContent: Inventory = { meta: { pageName: 'P', nodesScanned: 3, scope: 'page' }, colors: [], type: [] }
  check('v3 scan: empty reason is empty', isEmptyInventory(emptyByReason))
  check('v3 scan: no colors or text is empty', isEmptyInventory(emptyByContent))
  check('v3 scan: a populated inventory is not empty', !isEmptyInventory((inventory(1) as { inventory: Inventory }).inventory))
}
