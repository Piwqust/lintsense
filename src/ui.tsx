// UI iframe entry point. Bootstrap only — the app lives in src/v3/. It imports
// only src/core/** + src/shared/** plus its own src/v3/** code. (The retired
// manager UI under src/ui2/** was removed at the V3 rebuild.)

import { createRoot } from 'react-dom/client'
import { App } from './v3/App'

createRoot(document.getElementById('root')!).render(<App />)
