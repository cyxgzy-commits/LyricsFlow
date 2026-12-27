import {waitingInline} from './waiting.js'
import {wordTag} from './course.js'

// The artwork uses the actual lesson metadata in both the player and song list.
export function nightCover(song,esc){
 const title=String(song.title||''),artist=String(song.artist||'')
 const fit=(s,size)=>Math.min(size,66/Math.max(1,Array.from(s).length))
 return '<span class="sky" role="img" aria-label="'+esc(title)+' · 月夜街景">'+
   '<span class="cover-name" lang="'+esc(song.lang)+'" style="--size:'+fit(title,8.55)+'cqw">'+esc(title)+'</span>'+
   '<span class="cover-artist" style="--size:'+fit(artist,3.65)+'cqw">'+esc(artist)+'</span></span>'
}

// LRC gives line boundaries. Estimate the sweep inside each line by reading length.
// Small kana (e.g. きょ) share a beat. Full stops and spaces don't consume a beat.
function weight(word){
 const phonetic=String(word.reading||word.text).normalize('NFKC')
 return Array.from(phonetic.replace(/[ゃゅょぁぃぅぇぉャュョァィゥェォ\s\p{P}]/gu,'')).length
}
let current,spans=[],beats=0,previous=-1
export function sweep(row,words,fraction){
 if(current!==row){
   current=row
   spans=[]
   beats=0
   previous=-1
   if(!row)return
   row.querySelectorAll('[data-w]').forEach((el,i)=>{
     const length=weight(words[i])
     spans.push({el,start:beats,length,fill:null})
     beats+=length
   })
 }
 if(!row)return
 const now=Math.max(0,Math.min(1,fraction))*beats
 if(now===previous)return
 previous=now
 for(const word of spans){
   const fill=word.length?Math.round(Math.min(1,Math.max(0,(now-word.start)/word.length))*100):now>word.start?100:0
   if(fill===word.fill)continue
   word.fill=fill
   word.el.classList.toggle('sung',fill===100)
   word.el.classList.toggle('singing',fill>0&&fill<100)
   if(fill>0&&fill<100)word.el.style.setProperty('--sweep',fill+'%')
 }
}

// The compact definition stays anchored to the tapped word without taking over the player.
const bubble=document.createElement('aside')
bubble.className='gloss'
bubble.setAttribute('role','dialog')
bubble.setAttribute('aria-label','单词释义')
bubble.hidden=true
document.body.append(bubble)
let target,scheduled
const clamp=(n,low,high)=>Math.max(low,Math.min(n,high))
export function closeGloss(){
 target?.removeAttribute('aria-expanded')
 target=null
 bubble.hidden=true
 cancelAnimationFrame(scheduled)
 scheduled=0
}
function place(){
 scheduled=0
 if(!target?.isConnected)return closeGloss()
 const box=target.getBoundingClientRect(),list=target.closest('.lines').getBoundingClientRect()
 if(box.bottom<=list.top||box.top>=list.bottom)return closeGloss()
 const {width,height}=bubble.getBoundingClientRect()
 const point=box.left+Math.min(30,box.width/2)
 const x=clamp(point-36,10,document.documentElement.clientWidth-width-10)
 const lyric=target.closest('.lyric').getBoundingClientRect()
 const row=target.closest('.line')
 const active=row.closest('.lines').querySelector('.line.active')
 const below=lyric.bottom+10
 const upper=lyric.top-height-12
 const avoidNext=active&&active!==row&&active.getBoundingClientRect().top>=lyric.bottom&&active.getBoundingClientRect().top<below+height
 const above=upper>=10&&(avoidNext||below+height>innerHeight-10)
 const y=above?upper:below
 bubble.classList.toggle('above',above)
 bubble.style.left=x+'px'
 bubble.style.top=clamp(y,10,innerHeight-height-10)+'px'
 bubble.style.setProperty('--pointer',clamp(point-x,20,width-20)+'px')
}
export function moveGloss(){
 if(target&&!scheduled)scheduled=requestAnimationFrame(place)
}
window.addEventListener('resize',moveGloss)
document.addEventListener('scroll',moveGloss,true)
document.addEventListener('pointerdown',event=>{
 if(target&&!bubble.contains(event.target)&&!target.contains(event.target))closeGloss()
},true)
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&target){
   const old=target
   closeGloss()
   old.focus({preventScroll:true})
 }
})
export function showGloss(anchor,entry,{esc,icon,btn,saved,onSave,onSpeak,onMore,translateWord,canLookup,autoLookup,short}){
 if(target===anchor){closeGloss();return}
 closeGloss()
 target=anchor
 target.setAttribute('aria-expanded','true')
 const w=entry.word
 const term=esc(w.text)
 const reading=w.reading&&w.reading!==w.text?'<span class="gloss-kana">'+esc(w.reading)+'</span>':''
 const pos=wordTag(w,entry.lang,true)
 const tag=pos?'<span class="gloss-tag" title="'+esc(wordTag(w,entry.lang))+'">'+esc(pos)+'</span>':''
 bubble.innerHTML='<div class="gloss-inner"><div class="gloss-top"><button class="gloss-word" title="查看完整词卡" lang="'+esc(entry.lang)+'">'+term+'</button>'+
   reading+tag+'<div class="gloss-buttons">'+btn('quick-say','朗读单词','volume-2',17)+
   btn('quick-save','收藏单词','bookmark',17)+btn('quick-close','关闭释义','x',17)+'</div></div>'+
   '<div class="gloss-bottom"><span class="gloss-meaning" lang="zh-CN" aria-live="polite">'+esc(short?.trim()||'正在查词…')+'</span>'+
   '<button class="gloss-more">详解与追问'+icon('chevron-right',14)+'</button></div></div>'
 const slot=bubble.querySelector('.gloss-meaning')
 async function fillMeaning(online){
   waitingInline(slot,'正在查词')
   const meaning=await translateWord(entry,online).catch(()=>'')
   if(target!==anchor||!slot.isConnected)return
   if(meaning)slot.textContent=meaning
   else if(canLookup){
     const lookup=document.createElement('button')
     lookup.className='gloss-lookup'
     lookup.title='仅发送这个词和词形信息'
     lookup.textContent=online?'查词失败，重试':'在线查词'
     lookup.onclick=()=>fillMeaning(true)
     slot.replaceChildren(lookup)
   }else slot.textContent='暂无中文释义'
   moveGloss()
 }
 if(!short?.trim())fillMeaning(autoLookup)
 const saveBtn=bubble.querySelector('[data-act=quick-save]')
 function drawSaved(){
   const active=saved(entry)
   saveBtn.setAttribute('aria-pressed',active)
   saveBtn.title=active?'从生词本移除':'加入生词本'
   saveBtn.setAttribute('aria-label',saveBtn.title)
   saveBtn.innerHTML=icon('bookmark',17,active)
 }
 drawSaved()
 saveBtn.onclick=()=>{onSave(entry);drawSaved()}
 bubble.querySelector('[data-act=quick-say]').onclick=()=>onSpeak(entry)
 bubble.querySelector('[data-act=quick-close]').onclick=closeGloss
 bubble.querySelectorAll('.gloss-more,.gloss-word').forEach(el=>el.onclick=()=>{closeGloss();onMore(entry)})
 bubble.onclick=event=>event.stopPropagation()
 bubble.hidden=false
 place()
}
