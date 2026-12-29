import {useId,useState,useRef,useEffect} from 'react'
import {useModel} from './runtime'
import {topUpSelection} from './utils/carryForward'
import {tally} from './utils/db'

import {phaseConfig as pc} from './data/study'

export const stages=[
  ['Individual ideation',`Write up to five ideas in ${pc.individualGenerationDuration/60} minutes. Only you see your drafts.`],
  ['Individual selection',`Choose up to three in ${pc.individualSelectionDuration/60} minutes. This shortcut supplies five sample ideas. The computer fills gaps from the remaining ideas.`],
  ['Group ideation',`Discuss nine carried ideas with two simulated teammates. You have ${pc.groupIdeationDuration/60} minutes to develop new concepts.`],
  ['Group voting',`Review carried and new concepts. Cast three votes in ${pc.groupVotingDuration/60} minutes. The team sees live totals.`]
]
export const individual=[
  ['No AI','Work alone without an assistant during writing and selection. Group access is unchanged.'],
  ['Private AI','Only you see this assistant during writing and selection. It cannot submit ideas. The same time and idea limits apply.']
]
export const group=[
  ['No AI','The team can discuss ideas in group chat. There is no shared assistant. The same voting rules apply.'],
  ['Shared AI','The whole team sees this assistant’s conversation during group ideation and voting. Only team members vote.']
]

export function Picker({label,value,choices,onChange}){
  const [open,show]=useState(false),[active,highlight]=useState(value)
  const id=useId(),box=useRef(),trigger=useRef(),touch=useRef(false)
  const close=()=>{show(false);trigger.current.focus()}
  const select=i=>{close();if(i!==value)onChange(i)}
  useEffect(()=>{
    if(!open)return
    const outside=e=>{if(!box.current.contains(e.target))show(false)}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[open])
  useEffect(()=>{
    if(open)document.getElementById(id+active)?.scrollIntoView({block:'nearest'})
  },[active,open])
  function key(e){
    if(e.key==='Escape'){close();return}
    if(e.key==='Tab'){show(false);return}
    if(!['ArrowDown','ArrowUp','Home','End',' ','Enter'].includes(e.key))return
    e.preventDefault()
    if(!open){show(true);highlight(value);return}
    if(e.key===' '||e.key==='Enter'){select(active);return}
    const n=choices.length
    highlight(e.key==='Home'?0:e.key==='End'?n-1:(active+(e.key==='ArrowDown'?1:-1)+n)%n)
  }
  return <div ref={box} className="picker">
    <span id={id+'label'}>{label}</span>
    <button ref={trigger} role="combobox" aria-labelledby={id+'label'} aria-expanded={open}
      aria-controls={open?id:undefined} aria-activedescendant={open?id+active:undefined}
      aria-describedby={open?id+'hint':undefined} onKeyDown={key}
      onClick={()=>{show(!open);highlight(value)}}>{choices[value][0]} <span aria-hidden="true">⌄</span></button>
    {open&&<div className="choices">
      <div role="listbox" aria-label={label} id={id}>
        {choices.map(([name],i)=><div id={id+i} key={name} role="option" aria-selected={value===i}
          data-active={active===i} onPointerEnter={e=>{if(e.pointerType==='mouse')highlight(i)}}
          onPointerDown={e=>{touch.current=e.pointerType!=='mouse'}}
          onClick={()=>{if(touch.current){highlight(i);touch.current=false}else select(i)}}>{name}</div>)}
      </div>
      <p role="status" id={id+'hint'}>{choices[active][1]}</p>
      <button onClick={()=>select(active)}>Apply choice</button>
    </div>}
  </div>
}
function Check({title,note,value,set,keep}){
  return <label className="check"><input type="checkbox" checked={value} onChange={e=>set(e.target.checked)}/>
    <span>{title}<small><b>{keep?'Demo only.':'For illustration only.'}</b> {note}</small></span></label>
}
export function Treatments({pair,change}){
  return <><Picker label="Individual phase" value={pair[0]} choices={individual} onChange={v=>change([v,pair[1]])}/>
    <Picker label="Group phase" value={pair[1]} choices={group} onChange={v=>change([pair[0],v])}/></>
}
function Compare({pair,chat}){
  const conditions=[[0,0],[1,0],[0,1],[1,1]]
  const messages=chat.filter(m=>m.role==='user')
  const rows=[['Individual chat','Private',0],['Group assistant','Shared',1],
    ...messages.map((m,i)=>[(i+1)+'. '+m.text,m.scope==='individual'?'Private':'Shared',m.scope==='individual'?0:1])]
  return <div className="lens"><table><caption>Who could see each assistant exchange?</caption>
    <thead><tr><th>Access</th>{['Neither','Individual only','Group only','Both'].map((name,i)=>
      <th key={name} className={String(pair)===String(conditions[i])?'current':''}>{name}</th>)}</tr></thead>
    <tbody>{rows.map(([name,label,index],i)=><tr key={i}><th>{name}</th>
      {conditions.map(c=><td key={String(c)}>{c[index]?label:'Unavailable'}</td>)}</tr>)}</tbody></table>
    <p>Each row holds the prompt fixed. Private exchanges stay outside group chat. All four conditions use the same selection and voting rules. External reviewers judged quality later.</p></div>
}
export function Controls({stage,pair,change,restart,keep,setKeep}){
  const {members,ideas,chat}=useModel()
  const [auto,setAuto]=useState(false),[ballots,setBallots]=useState(false),[outcome,setOutcome]=useState(false)
  const own=ideas.filter(i=>i.authorId==='p1'&&i.phase==='individual')
  const pick=topUpSelection({ideas:own,selectedIds:own.filter(i=>i.selectedBy==='participant').map(i=>i.id),ideasCarried:3})
  const name=id=>ideas.find(i=>i.id===id)?.title
  const projected=tally(members.map(m=>({...m,votesSubmitted:true})))
  const voting=stage===3
  return <section className="reader tools" aria-label="Task settings">
    <div className="options">
      <Treatments pair={pair} change={change}/>
      <Picker label="Stage" value={stage} choices={stages} onChange={restart}/>
      <button onClick={()=>restart(stage)}>Restart task</button>
      <a href="demo.html#instructions" target="_blank" rel="noopener" aria-label="Instructions in a new tab">Instructions ↗</a>
    </div>
    <div className="checks">
      <Check keep title="Keep progress when switching treatments" value={keep} set={setKeep}
        note="Study participants did not have this option. It allows you to compare how different treatments respond to the same decisions and information."/>
      {stage<2&&<Check title="Preview automatic selections" note="Study participants did not see the computer’s picks before submitting." value={auto} set={setAuto}/>}
      {voting&&<Check title="Show teammates’ ballots" note="Study participants did not see which ideas each teammate voted for." value={ballots} set={setBallots}/>}
      {voting&&<Check title="Show the tie-break" note="Study participants did not see how the server resolved tied votes." value={outcome} set={setOutcome}/>}
    </div>
    {keep&&<Compare pair={pair} chat={chat}/>}
    {stage<2&&auto&&<div className="lens" role="status">If submitted now · Your picks: {own.filter(i=>i.selectedBy==='participant').map(i=>i.title).join(', ')||'none'} · Computer: {[...pick.computerPicked].map(name).join(', ')||'none'}. The same hash rule fills open places from unselected ideas, using reproducible keys here.</div>}
    {voting&&ballots&&<div className="lens">{members.slice(1).map(m=><p key={m.id}><b>{m.id}</b> · {m.votedFor.map(name).join(', ')}</p>)}</div>}
    {voting&&outcome&&<div className="lens" role="status"><b>If voting closed now</b> · {projected.map(name).join(' · ')}
      <p>Votes are counted in member order (here p1, p2, p3). Ties keep the order in which ideas first receive a vote in that count. The prompt describes this as random. One shared pick is enough to clear the disagreement warning.</p></div>}
    <p className="note">{stage>0&&'Direct starts use sample ideas. '}Teammates are simulated. AI messages go to Claude when you send them.</p>
  </section>
}
