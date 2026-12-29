'use strict'

const model='claude-sonnet-4-6'
const task='The current task is to design a completely new product for the smart materials and wearable technology market using fabric that changes colour at 37°C. Help with this task only. The visitor makes all submissions and votes. You see only this assistant conversation.'
const brief={individual:task+' Help one person working independently.',group:task+' Help a team of three discussing and selecting ideas together.'}

function validate(data){
  if(!data||Object.keys(data).length!==2||!['individual','group'].includes(data.scope))return false
  const m=data.messages
  if(!Array.isArray(m)||!m.length||m.length>20||m.length%2===0)return false
  let size=0
  for(const [i,t] of m.entries()){
    if(!t||Object.keys(t).length!==2||t.role!==(i%2?'assistant':'user')||
       typeof t.content!=='string'||!t.content.trim())return false
    if(t.role==='user'&&t.content.length>2000)return false
    size+=Buffer.byteLength(t.content)
  }
  return size<=12000
}

// One private, empty object with aggregate UTC counts in metadata. Generation
// preconditions serialize concurrent reservations. Storage failure stops calls.
async function reserve(file,now=Date.now()){
  const day=String(Math.floor(now/86400000)),minute=String(Math.floor(now/60000))
  for(let attempt=0;attempt<3;attempt++){
    let state={}
    try{[state]=await file.getMetadata()}catch(e){if(e.code!==404)throw e}
    const m=state.metadata||{}
    const daily=m.day===day?Number(m.daily):0,burst=m.minute===minute?Number(m.burst):0
    if(!(daily<50))return 'day'
    if(!(burst<6))return 'minute'
    const metadata={day,minute,daily:String(daily+1),burst:String(burst+1)}
    try{
      await file.save('',{resumable:false,preconditionOpts:{ifGenerationMatch:state.generation||0},
        metadata:{cacheControl:'no-store',metadata}})
      return null
    }catch(e){if(e.code!==412)throw e}
  }
  return 'minute'
}
// Server and release checks only. Never bundle the attribution list into the client.
function identifyingText(value){
  const normalized=value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'')
  return /sanaz|behrooz|jeeva|somasundaram|konstantinos|stouras|universitycollegedublin|ieuniversity|ucdie|ieedu|ucdbusiness|smurfitschool/.test(normalized)
    || /\b(?:UCD|IE Business School|Kostas)\b/i.test(value)
}
module.exports={model,brief,validate,reserve,identifyingText}
