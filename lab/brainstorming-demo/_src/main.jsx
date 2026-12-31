import './canonical'
import {studyTitle} from './title'
import {useCallback,useEffect,useLayoutEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import './styles/globals.css'
import './demo.css'
import {Runtime,useModel,useAIModelLabel} from './runtime'
import {reset} from './utils/db'
import {Controls,Picker,Treatments,stages} from './Controls'
import {DEFAULT_CONTENT as copy} from './data/defaultContent'
import {COUNTRIES,DEFAULT_REGISTRATION} from './data/formDefaults'
import RichText from './components/RichText'
import GroupResults from './components/GroupResults'
import Welcome from './pages/Welcome'
import DemoTour from './pages/DemoTour'
import Individual from './pages/IndividualPhase'
import Group from './pages/GroupPhase'
import Survey from './pages/Survey'

import {phaseConfig} from './data/study'
import {individualTimers,groupTimers,minutesOf} from './utils/phaseTimers'
const sections=[
 ['Welcome','See the research question and the group prize.',copy.welcome.body],
 ['Guided tour','Step through the original illustrated tour of the decision screens.'],
 ['Registration and matching','See what happened before the first timed task.'],
 ['Individual instructions','Read the rules for generating and selecting concepts.',copy.individual.instructions],
 ['Individual task brief','See the sample idea and the three criteria.',copy.individual.brief],
 ['Individual selection','Review which ideas go forward.'],
 ['Group instructions','See the collaboration and voting schedule.',copy.group.instructions],
 ['Group task brief','Review the shared workspace and selection rules.',copy.group.brief],
 ['Group voting','Read the consensus reminder shown before voting.'],
 ['Post-play survey','Browse the questions and the final creative thinking task.']
]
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
      <p>If you wish to participate, please select "I Agree" to continue the study. You will be taken to the survey at the end.</p>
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
function Reader({index,jump,pair,change}){
  const [name,,html]=sections[index]
  const timing=index<6?individualTimers(phaseConfig):groupTimers(phaseConfig)
  const vars={minutes:minutesOf(timing.total),ideasCarried:phaseConfig.ideasCarriedToGroup,
    maxIdeas:phaseConfig.maxIdeasIndividual,votes:3,aiModel:useAIModelLabel()}
  return <>
    <div className="reader">
      <h1>Read instructions</h1>
      <div className="options">
        <Picker label="Instruction section" choices={sections} value={index} onChange={jump}/>
        <Treatments pair={pair} change={change}/>
        <a href="#task">Try a brainstorming task →</a>
      </div>
      <div className="pager"><button disabled={!index} onClick={()=>jump(index-1)}>← Previous</button>
        <span>{index+1} of {sections.length}</span>
        {index<sections.length-1?<button onClick={()=>jump(index+1)}>Next →</button>:<a href="#task">Try task →</a>}
      </div>
    </div>
    {index===1?<DemoTour/>:index===9?<Survey/>:
    <article className="sheet">
      {html&&<>{[4,7].includes(index)&&<h1>{name}</h1>}<RichText html={html} vars={vars} aiOn={!!pair[index<6?0:1]}/></>}
      {index===2&&<Matching/>}
      {index===5&&<><h1>Individual Selection Phase</h1><p>Double-click your best three ideas or use the selection buttons. Select at least one idea to enable Finish &amp; Submit. If you go back to writing, your selection timer keeps running.</p><p>If you choose fewer than three, the computer fills the remaining places from your other ideas. If you wrote fewer than three, all go forward.</p></>}
      {index===8&&<><h1>Reach consensus on your group’s ideas</h1>
        <p>Discuss with your group and try to agree on the 3 ideas that best represent your work, then cast your votes.</p>
        <p><b>“Consensus” simply means agreeing together.</b> Your group votes for the same ideas, rather than each member picking their own.</p>
        <p>If your group does not reach consensus, the system will pick ideas at random for you, and that can lower your score.</p>
        <aside className="lens">Implementation note · The warning encourages agreement. The program counts votes and keeps the first three by tally, resolving ties by first occurrence in the ordered ballots.</aside></>}
    </article>}
  </>
}
function Finish({full}){
  return <article className="sheet"><h1>{full?'All done.':'Group selection complete'}</h1>
    <GroupResults sessionId="local" groupId="team"/>
    <p>The team’s three choices would go to independent reviewers. If a team entry ranked among the top five across 50 groups, each member would receive a €50 Amazon voucher. There’s no external ranking or payment here.</p>
    {full&&<p>The study varied access to a private assistant during individual work and a shared assistant during group work. This walkthrough demonstrated both. Your group’s choices reflect two simulated ballots and yours.</p>}
    <a href="./">Back to welcome</a></article>
}
const mode=location.hash.slice(1)
const full=mode==='study',reader=mode==='instructions'
if(!['instructions','study','task'].includes(mode))location.replace('./')
window.addEventListener('hashchange',()=>location.reload())
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
reset(full||reader?-1:0)
function App(){
  const [screen,setScreen]=useState(full?'welcome':'individual')
  const [index,jump]=useState(0)
  const [pair,setPair]=useState(full||reader?[1,1]:[0,0])
  const [keep,setKeep]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const {me}=useModel()
  const stage=screen==='individual'?Number(me.individualStage==='selection'):screen==='group'?2+Number(me.groupStage==='voting'):3
  const navigate=useCallback(path=>{
    const next=path.split('/').pop()
    if(reader){jump(next==='register'?2:0);return}
    setScreen(!full&&next==='survey'?'done':next)
  },[])
  function restart(i){
    reset(i)
    setScreen(i<2?'individual':'group')
    setAttempt(a=>a+1)
  }
  function change(next){
    if(!reader&&!keep)restart(stage)
    setPair(next)
  }
  useLayoutEffect(()=>{window.scrollTo(0,0)},[index,screen,attempt,stage])
  useEffect(()=>{
    document.title=(reader?'Instructions':full?'Full study':stages[stage][0])+' | '+studyTitle
  },[stage])
  const session={quick:!reader&&!full,reader,phaseConfig,aiConfig:{individualAI:!!pair[0],groupAI:!!pair[1]}}
  const screens={
    welcome:<Welcome/>,tour:<DemoTour/>,register:<article className="sheet"><Matching go={navigate}/></article>,
    lobby:<article className="sheet"><h1>You’re in.</h1><p>Your group is ready. In the study, groups formed as people joined. You’ll work alone first.</p><button className="btn-primary" onClick={()=>navigate('individual')}>Read individual instructions</button></article>,
    individual:<Individual/>,group:<Group/>,survey:<Survey/>,done:<Finish full={full}/>
  }
  return <Runtime.Provider value={{navigate,session}}>
    <header className="reader top"><a href="./">← Back to welcome</a>
      <span>{full?'Full study · Simulated team · Live AI':reader?'Demo · No study data collected':'Demo'}</span></header>
    {reader?<Reader {...{index,jump,pair,change}}/>:<>
      {!full&&<Controls {...{stage,pair,change,restart,keep,setKeep}}/>}
      <main className="experiment" key={attempt}>{screens[screen]}</main>
    </>}
  </Runtime.Provider>
}
createRoot(document.getElementById('root')).render(<App/>)
