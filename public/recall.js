import {conjugations,verbClass,wordClass,wordsFor,rawLine,useful} from './course.js'
import {addMeaning} from './meanings.js'
import {shuffled} from './learning.js'

export const drills={
 zh:['日译中','海 → 大海','选择对应的中文释义','输入中文释义'],
 ja:['中译日','夏天 → 夏','选择对应的日语单词','输入日语单词，也可以写平假名'],
 kana:['平假名','電車 → でんしゃ','选择正确的平假名读音','用平假名写出读音'],
 verb:['动词变形','書く → 書いた'],
 type:['动词分类','話す → 一类','这个动词属于哪一类？'],
 pos:['词性辨认','静か → 形容词','选择这个词的词性']
}
const forms=['ます形','ない形','て形','た形','意志','假定']
const formLabels={意志:'意志形',假定:'ば形'}
const kana=s=>(s||'').normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96)).replace(/\s/g,'')
const allKana=s=>/^[ぁ-ゖー]+$/u.test(s)
const keyOf=s=>s.normalize('NFKC').trim()
const unique=xs=>[...new Set(xs.filter(Boolean))]

export function songEntries(songs){
 return songs.filter(s=>s.lang==='ja').flatMap(s=>wordsFor(s).map(w=>({
   word:addMeaning(w,'ja',rawLine(s.lines[w.i])),songId:s.id,title:s.title,i:w.i,lang:s.lang,
   key:'ja|'+(w.base||w.text),line:rawLine(s.lines[w.i])
 })))
}

// Keep the stem reading, replacing only matching okurigana. Never reuse an inflected ending.
function readingFor(text,reading,target){
 if(allKana(kana(target)))return kana(target)
 if(!reading)return ''
 if(text===target)return reading
 const prefix=text.replace(/[ぁ-ゖー]+$/u,'')
 if(!prefix||!target.startsWith(prefix)||!reading.endsWith(text.slice(prefix.length)))return ''
 const value=reading.slice(0,reading.length-(text.length-prefix.length))+target.slice(prefix.length)
 return allKana(value)?value:''
}
function glosses(meaning){
 const core=meaning.replace(/（[^）]*）|\([^)]*\)/g,'').split(/[。！!]/)[0]
 return unique([meaning,...core.split(/[，,、;；/／]/).map(t=>t.trim()).filter(t=>/\p{Script=Han}/u.test(t))])
}

export function prepareRecall(entries){
 const uniqueWords=new Map()
 for(const entry of entries){
   const {word:w}=entry
   if(entry.lang!=='ja'||!w?.text||!useful(w,'ja')||!/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(w.text))continue
   const type=verbClass(w),pos=wordClass(w)
   const base=type&&w.base&&w.base!=='*'?w.base:w.text
   const reading=kana(w.reading||w.text)
   const sound=allKana(reading)?reading:''
   const baseSound=base==='来る'?'くる':readingFor(w.text,sound,base)
   const meaning=w.meaning?.trim()||''
   const answers=meaning&&/\p{Script=Han}/u.test(meaning)&&meaning!==w.text?glosses(meaning):[]
   const formsForWord=type&&/[うくぐすつぬぶむる]$/.test(base)?conjugations({...w,base}):{}
   const available=forms.filter(name=>formsForWord[name])
   const id=JSON.stringify([base,baseSound||sound])
   const modes=[]
   if(answers.length)modes.push('zh','ja')
   if(sound&&sound!==w.text)modes.push('kana')
   if(available.length)modes.push('verb')
   if(type)modes.push('type')
   if(pos!=='其他')modes.push('pos')
   if(!modes.length||uniqueWords.get(id)?.modes.length>=modes.length)continue
   uniqueWords.set(id,{id,w,base,baseSound,sound,meaning,answers,pos,type,formsForWord,available,modes,
     songId:entry.songId,title:entry.title||'看过的词卡',i:entry.i??0})
 }
 return [...uniqueWords.values()]
}

function formReading(t,form,answer){
 if(t.base==='来る')return conjugations({text:'くる',pos:'动词'})[form]
 if(/来る$/.test(t.base)&&t.type==='三类')return ''
 return readingFor(t.base,t.baseSound,answer)
}
const sameSense=(a,b)=>a.answers.some(s=>b.answers.includes(s))
function makeQuestion(t,mode,pool,style,form){
 const [kind,,choiceHint,inputHint]=drills[mode]
 const choice=style==='choice'||mode==='pos'||mode==='type'||style==='mix'&&['zh','ja'].includes(mode)
 let face=t.base,answer,accept=[],others=[]
 if(mode==='zh'||mode==='ja'){
   face=mode==='zh'?t.base:t.meaning
   answer=mode==='zh'?t.meaning:t.base
   if(mode==='zh')accept=t.answers
   else accept=pool.filter(v=>v.meaning===t.meaning).flatMap(v=>[v.base,v.baseSound,v.w.text,v.sound])
   if(choice)others=pool.filter(v=>v.answers.length&&v.base!==t.base&&!sameSense(t,v)).map(v=>mode==='zh'?v.meaning:v.base)
 }else if(mode==='kana'){
   face=t.w.text
   answer=t.sound
   if(choice)others=pool.filter(v=>v.w.text!==face).map(v=>v.sound)
 }else if(mode==='verb'){
   answer=t.formsForWord[form]
   accept=[formReading(t,form,answer)]
   others=t.available.map(name=>t.formsForWord[name])
 }else if(mode==='type'){
   answer=t.type
   others=['一类','二类','三类']
 }else{
   answer=t.pos
   others=['名词','动词','形容词','副词','代词','连体词','接续词','感叹词']
 }
 accept=unique(accept).filter(x=>x!==answer)
 const exclude=new Set([answer,...accept].map(keyOf))
 const distractors=choice?shuffled(unique(others).filter(x=>!exclude.has(keyOf(x)))).slice(0,3):[]
 const options=distractors.length?shuffled([answer,...distractors]):null
 const target=formLabels[form]||form
 const hint=form?(options?'选择':'写出')+'这个动词的'+target:options?choiceHint:inputHint
 const prompt=kind+' · '+face+(form?' → '+target:'')
 const explain=unique([t.base,t.baseSound,t.type?'动词（'+t.type+'）':t.pos!=='其他'&&t.pos,t.meaning]).join('　')
 const key=JSON.stringify([t.songId,'recall',mode,t.id,form||'',face])
 return {key,songId:t.songId,title:t.title,i:t.i,lang:'ja',recall:mode,kind,prompt,face,hint,answer,accept,options,explain}
}

// Cycle through selected modes, prioritising unseen words. A short deck never repeats a question.
export function buildRound(pool,selected,count,style='mix'){
 const buckets=new Map()
 for(const mode of selected){
   if(!Object.hasOwn(drills,mode))continue
   const terms=shuffled(pool.filter(t=>t.modes.includes(mode)))
   if(terms.length)buckets.set(mode,terms.map(t=>({t,forms:mode==='verb'?shuffled(t.available):[]})))
 }
 const result=[],used=new Set()
 while(buckets.size&&result.length<count){
   for(const mode of shuffled([...buckets.keys()])){
     const bucket=buckets.get(mode)
     const index=bucket.findIndex(({t})=>!used.has(t.id))
     const [next]=bucket.splice(index<0?0:index,1)
     const form=next.forms.pop()
     if(next.forms.length)bucket.push(next)
     if(!bucket.length)buckets.delete(mode)
     result.push(makeQuestion(next.t,mode,pool,style,form))
     used.add(next.t.id)
     if(result.length===count)break
   }
 }
 return result
}
