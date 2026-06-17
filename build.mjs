import * as esbuild from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const watch = process.argv.includes('--watch')
// Minify production bundles (smaller plugin); inline sourcemaps in dev/watch so
// errors map back to TypeScript. Both are off-by-default in esbuild otherwise.
const minify = !watch
const sourcemap = watch ? 'inline' : false

// The 2.5 interface: a single inlined UI (src/ui.tsx → src/ui2/**) with its
// styles in src/ui2/styles.css. (The parallel `--next` flag and the retired
// src/ui/** tree were removed at the 2.5 cut-over.)
const uiEntry = 'src/ui.tsx'
const uiStyles = 'src/ui2/styles.css'

// Figma's UI is a sandboxed iframe with no server to load external scripts from,
// so the bundled UI JS must be inlined into a single HTML file.
const htmlInlinePlugin = {
  name: 'html-inline',
  setup(build) {
    build.onEnd(async (result) => {
      if (result.errors.length) return
      const js = result.outputFiles?.find((f) => f.path.endsWith('.js'))?.text ?? ''
      const css = await readFile(uiStyles, 'utf8')
      const template = await readFile('src/ui.html', 'utf8')
      await mkdir('dist', { recursive: true })
      // Function-form replacements so `$`-sequences in CSS/JS aren't treated as
      // special replacement patterns. Single-file output for the Figma iframe.
      const html = template.replace('<!--STYLES-->', () => css).replace('<!--SCRIPT-->', () => `<script>${js}</script>`)
      await writeFile('dist/ui.html', html)
      console.log('built dist/ui.html')
    })
  },
}

const codeCtx = await esbuild.context({
  entryPoints: ['src/code.ts'],
  bundle: true,
  outfile: 'dist/code.js',
  target: 'es2017',
  format: 'iife',
  minify,
  sourcemap,
  logLevel: 'info',
})

const uiCtx = await esbuild.context({
  entryPoints: [uiEntry],
  bundle: true,
  write: false, // keep output in memory so the inline plugin can read it
  outfile: 'dist/ui.js',
  target: 'es2017',
  format: 'iife',
  jsx: 'automatic',
  minify,
  sourcemap,
  define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
  plugins: [htmlInlinePlugin],
  logLevel: 'info',
})

if (watch) {
  await codeCtx.watch()
  await uiCtx.watch()
  console.log('LintSense: watching for changes...')
} else {
  await codeCtx.rebuild()
  await uiCtx.rebuild()
  await codeCtx.dispose()
  await uiCtx.dispose()
  console.log('LintSense: build complete')
}
