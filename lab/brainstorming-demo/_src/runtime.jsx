import {createContext,useContext,useSyncExternalStore} from 'react'
import {state,subscribe,revision} from './utils/db'
export const Runtime=createContext(null)
export const useNavigate=()=>useContext(Runtime).navigate
export const useSession=()=>useContext(Runtime)
export const useSessionEnded=()=>false
export const useAIModelLabel=()=>'Anthropic’s Claude Sonnet 4.6'
export const useParams=()=>({sessionId:'local'})
const role={uid:'p1'}
export const useAuth=()=>({user:role})
export const getNextPhase=phase=>phase==='individual'?'group':'survey'
export const ensureGroupProgress=()=>{} // synchronous transitions in afterWrite
export function useModel(){
  useSyncExternalStore(subscribe,revision)
  return state()
}
export function useGroupRoster(_,groupId){
  const {members}=useModel()
  return groupId?members:[]
}
