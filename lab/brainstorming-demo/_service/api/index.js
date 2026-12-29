'use strict'

// Public demo gateway. No study session, participant lookup or transcript store.
const functions = require('firebase-functions/v1')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { getStorage } = require('firebase-admin/storage')
const { validate, reserve, model, brief, identifyingText } = require('./policy')
initializeApp()

exports.brainstormingDemoAI = functions.region('europe-west1')
  .runWith({minInstances:0,maxInstances:2,memory:'256MB',timeoutSeconds:90})
  .https.onRequest(async (req,res)=>{
    res.set('Cache-Control','no-store').vary('Origin')
    const origin=req.get('Origin')
    const review=origin==='https://brainstorming-demo.web.app'
    if(!review&&!['https://www.stouras.com','https://stouras.com','https://brainstorming-demo-public.web.app'].includes(origin))return res.sendStatus(403)
    res.set('Access-Control-Allow-Origin',origin)
    if(req.method==='OPTIONS'){
      res.set('Access-Control-Allow-Methods','POST')
      res.set('Access-Control-Allow-Headers','Content-Type')
      return res.status(204).end()
    }
    if(req.method!=='POST'||!req.is('application/json')||Object.keys(req.query).length)return res.sendStatus(400)
    if(!validate(req.body))return res.status(400).json({error:'invalid'})
    try{
      const counter=getStorage().bucket('ideasearchlab-brainstorming-demo-quota').file('usage')
      const limit=await reserve(counter)
      if(limit)return res.status(429).json({error:limit})
      // Only the two AI settings needed by this gateway. Never return or log these values.
      const db=getFirestore()
      const [settings]=await db.getAll(db.doc('settings/ai'),{fieldMask:['apiKeys.claude','systemPrompt']})
      const key=settings.get('apiKeys.claude'),prompt=settings.get('systemPrompt')
      if(!key||!prompt)return res.status(503).json({error:'unavailable'})
      const response=await fetch('https://api.anthropic.com/v1/messages',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(70000),
        headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01'},
        body:JSON.stringify({model,max_tokens:1000,temperature:1,
          system:prompt+'\n\n'+brief[req.body.scope],messages:req.body.messages})
      })
      if(!response.ok){
        console.warn('Demo model HTTP status',response.status)
        return res.status(502).json({error:'provider'})
      }
      const result=await response.json()
      const text=result.content?.find(part=>part.type==='text')?.text
      if(!text?.trim()||result.model!==model)return res.status(502).json({error:'no_reply'})
      // Keep replies on the anonymous site free of attribution, including follow-ups.
      if(review && identifyingText(text))return res.json({model:result.model,text:'Please ask about the product design task.'})
      return res.json({model:result.model,text})
    }catch(error){
      // Never log provider payloads, headers, messages or SDK error objects.
      console.warn('Demo gateway failure',Number(error.code)||0)
      return res.status(503).json({error:'unavailable'})
    }
  })
