import {objectCache} from './cache.js'
import {rawLine} from './course.js'
import {grammarCounts,grammarPoint,questions} from './learning.js'
import {requestQuiz,quizItems} from './quiz.js'

// Keep submitted answers (including the feedback currently on screen) intact.
// Another song or the mistake book may have taught a pending question's point.
export function availableItems(round,events){
 const counts=grammarCounts(events,round.target)
 const answered=round.index+(round.feedback?1:0)
 return round.items.filter((q,i)=>i<answered||counts.get(grammarPoint(q))!==round.target)
}

export function lyricsChanged(before,after){
 return before.lang!==after.lang||before.lines.length!==after.lines.length||
   before.lines.some((line,i)=>rawLine(line)!==rawLine(after.lines[i]))
}

export function createQuizRounds({
 store=objectCache('lyricflow-quizzes','rounds'),request=requestQuiz,changed,storageError
}){
 const rounds=new Map()
 function save(round){
   if(rounds.get(round.id)!==round||round.request||!round.items.length)return
   const {id,items,index,feedback,score,target}=round
   store('put',{id,items,index,feedback,score,target}).catch(storageError)
 }
 function forget(id){
   rounds.get(id)?.request?.abort()
   rounds.delete(id)
   store('delete',id).catch(storageError)
 }
 function open(song,prefs,online,action='resume'){
   const previous=rounds.get(song.id)
   if(previous&&action==='resume'){
     previous.items=availableItems(previous,prefs.grammar)
     return previous
   }
   // Switching tabs detaches the view only. An explicit local fallback or
   // removing the song can cancel the request, even if the view has changed.
   if(previous?.request&&action!=='local')return previous
   previous?.request?.abort()
   const round={mode:'quiz',id:song.id,items:[],target:prefs.mastery,index:0,score:0,feedback:null,failed:[]}
   rounds.set(song.id,round)
   if(action==='replay'){
     round.items=availableItems({...round,items:previous.items},prefs.grammar)
     save(round)
   }else{
     round.request=new AbortController()
     load(round,song,prefs,online,action,previous)
   }
   return round
 }
 async function load(round,song,prefs,online,action,previous){
   const {signal}=round.request
   let restored=false
   try{
     if(action==='resume'){
       round.reading=true
       const cached=await store('get',song.id).catch(storageError)
       round.reading=false
       if(signal.aborted)return
       if(Array.isArray(cached?.items)&&cached.items.length){
         Object.assign(round,cached)
         round.items=availableItems(round,prefs.grammar)
         restored=true
         return
       }
     }
     if(online&&song.lang==='ja'&&action!=='local'){
       if(action==='resume')changed(round)
       const result=await request(song,prefs,signal)
       if(signal.aborted)return
       round.items=quizItems(song,result.questions,prefs.grammar,round.target)
       if(!round.items.length)round.message=result.message||'本轮考点都已掌握。'
     }else{
       round.items=questions(song,'quiz',prefs.grammar,round.target)
       if(!round.items.length)round.message='这首歌暂时没有适合练习的内容。'
     }
   }catch(err){
     round.message=err instanceof TypeError?'暂时无法连接出题服务。':err.message
   }finally{
     if(!signal.aborted){
       round.request=null
       // Do not replace a completed set until its successor is playable.
       if(round.message&&previous?.items.length){
         const notice=round.message
         Object.assign(round,previous,{notice,message:null})
       }else if(!restored)save(round)
       changed(round)
     }
   }
 }
 return {open,save,forget}
}
