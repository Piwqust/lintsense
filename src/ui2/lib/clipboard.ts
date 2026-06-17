// Clipboard helper for the 2.5 UI (prompt copy, settings JSON, DTCG export, dev
// report). Prefers the async Clipboard API and falls back to a hidden-textarea
// execCommand for the Figma iframe / insecure contexts. Lifted unchanged from
// the retired UI — this is transport logic, not part of the visual rebuild.

function fallbackCopyText(text: string): void {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    document.execCommand('copy')
  } catch {
    /* manual selection fallback */
  }
  document.body.removeChild(ta)
}

export function copyText(text: string): void {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text))
  } else {
    fallbackCopyText(text)
  }
}
