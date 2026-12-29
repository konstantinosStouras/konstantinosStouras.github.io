// Build the anonymous app once. The existing GitHub Pages mirror gets the same
// files plus the public byline. Firebase's public site reads the live app.
import { build } from 'vite'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addByline } from '../_service/byline.cjs'
import { identifyingText } from '../_service/api/policy.js'

const main='../_artifacts/main'
await build()
const html=readFileSync(join(main,'index.html'),'utf8')
if (identifyingText(html)||/mailto:|class="authors"/i.test(html))throw Error('Attribution in the anonymous welcome page')
mkdirSync('../assets',{recursive:true})
for (const name of readdirSync(join(main,'assets')))
  copyFileSync(join(main,'assets',name),join('../assets',name))
for (const name of ['demo.html','favicon.svg'])
  copyFileSync(join(main,name),join('..',name))
writeFileSync('../index.html',addByline(html))
