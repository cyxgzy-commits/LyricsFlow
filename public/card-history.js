import {scoped} from './cloud.js'
import {cardFor,cardPrefix,cardTerm,enrichWord} from './study-card.js'

// A view keeps the learning context, independently of the song and of explicit bookmarks.
// The longer dictionary response is already stored once per exact Japanese lookup.
export const viewPrefix=scoped('lyricflow.viewed.v1.')
export const viewId=e=>JSON.stringify([e.lang,e.songId,e.word.text,e.word.reading||''])
export function rememberView(entry,storage=localStorage){
 const key=viewId(entry)
 const view={...entry,viewedAt:Date.now()}
 storage.setItem(viewPrefix+key,JSON.stringify(view))
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('library-change',{detail:{type:'viewed',key}}))
}

export function viewedCards(lang,songs,saved,storage=localStorage){
 const views=[],known=new Set(),legacy=new Set()
 for(let i=0;i<storage.length;i++){
   const name=storage.key(i)
   if(name?.startsWith(viewPrefix)){
     try{
       const e=JSON.parse(storage.getItem(name))
       if(e?.lang!==lang||!e.word?.text)continue
       known.add(e.word.text)
       if(lang==='ja')known.add(cardTerm(e.word))
       views.push(e)
     }catch{ /* A broken record should not hide other cards. */ }
   }else if(lang==='ja'&&name?.startsWith(cardPrefix))legacy.add(name.slice(cardPrefix.length))
 }
 // Earlier releases cached lookups by spelling only. Recover saved contexts or an
 // unambiguous song match, without treating the entire vocabulary list as viewed.
 for(const text of known)legacy.delete(text)
 const matches=new Map()
 if(legacy.size)for(const song of songs){
   if(song.lang!==lang)continue
   song.lines.forEach((line,i)=>line.words.forEach((word,wordIndex)=>{
     if(!legacy.has(word.text))return
     const previous=matches.get(word.text)
     if(previous===undefined)matches.set(word.text,{word,wordIndex,lang,title:song.title,i,songId:song.id,
       line:line.words.map(w=>w.text).join(''),zh:line.zh,grammar:line.grammar,key:lang+'|'+(word.base||word.text)})
     else if(previous?.songId!==song.id)matches.set(word.text,null)
   }))
 }
 for(const text of legacy){
   const card=cardFor(text)
   if(!card?.studyCard&&!card?.zh)continue
   const prior=saved.find(e=>e.lang===lang&&e.word.text===text)||matches.get(text)
   views.push(prior||{word:{text},lang,title:'',i:0,line:'',zh:'',songId:'lookup:'+text,key:lang+'|'+text})
 }
 return views.sort((a,b)=>(b.viewedAt||0)-(a.viewedAt||0)).map(e=>
   lang==='ja'?{...e,word:enrichWord(e.word,cardFor(cardTerm(e.word)),e.edited)}:e)
}
