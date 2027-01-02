import {build} from 'esbuild'
import {mkdir,copyFile} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const cwd=fileURLToPath(new URL('../app/wristband/extension/',import.meta.url))
const outdir=path.resolve(process.argv[2]||'work/reader-extension')
await mkdir(outdir,{recursive:true})
await build({absWorkingDir:cwd,entryPoints:['reader.jsx','portal.jsx'],outdir,
  bundle:true,minify:true,target:'chrome115',define:{'process.env.NODE_ENV':'"production"'}})
for(const file of ['manifest.json','worker.js','reader.html'])await copyFile(path.join(cwd,file),path.join(outdir,file))
