import {readingTip,breakdown} from './tutor.js'
import {rawLine} from './course.js'
import {isEnglishText} from './meanings.js'
import {waitingInline} from './waiting.js'

export function showGrammar(content,song,state,{esc,icon,ruby,stamp,toggle}){
 if(!content)return
 const previous=content.querySelector('.scroll')
 const scrollTop=previous?.scrollTop||0
 const expanded=new Map(Array.from(content.querySelectorAll('details[data-index]'),d=>[+d.dataset.index,d.open]))
 const rows=song.lines.map((line,i)=>({line,i,text:rawLine(line)}))
   .filter(({text})=>song.lang!=='ja'||text.trim()&&!isEnglishText(text)&&!/^[(（]间奏[）)]$/.test(text.trim()))
 const done=state?.results.filter(Boolean).length||0
 const enabled=state?.enabled&&rows.length>0
 const heading='<div class="grammar-heading"><h3>逐句解析 <small>'+rows.length+' 句</small></h3>'+
   (enabled?'<button class="link grammar-action">'+(state.job?'暂停':state.error?'重试':state.paused?'继续解析':icon('refresh-cw',14)+'重新解析')+'</button>':'')+'</div>'
 const progress=enabled&&state.job?'<div class="grammar-busy" role="status"></div>':
   state?.error?'<p role="alert" class="bad">'+esc(state.error)+(done?' 已保留现有解析。':' 暂时显示本地解析。')+'</p>':
   state?.paused?'<small>已暂停 · 已解析 '+done+' / '+rows.length+' 句</small>':''
 const hint=done?'<div class="grammar-hint"><small>InSea · N5 入门至 N1 高级，难度仅供参考</small><button class="link expand-grammar"></button></div>':''
 content.innerHTML='<div class="scroll">'+heading+progress+hint+rows.map(({line,i,text},index)=>{
   const result=state?.results[i],g=line.grammar
   const links=song.lang==='ja'?line.words.map((w,j)=>{
     const info=readingTip(w),deep=breakdown(w,text).length>1
     if(!deep&&(!info||w.pos==='助词'))return ''
     return '<button class="grammar-link" data-act="explain-word" data-i="'+i+'" data-token="'+j+'">'+esc(w.text)+' · '+(deep?'语法拆解':esc(info[0]))+'</button>'
   }).join(''):''
   const intro='<article><button class="at" data-act="jump" data-i="'+i+'">'+icon('circle-play',16)+
     '第 '+(i+1)+' 句'+(stamp(song,i).includes(':')?' · '+stamp(song,i):'')+'</button>'+
     '<h4 lang="'+song.lang+'">'+line.words.map(ruby).join('')+'</h4><p>'+esc(result?.meaning||line.zh)+'</p>'
   if(!result)return intro+(g?'<div class="explain"><b>'+esc(g.name)+'</b>　'+esc(g.meaning)+(g.estimated?' <small>自动识别</small>':'')+'<p>'+esc(g.detail)+'</p></div>':'<button class="link" data-act="translate" data-i="'+i+'">选词翻译</button>')+links+'</article>'
   const points=result.points.map(({level,text})=>{
     const term=text.match(/^(.{1,38}?)[：:]/u)
     const content=term?'<strong>'+esc(term[1])+'</strong>　'+esc(text.slice(term[0].length)):esc(text)
     return '<li><span class="level '+esc(level)+'">['+esc(level)+']</span><p>'+content+'</p></li>'
   }).join('')
   return intro+'<details class="grammar-points" data-index="'+i+'" '+((expanded.get(i)??(index===0||previous?.dataset.expand==='all'))?'open':'')+'>'+
     '<summary>'+icon('book-open',16)+result.points.length+' 个知识点'+icon('chevron-down',16)+'</summary>'+
     '<ul>'+points+'</ul>'+links+'</details></article>'
 }).join('')+'</div>'
 const scroll=content.querySelector('.scroll')
 if(enabled){
   scroll.querySelector('.grammar-action').onclick=toggle
   if(state.job)waitingInline(scroll.querySelector('.grammar-busy'),'正在解析日语语法 · '+done+' / '+rows.length+' 句')
 }
 const expand=scroll.querySelector('.expand-grammar')
 if(expand){
   const all=[...scroll.querySelectorAll('details')]
   const update=()=>{expand.textContent=all.every(d=>d.open)?'全部收起':'全部展开'}
   expand.onclick=()=>{
     const open=!all.every(d=>d.open)
     scroll.dataset.expand=open?'all':'none'
     all.forEach(d=>d.open=open)
     update()
   }
   if(previous?.dataset.expand)scroll.dataset.expand=previous.dataset.expand
   scroll.addEventListener('toggle',update,true)
   update()
 }
 scroll.scrollTop=scrollTop
}
