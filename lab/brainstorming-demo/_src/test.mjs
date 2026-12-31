import {chromium} from 'playwright'
import {createServer} from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {extname} from 'node:path'
import assert from 'node:assert/strict'
const srv=createServer(async(req,res)=>{
  let file=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html'
  if(!/^(?:index\.html|demo\.html|favicon\.svg|assets\/[\w.-]+)$/.test(file)){res.writeHead(404);res.end();return}
  try{
    let data=await readFile('../_artifacts/main/'+file)
    res.setHeader('Content-Type',({'.svg':'image/svg+xml','.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.woff2':'font/woff2'})[extname(file)])
    res.end(data)
  }catch{res.writeHead(404);res.end()}
})
await new Promise(r=>srv.listen(0,'127.0.0.1',r))
const base=process.env.DEMO_URL||'http://127.0.0.1:'+srv.address().port+'/'
const review=!process.env.DEMO_URL||new URL(base).hostname==='brainstorming-demo.web.app'
const staticBase=review?base:'https://brainstorming-demo.web.app/'
const endpoint=new URL('/api/assistant',staticBase).href
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome'})
const errors=[],requests=[]
await mkdir('../_artifacts',{recursive:true})
async function page(options={}){
  const p=await browser.newPage({viewport:{width:1366,height:800},...options})
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  // Intercept the exact gateway in regression tests so CI never spends credits.
  let turn=0
  await p.route(endpoint,async route=>{
    const r=route.request()
    assert.equal(r.method(),'POST')
    const data=r.postDataJSON()
    assert.deepEqual(Object.keys(data).sort(),['messages','scope'])
    assert.equal(data.messages.at(-1).role,'user')
    if(data.scope==='group')assert.equal(data.messages.length,1)
    if(data.messages.at(-1).content==='Suggest'&&turn===1)assert.equal(data.messages.length,3)
    await route.fulfill({json:{model:'claude-sonnet-4-6',text:++turn===1?'Pattern relay':'Another answer'}})
  })
  p.on('request',r=>{requests.push(r.url());if(r.url()===endpoint||r.url()===staticBase+'favicon.svg'&&r.method()==='GET')return;
    if(!review&&r.method()==='GET'&&r.url().startsWith(staticBase)&&['fetch','script','font','stylesheet'].includes(r.resourceType()))return;
    if(r.method()!=='GET'||!r.url().startsWith(base)||!['document','script','stylesheet','font'].includes(r.resourceType()))errors.push(r.url())})
  return p
}
const shot=async(p,id)=>{await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(300);await p.screenshot({path:'../_artifacts/'+id+'.png'})}
const btn=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'})
const pick=async(p,i,v)=>{
  await p.getByRole('combobox').nth(i).click()
  await p.getByRole('option').nth(v).click()
}
const body=p=>p.locator('body').innerText()
async function checkRegistration(p){
 const fields=p.locator('.registration-fields')
 await fields.waitFor()
 assert.equal(await p.locator('.participation + .registration-fields').count(),1)
 assert.equal(await fields.locator('select:disabled,input:disabled').count(),9)
 const consent=p.getByRole('checkbox',{name:/^I agree/})
 await consent.check()
 assert.equal(await fields.locator('select:enabled,input:enabled').count(),9)
 assert.doesNotMatch(await body(p),/student id/i)
 assert.deepEqual(await fields.locator('label > span').allTextContents(),['Age','Gender','Nationality','Country of residence','Level of Study','Work Experience (in years)','Occupation','Industry','English Fluency'])
 for(const field of await fields.locator('select,input').all()){
   await field.focus()
   assert.equal(await field.evaluate(el=>getComputedStyle(el).outlineStyle),'none')
 }
 const selects=fields.locator('select')
 assert.deepEqual(await selects.evaluateAll(list=>list.map(el=>el.options.length-1)),[6,5,197,197,5,7,20,5])
 for(const select of await selects.all())await select.selectOption({index:1})
 const years=fields.locator('input[type=number]')
 await years.fill('51')
 assert(await years.evaluate(el=>el.validity.rangeOverflow))
 await years.fill('3')
 assert(await years.evaluate(el=>el.validity.valid))
 await consent.uncheck()
 assert(await years.isDisabled())
 assert.equal(await years.inputValue(),'')
}
async function checkIdeaFocus(p){
 for(const field of [p.getByPlaceholder('Idea title',{exact:true}),p.getByPlaceholder(/^Description/)]){
   await field.focus()
   const style=await field.evaluate(el=>{
     const card=el.closest('[class*="addPill"]')
     return [getComputedStyle(el).outlineStyle,getComputedStyle(card).borderTopStyle]
   })
   assert.deepEqual(style,['none','solid'])
 }
}
async function checkBrief(p,ai){
 const workspace=p.locator('main.experiment')
 const toggle=workspace.getByRole('button',{name:'Hide task description',exact:true})
 await toggle.waitFor()
 const open=await workspace.innerText()
 assert.match(open,/Usefulness: Is the idea practical/)
 assert.match(open,/Novelty: Is the idea original/)
 assert.match(open,/Overall Quality: Is the idea strong/)
 assert.doesNotMatch(open,/Financial Value:|Feasibility:|\{minutes\}/)
 assert.equal(open.includes('Anthropic’s Claude Sonnet 4.6'),!!ai)
 await toggle.click()
 const show=workspace.getByRole('button',{name:'Show task description',exact:true})
 assert.equal(await show.getAttribute('aria-expanded'),'false')
 assert.doesNotMatch(await workspace.innerText(),/Task Brief|Design a new product using fabric|Consider novelty|Usefulness:|37°C \(body temperature\)/i)
 await show.click()
 assert.equal(await toggle.getAttribute('aria-expanded'),'true')
}
let p=await page()
try{

const press=name=>btn(p,name).click()
const checkIcon=async()=>{
 const icon=await p.locator('link[rel=icon]').getAttribute('href')
 assert.equal(new URL(icon,p.url()).href,staticBase+'favicon.svg')
 const res=await p.request.get(staticBase+'favicon.svg')
 assert.match(res.headers()['content-type'],/image\/svg\+xml/)
 assert.equal((await res.text()).replace(/\r/g,''),(await readFile('public/favicon.svg','utf8')).replace(/\r/g,''))
}
const go=async mode=>{
 await p.goto(base)
 await p.locator('main h1').waitFor()
 assert.equal(await p.locator('a[href^="mailto:"]').count(),review?0:3)
 if(review){
   const gap=await p.evaluate(()=>document.querySelector('.subtitle').getBoundingClientRect().top-document.querySelector('h1').getBoundingClientRect().bottom)
   assert(gap>=15 && gap<26)
   const {identifyingText}=await import('../_service/api/policy.js')
   for(const name of ['index.html','demo.html']){
     const r=await p.request.get(base+name)
     if(process.env.DEMO_URL)assert.match(r.headers()['x-robots-tag'],/noindex/)
     const html=await r.text()
     assert(!identifyingText(html))
     assert.doesNotMatch(html,/ideasearchlab|cloudfunctions\.net/i)
   }
 }
 await checkIcon()
 const link=p.locator('nav a[href$="#'+mode+'"]')
 if(await link.count())await link.click()
 else await p.goto(base+(review?'demo.html':'')+'#'+mode)
 await p.locator('#root > header').waitFor()
 await checkIcon()
}
const title=()=>p.getByPlaceholder('Idea title',{exact:true})
const add=async(n,group=false)=>{
 await title().fill(n)
 await p.getByPlaceholder(/^Description/).fill('A removable panel reveals warm handprints on a textile.')
 await press(group?'Add':'+ Add Idea')
}
const ask=async text=>{
 let ai=p.getByPlaceholder(/Ask something/)
 await ai.fill(text);await ai.press('Enter');await p.locator('textarea[aria-label="Assistant message"]:not([readonly])').waitFor()
}
const clean=async()=>{
 assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length,document.cookie]),[0,0,''])
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false)
}
{
await go('task')
await pick(p,0,1)
const url=endpoint
const draft=p.getByLabel('Assistant message')
for(const [error,notice] of [['minute',/in a minute/],['day',/midnight UTC/],['provider',/unavailable/]]){
  await p.route(url,r=>r.fulfill({json:{error}}),{times:1})
  await ask('Please refine this idea')
  assert.match(await p.getByRole('alert').innerText(),notice)
  assert.equal(await draft.inputValue(),'Please refine this idea')
}
await ask('Please refine this idea')
assert.equal(await draft.inputValue(),'')
assert.equal(await p.getByRole('alert').count(),0)
await ask('Suggest')
await p.getByText('Another answer',{exact:true}).waitFor()
const held=new Promise(resolve=>p.route(url,r=>{resolve(r)},{times:1}))
await draft.fill('Pending request')
await draft.press('Enter')
const route=await held
await press('Restart task')
await route.fulfill({json:{model:'claude-sonnet-4-6',text:'Stale reply'}}).catch(()=>{})
await p.waitForTimeout(300)
assert.doesNotMatch(await body(p),/Stale reply|Another answer|Pending request/)
assert.equal(await draft.inputValue(),'')
console.log('Draft recovery, follow-up, reset during send passed')
await p.close()
p=await page()
await go('study')
await shot(p,'study')
await press('Continue to the tour')
await press('Skip tour')
await checkRegistration(p)
const agree=p.getByRole('checkbox',{name:/^I agree/})
const disagree=p.getByRole('checkbox',{name:/^I disagree/})
assert(await btn(p,'Continue').isDisabled())
await agree.check()
await disagree.check()
assert.equal(await p.locator('.registration-fields').count(),0)
assert(!await agree.isChecked())
await press('Exit study')
await p.waitForURL(base)
await go('study')
await press('Continue to the tour')
await press('Skip tour')
assert(!await agree.isChecked() && !await disagree.isChecked())
await agree.check()
await press('Continue to waiting room')
await press('Read individual instructions')
await press('Start')
await checkBrief(p,true)
await ask('Suggest an idea')
await p.getByText('Pattern relay',{exact:true}).waitFor()
for(const x of ['Scarf','Sock','Jacket','Cap','Glove'])await add('Test '+x)
assert.equal(await title().count(),0)
await press('Proceed to Selection')
assert(await btn(p,'Finish & Submit').isDisabled())
await btn(p,'Select').first().click()
await press('Finish & Submit')
await press('Start')
assert.equal(await p.getByRole('heading',{name:/Test /}).count(),3)
assert(!(await body(p)).includes('Pattern relay'))
await checkBrief(p,true)
await add('Test group idea',true)
await ask('How to improve?')
const msg=p.getByPlaceholder(/Type a message/)
await msg.fill('Please vote');await msg.press('Enter')
await p.getByText(/My shortlist/).waitFor()
await press('Proceed to Voting')
await press('Got it')
assert(await btn(p,'Submit Votes').isDisabled())
for(const n of ['Warm-up band','Tea sleeve','Practice mat']){
 const title=p.getByRole('heading',{name:n,exact:true})
 await title.locator('..').getByRole('button',{name:'Vote',exact:true}).click()
}
await press('Submit Votes')
await btn(p,'Finish survey').waitFor()
await shot(p,'survey')
assert.deepEqual((await p.locator('article h3').allTextContents()).sort(),['Practice mat','Tea sleeve','Warm-up band'])
const names=await p.locator('input[type=radio]').evaluateAll(els=>[...new Set(els.map(e=>e.name))])
for(const name of names)await p.locator('input[name="'+name+'"]').nth(1).locator('..').click()
for(const t of await p.locator('textarea').all())await t.fill('Fictional example')
await press('Finish survey')
await p.getByText('All done.',{exact:true}).waitFor()
await shot(p,'complete')
await clean()
console.log('Full walkthrough complete',names.length)

}
{
p=await page()
const combos=()=>p.getByRole('combobox')
await go('task')
assert.equal(await p.locator('.top span').innerText(),'Exact demo of the research study')
assert.equal(await p.locator('.tools a').count(),0)
await title().waitFor();await shot(p,'solo')
await combos().first().press('Enter')
await combos().first().press('ArrowDown')
assert.match(await p.locator('.choices p').innerText(),/Only you/)
await combos().first().press('Enter')
for(let i=0;i<4;i++){
 if(i){await pick(p,2,i);if(i===3)await press('Got it')}
 for(let [a,b] of [[1,0],[1,1],[0,1],[0,0]]){
   for(let [j,v] of [a,b].entries()){
     let label=await combos().nth(j).innerText()
     if((label.includes('No AI')?0:1)!==v){await pick(p,j,v);if(i===3)await press('Got it')}
   }
   const labels=await combos().allInnerTexts()
   assert(labels[0].includes(a?'Private':'No AI')&&labels[1].includes(b?'Shared':'No AI'))
   assert(labels[2].includes(['Individual ideation','Individual selection','Group ideation','Group voting'][i]))
   await p.getByRole('timer').waitFor()
   await checkBrief(p,i<2?a:b)
   if(i===0||i===2)await checkIdeaFocus(p)
   assert.equal(await p.getByPlaceholder(/Ask something/).count(),i<2?a:b)
   await clean()
 }
}
console.log('16 combinations passed')
await p.reload()
await add('Carry A')
await pick(p,0,1)
assert(!(await body(p)).includes('Carry A'))
await p.getByRole('checkbox').first().check()
await add('Carry B')
await title().fill('Draft')
await ask('Suggest')
await ask('Suggest')
await pick(p,0,0)
assert.equal(await title().inputValue(),'Draft')
await pick(p,0,1)
assert.equal(await title().inputValue(),'Draft')
await p.getByText('Pattern relay',{exact:true}).waitFor()
assert.equal(await p.locator('tbody tr').count(),4)
assert.deepEqual(await p.locator('tbody tr').last().locator('td').allTextContents(),['Unavailable','Private','Unavailable','Private'])
await press('Proceed to Selection')
await btn(p,'Select').first().click()
await pick(p,0,0)
assert.equal(await p.locator('button[aria-pressed=true]').count(),1)
await pick(p,2,0)
await pick(p,2,1)
await btn(p,'Select').first().waitFor();assert.equal(await p.locator('button[aria-pressed=true]').count(),0)
await p.getByRole('checkbox').nth(1).check()
await btn(p,'Select').first().click()
assert.match(await p.locator('.lens').last().innerText(),/Grip guide · Computer: Heat sketch, Duet scarf/)
await press('Restart task')
assert.equal(await p.locator('button[aria-pressed=true]').count(),0)
await pick(p,2,3)
await press('Got it')
for(let i of [1,2])await p.getByRole('checkbox').nth(i).check()
await btn(p,'Vote').first().click()
await press('Keep discussing')
await pick(p,1,1)
await p.locator('button[aria-pressed=true]').waitFor()
assert.equal(await p.locator('button[aria-pressed=true]').count(),1)
await pick(p,1,0)
await shot(p,'compare')
await p.reload()
await title().waitFor()
assert.equal(await p.locator('input:checked').count(),0)
await clean()

}
{
p=await page()
await go('task')
assert(await btn(p,'+ Add Idea').isDisabled())
await add('Test one')
await p.getByTitle('Edit idea',{exact:true}).click()
await p.getByPlaceholder('Idea title').first().fill('Test two')
await press('Save')
await p.getByText('Test two',{exact:true}).waitFor()
p.once('dialog',d=>d.accept())
await p.getByTitle('Delete idea',{exact:true}).click()
assert(await btn(p,'Proceed to Selection').isDisabled())
await pick(p,2,1)
for(let i=0;i<3;i++)await btn(p,'Select').first().click()
assert(await btn(p,'Select').first().isDisabled())
await pick(p,2,3)
await press('Got it')
for(const n of ['Grip guide','Heat sketch','Duet scarf']){
 await p.getByRole('heading',{name:n,exact:true}).locator('..').getByRole('button',{name:'Vote',exact:true}).click()
 if(n==='Grip guide')await press('Keep discussing')
}
assert(await btn(p,'Vote').first().isDisabled())
await press('Submit Votes')
await press('Submit anyway')
await p.getByText('Group selection complete').waitFor()
assert.deepEqual(await p.locator('article h3').allTextContents(),['Grip guide','Heat sketch','Duet scarf'])
console.log('Edit, delete, caps, disagreement and ordered ties passed')
}
{
p=await page()
await p.clock.install()
await go('task')
await add('Timed')
await p.clock.fastForward(781000)
await btn(p,'Select').first().waitFor()
await p.clock.fastForward(121000)
await press('Start')
await p.getByRole('timer').waitFor()
await p.clock.fastForward(781000)
await press('Got it')
await p.clock.fastForward(121000)
await p.getByText('Group selection complete').waitFor()
await clean()
console.log('All four timer expiries passed')
}
{
p=await page()
for(const [width,height] of [[390,844],[768,1024],[1280,720]]){
 p=await page({viewport:{width,height},hasTouch:true,isMobile:width<800})
 await p.goto(base)
 await p.locator('main h1').waitFor()
 await clean();await shot(p,'home'+width)
 await go('task')
 const choose=async(i,v)=>{
   await p.getByRole('combobox').nth(i).tap()
   const before=await p.getByRole('combobox').nth(i).innerText()
   await p.getByRole('option').nth(v).tap()
   assert.equal(await p.getByRole('combobox').nth(i).innerText(),before)
   await btn(p,'Apply choice').tap()
 }
 await choose(0,1);await choose(1,1)
 await clean()
 await title().waitFor();await shot(p,'phone'+width)
 await checkBrief(p,true)
 await btn(p,'Hide task description').tap()
 await shot(p,'hidden'+width)
 await add('Phone test')
 await press('Proceed to Selection')
 await btn(p,'Select').first().tap()
 await clean()
 await choose(2,2)
 await clean()
 await add('Test group idea',true)
 await shot(p,'group'+width)
 await press('Proceed to Voting')
 await press('Got it')
 await clean()
 await btn(p,'Vote').first().tap()
 await shot(p,'vote'+width)
 console.log('Touch and width',width)
}
}
assert.deepEqual(errors,[])
console.log('PASS',base,[...new Set(requests)])
}catch(err){console.error((await body(p)).slice(0,1200),errors.slice(0,4));await shot(p,'failure');throw err}
finally{await browser.close();srv.close()}
