// UI iframe entry point for LintSense 2.5 (parallel build, selected by the
// `--next` / LINTSENSE_UI=next build flag in build.mjs). Bootstrap only — the
// app lives in src/ui2/. It imports only src/core/** + src/shared/** plus its
// own src/ui2/** code, and never touches the retired src/ui/** tree.

import { createRoot } from 'react-dom/client'
import { App } from './ui2/App'

createRoot(document.getElementById('root')!).render(<App />)
