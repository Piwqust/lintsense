// Sandbox entry point — the only context with `figma` access.
// Routes messages from the UI to the extraction / apply modules and persists
// settings via figma.clientStorage.

import { applySystem, previewLayers, previewMergeImpact } from './sandbox/apply'
import { extractInventory, ScanCancelledError } from './sandbox/extract'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import { sanitizePersistedSettings } from './shared/types'

const SETTINGS_KEY = 'lintsense.settings'
const MIN_W = 360
const MIN_H = 480
let scanGeneration = 0

// Bind the UI to Figma's live theme: themeColors injects the canonical
// --figma-color-* variables (and swaps them on theme change) so the panel matches
// the editor's light/dark exactly — the Figma UI3 look, sourced from Figma itself.
figma.showUI(__html__, { width: 420, height: 640, themeColors: true })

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
        post({ type: 'apply-result', result, requestId: message.requestId, draftFingerprint: message.draftFingerprint })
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
      case 'get-selection-count':
        postSelectionCount()
        break
      case 'resize':
        // Reject NaN/Infinity (Math.max wouldn't clamp them) before resizing.
        if (Number.isFinite(message.width) && Number.isFinite(message.height)) {
          figma.ui.resize(Math.max(MIN_W, Math.round(message.width)), Math.max(MIN_H, Math.round(message.height)))
        }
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
