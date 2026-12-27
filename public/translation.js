import {apiFetch} from './cloud.js'
import {rawLine} from './course.js'
import {isEnglishText} from './meanings.js'

// A second LRC row at the same timestamp can be a reading instead of a translation.
export function isRomanized(text,alt){
 return !!alt&&/[a-z]/i.test(alt)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(alt)&&
   (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)||alt===text)
}
export function separateReadings(lines,lang){
 if(lang!=='ja')return
 for(const line of lines){
   const alt=line.zh?.trim()
   if(alt&&isRomanized(rawLine(line),alt)){
     // Preserve older notes outside the translation field. Never render or export them.
     line.romaji=alt
     line.zh=''
   }
 }
}

export function needsChinese(line){
 if(line.zh?.trim())return false
 const text=rawLine(line)
 return !isEnglishText(text)&&/[\p{L}\p{N}]/u.test(text)
}
export async function requestJapanese(phrase,signal){
 const response=await apiFetch('/api/translate',{method:'POST',headers:{'Content-Type':'application/json'},
   signal,body:JSON.stringify({lang:'ja',phrase})})
 const result=await response.json()
 if(!response.ok||!result.zh?.trim())throw Error(result.error||'未收到译文，请重试。')
 return {zh:result.zh.trim(),studyCard:result.studyCard||''}
}

// Use synthetic markers, never the student's timestamps. A misplaced translation must not shift other rows.
const tag=i=>'[00:'+String(i).padStart(2,'0')+'.00]'
export function readBatch(value,size){
 const found=new Map(),duplicates=new Set()
 for(const row of value.split(/\r?\n/)){
   const match=row.trim().match(/^\[00:(\d\d)(?:\.0{1,3})?\]\s*(.+)$/)
   if(!match)continue
   const i=Number(match[1]),zh=match[2].trim()
   if(i>=size||!zh||zh.includes('[00:')||!/[\p{Script=Han}]/u.test(zh))continue
   if(found.has(i))duplicates.add(i)
   found.set(i,zh)
 }
 for(const i of duplicates)found.delete(i)
 return found
}

export async function fillChinese(lines,{signal,progress=()=>{},translate=requestJapanese,allowPartial=false}={}){
 const targets=lines.filter(needsChinese)
 const unique=[...new Set(targets.map(l=>rawLine(l).trim()))]
 const translated=new Map(),notes=new Map()
 for(let start=0;start<unique.length;){
   signal?.throwIfAborted()
   const batch=[]
   let size=0
   while(batch.length<4&&start<unique.length){
     const text=unique[start]
     if(text.length>1989)throw Error('歌词单行过长，请先拆分成短句。')
     if(size+text.length+11>2000)break
     batch.push(tag(batch.length)+text)
     size+=text.length+11
     start++
   }
   progress(start-batch.length,unique.length)
   const result=await translate(batch.join('\n'),signal)
   const value=typeof result==='string'?result:result.zh
   const results=readBatch(value,batch.length)
   if(results.size!==batch.length&&!allowPartial)throw Error('部分译文未能逐句对应，请重试。原歌词和时间轴已保留。')
   if(allowPartial&&results.size!==batch.length){
     for(let i=0;i<batch.length;i++){
       if(results.has(i))continue
       signal?.throwIfAborted()
       const original=unique[start-batch.length+i]
       const single=await translate(original,signal)
       const zh=(typeof single==='string'?single:single.zh)?.trim()
       if(zh&&zh!==original&&/\p{Script=Han}/u.test(zh)&&!/\n|\[\d+:\d+|[ぁ-ゖァ-ヺ]/u.test(zh))results.set(i,zh)
     }
   }
   const sections=result.studyCard?.split(/(?=^##\s+)/m)||[]
   for(const [i,zh] of results){
     const source=unique[start-batch.length+i]
     translated.set(source,zh)
     const section=sections.find(part=>part.split('\n',1)[0].replace(/^##\s*(?:[①-⑳]|\d+[、.．)]|\[\d+:\d+(?:\.\d+)?\])?\s*/,'').trim()===source)
     if(section)notes.set(source,section.trim())
   }
   progress(start,unique.length)
 }
 signal?.throwIfAborted()
 for(const line of targets){
   const source=rawLine(line).trim()
   if(!translated.has(source))continue
   line.zh=translated.get(source)
   if(notes.has(source))line.studyCard=notes.get(source)
 }
 return targets.filter(line=>line.zh).length
}
