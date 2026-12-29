// Package one isolated demo function using the lab's existing Firebase project.
// The lab checkout is read-only. There is no second Firebase project declaration.
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [labPath,mode,kind='ai',...extra] = process.argv.slice(2)
if (!['ai','byline'].includes(kind) || !labPath || !['--check','--deploy'].includes(mode) || extra.length)
  throw Error('Usage: node package-gateway.mjs <ideasearchlab-source path> --check|--deploy [ai|byline]')
const lab = resolve(labPath)
const service = dirname(fileURLToPath(import.meta.url))
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const project = read(join(lab, '.firebaserc')).projects.default
const labFunctions = read(join(lab, 'firebase.json')).functions
if (project !== 'ideasearchlab' || !labFunctions.predeploy?.includes('node check-project.mjs'))
  throw Error('Expected the guarded IdeaSearchLab source project')
const runtime = 'nodejs' + read(join(service, 'api/package.json')).engines.node
const publicPage = kind === 'byline'
const codebase = publicPage?'brainstorming-public':'brainstorming-demo'
const target = 'functions:'+codebase+':'+(publicPage?'brainstormingDemoPublic':'brainstormingDemoAI')
const artifacts = resolve(service, '../_artifacts')
mkdirSync(artifacts, {recursive:true})
const stage = mkdtempSync(join(artifacts, 'gateway-'))
try {
  const options = {cwd:stage,stdio:'inherit',env:{...process.env,GCLOUD_PROJECT:project,FIREBASE_PROJECT:project}}
  for (const file of ['.firebaserc','check-project.mjs'])
    copyFileSync(join(lab,file),join(stage,file))
  const api = join(stage,'api')
  mkdirSync(api)
  for (const file of ['package.json','package-lock.json'])
    copyFileSync(join(service,'api',file),join(api,file))
  if(publicPage){
    copyFileSync(join(service,'public-site.cjs'),join(api,'index.js'))
    copyFileSync(join(service,'byline.cjs'),join(api,'byline.cjs'))
  }else{
    for(const file of ['index.js','policy.js'])copyFileSync(join(service,'api',file),join(api,file))
  }
  const functions = {source:'api',codebase,runtime,predeploy:labFunctions.predeploy}
  writeFileSync(join(stage,'firebase.json'), JSON.stringify({functions:[functions]}))
  execFileSync(process.execPath,['check-project.mjs'],options)
  execFileSync(process.execPath,['--check','index.js'],{...options,cwd:api})
  if(publicPage)execFileSync(process.execPath,['--check','byline.cjs'],{...options,cwd:api})
  else execFileSync(process.execPath,['--test','policy.test.js'],{...options,cwd:join(service,'api')})
  console.log('Gateway package verified',project,target,runtime)
  if (mode === '--deploy') {
    const shell = process.platform === 'win32'
    execFileSync('npm',['ci','--ignore-scripts','--no-audit','--no-fund'],{...options,cwd:api,shell})
    execFileSync('firebase',['deploy','--only',target,'--project',project,'--non-interactive'],{...options,shell})
  }
} finally {
  // Remove only the new temporary package created by this invocation.
  rmSync(stage,{recursive:true,force:true,maxRetries:3})
}
