// Create two isolated Hosting releases from the same tested Pages build.
import { createHash } from 'node:crypto'
import { identifyingText } from './api/policy.js'
// Use the existing lab project guard. Never deploy from the experiment folder.
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [labPath,mode,audience,...extra] = process.argv.slice(2)
if (!['review','public'].includes(audience) || !labPath || !['--check','--deploy'].includes(mode) || extra.length)
  throw Error('Usage: node publish-site.mjs <ideasearchlab-source path> --check|--deploy review|public')
const lab = resolve(labPath)
const demo = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const review = audience === 'review'
const site = review ? 'brainstorming-demo' : 'brainstorming-demo-public'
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
  // Public tabs can still use prior builds. Review gets only its own current script,
  // with an independent cache key so a prior public release cannot be reused.
  const task = join(web,'demo.html')
  const taskHtml = readFileSync(task,'utf8')
  const currentScript = taskHtml.match(/src="\.\/assets\/(demo-[\w-]+\.js)"/)?.[1]
  if(!currentScript)throw Error('Missing demo script')
  let scriptReady=false
  for (const name of readdirSync(join(demo,'assets'))) {
    if (!/^(?:demo|index|dm-sans|dm-serif)-[\w-]+\.(?:js|css|woff2)$/.test(name)) continue
    if(name===currentScript)scriptReady=true
    if(review && name.endsWith('.js')){
      if(name!==currentScript)continue
      const js=readFileSync(join(demo,'assets',name),'utf8')
        .replaceAll('ucdStudentId','studentId').replaceAll('UCD Student ID','Student ID')
      const safeName='demo-'+createHash('sha256').update(js).digest('hex').slice(0,16)+'.js'
      writeFileSync(join(web,'assets',safeName),js)
      writeFileSync(task,taskHtml.replaceAll(currentScript,safeName))
    }else copyFileSync(join(demo,'assets',name),join(web,'assets',name))
  }
  if(!scriptReady)throw Error('Missing build asset')
  const home = join(web,'index.html')
  const html = readFileSync(home,'utf8')
  if((html.match(/href="mailto:/g)||[]).length!==3 || !html.includes('<div class="authors">'))
    throw Error('Expected the three public authors before packaging')
  if(review) {
    // Remove the author block before upload. Never ship a hidden byline.
    const anonymous = html.replace(/<div class="authors">[\s\S]*?(?=<p class="subtitle">)/,'')
      .replace('<head>','<head><meta name="robots" content="noindex,nofollow,noarchive">')
      .replace('Public demonstration ·','Research demonstration ·')
    if(/mailto:|class="authors"/i.test(anonymous) || !anonymous.includes('demo.html#task'))
      throw Error('Review landing page failed its isolation check')
    writeFileSync(home,anonymous)
    for (const name of readdirSync(web,{recursive:true})) {
      if(name==='assets')continue
      const content=readFileSync(join(web,name),'utf8')
      if(identifyingText(content) || /ucdStudentId/i.test(content) || /brainstorming-demo-public\.web\.app/i.test(content))
        throw Error('Attribution detected in review file '+name)
    }
  }
  const hosting = {
    site,public:'public',predeploy:['node check-project.mjs'],
    headers:[
      ...(review?[{source:'**',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'}]}]:[]),
      {source:'/',headers:[{key:'Cache-Control',value:review?'no-store':'no-cache'}]},
      {source:'**/*.html',headers:[{key:'Cache-Control',value:review?'no-store':'no-cache'}]},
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
