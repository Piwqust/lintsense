// Copying text from a Figma plugin UI is not as simple as navigator.clipboard:
// the UI runs in a sandboxed iframe where the async Clipboard API is frequently
// blocked (it rejects, or is missing entirely). The reliable path inside that
// iframe is the legacy hidden-textarea + document.execCommand('copy') trick. This
// helper tries the modern API first and falls back to the legacy one, returning a
// single boolean so callers can give honest "Copied" / "Copy failed" feedback
// instead of silently revealing a textarea (the old bug).

export interface ClipboardDeps {
  /** navigator.clipboard.writeText, or undefined when the API is unavailable. */
  writeText?: (text: string) => Promise<void>
  /** The hidden-textarea + execCommand fallback. Returns true on success. */
  execCopy?: (text: string) => boolean
}

/** navigator.clipboard.writeText bound to the clipboard, or undefined when the
 *  API is missing. Guarded for non-DOM (test) environments. */
function defaultWriteText(): ((text: string) => Promise<void>) | undefined {
  if (typeof navigator === 'undefined') return undefined
  const clip = navigator.clipboard
  if (!clip || typeof clip.writeText !== 'function') return undefined
  return clip.writeText.bind(clip)
}

/** Copy via a momentary off-screen <textarea> + execCommand('copy'). This works
 *  inside Figma's iframe where the async Clipboard API is blocked. Returns false
 *  (never throws) when there is no DOM or the command is unsupported. */
function defaultExecCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const active = document.activeElement as HTMLElement | null
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  // Keep it out of view and out of the layout flow so nothing flickers.
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  textarea.setAttribute('aria-hidden', 'true')
  document.body.appendChild(textarea)
  let ok = false
  try {
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    ok = document.execCommand('copy')
  } catch {
    ok = false
  } finally {
    document.body.removeChild(textarea)
    // Restore focus so the user's caret position is undisturbed.
    active?.focus?.()
  }
  return ok
}

/** Copy `text` to the clipboard, trying the modern API then the iframe-safe
 *  fallback. Resolves true only when something actually copied. */
export async function copyText(text: string, deps: ClipboardDeps = {}): Promise<boolean> {
  const writeText = deps.writeText ?? defaultWriteText()
  const execCopy = deps.execCopy ?? defaultExecCopy
  if (writeText) {
    try {
      await writeText(text)
      return true
    } catch {
      // The async API is present but blocked (the common Figma case) — fall back.
    }
  }
  return execCopy(text)
}
