import {characterAt,timeLabel} from './timing.js'

// The viewport belongs to the line. Moving a marker must not move the ruler
// under the pointer. Allow some lead-in and room to carry a syllable over.
export function lineWindow(times,duration){
 return {from:Math.max(0,times[0]-800),to:Math.min(duration,times.at(-1)+1200)}
}

export function rulerTicks(from,to,width){
 const scale=width/(to-from)
 const step=[50,100,200,250,500,1000,2000,5000,10000,15000,30000,60000].find(s=>s*scale>=72)||
   Math.ceil(72/scale/60000)*60000
 const ticks=[]
 for(let t=Math.ceil(from/step)*step;t<to;t+=step){
   const x=(t-from)*scale
   if(x>=28&&width-x>=28)ticks.push({x,label:timeLabel(t)})
 }
 return ticks
}

export function draggedTime(initial,delta,width,{from,to}){
 return Math.max(from,Math.min(to,initial+Math.round(delta*(to-from)/width/10)*10))
}

// Retain just one peak per 5 ms. Audio never leaves the browser.
export function audioPeaks(buffer){
 const peaks=new Float32Array(Math.ceil(buffer.duration*200))
 for(let channel=0;channel<buffer.numberOfChannels;channel++){
   const data=buffer.getChannelData(channel),scale=200/buffer.sampleRate
   for(let i=0;i<data.length;i++){
     const slot=Math.floor(i*scale),v=Math.abs(data[i])
     if(v>peaks[slot])peaks[slot]=v
   }
 }
 return peaks
}

async function readPeaks(file){
 if(!file?.arrayBuffer||file.size>80*1024*1024)return null
 const context=new OfflineAudioContext(1,1,12000)
 return audioPeaks(await context.decodeAudioData(await file.arrayBuffer()))
}

export function characterTimeline(root,{file,duration,select,seek,preview,finish}){
 const viewport=root.querySelector('.char-scroller'),track=root.querySelector('.char-track')
 const grid=track.querySelector('.char-grid'),canvas=track.querySelector('canvas')
 const head=track.querySelector('.char-head'),boundary=track.querySelector('.char-boundary')
 const lyric=root.querySelector('.char-lyric')
 const zoomOut=root.querySelector('[data-sync=zoom-out]'),zoomIn=root.querySelector('[data-sync=zoom-in]')
 let line=-1,range,times,chars,letter,drag,peaks,started=false,closed=false,zoom=1
 let now=0,current=-2,next,marked,layoutKey='',width=0
 const x=t=>width*(t-range.from)/(range.to-range.from)
 const visible=t=>t>=range.from&&t<=range.to

 function waveform(){
   if(!width||!range)return
   const height=canvas.clientHeight,ratio=Math.min(2,window.devicePixelRatio||1)
   canvas.width=Math.ceil(width*ratio);canvas.height=Math.ceil(height*ratio)
   const ctx=canvas.getContext('2d')
   ctx.scale(ratio,ratio)
   ctx.font='11px system-ui';ctx.textAlign='center'
   for(const {x,label} of rulerTicks(range.from,range.to,width)){
     ctx.fillStyle='#a7afd1';ctx.fillText(label,x,15)
     ctx.fillStyle='#29335b';ctx.fillRect(Math.round(x),21,1,height-21)
   }
   const mid=(height+22)/2
   ctx.fillStyle='#404974';ctx.fillRect(0,mid,width,1)
   if(!peaks)return
   const bins=(range.to-range.from)/width/5,first=range.from/5
   ctx.fillStyle='#7285c2'
   for(let at=0;at<width;at+=3){
     let peak=0
     const end=Math.min(peaks.length,Math.ceil(first+(at+3)*bins))
     for(let i=Math.floor(first+at*bins);i<end;i++)peak=Math.max(peak,peaks[i])
     const half=Math.min(1,peak)*(mid-26)
     ctx.fillRect(at,mid-half,2,half*2)
   }
 }
 function reveal(t,center=false){
   const left=viewport.scrollLeft,span=viewport.clientWidth
   if(center||x(t)<left+15||x(t)>left+span-28)viewport.scrollLeft=x(t)-span*.38
 }
 function paint(time,playing=false){
   if(!times)return
   now=time
   head.hidden=!visible(time)
   head.style.left=Math.min(width-1,Math.max(0,x(time)))+'px'
   const index=characterAt(times,time)
   if(index!==current){
     grid.children[current]?.classList.remove('sounding')
     grid.children[index]?.classList.add('sounding')
     Array.from(lyric.children).forEach((el,i)=>el.classList.toggle('lit',i<=index))
     current=index
   }
   if(playing&&!drag&&visible(time))reveal(time)
 }
 function place(){
   for(let i=0;i<times.length;i++){
     const el=grid.children[i],left=x(times[i])
     const span=i===chars.length?42:x(times[i+1])-left
     el.style.left=left+'px'
     el.style.width=Math.max(1,span)+'px'
     el.classList.toggle('narrow',span<19)
     el.classList.toggle('marked',marked?.[i]!=null)
     el.setAttribute('aria-pressed',i===letter)
     lyric.children[i]?.setAttribute('aria-pressed',i===letter)
     el.title=el.getAttribute('aria-label')+' · '+timeLabel(times[i])
   }
   boundary.hidden=next==null||!visible(next)
   if(!boundary.hidden)boundary.style.left=x(next)+'px'
   paint(now)
 }
 function layout(center=false){
   if(!times||!viewport.clientWidth)return
   const span=range.to-range.from
   width=Math.round(Math.min(10000,Math.max(viewport.clientWidth,chars.length*37*span/(times.at(-1)-times[0]))*zoom))
   track.style.width=width+'px'
   const key=[width,range.from,range.to,canvas.clientHeight].join('/')
   if(key!==layoutKey){waveform();layoutKey=key}
   place()
   if(!drag)reveal(times[letter],center)
   zoomOut.disabled=zoom<=1
   zoomIn.disabled=zoom>=8||width>=10000
 }
 const resize=new ResizeObserver(()=>layout())
 resize.observe(viewport)
 function show(index,text,stamps,active,marks,nextStart){
   const changed=line!==index
   times=stamps;letter=active;marked=marks;next=nextStart
   if(changed){
     line=index;chars=text;current=-2
     grid.replaceChildren();lyric.replaceChildren()
     for(const [i,c] of [...chars,'结束'].entries()){
       const el=document.createElement('button')
       el.type='button';el.dataset.letter=i
       el.setAttribute('aria-label',i===chars.length?'句尾结束':'第 '+(i+1)+' 字「'+c+'」')
       el.textContent=c
       if(i<chars.length){
         const jump=el.cloneNode(true)
         jump.setAttribute('aria-label','定位第 '+(i+1)+' 字「'+c+'」')
         jump.onclick=()=>select(i)
         lyric.append(jump)
       }
       grid.append(el)
     }
   }
   if(changed||!range||!visible(times[0])||!visible(times.at(-1)))range=lineWindow(times,duration)
   layout(changed)
   if(!started){
     started=true
     readPeaks(file).then(result=>{
       if(!closed&&result){peaks=result;waveform()}
     }).catch(()=>{}) // The ruler and direct timing controls also work without a decoder.
   }
 }
 function magnify(factor){
   zoom=Math.min(8,Math.max(1,zoom*factor))
   layout(true)
 }
 zoomIn.onclick=()=>magnify(2)
 zoomOut.onclick=()=>magnify(.5)
 const timeAt=e=>Math.max(range.from,Math.min(range.to,Math.round(range.from+
   (e.clientX-track.getBoundingClientRect().left)*(range.to-range.from)/width)))
 track.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0||drag||!times)return
   const el=e.target.closest('[data-letter]')
   drag={id:e.pointerId,left:e.clientX,scroll:viewport.scrollLeft,marker:!!el}
   track.setPointerCapture(e.pointerId)
   if(el){
     drag.start=times[+el.dataset.letter]
     select(+el.dataset.letter)
   }else seek(timeAt(e))
 }
 track.onpointermove=e=>{
   if(!drag||e.pointerId!==drag.id)return
   if(!drag.marker){seek(timeAt(e));return}
   const dx=e.clientX-drag.left+viewport.scrollLeft-drag.scroll
   if(!drag.moved&&Math.abs(dx)<3)return
   drag.moved=true
   const target=draggedTime(drag.start,dx,width,range)
   if(target===drag.target)return
   drag.target=target
   const stamps=preview(target)
   if(stamps){
     drag.valid=target
     times=stamps
     place()
   }
 }
 function drop(e){
   if(!drag||e.pointerId!==drag.id)return
   const old=drag
   drag=null
   if(old.marker&&old.moved)finish(e.type==='pointerup'&&old.valid!==old.start?old.valid:null)
 }
 track.onpointerup=track.onpointercancel=track.onlostpointercapture=drop
 grid.onclick=e=>{
   const el=e.target.closest('[data-letter]')
   if(el&&e.detail===0)select(+el.dataset.letter)
 }
 return {show,paint,close(){closed=true;resize.disconnect();peaks=null}}
}
