// The single UI → sandbox send helper. All document reads/writes go through the
// typed message contract; the UI never touches `figma` directly.

import type { UIToPlugin } from '../../shared/messages'

export function post(message: UIToPlugin): void {
  parent.postMessage({ pluginMessage: message }, '*')
}
