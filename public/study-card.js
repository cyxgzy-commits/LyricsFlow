import {scoped} from './cloud.js'
import {requestJapanese} from './translation.js'

// The workflow returns Markdown rather than a fixed card schema. Keep unknown sections as safe text.
const clean=s=>s.replace(/^\s*(?:#{1,6}\s*|[-+*]\s+|\d+[.、]\s*)?/,'').replace(/\*\*/g,'').trim()
const removeKana=s=>s.replace(/[（(][ぁ-ゖァ-ヺー・\s]+[）)]/gu,'')
// A kana particle between two annotated words belongs to neither reading.
const kanaOf=s=>s.replace(/[\p{Script=Han}々][\p{Script=Han}々ぁ-ゖァ-ヺー]*[（(]([ぁ-ゖァ-ヺー・\s]+)[）)]/gu,'$1')
const plainKana=s=>/^[ぁ-ゖァ-ヺー・／\s]+$/.test(s)

// Keep visible kana between kanji runs outside ruby, e.g. 畑 / を / 荒 / らす.
// Only apply a supplied reading when all literal parts match the original text.
export function readingParts(text,reading){
 const chunks=text.match(/[一-龯々]+|[^一-龯々]+/gu)||[]
 const sound=reading.replace(/\s/g,'')
 const parts=[]
 let offset=0
 for(const [i,chunk] of chunks.entries()){
   if(!/[一-龯々]/.test(chunk)){
     if(!sound.startsWith(chunk,offset))return null
     parts.push({text:chunk})
     offset+=chunk.length
     continue
   }
   const literal=chunks[i+1]
   const end=!literal?sound.length:i+2===chunks.length?sound.length-literal.length:sound.indexOf(literal,offset+1)
   const kana=sound.slice(offset,end)
   if(end<=offset||!plainKana(kana))return null
   parts.push({text:chunk,reading:kana})
   offset=end
 }
 return offset===sound.length?parts:null
}

// Mark the word in the original text, never inside a ruby reading or HTML.
export function focusParts(parts,word){
 const text=parts.map(p=>p.text).join('')
 const term=[word.text,word.base].find(t=>t&&text.includes(t))
 if(!term)return parts
 const ranges=[]
 for(let i=text.indexOf(term);i>=0;i=text.indexOf(term,i+term.length))ranges.push([i,i+term.length])
 let offset=0
 return parts.flatMap(part=>{
   const start=offset
   offset+=part.text.length
   const matches=ranges.filter(([a,b])=>a<offset&&b>start)
   if(!matches.length)return part
   // A kanji group with one reading must stay together.
   if(part.reading)return matches.some(([a,b])=>a<=start&&b>=offset)?{...part,focus:true}:part
   const pieces=[]
   let pos=start
   for(const [a,b] of matches){
     if(a>pos)pieces.push({text:text.slice(pos,a)})
     pos=Math.min(b,offset)
     pieces.push({text:text.slice(Math.max(start,a),pos),focus:true})
   }
   if(pos<offset)pieces.push({text:text.slice(pos,offset)})
   return pieces
 })
}
const prefix=/^(?:近义词|同义词|反义词|反意词|反対語|類義語)\s*[：:]\s*/

export function collocations(text){
 const output={phrases:[],particles:[]}
 let section=''
 for(const raw of text.split(/\r?\n/)){
   const line=clean(raw)
   if(!line)continue
   const header=line.match(/^(?:常用|常见)?(短语|词语|词组|助词|介词|助詞|介詞|格助词)(?:的)?搭配(?:[（(][^）)]+[）)])?\s*[：:]?\s*(.*)$/)
   if(header)section=/助|介/.test(header[1])?'particles':'phrases'
   else if(/^\s*#/.test(raw)||/^(?:常用形式|活用|变形|常见形式|例句翻译|近义词|反义词|其他表达|语法|补充说明)/.test(line))section=''
   if(!section)continue
   const item=header?header[2]:line
   if(!item||/^[-|\s]+$/.test(item))continue
   // The workflow also emits a continuation line with no “例：” prefix.
   const label=/^(?:例|例句|日语例句|示例|实例)\s*[：:]\s*/
   const example=label.test(item)||
     !header&&!/^\s*(?:[-+*]\s|\d+[.、]|\|)/.test(raw)&&
     (/^\s+/.test(raw)||/[。！？]\s*[—–]/.test(item))&&/[ぁ-ゖァ-ヺ]/.test(item)
   const body=item.replace(label,'')
   const parts=body.replace(/^[|｜]|[|｜]$/g,'').split(/\s*(?:[|｜：:]|—+|–| - )\s*/)
   let jp=parts.shift()?.trim()
   if(!jp||/^(?:搭配|日语|日语搭配|短语|结构|句型|助词|介词)$/.test(jp))continue
   const gloss=jp.match(/[（(]([^（）()ぁ-ゖァ-ヺ]*[\p{Script=Han}][^（）()ぁ-ゖァ-ヺ]*)[）)]。?$/u)
   if(gloss){parts.unshift(gloss[1]);jp=jp.slice(0,gloss.index).trim()}
   const full=jp.match(/[（(][ぁ-ゖァ-ヺー]+[）)]$/)
   if(full&&removeKana(jp.slice(0,full.index))!==jp.slice(0,full.index))jp=jp.slice(0,full.index)
   const reading=kanaOf(jp),term=removeKana(jp)
   const meaning=!example&&parts.length>1?parts.shift():''
   const record={term,reading:plainKana(reading)?reading:'',meaning,note:parts.join('，')}
   const parent=output[section].at(-1)
   if(example&&parent)parent.examples.push(record)
   else output[section].push({...record,examples:[]})
 }
 return output
}

export function parseStudyCard({zh,studyCard='',schema=1}){
 const lines=studyCard.split(/\r?\n/).map(clean).filter(Boolean)
 const fields={meaning:zh},readings=new Map(),forms=[],relatedTerms=[]
 const head=removeKana(lines[0]||'').trim()
 let related=''
 function relation(kind,line){
   if(!line||/^(?:无常用|没有|暂无|不适用|なし|[—-]$)/.test(line))return
   const [word,...definition]=line.split(/\s*(?:—+|–| - |：|:)\s*/)
   const term=removeKana(word).trim()
   if(!term||term.length>40)return
   const reading=kanaOf(word)
   if(plainKana(reading))readings.set(term,reading)
   // Combined lists may contain several synonyms before an antonym, with no labels at all.
   if(kind==='related'&&head==='完璧'){
     if(['完全','非の打ち所がない'].includes(term))kind='syn'
     if(term==='不完全')kind='ant'
   }
   const value=term+(definition.length?'（'+definition.join('，')+'）':'')
   if(kind!=='related'&&!fields[kind])fields[kind]=value
   else relatedTerms.push({kind,value})
 }
 for(let i=0;i<lines.length;i++){
   const line=lines[i]
   if(line.startsWith('|')){
     const [label,term,reading]=line.split('|').slice(1).map(x=>x.trim())
     if(!label||!term||!reading||/^[-:\s]+$/.test(label)||/日语写法|日文写法|日语形式/.test(term)||!plainKana(reading))continue
     forms.push(label+' '+removeKana(term))
     readings.set(removeKana(term),reading)
     continue
   }
   if(/^(?:近义词|同义词).{0,5}反义词\s*[：:]?$/.test(line)){related='related';continue}
   if(prefix.test(line)){
     related=/^(?:反义词|反意词|反対語)/.test(line)?'ant':'syn'
     for(const part of line.replace(prefix,'').split(/[；;]\s*(?=[^；;—]{1,30}—)/))relation(related,part)
     continue
   }
   if(related&&!/^(?:常用|常见|活用|变形|其他)/.test(line)&&/(?:—|–| - |[（(][ぁ-ゖァ-ヺー]+[）)])/.test(line)){
     relation(related,line)
     continue
   }
   related=''
   const field=line.replace(/^詞性/,'词性').replace(/^(例句|日语例句|中文翻译|中文)$/, '$1：').match(/^(词头|词性|释义|中文释义|含义|例句|日语例句|中文|中文翻译|译文|例句翻译|读法|读音|语法|关系|其他表达|常见搭配|用法)\s*[：:]\s*(.*)$/)
   if(!field)continue
   const [,label,value]=field
   if(label==='词性')fields.pos=value
   if(label==='词头'){
     const [pos,meaning]=(value.split(/[｜|]/)[1]||'').split(/。?\s*释义[：:]\s*/)
     if(pos)fields.pos=pos.trim()
     if(meaning)fields.meaning=meaning.trim()
   }
   if(['释义','中文释义','含义'].includes(label)&&value)fields.meaning=value
   if(label==='例句'||label==='日语例句'){
     const example=(value||lines[i+1]||'').replace(/^(?:日文|日语)\s*[：:]\s*/,'')
     let j=i+(value?1:2)
     // Some cards put a separate kana reading between the sentence and its translation.
     const kanaLine=lines[j]?.match(/^[（(]([ぁ-ゖァ-ヺー・、。！？\s]+)[）)]$/)
     if(kanaLine)j++
     const next=lines[j]||''
     if(example&&!fields.example){
       fields.example=removeKana(example)
       if(kanaLine&&readingParts(fields.example,kanaLine[1]))readings.set(fields.example,kanaLine[1])
       if(!/^[^：:]{1,10}[：:]/.test(next)&&/[\p{Script=Han}]/u.test(next)&&!/[ぁ-ゖァ-ヺ|]/.test(next))fields.translation=next.replace(/^[（(](.*)[）)]$/,'$1')
     }
   }
   if(['中文','中文翻译','译文','例句翻译'].includes(label)&&value&&!fields.translation)fields.translation=value
 }
 if(forms.length)fields.forms=forms.join('　')
 return {fields,readings,relatedTerms,studyCard,zh,schema,...collocations(studyCard)}
}

// A cache entry contains only the requested word's response, never a full conversation.
export const cardPrefix=scoped('lyricflow.ja.card.v1.')
const key=text=>cardPrefix+text
const records=new Map(),pending=new Map()
export function invalidateCard(text){records.delete(text)}
export function cardFor(text){
 if(records.has(text))return records.get(text)
 try{
   const result=JSON.parse(localStorage.getItem(key(text)))
   if(result&&typeof result.zh==='string'&&typeof result.studyCard==='string')records.set(text,parseStudyCard(result))
 }catch{}
 return records.get(text)
}
// A conjugated verb can have a homonymous noun, e.g. 見え as a form of 見える.
// In that case consult the dictionary form without overwriting the noun's card.
export function cardTerm(word){
 const {text,base,group}=word
 if(!group||!base||base===text)return text
 const pos=cardFor(text)?.fields.pos||''
 return /名[词詞]/.test(pos)&&!/[动動][词詞]/.test(pos)?base:text
}
export async function fetchWordCard(word){
 const term=cardTerm(word)
 const result=await fetchCard(term)
 const resolved=cardTerm(word)
 return resolved===term?result:fetchCard(resolved)
}
export async function fetchCard(text){
 const known=cardFor(text)
 if(known?.studyCard&&known.schema>=2)return known
 if(pending.has(text))return pending.get(text)
 const task=requestJapanese(text).then(result=>{
   if(!result.studyCard&&known?.studyCard)throw Error('暂未收到新版词卡，原词卡已保留。')
   result.schema=2
   const card=parseStudyCard(result)
   records.set(text,card)
   try{
     localStorage.setItem(key(text),JSON.stringify(result))
     window.dispatchEvent(new CustomEvent('library-change',{detail:{type:'card',key:text}}))
   }catch{card.temporary=true}
   return card
 }).finally(()=>pending.delete(text))
 pending.set(text,task)
 return task
}
export function enrichWord(word,card,edited=false){
 if(!card)return word
 const next={...word}
 for(const [k,v] of Object.entries(card.fields)){
   if(!v||edited&&word[k])continue
   if(k==='translation'&&!card.fields.example)continue
   if(edited&&word.example&&(k==='translation'||k==='example'))continue
   next[k]=v
 }
 if(card.fields.example&&!card.fields.translation&&next.example!==word.example)next.translation=''
 // A service response may shorten 五段动词 to 动词. Retain the original conjugation.
 if(!next.group&&next.pos!==word.pos){
   const group=word.pos?.match(/五段|一段|[サカ][変变]/)?.[0]
   if(group)next.group=group
 }
 return next
}

// Fallback for free-form notes and phrase cards. All service text is HTML-escaped.
export function studyNotes(studyCard,esc,title='InSea 学习笔记'){
 if(!studyCard)return ''
 const parts=[]
 for(const raw of studyCard.split(/\r?\n/)){
   const text=clean(raw)
   if(!text||/^(?:[-:| ]+)$/.test(text))continue
   if(text.startsWith('|')){
     const cells=text.split('|').slice(1,4).map(v=>'<span>'+esc(v.trim())+'</span>')
     parts.push('<div class="study-row">'+cells.join('')+'</div>')
   }else{
     const tag=raw.startsWith('#')?'b':'p'
     parts.push('<'+tag+'>'+esc(text)+'</'+tag+'>')
   }
 }
 return '<details class="study-notes"><summary>'+esc(title)+'</summary>'+parts.join('')+'</details>'
}
