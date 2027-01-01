import { build } from 'esbuild'

await build({
  entryPoints:['packages/desktop/practice.mjs'], bundle:true, platform:'node',
  target:'node24', format:'cjs', outfile:'packages/desktop/dist/practice.cjs',
  legalComments:'eof', minify:true,
})
