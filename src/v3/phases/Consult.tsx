// Phase 2 — Consult the AI. Two paths, one validation boundary: copy-paste (the
// no-key path) and Cerebras (the required live provider, reached only through the
// bundled loopback relay). Both run the model reply through the shared parser, so
// a verdict is only ever built from a strictly validated DesignSystem.

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DesignSystem, Inventory, MergeGroup } from '../../shared/types'
import { clusterAll } from '../../core/cluster'
import { parseSystem } from '../ai/parse'
import { refineSystem } from '../ai/refine'
import { buildSystemPrompt, type SystemPromptOptions } from '../ai/prompt'
import { CEREBRAS_MODELS, DEFAULT_CEREBRAS_MODEL, generateWithCerebras } from '../ai/cerebras'
import { copyText } from '../util/clipboard'
import type { V3Provider } from '../state/settings'

interface ConsultPhaseProps {
  inventory: Inventory | null
  initialProvider: V3Provider
  initialModel: string
  /** Naming + key-color knobs from Settings, folded into the prompt. */
  promptOptions?: SystemPromptOptions
  onSystem: (system: DesignSystem) => void
  onBack: () => void
  /** Persist a provider and/or model change so it survives the next session. The
   *  two are persisted independently, so switching provider never writes a model
   *  the user did not choose. */
  onPersist?: (patch: { provider?: V3Provider; model?: string }) => void
}

const PROVIDERS: { id: V3Provider; label: string }[] = [
  { id: 'copy-paste', label: 'Copy and paste' },
  { id: 'cerebras', label: 'Cerebras' },
]

export function ConsultPhase({ inventory, initialProvider, initialModel, promptOptions, onSystem, onBack, onPersist }: ConsultPhaseProps) {
  const [provider, setProvider] = useState<V3Provider>(initialProvider)
  const [pasted, setPasted] = useState('')
  // The API key lives only here, in component memory. It is never posted to the
  // sandbox, persisted to settings, or logged.
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState(() => (CEREBRAS_MODELS.includes(initialModel as never) ? initialModel : DEFAULT_CEREBRAS_MODEL))
  const [busy, setBusy] = useState(false)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [showPrompt, setShowPrompt] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  // The prompt needs ΔE clustering hints. Clustering depends only on the inventory
  // (expensive, async), so it runs once per scan; the prompt also folds in the
  // user's naming choices, so it is memoized separately and rebuilt when those
  // change without re-clustering. Until the clusters land, build/copy are disabled.
  const [clusters, setClusters] = useState<MergeGroup[] | null>(null)

  useEffect(() => {
    if (!inventory) {
      setClusters(null)
      return
    }
    let alive = true
    setClusters(null)
    clusterAll(inventory).then((result) => {
      if (alive) setClusters(result)
    })
    return () => {
      alive = false
    }
  }, [inventory])

  const prompt = useMemo(
    () => (inventory && clusters ? buildSystemPrompt(inventory, clusters, promptOptions) : ''),
    [inventory, clusters, promptOptions],
  )

  // The one door from untrusted model text to a verdict: strictly parse, then
  // deterministically tidy (integer sizes, drop fully-transparent cruft, and
  // enrich merge suggestions with near-duplicates the model may have missed).
  const accept = (text: string) => {
    const result = parseSystem(text)
    if (result.ok) {
      setErrors([])
      onSystem(inventory ? refineSystem(result.system, inventory) : result.system)
    } else {
      setErrors(result.errors)
    }
  }

  const copyPrompt = async () => {
    const ok = await copyText(prompt)
    if (ok) {
      setCopyState('copied')
      window.setTimeout(() => setCopyState('idle'), 1500)
      return
    }
    // Both the async API and the iframe-safe fallback failed; reveal the prompt so
    // the user can select and copy it by hand.
    setCopyState('failed')
    setShowPrompt(true)
  }

  const generate = async () => {
    if (!inventory || busy || !prompt) return
    setErrors([])
    setBusy(true)
    const controller = new AbortController()
    abortRef.current = controller
    const result = await generateWithCerebras(prompt, apiKey, model, { signal: controller.signal })
    abortRef.current = null
    setBusy(false)
    if (result.ok) {
      accept(result.text)
    } else if (!controller.signal.aborted) {
      setErrors([result.error])
    }
  }

  const cancel = () => abortRef.current?.abort()

  return (
    <section className="phase">
      <button type="button" className="link" onClick={onBack}>
        Back to scan
      </button>
      <h1 className="phase__title">Consult the AI</h1>
      <p className="phase__lead">
        {inventory
          ? `Scanned ${inventory.colors.length} colors and ${inventory.type.length} text styles. An AI turns this into a finished system.`
          : 'Nothing scanned yet.'}
      </p>

      <div className="segmented" role="tablist" aria-label="AI path">
        {PROVIDERS.map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={provider === option.id}
            className="segmented__btn"
            data-active={provider === option.id}
            disabled={busy}
            onClick={() => {
              setProvider(option.id)
              setErrors([])
              onPersist?.({ provider: option.id })
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      {provider === 'copy-paste' ? (
        <div className="path">
          <div className="row">
            <button type="button" className="btn" onClick={copyPrompt} disabled={!prompt}>
              {copyState === 'copied'
                ? 'Copied ✓'
                : copyState === 'failed'
                  ? 'Copy failed — shown below'
                  : prompt
                    ? 'Copy prompt'
                    : 'Preparing…'}
            </button>
            <button type="button" className="link" onClick={() => setShowPrompt((value) => !value)}>
              {showPrompt ? 'Hide prompt' : 'Show prompt'}
            </button>
          </div>
          {showPrompt ? <textarea className="textarea textarea--prompt" readOnly value={prompt} aria-label="Prompt" /> : null}
          <label className="field">
            <span className="field__label">Paste the AI reply</span>
            <textarea
              className="textarea"
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              placeholder="Paste the model's JSON reply here"
              spellCheck={false}
            />
          </label>
          <button type="button" className="btn btn--primary" onClick={() => accept(pasted)} disabled={!pasted.trim()}>
            Build the system
          </button>
        </div>
      ) : (
        <div className="path">
          <label className="field">
            <span className="field__label">Cerebras API key</span>
            <input
              className="input"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="Stored only for this session"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
            />
          </label>
          <label className="field">
            <span className="field__label">Model</span>
            <select
              className="select"
              value={model}
              onChange={(event) => {
                setModel(event.target.value)
                onPersist?.({ model: event.target.value })
              }}
              disabled={busy}
            >
              {CEREBRAS_MODELS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <p className="note">
            Cerebras is reached only through the bundled relay on localhost. Run <code>node relay/index.js</code> from the repository first.
          </p>
          {busy ? (
            <div className="row">
              <div className="spinner" role="status" aria-label="Generating" />
              <button type="button" className="btn" onClick={cancel}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn--primary" onClick={generate} disabled={!apiKey.trim() || !inventory || !prompt}>
              Generate the system
            </button>
          )}
        </div>
      )}

      {errors.length > 0 ? (
        <div className="errnote" role="alert">
          <strong>The reply was not usable.</strong>
          <ul>
            {errors.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
