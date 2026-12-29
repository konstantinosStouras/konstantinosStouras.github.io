'use strict'

// A public-only, read-only view of the anonymous Hosting site.
// No cookies, request headers, query strings, visitor data or API calls are relayed.
const functions = require('firebase-functions/v1')
const { addByline } = require('./byline.cjs')
const main = 'https://brainstorming-demo.web.app'
const types = {
  html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8',
  css:'text/css; charset=utf-8', svg:'image/svg+xml', woff2:'font/woff2',
  png:'image/png', webp:'image/webp', jpg:'image/jpeg',jpeg:'image/jpeg'
}

exports.brainstormingDemoPublic = functions.region('europe-west1')
  .runWith({minInstances:0,maxInstances:4,memory:'256MB',timeoutSeconds:30})
  .https.onRequest(async (req,res)=>{
    res.set('Cache-Control','private, no-store')
    res.set('X-Content-Type-Options','nosniff')
    if(!['GET','HEAD'].includes(req.method))return res.sendStatus(405)
    const path=req.path==='/'?'/index.html':req.path
    const asset=/^\/assets\/[\w.-]+\.(?:css|js|woff2|svg|png|jpg|jpeg|webp)$/.test(path)
    if(!asset&&!['/index.html','/demo.html','/favicon.svg'].includes(path))return res.sendStatus(404)
    try{
      const response=await fetch(main+path,{redirect:'error',signal:AbortSignal.timeout(15000)})
      if(response.status===404)return res.sendStatus(404)
      if(!response.ok)throw Error('Source unavailable')
      const ext=path.split('.').pop()
      const body=path==='/index.html'?addByline(await response.text()):Buffer.from(await response.arrayBuffer())
      // Vite includes the content hash in asset names. Revalidate HTML on every load.
      if(asset)res.set('Cache-Control','public,max-age=31536000,s-maxage=31536000,immutable')
      res.set('Content-Type',types[ext])
      return res.status(200).send(body)
    }catch{
      return res.status(503).type('text').send('The demonstration is temporarily unavailable. Please reload in a moment.')
    }
  })
