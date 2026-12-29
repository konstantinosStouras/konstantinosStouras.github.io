const store = new Map()   // full slash-path -> plain data object
const listeners = []      // { fire() }
let _idc = 0
function genId() { return 'entry-' + ++_idc }

// A Firestore-Timestamp-like value (has .seconds and .toMillis/.toDate, which is
// all the app reads). Date/Math.random are fine here — this is browser code.
function ts() {
  const d = new Date()
  const ms = d.getTime()
  return { seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6, toMillis: () => ms, toDate: () => d }
}
export function serverTimestamp() { return ts() }

// Array sentinels, mirroring Firestore's. GroupPhase votes with these so two
// rapid taps compose instead of racing a whole-array replace.
export function arrayUnion(...values) { return { __arrayUnion: values } }
export function arrayRemove(...values) { return { __arrayRemove: values } }
function applySentinel(cur, val) {
  if (val && val.__arrayUnion) {
    const base = Array.isArray(cur) ? cur.slice() : []
    val.__arrayUnion.forEach(v => { if (!base.includes(v)) base.push(v) })
    return base
  }
  if (val && val.__arrayRemove) {
    const base = Array.isArray(cur) ? cur.slice() : []
    return base.filter(v => !val.__arrayRemove.includes(v))
  }
  return val
}

// ── refs ──────────────────────────────────────────────────────────────────
// collection()/doc() are called as collection(db, ...segments); the first arg
// (the db handle) is ignored and the remaining segments form the path. Segments
// may themselves contain slashes (e.g. AIChat passes `sessions/ID/aiMessages`).
export function doc(_db, ...segs) { return { __ref: 'doc', path: segs.join('/') } }
export function collection(_db, ...segs) { return { __ref: 'coll', path: segs.join('/') } }
export function query(coll, ...constraints) { return { __ref: 'query', path: coll.path, constraints } }
export function where(field, op, value) { return { __c: 'where', field, op, value } }
export function orderBy(field, dir = 'asc') { return { __c: 'orderBy', field, dir } }

// Direct children of a collection path (docs whose path is `${coll}/<one segment>`).
function collDocs(collPath) {
  const out = []
  const prefix = collPath + '/'
  for (const [k, v] of store) {
    if (k.startsWith(prefix) && k.slice(prefix.length).indexOf('/') === -1) {
      out.push({ id: k.slice(prefix.length), path: k, data: v })
    }
  }
  return out
}

function fieldVal(obj, field) {
  // Support dotted field paths in where/orderBy (not currently used, but safe).
  if (field.indexOf('.') === -1) return obj ? obj[field] : undefined
  return field.split('.').reduce((o, k) => (o == null ? o : o[k]), obj)
}
function scalar(v) { return v && typeof v === 'object' && v.seconds != null ? v.seconds : v }
function matchWhere(v, op, val) {
  switch (op) {
    case '==': return v === val
    case '!=': return v !== val
    case 'in': return Array.isArray(val) && val.includes(v)
    case 'not-in': return Array.isArray(val) && !val.includes(v)
    case 'array-contains': return Array.isArray(v) && v.includes(val)
    case '>': return scalar(v) > scalar(val)
    case '>=': return scalar(v) >= scalar(val)
    case '<': return scalar(v) < scalar(val)
    case '<=': return scalar(v) <= scalar(val)
    default: return true
  }
}
function applyQuery(q) {
  let docs = collDocs(q.path)
  const wheres = q.constraints.filter(c => c.__c === 'where')
  const orders = q.constraints.filter(c => c.__c === 'orderBy')
  docs = docs.filter(d => wheres.every(w => matchWhere(fieldVal(d.data, w.field), w.op, w.value)))
  orders.forEach(o => {
    docs.sort((a, b) => {
      const av = scalar(fieldVal(a.data, o.field)), bv = scalar(fieldVal(b.data, o.field))
      const c = av < bv ? -1 : av > bv ? 1 : 0
      return o.dir === 'desc' ? -c : c
    })
  })
  return docs
}

// ── snapshot shapes ─────────────────────────────────────────────────────────
function docSnap(path) {
  const data = store.get(path)
  return {
    id: path.split('/').pop(),
    ref: { __ref: 'doc', path },
    exists: () => data !== undefined,
    metadata: { fromCache: false, hasPendingWrites: false },
    data: () => (data !== undefined ? { ...data } : undefined),
  }
}
function collSnap(rows) {
  const docs = rows.map(r => ({
    id: r.id, ref: { __ref: 'doc', path: r.path }, exists: true, data: () => ({ ...r.data }),
  }))
  return { docs, size: docs.length, empty: docs.length === 0, metadata: { fromCache: false, hasPendingWrites: false }, forEach: fn => docs.forEach(fn) }
}

function notify() { version++; listeners.slice().forEach(l => { try { l.fire() } catch (e) { console.error(e) } }) }

export function onSnapshot(refOrQuery, optionsOrCb, cbOrErr, optionalErr) {
  // Match Firestore's optional SnapshotListenOptions overload. Preview writes
  // are synchronous, so every snapshot is already current and committed.
  const cb = typeof optionsOrCb === 'function' ? optionsOrCb : cbOrErr
  const errCb = typeof optionsOrCb === 'function' ? cbOrErr : optionalErr
  const fire = () => {
    try {
      if (refOrQuery.__ref === 'doc') cb(docSnap(refOrQuery.path))
      else cb(collSnap(refOrQuery.__ref === 'query' ? applyQuery(refOrQuery) : collDocs(refOrQuery.path)))
    } catch (e) { if (errCb) errCb(e); else console.error(e) }
  }
  const l = { fire }
  listeners.push(l)
  fire()   // Firestore fires immediately with the current value
  return () => { const i = listeners.indexOf(l); if (i !== -1) listeners.splice(i, 1) }
}

// ── reads / writes ───────────────────────────────────────────────────────────
export async function getDoc(ref) { return docSnap(ref.path) }
export async function getDocs(qOrColl) {
  return collSnap(qOrColl.__ref === 'query' ? applyQuery(qOrColl) : collDocs(qOrColl.path))
}

function applyPatch(obj, patch) {
  for (const k of Object.keys(patch)) {
    if (k.indexOf('.') !== -1) {
      const parts = k.split('.')
      let o = obj
      for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]] }
      const leaf = parts[parts.length - 1]
      o[leaf] = applySentinel(o[leaf], patch[k])
    } else obj[k] = applySentinel(obj[k], patch[k])
  }
}

export async function setDoc(ref, data) { store.set(ref.path, { ...data }); afterWrite(ref.path, store.get(ref.path)); notify() }
export async function addDoc(coll, data) {
  const id = coll.path.endsWith('/ideas') ? 'concept-' + ++ideaNumber : genId(), path = coll.path + '/' + id
  store.set(path, { ...data })
  if(coll.path.endsWith("/messages")) discuss(data.text)
  notify()
  return { id, path, __ref: 'doc' }
}
export async function updateDoc(ref, patch) {
  const cur = store.get(ref.path) || {}
  applyPatch(cur, patch)
  store.set(ref.path, cur)
  afterWrite(ref.path, cur)
  notify()
}
export async function deleteDoc(ref) { store.delete(ref.path); notify() }

export function writeBatch() {
  const ops = []
  return {
    set: (ref, data) => ops.push(() => store.set(ref.path, { ...data })),
    update: (ref, patch) => ops.push(() => { const cur = store.get(ref.path) || {}; applyPatch(cur, patch); store.set(ref.path, cur) }),
    delete: (ref) => ops.push(() => store.delete(ref.path)),
    commit: async () => { ops.forEach(fn => fn()); notify() },
  }
}

// In-memory props for the copied views. Keys refer to fixed roles, never to visitors.
export const db = null
export const drafts = {}
let version = 0, ideaNumber = 0
export const revision = () => version
export function subscribe(fire) {
  const sub = { fire }
  listeners.push(sub)
  return () => listeners.splice(listeners.indexOf(sub), 1)
}
const root = 'sessions/local/'
const person = role => store.get(root+'participants/'+role)
const team = () => store.get(root+'groups/team')
const rows = path => collDocs(root+path).map(({id,data})=>({id,...data}))
const concepts = [
  ['Grip guide','A cycling glove reveals pressure zones as your palm warms the fabric. Change your grip when the same patch stays bright.'],
  ['Heat sketch','A reusable cloth drawing board lets children paint with warm fingertips. The drawing fades as the surface cools.'],
  ['Duet scarf','Two friends complete a pattern by warming opposite ends of a scarf.'],
  ['Patchwork seat','A removable office chair cover shows where warmth builds up during long stretches at a desk.'],
  ['Dance trail','A dancer’s warm handprints leave temporary motifs on a costume during a performance.'],
  ['Warm-up band','A sports band reveals a stretching sequence when warmed. It needs no battery or screen.'],
  ['Shared quilt','Each warmed square reveals a new piece of a story for families reading together.'],
  ['Tea sleeve','A washable sleeve shows a stripe when the outside of a cup warms the fabric to 37°C.'],
  ['Practice mat','A yoga mat cover shows warm contact patches so a student can compare left and right hand placement.'],
  ['Memory cushion','A reading chair cushion briefly reveals a line from a poem when the reader stands up.'],
  ['Chalkless glove','A climbing glove shows which fingers have warmed the fabric. Coaches can discuss grip without video.'],
  ['Dance duet','Two dancers transfer fading shapes between costumes by touching matching fabric panels.'],
  ['Balance grips','Sew removable patches into both cycling gloves so a rider can compare the warmth on each side.']
]
function seed(n, role, phase='individual', selected=true){
  const [title,description] = concepts[n]
  const createdAt = ts()
  createdAt.seconds -= 20-n
  store.set(root+'ideas/fabric-'+n,{title,description,authorId:role,phase,groupId:'team',createdAt,
    selected, selectedBy:selected?'participant':null})
}
function message(role,text){
  store.set(root+'groups/team/messages/'+genId(),{authorId:role,authorLabel:role,text,createdAt:ts()})
}
function discuss(text){
  const turns=rows('groups/team/messages').filter(m=>m.authorId==='p1').length
  const suggestions=[
    'Could we use the glove fabric on a yoga mat to show uneven contact?',
    'I’d compare how often people would reuse each product. A washable patch might be easier to sell than a whole garment.',
    'For novelty I like Dance duet. For a first prototype I’d start with a single colour stripe.',
    'Can we test it outdoors? Direct sunlight might warm the fabric before anyone touches it.'
  ]
  const match=rows('ideas').find(i=>(i.selected||i.phase==='group')&&text.toLowerCase().includes(i.title.toLowerCase()))
  message(turns%2?'p2':'p3',match ? 'For '+match.title+', what would a user do differently once they saw the colour change?' :
    /vote|choose|pick/i.test(text)? 'My shortlist starts with the glove and the practice mat. Both give people feedback without a screen.' : suggestions[(turns-1)%suggestions.length])
}
function enterGroup(){
  if(team().ready) return
  team().ready=true
  for(const role of ['p2','p3'])Object.assign(person(role),{individualComplete:true,groupStage:'ideation'})
  seed(11,'p2','group',false)
  seed(12,'p3','group',false)
  message('p2','I combined the dance costume and the scarf in Dance duet. What else could we combine?')
  message('p3','I like the glove. I would make the patches removable so people could wash them.')
}
function vote(){
  enterGroup()
  if(team().ballots) return
  team().ballots=true

  for(const [role,picks] of [['p2',[5,8,11]],['p3',[7,10]]]){
    Object.assign(person(role),{groupStage:'voting',votedFor:picks.map(n=>'fabric-'+n)})
  }
}
export function reset(stage){
  for(const scope of ['individual','group']){
    chats[scope].controller?.abort()
    chats[scope]={}
  }
  store.clear()
  _idc=0
  ideaNumber=0
  drafts.group=drafts.individual=''
  const members=['p1','p2','p3']
  store.set(root+'groups/team',{members,memberLabels:{p1:'p1',p2:'p2',p3:'p3'},finalIdeas:[]})
  members.forEach(role=>store.set(root+'participants/'+role,{anonymousLabel:role,groupId:'team',votedFor:[]}))
  for(let n=5;n<11;n++)seed(n,n<8?'p2':'p3')
  const me=person('p1')
  if(stage===1)for(let n=0;n<5;n++)seed(n,'p1','individual',false)
  if(stage>=2){
    for(let n=0;n<3;n++)seed(n,'p1')
    enterGroup()
    Object.assign(me,{individualComplete:true,groupStartedAt:ts(),groupStage:stage===3?'voting':'ideation'})
    if(stage===3){me.groupVotingStartedAt=ts();vote()}
  }else if(stage>=0){
    me.individualStartedAt=ts()
    if(stage===1){ me.individualStage='selection';me.individualSelectionStartedAt=ts() }
  }
  version++
}
// Same ordering as functions/groupLifecycle.js. Stable ties retain first ballot occurrence.
export function tally(members){
  const counts={}
  for(const member of [...members].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
    if(member.votesSubmitted)for(const id of member.votedFor)counts[id]=(counts[id]||0)+1
  }
  return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>id)
}
function afterWrite(path,me){
  if(path!==root+'participants/p1')return
  if(me.status==='waiting_for_group'){ enterGroup();me.status='group' }
  if(me.groupStage==='voting'||me.votesSubmitted)vote()
  if(team().ballots&&(me.votedFor.length||me.votesSubmitted)&&person('p3').votedFor.length===2)person('p3').votedFor.push('fabric-12')
  if(me.votesSubmitted){
    person('p2').votesSubmitted=person('p3').votesSubmitted=true
    Object.assign(team(),{status:'done',finalIdeas:tally(rows('participants'))})
  }
}
export function state(){
  return {me:person('p1'),group:team(),members:rows('participants'),ideas:rows('ideas'),chat:rows('aiMessages')}
}

// Only completed exchanges from this assistant thread become model context.
// No team chat, idea fields, ballot or survey is included in the request.
// The public wrapper imports this module from the demo host. Both views use its route.
export const endpoint=new URL(import.meta.url).origin+'/api/assistant'
export const model='claude-sonnet-4-6'
export const chats={individual:{},group:{}}
export function context(history,prompt){
  const messages=history.slice(-19).map(({role,text})=>({role,content:text}))
  messages.push({role:'user',content:prompt})
  const bytes=new TextEncoder()
  while(messages.length>1&&(messages[0].role!=='user'||
    messages.reduce((sum,m)=>sum+bytes.encode(m.content).length,0)>12000))messages.shift()
  return messages
}

export async function reply(scope,scopeId,prompt){
  const chat=chats[scope]
  if(chat.pending||!prompt||prompt.length>2000)return
  const controller=new AbortController()
  chat.pending=prompt
  chat.controller=controller
  chat.error=''
  const messages=context(rows('aiMessages').filter(m=>m.scope===scope&&m.scopeId===scopeId),prompt)
  notify()
  const timer=setTimeout(()=>controller.abort(),90000)
  try{
    const response=await fetch(endpoint,{
      method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:controller.signal,headers:{'Content-Type':'application/json'},
      body:JSON.stringify({scope,messages})
    })
    const data=await response.json()
    if(chats[scope]!==chat)return
    if(!response.ok||data.model!==model||!data.text?.trim()){
      chat.error=data.error==='day'?'The public AI limit has been reached. It resets at midnight UTC.':
        data.error==='minute'?'The assistant is busy. Please try again in a minute.':
        'Claude is unavailable. Try again shortly or continue without AI.'
      return
    }
    const add=(role,text)=>store.set(root+'aiMessages/'+genId(),{
      role,text,scope,scopeId,authorId:role==='user'?'p1':'ai',timestamp:ts()
    })
    add('user',prompt)
    add('assistant',data.text)
    drafts[scope]=''
  }catch{
    chat.error='No reply received. Check your connection or try again later.'
  }finally{
    clearTimeout(timer)
    if(chats[scope]===chat){
      chat.pending=null
      chat.controller=null
      notify()
    }
  }
}
