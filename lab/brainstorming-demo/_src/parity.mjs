// Run from _src after updating only the main site. No paid assistant requests.
import {chromium,request} from 'playwright'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {addByline} from '../_service/byline.cjs'
import {identifyingText} from '../_service/api/policy.js'

const main='https://brainstorming-demo.web.app/'
const attributed='https://brainstorming-demo-public.web.app/'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome'})
try{
  const errors=[]
  await mkdir('../_artifacts',{recursive:true})
  const paths=new Set(['','index.html','demo.html','favicon.svg'])
  for(const [name,base] of [['main',main],['public',attributed]]){
    const p=await browser.newPage()
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    const files=new Set()
    const listener=req=>files.add(req.url())
    p.on('request',listener)
    for(const width of [1440,390]){
      await p.setViewportSize({width,height:900})
      await p.goto(base)
      await p.evaluate(()=>document.fonts.ready)
      assert.equal(await p.locator('.authors a[href^="mailto:"]').count(),base===main?0:3)
      const metrics=await p.evaluate(()=>({
        gap:document.querySelector('.subtitle').getBoundingClientRect().top-document.querySelector('h1').getBoundingClientRect().bottom,
        fits:document.documentElement.scrollWidth<=window.innerWidth
      }))
      assert(metrics.fits)
      if(base===main)assert(metrics.gap>=15&&metrics.gap<=25)
      console.log(name,width,metrics)
      await p.screenshot({path:'../_artifacts/'+name+'-'+width+'.png',fullPage:true})
    }
    for(const mode of ['instructions','study','task']){
      await p.goto(base+'demo.html#'+mode)
      await p.locator('#root > header').waitFor()
      await p.getByText('← Back to welcome',{exact:true}).click()
      await p.waitForURL(base)
    }
    p.off('request',listener)
    for(const url of files){
      assert(url.startsWith(base),'Unexpected external request: '+url)
      paths.add(url.slice(base.length).split('#')[0])
    }
    await p.close()
  }
  const api=await request.newContext()
  for(const path of paths){
    const [a,b]=await Promise.all([main,attributed].map(base=>api.get(base+path)))
    assert.equal(a.status(),200,path)
    assert.equal(b.status(),200,path)
    const raw=await a.body()
    assert(!identifyingText(raw.toString()),'Main site attribution in '+path)
    assert(raw.equals(await readFile('../_artifacts/main/'+(path||'index.html'))),'Outdated main file '+path)
    const expected=!path||path==='index.html'?Buffer.from(addByline(raw.toString())):raw
    assert(expected.equals(await b.body()),'Unexpected public change in '+path)
    if(!path||path.endsWith('.html')){
      assert.match(a.headers()['x-robots-tag'],/noindex/)
      assert.match(b.headers()['cache-control'],/no-store/)
    }
    console.log('Verified',path||'/')
  }
  await api.dispose()
  assert.deepEqual(errors,[])
} finally{await browser.close()}
