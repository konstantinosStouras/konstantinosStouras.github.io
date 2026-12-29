// Publish the same static build used by Pages to the dedicated demo site.
// Use the existing lab project guard. Never deploy from the experiment folder.
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [labPath,mode,...extra] = process.argv.slice(2)
if (!labPath || !['--check','--deploy'].includes(mode) || extra.length)
  throw Error('Usage: node publish-site.mjs <ideasearchlab-source path> --check|--deploy')
const lab = resolve(labPath)
const demo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const site = 'brainstorming-demo'
const project = JSON.parse(readFileSync(join(lab,'.firebaserc'),'utf8')).projects.default
if (project !== 'ideasearchlab' || site === project)
  throw Error('Expected the IdeaSearchLab source project and a separate demo site')
const artifacts = join(demo,'_artifacts')
mkdirSync(artifacts,{recursive:true})
const stage = mkdtempSync(join(artifacts,'hosting-'))
try {
  const options = {cwd:stage,stdio:'inherit',env:{...process.env,GCLOUD_PROJECT:project,FIREBASE_PROJECT:project}}
  for (const file of ['.firebaserc','check-project.mjs'])
    copyFileSync(join(lab,file),join(stage,file))
  const web = join(stage,'public')
  mkdirSync(join(web,'assets'),{recursive:true})
  for (const file of ['index.html','demo.html','favicon.svg'])
    copyFileSync(join(demo,file),join(web,file))
  // Retain prior hashed builds for open tabs. Never include source, tests or server files.
  for (const name of readdirSync(join(demo,'assets'))) {
    if (!/^(?:demo|index|dm-sans|dm-serif)-[\w-]+\.(?:js|css|woff2)$/.test(name)) continue
    copyFileSync(join(demo,'assets',name),join(web,'assets',name))
  }
  const hosting = {
    site,public:'public',predeploy:['node check-project.mjs'],
    headers:[
      {source:'/',headers:[{key:'Cache-Control',value:'no-cache'}]},
      {source:'**/*.html',headers:[{key:'Cache-Control',value:'no-cache'}]},
      {source:'/assets/**',headers:[{key:'Cache-Control',value:'public,max-age=31536000,immutable'}]}
    ]
  }
  writeFileSync(join(stage,'firebase.json'),JSON.stringify({hosting}))
  execFileSync(process.execPath,['check-project.mjs'],options)
  console.log('Demo site',site,'in',project,'with',readdirSync(join(web,'assets')).length,'static assets')
  if (mode === '--deploy')
    execFileSync('firebase',['deploy','--only','hosting:'+site,'--project',project,'--non-interactive'],
      {...options,shell:process.platform==='win32'})
} finally {
  rmSync(stage,{recursive:true,force:true,maxRetries:3})
}
