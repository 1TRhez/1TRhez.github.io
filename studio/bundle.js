import { build } from 'esbuild'
import { copyFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const options = { entryPoints: ['studio/worker.js'], bundle: true, format: 'esm', platform: 'browser',
  external: ['node:*'], alias: { esbuild: './studio/no-build-tools.js', 'javascript-obfuscator': './studio/no-build-tools.js' } }
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const name of ['cap.min.js', 'cap-floating.min.js', 'wasm-hashes.min.js', 'LICENSE']) {
    copyFileSync('node_modules/cap-widget/' + name, 'studio/public/vendor/' + name)
  }
  await build({ ...options, outfile: 'studio/public/_worker.js' })
}
