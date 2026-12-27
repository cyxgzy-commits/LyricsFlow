import {drills,prepareRecall,songEntries,buildRound} from './recall.js'
import {viewedCards} from './card-history.js'

const config={source:'current',modes:new Set(['zh','ja','kana','verb']),count:10,style:'mix'}

export function showRecall(root,{song,songs,prefs,resolveWord,esc,icon,start}){
 const japanese=songs.filter(s=>s.lang==='ja')
 const sources=new Map([
   ...(song.lang==='ja'?[['current','当前歌曲 · '+song.title]]:[]),
   ['all','全部日语歌曲'],['saved','生词本'],['viewed','看过的词卡'],
   ...japanese.filter(s=>s!==song).map(s=>['song-'+s.id,s.title+' · '+s.artist])
 ])
 if(!sources.has(config.source))config.source='all'
 const options=(items,current)=>[...items].map(([key,label])=>
   '<option value="'+esc(key)+'"'+(key===current?' selected':'')+'>'+esc(label)+'</option>').join('')
 root.innerHTML='<div class="collection-top"><h2>背单词</h2><span class="deck-size"></span></div>'+
   '<div class="scroll"><div class="recall-settings">'+
   '<label>词库<select aria-label="词库" name="source">'+options(sources,config.source)+'</select></label>'+
   '<div class="recall-label"><strong>抽查内容</strong><button class="link" data-toggle-all></button></div>'+
   '<div class="drill-types"></div>'+
   '<div class="recall-options"><label>每轮题数<select name="count">'+options([5,10,20,30].map(n=>[n,n+' 题']),config.count)+'</select></label>'+
   '<label>答题方式<select name="style">'+options([['mix','混合练习'],['choice','优先选择题'],['input','优先输入答案']],config.style)+'</select></label></div>'+
   '<div class="recall-end"><span class="small" role="status"></span><button class="primary" data-start>开始抽查'+icon('arrow-right',17)+'</button></div></div></div>'
 const get=sel=>root.querySelector(sel)
 const types=get('.drill-types'),all=get('[data-toggle-all]'),go=get('[data-start]')
 let pool,available
 function load(){
   const source=config.source
   const entries=source==='saved'?prefs.words:source==='viewed'?viewedCards('ja',songs,prefs.words):
     songEntries(source==='all'?japanese:source==='current'?[song]:japanese.filter(s=>'song-'+s.id===source))
   pool=prepareRecall(entries.filter(e=>e.lang==='ja').map(resolveWord))
   available=Object.keys(drills).filter(k=>pool.some(t=>t.modes.includes(k)))
   get('.deck-size').textContent=pool.length+' 个可练单词'
   types.innerHTML=Object.entries(drills).map(([key,[label,sample]])=>
     '<button data-mode="'+key+'" aria-label="'+label+'" '+(available.includes(key)?'':'disabled')+'>'+
     '<span>'+label+'</span><i>'+icon('check',14)+'</i><small>'+esc(sample)+'</small></button>').join('')
   update()
 }
 const selected=()=>available.filter(k=>config.modes.has(k))
 const draw=()=>buildRound(pool,selected(),config.count,config.style)
 function update(){
   const modes=selected()
   for(const b of types.children)b.setAttribute('aria-pressed',modes.includes(b.dataset.mode))
   all.textContent=modes.length&&modes.length===available.length?'清空':'全选'
   all.disabled=!available.length
   go.disabled=!modes.length
   const n=pool.filter(t=>modes.some(m=>t.modes.includes(m))).length
   get('[role=status]').textContent=!pool.length?'这个词库暂无可练习的日语单词。':!n?'请选择抽查内容。':
     '已选 '+modes.length+' 种题型，覆盖 '+n+' 个单词'
 }
 types.onclick=e=>{
   const b=e.target.closest('button')
   if(!b||b.disabled)return
   const key=b.dataset.mode
   if(config.modes.has(key))config.modes.delete(key)
   else config.modes.add(key)
   update()
 }
 all.onclick=()=>{
   config.modes=new Set(selected().length===available.length?[]:available)
   update()
 }
 get('[name=source]').onchange=e=>{config.source=e.target.value;load()}
 get('[name=count]').onchange=e=>{config.count=Number(e.target.value)}
 get('[name=style]').onchange=e=>{config.style=e.target.value}
 go.onclick=()=>start(draw)
 load()
}
