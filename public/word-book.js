// Remove only saved entries. Viewed cards and practice results have their own stores.
export function removeSavedWords(prefs,keys){
 const removed=[]
 prefs.words=prefs.words.filter((item,index)=>{
   if(!keys.has(item.key))return true
   removed.push({index,item})
   return false
 })
 return {
   count:removed.length,
   undo(){
     const present=new Set(prefs.words.map(w=>w.key))
     for(const {index,item} of removed){
       if(present.has(item.key))continue
       prefs.words.splice(index,0,item)
       present.add(item.key)
     }
   }
 }
}

export function showBookList(area,words,{history,query,icon,esc,renderRows,confirm}){
 area.innerHTML='<div class="book-tools"><label class="search">'+icon('search',18)+
   '<input type="search" value="'+esc(query)+'" placeholder="搜索单词、读音、释义'+(history?'或歌名':'')+'" aria-label="搜索单词"></label>'+
   (history||words.length<2?'':'<button class="soft" data-batch>批量删除</button>')+'</div>'+
   '<div class="book-batch" hidden><label><input type="checkbox">全选</label><button disabled>'+icon('trash-2',16)+'<span></span></button></div>'+
   '<div id="word-results"></div>'
 const search=area.querySelector('.search input'),toggle=area.querySelector('[data-batch]')
 const bar=area.querySelector('.book-batch'),all=bar.querySelector('input'),remove=bar.querySelector('button')
 const results=area.querySelector('#word-results')
 let filtered=[],checks=[]
 function selected(){
   return filtered.filter((_,i)=>checks[i]?.checked)
 }
 function update(){
   const count=selected().length
   all.disabled=!checks.length
   all.checked=count>0&&count===checks.length
   all.indeterminate=count>0&&!all.checked
   remove.disabled=!count
   remove.querySelector('span').textContent='删除所选（'+count+'）'
 }
 function draw(){
   const term=search.value.toLowerCase().trim()
   filtered=words.filter(({word:w,title})=>[w.text,w.meaning,w.reading,w.base,history?title:''].some(x=>x?.toLowerCase().includes(term)))
   results.innerHTML=renderRows(filtered,!bar.hidden)||'<p>没有匹配的单词</p>'
   checks=[...results.querySelectorAll('input[type=checkbox]')]
   update()
 }
 if(toggle)toggle.onclick=()=>{
   bar.hidden=!bar.hidden
   toggle.textContent=bar.hidden?'批量删除':'取消'
   draw()
 }
 search.oninput=draw
 all.onchange=()=>{for(const check of checks)check.checked=all.checked;update()}
 results.onchange=update
 remove.onclick=()=>confirm(selected())
 draw()
}
