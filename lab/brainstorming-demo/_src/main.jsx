import './canonical'
import {studyTitle} from './title'
import {useCallback,useEffect,useLayoutEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './styles/globals.css'
import './demo.css'
import {Runtime,useModel} from './runtime'
import {reset} from './utils/db'
import {Controls,stages} from './Controls'
import {COUNTRIES,DEFAULT_REGISTRATION} from './data/formDefaults'
import GroupResults from './components/GroupResults'
import Welcome from './pages/Welcome'
import DemoTour from './pages/DemoTour'
import Individual from './pages/IndividualPhase'
import Group from './pages/GroupPhase'
import Survey from './pages/Survey'

import {phaseConfig} from './data/study'
function Matching({go}){
  const [choice,setChoice]=useState('')
  return <><h1>Registration and matching</h1>
    <p>In the study, participants entered a session code, confirmed they were at least 18 and consented to anonymous research use. The registration form asked about their background.</p>
    <fieldset className="participation">
      <legend>Participation in the study</legend>
      <p>Participation in this research is voluntary. You can decide whether to participate or not. If you do not want to be in this study or if you withdraw from the study at any point, your decision will not affect your relationship with the instructor and will not impact your studies in any way. You can leave the research at any time, and it will not be held against you. If you decide to withdraw from this study, the instructor will use the information already collected.</p>
      <div className="participation-options">
        {['agree','disagree'].map(value=>(
          <label key={value}>
            <input type="checkbox" autoComplete="off" checked={choice===value}
              onChange={event=>setChoice(event.target.checked?value:'')}/>
            <span>{value==='agree'?'I agree (I consent to participate in this study).':'I disagree (I do not consent to participate in this study).'}</span>
          </label>
        ))}
      </div>
      <p>If you wish to participate, please select "I Agree" to continue to the study. You will be taken to the survey at the end.</p>
      <p>If you do not wish to participate in this study, please select "I Disagree" and you will exit.</p>
    </fieldset>
    {choice!=='disagree'&&<>
      <fieldset className="registration-fields" aria-label="Background" disabled={choice!=='agree'} key={choice}>
        {DEFAULT_REGISTRATION.fields.map(field=>(
          <label key={field.id}>
            <span>{field.label}</span>
            {field.type==='number' ? (
              <input className="input-field" type="number" autoComplete="off"
                min={field.min} max={field.max} step="1" placeholder="e.g. 3"/>
            ) : (
              <select className="input-field" autoComplete="off" defaultValue="">
                <option value="">Select...</option>
                {(field.type==='country'?COUNTRIES:field.options).map(option=>(
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            )}
          </label>
        ))}
      </fieldset>
      <p>Here you join as <b>p1</b>. Two simulated teammates, <b>p2</b> and <b>p3</b>, take the other places. You can leave at any time.</p>
    </>}
    {go&&<button className="btn-primary" disabled={!choice}
      onClick={()=>choice==='agree'?go('lobby'):window.location.replace('./')}>
      {choice==='disagree'?'Exit study':choice==='agree'?'Continue to waiting room':'Continue'}
    </button>}</>
}
function Finish({full}){
  return <article className="sheet"><h1>{full?'All done.':'Group selection complete'}</h1>
    <GroupResults sessionId="local" groupId="team"/>
    <p>The team’s three choices would go to independent reviewers. If a team entry ranked among the top five across 50 groups, each member would receive a €50 Amazon voucher. There’s no external ranking or payment here.</p>
    {full&&<p>The study varied access to a private assistant during individual work and a shared assistant during group work. Your group’s choices reflect two simulated ballots and yours.</p>}
    <a href="./">Back to welcome</a></article>
}
const conditions=[
  ['No AI',[0,0]],
  ['Private AI only',[1,0]],
  ['Shared AI only',[0,1]],
  ['Private and shared AI',[1,1]]
]
const mode=location.hash.slice(1)
const full=mode==='study'
const validMode=full||mode==='task'
window.addEventListener('hashchange',()=>location.reload())
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
reset(full?-1:0)
function App(){
  const [screen,setScreen]=useState(full?'welcome':'individual')
  const [pair,setPair]=useState(full?[1,1]:[0,0])
  const condition=conditions.findIndex(([,flags])=>flags[0]===pair[0]&&flags[1]===pair[1])
  const [keep,setKeep]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const {me}=useModel()
  const stage=screen==='individual'?Number(me.individualStage==='selection'):screen==='group'?2+Number(me.groupStage==='voting'):3
  const navigate=useCallback(path=>{
    const next=path.split('/').pop()
    setScreen(!full&&next==='survey'?'done':next)
  },[])
  function restart(i){
    reset(i)
    setScreen(i<2?'individual':'group')
    setAttempt(a=>a+1)
  }
  function change(next){
    if(!keep)restart(stage)
    setPair(next)
  }
  useLayoutEffect(()=>{window.scrollTo(0,0)},[screen,attempt,stage])
  useEffect(()=>{
    document.title=(full?'Full study':stages[stage][0])+' | '+studyTitle
  },[stage])
  const session={quick:!full,phaseConfig,aiConfig:{individualAI:!!pair[0],groupAI:!!pair[1]}}
  const screens={
    welcome:<Welcome/>,tour:<DemoTour/>,register:<article className="sheet"><Matching go={navigate}/></article>,
    lobby:<article className="sheet"><h1>You’re in.</h1><p>Your group is ready. In the study, groups formed as people joined. You’ll work alone first.</p><button className="btn-primary" onClick={()=>navigate('individual')}>Read individual instructions</button></article>,
    individual:<Individual/>,group:<Group/>,survey:<Survey/>,done:<Finish full={full}/>
  }
  return <Runtime.Provider value={{navigate,session}}>
    <header className="reader top"><a href="./">← Back to welcome</a>
      {full&&screen==='welcome'&&<label className="condition">Study condition
        <select value={condition} onChange={e=>setPair(conditions[e.target.value][1])}>
          {conditions.map(([name],i)=><option key={name} value={i}>{name}</option>)}
        </select>
      </label>}
      <span>{full?'Full study · Simulated team · '+(condition===3?'Live AI':conditions[condition][0]):'Exact demo of the research study'}</span></header>
    {!full&&<Controls {...{stage,pair,change,restart,keep,setKeep}}/>}
    <main className="experiment" key={attempt}>{screens[screen]}</main>
  </Runtime.Provider>
}
if(validMode)createRoot(document.getElementById('root')).render(<App/>)
else location.replace('./')
