// The Stouras page reads this single static release directly.
import { identifyingText } from './api/policy.js'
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
const docs = readFileSync(join(demo,'README.md'),'utf8').toLowerCase()
if (['web.app','firebaseapp.com'].some(domain=>docs.includes(site+'.'+domain)))
  throw Error('Remove the review URL from public documentation before publishing')
const artifacts = join(demo,'_artifacts')
mkdirSync(artifacts,{recursive:true})
const stage = mkdtempSync(join(artifacts,'hosting-'))
try {
  const options = {cwd:stage,stdio:'inherit',env:{...process.env,GCLOUD_PROJECT:project,FIREBASE_PROJECT:project}}
  for (const file of ['.firebaserc','check-project.mjs'])
    copyFileSync(join(lab,file),join(stage,file))
  const web = join(stage,'public')
  const hosting = {site,predeploy:['node check-project.mjs']}
  const dist = join(artifacts,'main')
  const html = readFileSync(join(dist,'index.html'),'utf8')
  if(/mailto:|class="authors"/i.test(html)||!html.includes('<nav'))
    throw Error('Main page failed its isolation check')
  mkdirSync(join(web,'assets'),{recursive:true})
  for(const name of readdirSync(dist,{recursive:true})){
    if(name==='assets')continue
    const path=String(name).replaceAll('\\','/')
    if(!/^(?:index\.html|demo\.html|favicon\.svg|assets\/[\w.-]+\.(?:css|js|woff2|svg|png|jpg|jpeg|webp))$/.test(path))
      throw Error('Unexpected public file '+name)
    const content=readFileSync(join(dist,name),'utf8')
    if(identifyingText(content) || /ucdStudentId/i.test(content))
      throw Error('Attribution in main file '+name)
    if(content.toLowerCase().includes(project.toLowerCase()) || /cloudfunctions\.net/i.test(content))
      throw Error('Backend project or function URL in main file '+name)
    copyFileSync(join(dist,name),join(web,name))
  }
  hosting.public='public'
  hosting.rewrites=[{source:'/api/assistant',function:{functionId:'brainstormingDemoAI',region:'europe-west1'}}]
  // Only static assets need cross-origin reads. The gateway handles its own CORS.
  const shared={key:'Access-Control-Allow-Origin',value:'*'}
  hosting.headers=[
    {source:'**',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'}]},
    {source:'/',headers:[shared,{key:'Cache-Control',value:'no-store'}]},
    {source:'**/*.html',headers:[shared,{key:'Cache-Control',value:'no-store'}]},
    {source:'/favicon.svg',headers:[shared]},
    {source:'/assets/**',headers:[shared,{key:'Cache-Control',value:'public,max-age=31536000,immutable'}]}
  ]
  writeFileSync(join(stage,'firebase.json'),JSON.stringify({hosting}))
  execFileSync(process.execPath,['check-project.mjs'],options)
  console.log('Demo site',site,'in',project,'main build')
  if (mode === '--deploy')
    execFileSync('firebase',['deploy','--only','hosting:'+site,'--project',project,'--non-interactive'],
      {...options,shell:process.platform==='win32'})
} catch(error) {
  try {
    const trace=readFileSync(join(stage,'firebase-debug.log'),'utf8')
    console.error(trace.split('\n').filter(line=>/TypeError:|ReferenceError:|SyntaxError:|^ +at /.test(line)).slice(-10).join('\n'))
  } catch {}
  throw error
} finally {
  rmSync(stage,{recursive:true,force:true,maxRetries:3})
}
