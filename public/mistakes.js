// Keep the full question so it can still be reviewed after a song is removed.
export function updateMistakes(records,question,given,right){
 const previous=records.find(m=>m.key===question.key)
 const rest=records.filter(m=>m.key!==question.key)
 if(!right)rest.unshift({...question,given,attempts:(previous?.attempts??(previous?1:0))+1,wrongAt:Date.now()})
 return rest
}

export function mistakeSelection(records,filter){
 const songs=new Map(records.map(m=>[m.songId,m.title]))
 if(!songs.has(filter.song))filter.song=''
 const subset=records.filter(m=>!filter.song||m.songId===filter.song)
 const kinds=new Set(subset.map(m=>m.kind))
 if(!kinds.has(filter.kind))filter.kind=''
 const items=subset.filter(m=>!filter.kind||m.kind===filter.kind).sort((a,b)=>(b.wrongAt||0)-(a.wrongAt||0))
 return {songs,kinds,items}
}

export function showMistakes(root,records,filter,{esc,icon,empty,review,master}){
 const {songs,kinds,items}=mistakeSelection(records,filter)
 const options=(values,selected)=>[...values].map(([key,label])=>
   '<option value="'+esc(key)+'"'+(key===selected?' selected':'')+'>'+esc(label)+'</option>').join('')
 root.innerHTML='<div class="collection-top"><h2>错题本</h2>'+
   (items.length?'<button class="primary" data-review-all>'+icon('rotate-ccw',17)+'重练 '+items.length+' 题</button>':'')+'</div>'+
   (items.length?'<div class="mistake-filters">'+
     '<select aria-label="筛选歌曲" name="song"><option value="">全部歌曲</option>'+options(songs,filter.song)+'</select>'+
     '<select aria-label="筛选题型" name="kind"><option value="">全部题型</option>'+options(kinds.entries(),filter.kind)+'</select></div>':'')+
   '<div class="scroll mistake-list"></div>'
 const list=root.querySelector('.mistake-list')
 if(!items.length){
   list.innerHTML=empty('notebook-pen','还没有错题','背单词、填空、默写和随堂练习中答错的题会自动记在这里。')
   return
 }
 list.innerHTML=items.map((m,i)=>
   '<article class="mistake"><div class="mistake-info"><span>'+esc(m.kind)+'</span><small>'+esc(m.title)+(m.i>=0?' · 第 '+(Number(m.i)+1)+' 句':'')+'</small>'+
   (m.attempts>1?'<small>错了 '+Number(m.attempts)+' 次</small>':'')+'</div>'+
   '<h4>'+esc(m.prompt)+'</h4><div class="mistake-answers"><p><small>你的答案</small><span class="bad">'+esc(m.given)+'</span></p>'+
   '<p><small>正确答案</small><span class="good">'+esc(m.answer)+'</span></p></div>'+
   (m.explain&&m.explain!==m.answer?'<p class="mistake-note">'+esc(m.explain)+'</p>':'')+
   '<div class="mistake-actions"><button class="soft" data-retry="'+i+'">'+icon('rotate-ccw',16)+'重做此题</button>'+
   '<button class="link" data-master="'+i+'">'+icon('check',16)+'标为已掌握</button></div></article>'
 ).join('')
 root.querySelector('[data-review-all]').onclick=()=>review(items)
 for(const select of root.querySelectorAll('.mistake-filters select'))select.onchange=()=>{
   filter[select.name]=select.value
   showMistakes(root,records,filter,{esc,icon,empty,review,master})
   root.querySelector('select[name="'+select.name+'"]').focus({preventScroll:true})
 }
 list.onclick=event=>{
   const button=event.target.closest('button')
   if(!button)return
   if(button.hasAttribute('data-retry'))review([items[button.dataset.retry]])
   if(button.hasAttribute('data-master'))master(items[button.dataset.master])
 }
}
