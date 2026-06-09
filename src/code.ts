// Sandbox entry point — the only context with `figma` access.
// Routes messages from the UI to the extraction / apply modules and persists
// settings via figma.clientStorage.

import { applySystem, previewLayers } from './sandbox/apply'
import { extractInventory } from './sandbox/extract'
import { buildVerifySnapshot } from './sandbox/report'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { PluginSettings } from './shared/types'

const SETTINGS_KEY = 'lintsense.settings'
const MIN_W = 360
const MIN_H = 480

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
        const inventory = await extractInventory(message.scope ?? 'page', (done, total) =>
          post({ type: 'scan-progress', done, total }),
        )
        post({ type: 'inventory', inventory })
        break
      }
      case 'apply': {
        const result = await applySystem(message.system, message.options)
        // Dev mode: independently re-read the document so the work can be audited.
        let verify
        if (message.options?.devMode) {
          try {
            verify = await buildVerifySnapshot(message.system, message.options, result)
          } catch (err) {
            result.errors.push(`verify: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
        post({ type: 'apply-result', result, verify })
        break
      }
      case 'preview': {
        const result = await previewLayers(message.system, message.options)
        post({ type: 'preview-result', result, nonce: message.nonce })
        break
      }
      case 'load-settings': {
        const settings = (await figma.clientStorage.getAsync(SETTINGS_KEY)) as PluginSettings | undefined
        post({ type: 'settings', settings: settings ?? null })
        break
      }
      case 'save-settings':
        await figma.clientStorage.setAsync(SETTINGS_KEY, message.settings)
        break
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
