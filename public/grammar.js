import {apiFetch} from './cloud.js'
import {lessonCache} from './cache.js'
import {rawLine} from './course.js'
import {isEnglishText} from './meanings.js'

const cache=lessonCache('analysis')
const original=song=>song.lines.map(rawLine)
const same=(a,b)=>a?.length===b.length&&b.every((s,i)=>s===a[i])
const eligible=text=>text.trim()&&!isEnglishText(text)&&!/^[(（]间奏[）)]$/.test(text.trim())

export async function cachedGrammar(song,store=cache){
 const saved=await store('get',song.id)
 if(saved?.version===1&&same(saved.source,original(song))&&Array.isArray(saved.results))return saved.results
 return []
}

// Work in bounded batches. Include a neighboring line on each side for
// cross-line clauses, but only commit the core of each response.
export function grammarBatches(source,results){
 const indices=source.flatMap((text,i)=>eligible(text)?[i]:[])
 const batches=[]
 for(let start=0;start<indices.length;){
   if(results[indices[start]]){start++;continue}
   let end=start,size=0
   while(end<indices.length&&end-start<8&&!results[indices[end]]){
     const add=source[indices[end]].length+1
     if(end>start&&size+add>1800)break
     size+=add
     end++
   }
   const core=indices.slice(start,end),input=core.slice()
   if(start&&size+source[indices[start-1]].length+1<=4000){
     input.unshift(indices[start-1])
     size+=source[indices[start-1]].length+1
   }
   if(end<indices.length&&size+source[indices[end]].length+1<=4000)input.push(indices[end])
   batches.push({core,input,lyrics:input.map(i=>source[i]).join('\n')})
   start=end
 }
 return batches
}

async function requestGrammar(lyrics,signal){
 const response=await apiFetch('/api/grammar',{method:'POST',signal,
   headers:{'Content-Type':'application/json'},body:JSON.stringify({lyrics})})
 const body=await response.json().catch(()=>null)
 if(!response.ok||!Array.isArray(body?.lines))throw Error(body?.error||'没有收到有效的语法解析。')
 return body.lines
}

export function createGrammar({store=cache,request=requestGrammar,changed,storageError}){
 const entries=new Map()
 function forget(id,remove=true){
   entries.get(id)?.job?.abort()
   entries.delete(id)
   if(remove)store('delete',id).catch(storageError)
 }
 function open(song,enabled){
   if(song.lang!=='ja')return null
   const id=song.id,source=original(song)
   const entry=entries.get(id)
   if(entry&&same(entry.source,source))return entry
   if(entry)forget(id)
   const state={id,source,results:[],enabled,total:source.filter(eligible).length}
   entries.set(id,state)
   if(state.total)load(state,song)
   return state
 }
 async function load(state,song,refresh=false){
   if(state.job)return
   const job=state.job=new AbortController()
   state.error=''
   state.paused=false
   try{
     if(song){
       try{state.results=await cachedGrammar(song,store)}catch{storageError()}
       if(job.signal.aborted||!state.enabled)return
     }
     const batches=grammarBatches(state.source,refresh?[]:state.results)
     let incomplete=false
     for(const {lyrics,input,core} of batches){
       if(job.signal.aborted)return
       changed(state)
       const lines=await request(lyrics,job.signal)
       if(job.signal.aborted)return
       if(lines.length!==input.length)throw Error('解析行数与原文不一致，请重试。')
       for(const i of core){
         const line=lines[input.indexOf(i)]
         if(line?.meaning&&line.points?.length)state.results[i]=line
         else incomplete=true
       }
       const {id,source,results}=state
       try{await store('put',{id,source,results,version:1})}catch{storageError()}
     }
     if(incomplete)state.error='部分解析未能匹配到原句。'
   }catch(err){
     if(!job.signal.aborted)state.error=err instanceof TypeError?'暂时无法连接语法解析服务。':err.message
   }finally{
     if(!job.signal.aborted){
       state.job=null
       changed(state)
     }
   }
 }
 function toggle(state){
   if(state.job){
     state.job.abort()
     state.job=null
     state.paused=true
     changed(state)
   }else load(state,null,state.results.filter(Boolean).length===state.total)
 }
 return {open,forget,toggle}
}
