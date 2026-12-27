// The browser handles swiping. Fit whole bilingual rows between snap points.
const compact=window.matchMedia('(max-width:800px), (max-height:520px) and (pointer:coarse)')
const instant=window.matchMedia('(prefers-reduced-motion:reduce)')
export function mobileLyrics(list,{icon,hold,follow}){
 const rows=Array.from(list.children)
 const pager=document.createElement('div')
 pager.className='lyric-pager'
 pager.innerHTML='<button aria-label="上一页歌词">'+icon('chevron-left',17)+'</button><output></output><button aria-label="下一页歌词">'+icon('chevron-right',17)+'</button>'
 list.after(pager)
 const [prev,next]=pager.querySelectorAll('button')
 const indicator=pager.querySelector('output')
 let pages=[],index=0,frame=0
 function go(page,force=false){
   if(!page)return
   list.scrollTo({top:page.offsetTop,behavior:force||instant.matches?'instant':'smooth'})
 }
 function update(){
   frame=0
   if(!pages.length)return
   const center=list.scrollTop+list.clientHeight/2
   const current=pages.findLastIndex(page=>page.offsetTop<=center)
   index=Math.max(0,current)
   indicator.value=(index+1)+' / '+pages.length
   prev.disabled=index===0
   next.disabled=index===pages.length-1
 }
 prev.onclick=()=>{hold();go(pages[index-1])}
 next.onclick=()=>{hold();go(pages[index+1])}
 list.onscroll=()=>{if(!frame)frame=requestAnimationFrame(update)}
 function layout(){
   if(!list.isConnected||!list.clientHeight)return
   const anchor=pages[index]?.firstElementChild
   // Measure all rows in their natural layout before writing the page wrappers.
   if(pages.length)list.replaceChildren(...rows)
   pages=[]
   if(!compact.matches){follow();return}
   const room=list.getBoundingClientRect().height
   const heights=rows.map(row=>row.getBoundingClientRect().height)
   let group,used=0
   rows.forEach((row,i)=>{
     const height=heights[i]
     // Keep both voices visible during a timed overlap if the pair fits.
     const pair=row.classList.contains('has-tail')?height+heights[i+1]:height
     if(!group||used+(pair<=room?pair:height)>room+.01){
       group=document.createElement('div')
       group.className='lyric-page'
       pages.push(group)
       used=0
     }
     group.append(row)
     used+=height
   })
   list.replaceChildren(...pages)
   if(anchor)go(anchor.parentElement,true)
   else follow()
   update()
 }
 const observer=new ResizeObserver(layout)
 observer.observe(list)
 compact.addEventListener('change',layout)
 document.fonts?.addEventListener('loadingdone',layout)
 return {
   follow(active,force){
     const page=active.closest('.lyric-page')
     if(!page)return false
     if(force||page!==pages[index])go(page,force)
     return true
   },
   destroy(){
     observer.disconnect()
     compact.removeEventListener('change',layout)
     document.fonts?.removeEventListener('loadingdone',layout)
     cancelAnimationFrame(frame)
   }
 }
}
