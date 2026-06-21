// Clipboard helper (src/v3/util/clipboard.ts). Figma's UI iframe usually blocks
// the async Clipboard API, so copyText must fall back to the execCommand path and
// report an honest boolean. These checks inject both deps so no real DOM is needed.

import { copyText } from '../src/v3/util/clipboard'

export async function runV3ClipboardChecks(check: (name: string, cond: boolean, detail?: string) => void) {
  // Happy path: the async API succeeds, the fallback is never touched.
  let execCalled = false
  const ok1 = await copyText('hello', {
    writeText: async () => {},
    execCopy: () => {
      execCalled = true
      return true
    },
  })
  check('v3 clipboard: async writeText success returns true', ok1 === true)
  check('v3 clipboard: fallback is skipped when the async API works', execCalled === false)

  // The Figma case: the async API rejects (blocked) -> fall back to execCommand,
  // which copies. The user still gets a true result (the old bug returned a thrown
  // error and silently revealed the textarea instead).
  let fallbackText = ''
  const ok2 = await copyText('payload', {
    writeText: async () => {
      throw new Error('NotAllowedError')
    },
    execCopy: (text) => {
      fallbackText = text
      return true
    },
  })
  check('v3 clipboard: a blocked async API falls back to execCommand', ok2 === true)
  check('v3 clipboard: the fallback receives the same text', fallbackText === 'payload')

  // Both paths fail -> false, so the caller can reveal the prompt for manual copy.
  const ok3 = await copyText('x', { writeText: async () => Promise.reject(new Error('blocked')), execCopy: () => false })
  check('v3 clipboard: both paths failing returns false', ok3 === false)

  // No async API at all (undefined) -> goes straight to the fallback.
  const ok4 = await copyText('y', { writeText: undefined, execCopy: () => true })
  check('v3 clipboard: a missing async API uses the fallback', ok4 === true)
}
