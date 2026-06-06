// Sandbox entry point — the only context with `figma` access.
// Routes messages from the UI to the extraction / apply modules.

import { applySystem } from './sandbox/apply'
import { extractInventory } from './sandbox/extract'
import type { PluginToUI, UIToPlugin } from './shared/messages'

figma.showUI(__html__, { width: 420, height: 600, themeColors: true })

function post(message: PluginToUI): void {
  figma.ui.postMessage(message)
}

figma.ui.onmessage = async (message: UIToPlugin) => {
  try {
    switch (message.type) {
      case 'scan':
        post({ type: 'inventory', inventory: extractInventory() })
        break
      case 'apply': {
        const result = await applySystem(message.system, message.options)
        post({ type: 'apply-result', result })
        break
      }
      case 'close':
        figma.closePlugin()
        break
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
