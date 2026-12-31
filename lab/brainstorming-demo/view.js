---
layout: null
permalink: /brainstorming-demo/view.js
---
// Fetch the same HTML and hashed assets that serve the main app. Only the
// public welcome page adds a byline. No author information is sent upstream.
const main = 'https://brainstorming-demo.web.app/'
const task = ['#study','#task'].includes(location.hash)
if (!task && location.hash) history.replaceState(null, '', location.pathname + location.search)
const byline = document.getElementById('byline').content

function asset(path) {
  const url = new URL(path, main)
  if (url.origin !== new URL(main).origin || !url.pathname.startsWith('/assets/')) throw Error('Unexpected asset')
  return url.href
}
async function load() {
  const response = await fetch(main + (task ? 'demo.html' : ''), {
    cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error'
  })
  if (!response.ok) throw Error('Main site unavailable')
  const page = new DOMParser().parseFromString(await response.text(), 'text/html')
  document.title = page.title
  await Promise.all([...page.querySelectorAll('link[rel=stylesheet]')].map(link => new Promise((ok,fail)=>{
    const sheet = document.createElement('link')
    sheet.rel = 'stylesheet'
    sheet.crossOrigin = 'anonymous'
    sheet.onload = ok
    sheet.onerror = fail
    sheet.href = asset(link.getAttribute('href'))
    document.head.append(sheet)
  })))
  if (!task) {
    page.querySelector('main h1').after(byline)
    for (const link of page.querySelectorAll('a[href^="demo.html#"]')) link.setAttribute('href',link.hash)
    window.addEventListener('hashchange',()=>location.reload())
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
  }
  const modules = [...page.querySelectorAll('script[type=module][src]')].map(s=>asset(s.getAttribute('src')))
  page.querySelectorAll('script').forEach(el=>el.remove())
  document.body.className = page.body.className
  document.body.replaceChildren(...page.body.childNodes)
  for(const url of modules) await import(url)
}
load().catch(()=>{
  const message=document.createElement('p')
  message.setAttribute('role','alert')
  message.textContent='The demonstration could not load. Please refresh the page.'
  document.body.replaceChildren(message)
})
