import {apiFetch} from './cloud.js'
import { wordInfo, rawLine, demo, useful} from './course.js'
import {isEnglishText} from './meanings.js'
const getJSON=async(route,body)=>{
 const r=await apiFetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!r.ok)throw Error('语言服务暂时不可用')
 return r.json()
}
export const lookup=(phrase,lang,context)=>getJSON('translate',{phrase,lang,context})
const fullTime=/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
export const lyricLimit=50000 // room for both 24k workflow fields and inline separators
export const lyricOffset=input=>Number(input.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000
// Translation tracks need to inspect duplicate cues before the bilingual LRC merge.
export function lyricRows(input,offset=lyricOffset(input)){
 const rows=[],stops=[],interludes=[]
 for(let line of input.trim().split(/\r?\n/)){
   if(/^\s*\[[a-z]+:/i.test(line))continue
   const stamps=[...line.matchAll(fullTime)]
   const [text,...translation]=line.replace(fullTime,'').split(/[|｜\t]/).map(s=>s.trim())
   if(!text||/^[（(]间奏[）)]$/.test(text)){
     const times=text?interludes:stops
     for(const [,m,s,f] of stamps)times.push(Math.max(0,+m*60+Number(s)+Number('0.'+(f||0))+offset))
     continue
   }
   const chinese=translation.filter(s=>/\p{Script=Han}/u.test(s))
   const zh=(chinese.length?chinese:translation).join(' ')
   const row={text,zh}
   if(!stamps.length){
     rows.push(row)
   }
   for(const [,m,s,f] of stamps)rows.push({...row,time:Math.max(0,+m*60+Number(s)+Number('0.'+(f||0))+offset)})
 }
 return {rows,stops,interludes}
}
export function parseLyrics(input,duration=0){
 const {rows,stops,interludes}=lyricRows(input)
 if(!rows.length||rows.length>600||input.length>lyricLimit)throw Error('请输入 1 到 600 行歌词，总长度不超过 '+lyricLimit+' 字。')
 const timed=rows.every(r=>r.time!=null)
 if(timed){
   rows.sort((a,b)=>a.time-b.time)
   for(let i=rows.length-1;i>0;i--){
     if(rows[i].time===rows[i-1].time){
       // A three-track LRC can include both romanization and Chinese at the same time.
       const prev=rows[i-1],next=rows[i]
       if(!prev.zh||!/\p{Script=Han}/u.test(prev.zh)){
         prev.zh=[prev.zh,next.text,next.zh].find(value=>/\p{Script=Han}/u.test(value))||prev.zh||next.text
       }
       rows.splice(i,1)
     }
   }
   if(duration&&rows.at(-1).time>=duration)throw Error('有时间戳超出音频长度，请调整后再导入。')
 }
 if(timed&&(stops.length||interludes.length)){
   stops.sort((a,b)=>a-b)
   interludes.sort((a,b)=>a-b)
   rows.forEach((row,i)=>{
     const within=t=>t>row.time&&t<(rows[i+1]?.time??(duration||Infinity))
     const end=stops.find(within),gap=interludes.find(within)
     if(end!=null)row.end=end
     if(gap!=null)row.interlude=gap
   })
 }
 const last=rows.at(-1)
 const span=duration||(timed?Math.max(last.end??last.time+5,last.interlude==null?0:last.interlude+5):rows.length*5)
 return {rows:rows.map((r,i)=>({...r,time:timed?r.time:i*span/rows.length})),duration:span,estimated:!timed}
}
// Prefer a newly supplied LRC, then the saved timeline. Estimate only for an untimed lesson.
export function attachTimeline(original,duration,parsed){
 if(parsed&&(parsed.estimated||parsed.rows.length!==original.lines.length))throw Error('请使用与当前课程行数相同、每句带时间戳的 LRC。')
 const timing=parsed?.rows??(original.estimated===false?original.lines:null)
 if(timing&&timing.at(-1).time>=duration)throw Error('原有时间轴超出音频长度，请检查音频版本或提供配套 LRC。')
 const lines=original.lines.map((line,i)=>{
   const row=timing?.[i]
   const end=row?.end==null?undefined:Math.min(row.end,duration)
   return {...line,end,interlude:row?.interlude<duration?row.interlude:undefined,time:row?row.time:duration*line.time/original.duration}
 })
 return {duration,estimated:!timing,lines}
}
function fallbackWords(text,lang){
 const tokens=new Intl.Segmenter(lang,{granularity:'word'})
 return Array.from(tokens.segment(text),({segment})=>wordInfo({text:segment},lang))
}
const rules=[
 ['ながら','～ながら','一边……一边……','接在动词ます形去掉ます之后，表示同一主体同时进行两个动作。'],
 [/ている|でいる|てる/,'～ている','持续的动作或状态','动词て形接「いる」可以描述正在发生的动作，也可描述动作留下的状态。口语中会省略「い」。'],
 ['たい','～たい','想要做某事','动词ます形去掉ます后接たい，表达说话人的愿望。'],
 ['から','～から','起点或原因','接在时间、地点后表示起点，接在句子后常说明原因。'],
 ['を','名词＋を','标记动作涉及的对象','留意「を」后面的动词，判断前面的名词是动作对象还是经过的地点。'],
 ['の','名词＋の','连接两个名词','当前后都是名词时，前面的词说明后面事物的归属、性质或类别。'],
 ['に','名词＋に','标记时间、目标或位置','结合句末的动词，看看「に」前表示的是时间、去向还是存在的地点。'],
 ['で','名词＋で','地点或方式','动作发生的场所、使用的工具或手段都可以用「で」标记。'],
 ['が','～が','提示主语或连接前后句','在名词后常标记主语，出现在分句末尾也可能表示转折。'],
 ['は','～は','提示话题','读作 wa。先看「は」之前谈论的对象，再看后面做了怎样的说明。'],
 ['と','～と','陪伴、引用或条件','名词之后可以表示同伴，句子之后则可能引出引用内容或必然结果。']
]
const enRules=[
 [/\b(am|is|are)\b/i,'be 动词','描述状态或正在发生的动作','be 后面可以接名词、形容词、介词短语，或与现在分词组成进行时。'],
 [/\bwill\b/i,'will + 动词原形','将来的事或意愿','will 后面使用动词原形，不加 to。'],
 [/\b(can|could|would)\b/i,'情态动词','能力、可能性或意愿','情态动词后使用动词原形，主语是第三人称单数时也不加 s。'],
 [/\bthe\b/i,'the + 名词','特指','定冠词 the 表明双方能确定所指的人或事物。']
]
function infer(line,lang){
 const s=rawLine(line)
 const pattern=(lang==='ja'?rules:enRules).find(([pat])=>typeof pat==='string'?line.words.some(w=>w.text===pat)||pat.length>1&&s.includes(pat):pat.test(s))
 if(pattern){
   const [,name,meaning,detail]=pattern
   return {name,meaning,detail,estimated:true}
 }
 const verb=line.words.find(w=>w.pos==='动词'||w.pos?.endsWith('动词')&&w.pos!=='助动词')
 return verb?{name:verb.text,meaning:'动词原形 '+verb.base,detail:'对照原形和歌词中的形式，观察词尾的变化。点开词卡可以查看变形。',estimated:true}:null
}
const pick=(source,keys)=>Object.fromEntries(keys.filter(k=>typeof source?.[k]==='string'&&source[k]).map(k=>[k,source[k]]))
// Keep the heard form together when the tokenizer splits a spoken ending.
export function spokenForms(tokens){
 const result=[]
 for(let i=0;i<tokens.length;i++){
   const [a,b,c]=tokens.slice(i,i+3)
   const verb=a.pos==='动词',suffix=b?.text
   const combine=(n,fields={})=>{
     const group=tokens.slice(i,i+n)
     const text=group.map(t=>t.text).join('')
     const reading=group.map(t=>t.reading||t.text).join('')
     result.push({...a,text,reading,...fields})
     i+=n-1
   }
   if(a.base==='しまう'&&a.text==='しまい'&&b?.base==='たい'&&suffix==='たく'&&c?.text==='て'){
     combine(3,{pos:'补助动词',meaning:'想彻底做完前面的动作，并连接后文'})
   }else if(verb&&/^[てで]る$/.test(suffix)){
     combine(2,{spoken:'i'})
   }else if(verb&&/^[てで]$/.test(suffix)&&b.base===suffix+'る'&&c?.text==='た'){
     combine(3,{spoken:'i'})
   }else if(verb&&a.group==='一段'&&suffix==='れ'&&b.base==='れる'&&c?.text==='ない'){
     combine(3,{spoken:'ra'})
   }else if(a.text==='ん'&&suffix==='だ'&&b.pos==='助动词'){
     combine(2,{base:'のだ',pos:'助动词',meaning:'解释原因或补充背景'})
   }else if(a.pos==='动词'&&['ゆく','いく'].includes(a.text)&&/^[てで]$/.test(tokens[i-1]?.text)){
     result.push({...a,base:'行く',meaning:'向远处去，或表示变化持续下去'})
   }else result.push(a)
 }
 return result
}
export async function makeLines(rows,lang,advanced,progress){
 let words=[]
 if(lang==='ja'){
   try{words=await getJSON('readings',{lines:rows.map(r=>r.text)})}catch{}
 }
 const lines=rows.map(({text,zh,time,end,interlude},i)=>{
   const ready=lang==='ja'&&demo.lines.find(l=>rawLine(l)===text)
   if(ready)return {...ready,time,end,interlude,zh:zh||ready.zh}
   const tokens=words[i]&&spokenForms(words[i]).map(w=>wordInfo(w,lang))
   const line={time,end,interlude,zh,words:tokens?.map(w=>w.text).join('')===text?tokens:fallbackWords(text,lang)}
   line.grammar=infer(line,lang)
   return line
 })
 if(advanced){
   for(let i=0;i<lines.length;i+=5){
     progress(i+1,lines.length)
     const batch=lines.slice(i,i+5)
     const result=await getJSON('lesson',{lines:batch.map(rawLine),lang})
     batch.forEach((l,j)=>{
       const r=result.lines?.[j]
       if(!r)return
       if(!l.zh&&typeof r.zh==='string')l.zh=r.zh
       if(r.grammar?.name)l.grammar=pick(r.grammar,['name','meaning','detail'])
       if(Array.isArray(r.words)&&r.words.every(w=>typeof w?.text==='string')&&r.words.map(w=>w.text).join('')===rawLine(l)){
         l.words=r.words.map(w=>pick(w,['text','reading','pos','base','meaning','example','translation','syn','ant','forms']))
       }
     })
   }
 }
 return lines
}
export function phraseMeaning(line,text){
 const s=rawLine(line)
 if(s===text)return line.zh
 const w=line.words.find(w=>w.text===text)
 return line.phrases?.[text]||w?.meaning||''
}
function lrcStamp(time){
 const n=Math.round(time*1000),digits=n%10?3:2
 return '['+String(Math.floor(n/60000)).padStart(2,'0')+':'+(n%60000/1000).toFixed(digits).padStart(3+digits,'0')+']'
}
export const asLrc=song=>song.lines.flatMap(l=>{
 const lyric=lrcStamp(l.time)+' '+rawLine(l)+(l.zh?' | '+l.zh:'')
 const markers=[[l.end,''],[l.interlude,' （间奏）']].filter(([time])=>time!=null)
 return [lyric,...markers.sort(([a],[b])=>a-b).map(([time,text])=>lrcStamp(time)+text)]
}).join('\n')

const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
export function correct(item,answer){
 if(item.recall==='kana')return answer.normalize('NFKC').replace(/\s/g,'')===item.answer
 if(item.recall&&item.options)return answer===item.answer
 return [item.answer,item.kana,...(item.accept||[])].filter(Boolean).some(a=>normalized(answer)===normalized(a))
}
export const shuffled=xs=>{
 const a=xs.slice()
 for(let i=a.length-1;i>0;i--){const k=Math.floor(Math.random()*(i+1));[a[i],a[k]]=[a[k],a[i]]}
 return a
}
export const masteryTarget=3
function pointKey(lang,name){
 const label=name?.normalize('NFKC').toLowerCase().replace(/[\s~〜]/g,'')
 return label?lang+'|'+label:''
}
export function grammarPoint(q){
 if(q?.knowledgeId)return q.point
 if(q?.kind!=='语法理解')return ''
 // Older questions in the mistake book only carry the displayed name.
 return q.point||pointKey(q.lang,q.prompt?.match(/^「(.+)」在这句中/)?.[1])
}
export function grammarCounts(events=[],target=masteryTarget){
 const counts=new Map()
 for(const {point} of events)counts.set(point,Math.min(target,(counts.get(point)||0)+1))
 return counts
}
// Independent answers have separate sync keys, including when two browsers practise offline.
export function recordGrammar(events,q,right,target=masteryTarget){
 const point=grammarPoint(q)
 if(!point)return
 const count=grammarCounts(events,target).get(point)||0
 if(!right||count>=target)return count
 events.push({key:crypto.randomUUID(),point})
 return count+1
}
export function questions(song,mode,grammar=[],target=masteryTarget){
 const result=[]
 const seen=new Set(),counts=grammarCounts(grammar,target)
 const add=(i,kind,prompt,answer,hint,explain,pool,kana,point)=>{
   const options=pool?shuffled([answer,...shuffled([...new Set(pool.filter(x=>x&&x!==answer))]).slice(0,3)]):null
   if(options?.length===1)return
   result.push({key:[song.id,mode,i,kind,answer].join('/'),songId:song.id,lang:song.lang,title:song.title,i,kind,prompt,answer,hint,explain,options,kana,...(point?{point}:{})})
 }
 const studyTerm=w=>useful(w,song.lang)
 const lines=song.lines.map((line,i)=>({line,i,text:rawLine(line)}))
   .filter(({text})=>song.lang!=='ja'||!isEnglishText(text))
 const all=lines.flatMap(({line})=>line.words).filter(studyTerm)
 const candidates=mode==='quiz'?shuffled(lines):lines
 candidates.forEach(({line,i,text})=>{
   const g=line.grammar
   const terms=line.words.filter(studyTerm)
   if(mode==='dictation'){
     add(i,'整句默写','写出你听到的整句歌词',text,line.zh,line.zh,null,line.words.map(w=>w.reading||w.text).join(''))
   }else if(mode==='blank'){
     const w=shuffled(terms)[0]||line.words.find(w=>song.lang!=='ja'||!isEnglishText(w.text))
     if(!w)return
     add(i,'歌词填空',text.replace(w.text,' ＿＿＿ '),w.text,line.zh,w.meaning||line.zh,null,w.reading)
   }else{
     const point=g?.meaning&&pointKey(song.lang,g.name)
     if(point&&!seen.has(point)&&(counts.get(point)||0)<target){
       seen.add(point)
       add(i,'语法理解','「'+g.name+'」在这句中有什么作用？',g.meaning,text,g.detail,song.lines.map(l=>l.grammar?.meaning).concat(['表达明确禁止','表示动作已经完成','强调唯一的选择']),null,point)
     }
     const w=shuffled(terms.filter(w=>w.meaning))[0]
     if(w)add(i,'单词释义','「'+w.text+'」在这句中是什么意思？',w.meaning,text,(w.example||text)+'　'+(w.translation||line.zh),all.map(w=>w.meaning))
     if(line.zh)add(i,'歌词翻译',text,line.zh,'选出对应的中文译文',line.zh,lines.map(({line})=>line.zh))
     if(!w&&terms.length){
       const v=terms.find(w=>w.reading&&w.reading!==w.text)
       if(v)add(i,'单词读音','写出「'+v.text+'」的假名读音',v.reading,text,v.meaning||v.reading,null)
       else add(i,'词汇拼写',text.replace(terms[0].text,' ＿＿＿ '),terms[0].text,line.zh,'原句　'+text)
     }
     if(!g && terms.length>1){
       add(i,'语序练习','「'+terms[0].text+'」后面紧接着哪个词？',terms[1].text,line.zh,text,all.map(w=>w.text))
     }
   }
 })
 return mode==='quiz'?shuffled(result).slice(0,12):result
}
