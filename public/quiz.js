import {apiFetch} from './cloud.js'
import {rawLine,wordsFor} from './course.js'
import {isEnglishText} from './meanings.js'
import {cardFor,cardTerm,enrichWord} from './study-card.js'
import {viewedCards} from './card-history.js'
import {chatPrefix,threadId,cardHistory} from './chat.js'
import {masteryTarget,grammarCounts} from './learning.js'
import {cachedGrammar} from './grammar.js'

// Existing synced events have language-scoped keys. Keep the exact workflow ID
// separate from legacy free-text grammar labels (e.g. と has several meanings).
const prefix='ja|insea:'
export function quizProgress(events,threshold=masteryTarget){
 const counts=new Map()
 for(const {point} of events){
   if(!point?.startsWith(prefix))continue
   const id=point.slice(prefix.length)
   counts.set(id,(counts.get(id)||0)+1)
 }
 const progress=Array.from(counts,([knowledge_id,correct_count])=>({knowledge_id,correct_count}))
 return {mastery_threshold:threshold,progress,
   mastered_ids:progress.filter(row=>row.correct_count>=threshold).map(row=>row.knowledge_id)}
}

function turnsFor(entry,lines){
 try{
   const read=id=>JSON.parse(localStorage.getItem(chatPrefix+id)||'[]')
   const turns=cardHistory(entry,read(threadId(entry)),read(entry.songId))
   return turns.filter(t=>!t.error&&t.answer&&lines.has(t.sentence)).slice(-2)
     .map(t=>'问：'+t.question.slice(0,160)+' 答：'+t.answer.slice(0,400)).join('\n')
 }catch{return ''}
}

const compact=fields=>fields.filter(Boolean).join(' · ')
function section(title,rows,budget){
 let content=''
 for(const row of rows)if(row&&row.length+content.length+1<=budget)content+=row+'\n'
 return content?title+'\n'+content:''
}
export function quizContext(song,saved,views,turns=turnsFor,analyses=[]){
 const seen=new Set(),lines=[]
 song.lines.forEach((line,i)=>{
   const s=rawLine(line).trim(),g=line.grammar
   if(!s||isEnglishText(s)||seen.has(s))return
   seen.add(s)
   lines.push(compact(['第'+(i+1)+'句 '+s,line.zh,g?.name&&compact([g.name,g.meaning,g.detail])]))
 })
 if(!lines.length)return ''
 const terms=wordsFor(song)
 const marked=saved.filter(e=>e.lang==='ja'&&e.songId===song.id&&!isEnglishText(e.word.text))
 const viewed=views.filter(e=>e.lang==='ja'&&e.songId===song.id&&!isEnglishText(e.word.text))
 const entries=new Map([...viewed,...marked].map(e=>[e.word.text,e]))
 const cards=[],history=[]
 for(const e of entries.values()){
   const w=enrichWord(e.word,cardFor(cardTerm(e.word)),e.edited)
   cards.push(compact([w.text,w.base,w.reading,w.pos,w.meaning,w.forms,w.syn,w.ant,w.example,w.translation]))
   const qa=turns(e,seen)
   if(qa)history.push(w.text+' '+qa)
 }
 const vocab=terms.map(w=>compact([w.text,w.base!==w.text&&w.base,w.reading,w.pos,w.meaning]))
 const points=analyses.flatMap((line,i)=>line?.points?.map(p=>'第'+(i+1)+'句 ['+p.level+'] '+p.text)||[])
 return [
   section('日语原句、译文与语法',lines,9000),
   section('逐句语法要点',points,1600),
   section('本曲收藏词',marked.map(e=>e.word.text),700),
   section('本曲词卡',cards,4500),
   section('本曲相关问答',history,2400),
   section('单词表',vocab,5500)
 ].filter(Boolean).join('\n')
}

export async function requestQuiz(song,prefs,signal){
 const analyses=await cachedGrammar(song).catch(()=>[])
 const context=quizContext(song,prefs.words,viewedCards('ja',[song],prefs.words),turnsFor,analyses)
 if(!context)return {questions:[],message:'这首歌暂无适合出题的日语内容。'}
 const response=await apiFetch('/api/quiz',{method:'POST',signal,headers:{'Content-Type':'application/json'},
   body:JSON.stringify({song_id:song.id,context,...quizProgress(prefs.grammar,prefs.mastery)})})
 const result=await response.json()
 if(!response.ok||!Array.isArray(result.questions))throw Error(result.error||'出题失败，请重试。')
 return result
}

const skills=new Map(Object.entries({
 meaning:'单词释义',reading:'单词读音',grammar:'语法理解',particle:'助词用法',
 conjugation:'动词变形',verb:'动词用法',context:'语境选词',phrase:'短语搭配',vocabulary:'词汇理解'
}))
const label=i=>String.fromCharCode(65+i)
const choices=(q,indices)=>indices.map(i=>label(i)+'. '+q.options[i]).join('　')
export function quizItems(song,questions,events,target=masteryTarget){
 const counts=grammarCounts(events,target)
 const lines=song.lines.map(rawLine)
 return questions.map(q=>{
   const i=q.evidence?lines.findIndex(line=>line.includes(q.evidence)):-1
   return {...q,key:JSON.stringify([song.id,q.knowledgeId,q.prompt]),songId:song.id,title:song.title,
     lang:song.lang,i,point:prefix+q.knowledgeId,kind:skills.get(q.skill)||'综合练习',
     hint:q.multiple?'多选题 · 选出所有正确答案':'单选题 · 选择一个正确答案',
     answer:choices(q,q.correct)}
 }).filter(q=>(counts.get(q.point)||0)<target)
}
export function gradeChoices(q,values){
 const selected=Array.from(new Set(values.map(Number))).sort((a,b)=>a-b)
 const right=selected.length===q.correct.length&&selected.every((v,i)=>v===q.correct[i])
 return {selected,right,given:choices(q,selected)}
}
