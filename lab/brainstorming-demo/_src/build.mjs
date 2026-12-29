import { build } from 'vite'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import { identifyingText } from '../_service/api/policy.js'

const main='../_artifacts/main'
await build()
const html=readFileSync(join(main,'index.html'),'utf8')
if (identifyingText(html)||/mailto:|class="authors"/i.test(html))throw Error('Attribution in the anonymous welcome page')
