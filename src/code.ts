// Sandbox entry point — the only context with `figma` access.
// Routes messages from the UI to the extraction / apply modules and persists
// settings via figma.clientStorage.

import { applySystem } from './sandbox/apply'
import { extractInventory } from './sandbox/extract'
import type { PluginToUI, UIToPlugin } from './shared/messages'
import type { PluginSettings } from './shared/types'

const SETTINGS_KEY = 'lintsense.settings'

// Fixed dark theme — no themeColors (the UI ships its own palette).
figma.showUI(__html__, { width: 420, height: 600 })

function post(message: PluginToUI): void {
  figma.ui.postMessage(message)
}

figma.ui.onmessage = async (message: UIToPlugin) => {
  try {
    switch (message.type) {
      case 'scan':
        post({ type: 'inventory', inventory: extractInventory(message.scope ?? 'page') })
        break
      case 'apply': {
        const result = await applySystem(message.system, message.options)
        post({ type: 'apply-result', result })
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
      case 'close':
        figma.closePlugin()
        break
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
