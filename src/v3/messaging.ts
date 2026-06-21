// The single typed bridge between the V3 UI and the sandbox. The UI never
// touches `figma`; every document read/write goes through these messages.

import type { PluginToUI, UIToPlugin } from '../shared/messages'

export function post(message: UIToPlugin): void {
  parent.postMessage({ pluginMessage: message }, '*')
}

/** Subscribe to sandbox -> UI messages. Returns an unsubscribe function. */
export function onPluginMessage(handler: (message: PluginToUI) => void): () => void {
  const listener = (event: MessageEvent) => {
    const message = (event.data as { pluginMessage?: PluginToUI } | null)?.pluginMessage
    if (message) handler(message)
  }
  window.addEventListener('message', listener)
  return () => window.removeEventListener('message', listener)
}
