const test=require('node:test')
const assert=require('node:assert/strict')
const {validate,reserve}=require('./policy')
test('allow chat turns only',()=>{
  const question={role:'user',content:'Hello'}
  const answer={role:'assistant',content:'Hi'}
  const data={scope:'individual',messages:[question,answer,question]}
  assert(validate(data))
  assert(validate({...data,scope:'group'}))
  for(const messages of [[],[answer],[question,answer],[question,question,question],
    [{...question,content:' '}],[{...question,content:'x'.repeat(2001)}],
    [{...question,role:'system'}],[{...question,author:'test'}],Array(21).fill(question)])
      assert(!validate({...data,messages}))
  assert(!validate({...data,model:'other'}))
  assert(!validate({...data,scope:'private'}))
})
test('concurrent budget, daily and minute resets',async()=>{
  let generation=0,metadata
  const file={getMetadata:async()=>[{generation,metadata}],
    save:async (body,opts)=>{
      if(opts.preconditionOpts.ifGenerationMatch!==generation)throw {code:412}
      assert.equal(body,'')
      metadata=opts.metadata.metadata
      generation++
    }}
  await Promise.all([reserve(file,0),reserve(file,0)])
  assert.equal(metadata.daily,'2')
  for(let i=2;i<6;i++)assert.equal(await reserve(file,0),null)
  assert.equal(await reserve(file,0),'minute')
  for(let i=6;i<50;i++)assert.equal(await reserve(file,60000*i),null)
  assert.equal(await reserve(file,3600000),'day')
  assert.equal(await reserve(file,86400000),null)
  assert.equal(metadata.daily,'1')
})
test('review attribution checks',()=>{
  const {identifyingText}=require('./policy')
  for(const sample of ['Stouras', 'Sanaz', 'Jeeva','University College Dublin','IE University','@student.ie.edu','@ucd.ie','UCD'])
    assert(identifyingText(sample))
  assert(!identifyingText('Try a fabric that changes colour at 37°C.'))
})
