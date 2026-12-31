// Run from _src. With --local, serve the public wrapper before GitHub Pages deploys.
// --example simulates a later edit to only the main site, entirely inside Chrome.
import {chromium} from 'playwright'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {identifyingText} from '../_service/api/policy.js'
import {studyTitle} from './title.js'

const main='https://brainstorming-demo.web.app/'
const attributed='https://www.stouras.com/brainstorming-demo/'
const local=process.argv.includes('--local'),example=process.argv.includes('--example')
const trialTitle='Experimental design and creative teams'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome'})
try{
  const errors=[]
  await mkdir('../_artifacts',{recursive:true})
  const wrapper=async file=>(await readFile('../'+file,'utf8')).replace(/^---[\s\S]*?---\r?\n/,'')
  const pages=[]
  for(const [name,base] of [['main',main],['public',attributed]]){
    const p=await browser.newPage({viewport:{width:1440,height:940}})
    pages.push(p)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    if(local)await p.route(attributed+'**',async r=>{
      const js=r.request().url().endsWith('view.js')
      await r.fulfill({contentType:js?'text/javascript':'text/html; charset=utf-8',body:await wrapper(js?'view.js':'short-link.html')})
    })
    let change=false
    await p.route(main+'**',async r=>{
      const file=r.request().url().slice(main.length).split('#')[0]||'index.html'
      if(!change||!(/\.html$|\.js$/.test(file)))return r.continue()
      const response=await r.fetch()
      let text=(await response.text()).replaceAll(studyTitle,trialTitle)
      if(file==='index.html'){
        text=text.replace('</nav>', '<section><a href="https://example.invalid/data">Data</a></section><section><a href="https://example.invalid/reg1">Registration 1</a></section><section><a href="https://example.invalid/reg2">Registration 2</a></section></nav>')
      }
      await r.fulfill({response,body:text})
    })
    await p.goto(base)
    await p.locator('main h1').waitFor()
    assert.equal(await p.title(),studyTitle)
    if(example){
      change=true
      await p.reload()
      await p.locator('main h1').waitFor()
    }
    const expected=example?trialTitle:studyTitle
    assert.equal(await p.locator('main h1').innerText(),expected)
    assert.equal(await p.title(),expected)
    assert.equal(await p.locator('.authors a[href^="mailto:"]').count(),base===main?0:3)
    if(base===main)assert(!identifyingText(await p.content()))
    if(example){
      assert.equal(await p.locator('nav a').count(),7)
      assert.equal(await p.locator('nav a[href^="https://example.invalid/"]').count(),3)
    }
    if(!example){
      assert.deepEqual(await p.locator('nav section > a').allTextContents(),['Experience the full study','Explore the four study conditions'])
      assert.equal(await p.locator('nav a[href$="#study"]').count(),1)
      assert.deepEqual(await p.locator('nav section > span.forthcoming').allTextContents(),['Data collected','Code'])
      assert.equal(await p.locator('nav section > p').count(),5)
      assert.equal(await p.locator('nav section:nth-child(2) a').getAttribute('href'),base===main?'demo.html#task':'#task')
      assert.equal(await p.locator('nav section:nth-child(2) p').innerText(),'Brainstorm with or without live AI assistance, skipping the instructions and setup screens.')
    }
    if(!example)for(const width of [1440,390]){
      await p.setViewportSize({width,height:900})
      await p.evaluate(()=>document.fonts.ready)
      const panel=p.locator('nav section:nth-child(3) details')
      const toggle=panel.getByText('Pre-registrations',{exact:true})
      const links=panel.locator('a')
      assert(!await links.first().isVisible())
      await toggle.click()
      assert.deepEqual(await links.evaluateAll(items=>items.map(a=>a.href)),['https://aspredicted.org/3kh4iu.pdf','https://aspredicted.org/aq3ra8.pdf'])
      assert.deepEqual(await links.locator('strong').allTextContents(),['Main study','Human evaluation of ideas'])
      assert.deepEqual(await links.locator('time').allTextContents(),['23 June 2026','22 December 2026'])
      const notes=panel.locator('.records a + p')
      assert.equal(await notes.count(),2)
      assert(await p.locator('nav section p').evaluateAll(items=>items.length===7 && items.every(el=>getComputedStyle(el).textAlign==='justify')))
      assert(await notes.first().isVisible() && await notes.last().isVisible())
      assert(await links.first().isVisible() && await links.last().isVisible())
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
      await p.screenshot({path:'../_artifacts/'+name+'-registrations-'+width+'.png',fullPage:true})
      await toggle.click()
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth))
      await p.screenshot({path:'../_artifacts/'+name+'-'+width+'.png',fullPage:true})
    }
    if(!example){
      await p.goto(base+(base===main?'demo.html':'')+'#instructions')
      await p.waitForURL(base)
      await p.locator('main h1').waitFor()
    }
    console.log(name,await p.title(),await p.locator('nav section > a').allTextContents())
    for(const mode of ['task','study']){
      const link=p.locator('nav a[href$="#'+mode+'"]')
      await link.click()
      await p.locator('#root > header').waitFor()
      await p.waitForFunction(title=>document.title.endsWith(' | '+title),expected)
      assert(p.url().startsWith(base))
      if(mode==='task'){
        assert.equal(await p.locator('.top span').innerText(),'Exact demo of the research study')
        assert.equal(await p.locator('.tools a').count(),0)
      }
      await p.getByText('← Back to welcome',{exact:true}).click()
      await p.waitForURL(base)
      await p.locator('main h1').waitFor()
      assert.equal(await p.title(),expected)
    }
  }
  const normalized=p=>p.evaluate(()=>{
    const page=document.querySelector('main').cloneNode(true)
    page.querySelector('.authors')?.remove()
    return page.innerHTML.replaceAll('demo.html#','#').replace(/>\s+</g,'><')
  })
  assert.equal(await normalized(pages[0]),await normalized(pages[1]))
  assert.deepEqual(errors,[])
  console.log('Welcome HTML matches after accounting for byline and internal routing.')
} finally{await browser.close()}
