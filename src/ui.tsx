// UI iframe entry point for LintSense 2.5. Bootstrap only — the app lives in
// src/ui2/. It imports only src/core/** + src/shared/** plus its own src/ui2/**
// code. (The retired "Spectrum" UI under src/ui/** was removed at the 2.5
// cut-over; this is now the single shipping interface.)

import { createRoot } from 'react-dom/client'
import { App } from './ui2/App'

createRoot(document.getElementById('root')!).render(<App />)
