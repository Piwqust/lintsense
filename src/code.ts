// Sandbox entry point — the only context with `figma` access.
// Routes messages from the UI to the extraction / apply modules and persists
// settings via figma.clientStorage.

import { applySystem, previewLayers, previewMergeImpact } from './sandbox/apply'
import { applyLegacyTypographyCleanup, previewLegacyTypographyCleanup } from './sandbox/cleanup'
import { deleteSnapshot, loadSnapshots, saveSnapshot } from './core/snapshot'
import { extractInventory, ScanCancelledError } from './sandbox/extract'
import { buildVerifySnapshot } from './sandbox/report'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import { sanitizePersistedSettings } from './shared/types'

const SETTINGS_KEY = 'lintsense.settings'
const MIN_W = 360
const MIN_H = 480
let scanGeneration = 0

// Fixed dark theme — no themeColors (the UI ships its own palette).
figma.showUI(__html__, { width: 420, height: 640 })

function post(message: PluginToUI): void {
  figma.ui.postMessage(message)
}

function postSelectionCount(): void {
  post({ type: 'selection-count', count: figma.currentPage.selection.length })
}

// Keep the Scan step's "Selection" badge live as the user changes selection.
figma.on('selectionchange', postSelectionCount)

figma.ui.onmessage = async (message: UIToPlugin) => {
  try {
    switch (message.type) {
      case 'scan': {
        const generation = message.generation ?? scanGeneration + 1
        scanGeneration = generation
        try {
          const inventory = await extractInventory(
            message.scope ?? 'page',
            (done, total) => post({ type: 'scan-progress', done, total, generation }),
            () => generation !== scanGeneration,
          )
          if (generation === scanGeneration) post({ type: 'inventory', inventory, generation })
        } catch (error) {
          if (error instanceof ScanCancelledError) post({ type: 'scan-cancelled', generation })
          else throw error
        }
        break
      }
      case 'cancel-scan': {
        scanGeneration++
        break
      }
      case 'apply': {
        const result = await applySystem(message.system, message.options, (progress) =>
          post({
            type: 'apply-progress',
            progress,
            requestId: message.requestId,
            draftFingerprint: message.draftFingerprint,
          }),
        )
        // Dev mode: independently re-read the document so the work can be audited.
        let verify
        if (message.options?.devMode) {
          try {
            verify = await buildVerifySnapshot(message.system, message.options, result)
          } catch (err) {
            result.errors.push(`verify: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
        post({ type: 'apply-result', result, verify, requestId: message.requestId, draftFingerprint: message.draftFingerprint })
        break
      }
      case 'preview': {
        const result = await previewLayers(message.system, message.options)
        post({ type: 'preview-result', result, nonce: message.nonce })
        break
      }
      case 'preview-merge-impact': {
        const result = await previewMergeImpact(message.before, message.after, message.options)
        post({ type: 'merge-impact-result', suggestionId: message.suggestionId, result, nonce: message.nonce })
        break
      }
      case 'load-settings': {
        const stored = await figma.clientStorage.getAsync(SETTINGS_KEY)
        const settings = sanitizePersistedSettings(stored)
        if (stored !== undefined) await figma.clientStorage.setAsync(SETTINGS_KEY, settings ?? {})
        post({ type: 'settings', settings })
        break
      }
      case 'save-settings': {
        const settings = sanitizePersistedSettings(message.settings)
        await figma.clientStorage.setAsync(SETTINGS_KEY, settings ?? {})
        break
      }
      case 'load-snapshots': {
        const result = await loadSnapshots(figma.clientStorage)
        if (result.ok) post({ type: 'snapshots-result', operation: 'load', history: result.history })
        else post({ type: 'snapshots-error', operation: 'load', code: result.code })
        break
      }
      case 'save-snapshot': {
        const result = await saveSnapshot(
          figma.clientStorage,
          message.system,
          new Date(),
          message.inventory,
          message.policyExceptionCount ?? 0,
        )
        if (result.ok) post({ type: 'snapshots-result', operation: 'save', history: result.history })
        else post({ type: 'snapshots-error', operation: 'save', code: result.code })
        break
      }
      case 'preview-legacy-typography-cleanup': {
        post({ type: 'legacy-typography-cleanup-preview', preview: await previewLegacyTypographyCleanup() })
        break
      }
      case 'apply-legacy-typography-cleanup': {
        post({ type: 'legacy-typography-cleanup-result', result: await applyLegacyTypographyCleanup(message.ids) })
        break
      }
      case 'delete-snapshot': {
        const result = await deleteSnapshot(figma.clientStorage, message.id)
        if (result.ok) post({ type: 'snapshots-result', operation: 'delete', history: result.history })
        else post({ type: 'snapshots-error', operation: 'delete', code: result.code })
        break
      }
      case 'get-selection-count':
        postSelectionCount()
        break
      case 'resize':
        // Reject NaN/Infinity (Math.max wouldn't clamp them) before resizing.
        if (Number.isFinite(message.width) && Number.isFinite(message.height)) {
          figma.ui.resize(Math.max(MIN_W, Math.round(message.width)), Math.max(MIN_H, Math.round(message.height)))
        }
        break
      case 'reveal':
        // Variables/collections aren't canvas nodes, so we can't zoom to them —
        // point the user at the right panel instead (best-effort).
        figma.notify(
          message.target === 'primitives'
            ? 'Open the Variables panel to see the Primitives collection.'
            : 'Open the Variables panel to see the Semantic collection.',
        )
        break
      case 'close':
        figma.closePlugin()
        break
      default:
        // TypeScript keeps this unreachable; the log guards against protocol drift.
        console.warn('LintSense: unhandled message', (message as { type?: string }).type)
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
