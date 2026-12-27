import {adjustTiming,alignmentLabel,characters,characterAt,characterTimes,cueAt,cueEnd,initialTiming,ms,parseAlignmentTime,resolveTiming,saveTiming,setCharacter,setInterlude,timeLabel} from './timing.js'
import {characterTimeline} from './character-timeline.js'
import {glyphMarkup,paintCharacters} from './lyric-highlight.js'

// A separate player keeps trial seeks and edits out of the saved lesson until Save.
export function openAlignment({song,url,position,volume,rate,dialog,openDialog,close,icon,esc,rawLine,persist,onExit}){
 const start=ms(position),duration=song.duration
 const audio=new Audio()
 audio.volume=volume
 audio.preload='auto'
 const initial=song.alignmentDraft??initialTiming(song),undo=[]
 const letters=song.lines.map(line=>characters(rawLine(line)))
 const counts=letters.map(chars=>chars.length)
 let draft=initial,model=resolveTiming(draft,duration,counts),mode='all'
 let selected=Math.max(0,model.rows.findLastIndex(c=>c.start<=start))
 let letter=0,editTimes,loop=false
 let stopAt=null,live=-2,saving=false,saved=false,disposed=false,frame=0
 const button=(id,body,title,style='')=>'<button type="button" class="'+style+'" data-sync="'+id+'" aria-label="'+title+'" title="'+title+'">'+body+'</button>'
 const rows=song.lines.map((line,i)=>
   '<div class="align-row" data-cue="'+i+'">'+
   button('select','<span class="cue-number">'+(i+1)+'</span><time></time><span class="cue-lyric" lang="'+song.lang+'">'+esc(rawLine(line))+'</span>','选择第 '+(i+1)+' 句 '+esc(rawLine(line)),'cue-pick')+
   button('audition',icon('circle-play',19),'试听第 '+(i+1)+' 句','cue-preview')+'</div>').join('')
 openDialog('sync','歌词对齐',
   '<div class="align-editor">'+
    '<div class="align-tabs">'+button('all','整首偏移','整首偏移')+button('single','逐句对齐','逐句对齐')+button('character','逐字对齐','逐字对齐')+'</div>'+
    '<div class="char-navigation" hidden>'+button('prev-line',icon('chevron-left',18),'上一句')+
      '<select aria-label="选择逐字对齐的歌词">'+song.lines.map((line,i)=>'<option value="'+i+'">第 '+(i+1)+' 句 · '+esc(rawLine(line))+'</option>').join('')+'</select>'+
      button('next-line',icon('chevron-right',18),'下一句')+button('loop',icon('repeat',16)+'循环本句','循环本句')+'</div>'+
    '<div class="align-monitor">'+
      '<div class="align-counter"><span class="align-caption"></span>'+
      button('interlude',icon('plus',15)+'添加间奏','添加间奏','cue-add')+
      '<span><b class="align-now"></b> / '+timeLabel(ms(duration))+'</span></div>'+
      '<div class="align-live" lang="'+song.lang+'"></div>'+
      '<input type="range" aria-label="试听进度" min="0" max="'+ms(duration)+'" step="1" class="align-scrub">'+
      '<div class="char-panel" hidden>'+
        '<div class="char-lyric" lang="'+song.lang+'" aria-label="点字定位"></div>'+
        '<div class="char-tools"><span class="char-status"></span>'+
          button('zoom-out','−','缩小时间轴')+button('zoom-in','+','放大时间轴')+'</div>'+
        '<div class="char-scroller"><div class="char-track">'+
          '<canvas aria-label="本句波形，点击或拖动定位"></canvas>'+
          '<div class="char-grid" role="group" aria-label="拖动字块调整起点"></div>'+
          '<div class="char-boundary" hidden></div><div class="char-head"></div>'+
        '</div></div>'+
      '</div>'+
      '<div class="align-transport">'+
      button('speed','','试听速度','align-speed')+
      button('back','−3 s','后退 3 秒')+
      button('listen-line',icon('skip-back',17)+'试听本句','试听本句')+
      button('play',icon('play',19,true),'播放试听','align-play')+
      button('listen-char',icon('circle-play',17)+'试听选字','试听选字')+
      button('forward','+3 s','前进 3 秒')+
      button('first',icon('skip-back',17),'回到开头')+'</div></div>'+
    '<div class="char-help" hidden><span>拖动字块调整起点 · 点波形定位</span><span class="char-count"></span></div>'+
    '<div class="align-adjust">'+
      '<div class="char-target" hidden><b></b><span></span></div>'+
      button('earlier','提前 0.1 秒','提前 0.1 秒','soft')+
      '<label><span class="align-field-name"></span><input type="text" class="align-value" placeholder="00:00.00" autocomplete="off" spellcheck="false" enterkeyhint="done"></label>'+
      button('later','延后 0.1 秒','延后 0.1 秒','soft')+
      button('unmark',icon('rotate-ccw',14)+'清除标记','清除选中标记')+
    '</div>'+
    '<div class="align-hint" hidden>选中一句，听到开头时标记。自动选中下一句，可用空格键连续标记。</div>'+
    '<div class="align-list" role="group" aria-label="选择要对齐的歌词">'+rows+'</div>'+
    '<div class="align-notice" role="status" hidden></div>'+
    button('stamp','','对齐到此刻','align-mark')+
    '<div class="align-bottom">'+button('undo',icon('rotate-ccw',15)+'撤销','撤销上次调整')+
      button('reset','还原','还原初始时间轴')+
      button('cancel','取消','取消')+button('save','保存对齐','保存对齐','primary')+'</div>'+
   '</div>',true)
 const root=dialog.querySelector('.align-editor')
 const $=s=>root.querySelector(s)
 const get=id=>$('[data-sync="'+id+'"]')
 const list=$('.align-list'),items=Array.from(list.children),scrub=$('.align-scrub'),field=$('.align-value')
 const selector=$('.char-navigation select'),monitor=$('.align-live')
 const timeline=characterTimeline(root,{
   file:song.file,duration:ms(duration),select:selectLetter,
   seek(time){audio.pause();seekTo(time)},
   preview(time){
     const next=setCharacter(draft,selected,letter,time)
     const result=resolveTiming(next,duration,counts)
     if(result.message){notice(result.message,true);return}
     const row=result.rows[selected]
     let times
     try{times=row.times??characterTimes(result.rows,selected,counts[selected],ms(duration))}
     catch(err){notice(err.message,true);return}
     notice()
     field.value=timeLabel(time)
     seekTo(time)
     return times
   },
   finish(time){
     if(time==null){render(false);seekTo(editTimes[letter])}
     else editCharacter(time)
   }
 })
 const setLabel=(el,text)=>{el.title=text;el.setAttribute('aria-label',text)}
 const reveal=(i,item=items[i])=>{
   if(!item)return
   const y=item.offsetTop
   if(y<list.scrollTop||y+item.offsetHeight>list.scrollTop+list.clientHeight)
     list.scrollTop=y-(list.clientHeight-item.offsetHeight)/2
 }
 const notice=(msg='',bad=false)=>{
   const el=$('.align-notice')
   el.hidden=!msg;el.classList.toggle('bad',bad);el.textContent=msg
 }
 function playback(){
   const playing=!audio.paused
   get('play').innerHTML=icon(playing?'pause':'play',19,true)
   setLabel(get('play'),playing?'暂停试听':'播放试听')
   cancelAnimationFrame(frame)
   if(playing)frame=requestAnimationFrame(tick)
 }
 function previewTimes(i){
   return i===selected&&editTimes?editTimes:model.rows[i]?.times
 }
 function display(t=ms(audio.currentTime)){
   scrub.value=t
   scrub.style.setProperty('--played-width',Math.min(100,100*t/ms(duration))+'%')
   $('.align-now').textContent=timeLabel(t)
   if(editTimes){
     timeline.paint(t,!audio.paused)
     return
   }
   const i=cueAt(model.rows,t)
   const last=i<0?model.rows.findLastIndex(row=>row.start<=t):i
   const gap=last>=0&&t>=(model.rows[last].interlude??Infinity)
   const tail=last>0&&t<previewTimes(last-1)?.at(-1)
   const key=gap?'gap-'+last:tail?'tail-'+last+'-'+i:i
   if(key!==live){
     list.querySelector('.sounding')?.classList.remove('sounding')
     live=key
     const item=gap?items[last].nextElementSibling:items[i]
     item?.classList.add('sounding')
     const active=tail?[last-1]:[]
     if(i>=0)active.push(i)
     const caption=active.length?'第 '+active.map(j=>j+1).join('、')+' 句':gap?'间奏':song.title
     $('.align-caption').textContent='试听 · '+caption
     if(!active.length)monitor.textContent=gap?'（间奏）':t<model.rows[0].start?'前奏':'间奏'
     else monitor.innerHTML=active.map(j=>{
       const text=rawLine(song.lines[j])
       return '<div data-live="'+j+'">'+(previewTimes(j)?glyphMarkup(text,esc):esc(text))+'</div>'
     }).join('')
   }
   for(const el of monitor.children){
     const times=previewTimes(+el.dataset.live)
     if(times)paintCharacters(el,times,t)
   }
 }
 function lineStart(){
   return Math.max(0,editTimes[0]-600)
 }
 function lineStop(){
   // Leave room to hear the next downbeat and place a late release.
   return Math.min(ms(duration),editTimes.at(-1)+900)
 }
 function tick(){
   if(disposed)return
   const until=stopAt??(editTimes?lineStop():null)
   if(until!=null&&ms(audio.currentTime)>=until){
     if(editTimes&&loop&&stopAt==null)seekTo(lineStart())
     else{
       audio.pause()
       seekTo(editTimes&&stopAt==null?editTimes[0]:until-1)
     }
   }
   display()
   if(!audio.paused)frame=requestAnimationFrame(tick)
 }
 function renderCharacters(){
   const chars=letters[selected],row=model.rows[selected]
   selector.value=selected
   get('prev-line').disabled=selected===0
   get('next-line').disabled=selected===items.length-1
   get('loop').setAttribute('aria-pressed',loop)
   const next=model.rows[selected+1]?.start
   const overlap=editTimes.at(-1)-next
   const status=$('.char-status')
   status.classList.toggle('overlap',overlap>0)
   status.textContent=overlap>0?'跨入下句 '+(overlap/1000).toFixed(2)+' 秒':
     row.interlude!=null?'间奏 '+timeLabel(row.interlude):next!=null?'下句 '+timeLabel(next):'最后一句'
   const end=letter===chars.length,marked=row.charMs?.[letter]!=null
   $('.align-caption').textContent='试听 · 第 '+(selected+1)+' 句'
   $('.char-count').textContent='已标记 '+Object.keys(row.charMs||{}).length+' / '+chars.length
   $('.char-target b').textContent=end?'结束':chars[letter]
   $('.char-target span').textContent=end?'句尾':('第 '+(letter+1)+' / '+chars.length+' 字')
   get('unmark').disabled=!marked
   const listen=get('listen-char'),text=end?'试听句尾':'试听选字'
   listen.innerHTML=icon('circle-play',16)+text
   setLabel(listen,text)
   timeline.show(selected,chars,editTimes,letter,row.charMs,next)
 }
 function displayField(){
   const all=mode==='all'
   const value=editTimes?editTimes[letter]:all?draft.offset:model.rows[selected].start
   field.value=alignmentLabel(value,all)
   field.title='分:秒.百分秒，也可输入总秒数 · '+(value/1000).toFixed(3)+' 秒'
 }
 function render(scroll=true,pickCurrent=false){
   model=resolveTiming(draft,duration,counts)
   let warning=model.message
   editTimes=null
   if(mode==='character'){
     if(!warning)try{
       editTimes=model.rows[selected].times??characterTimes(model.rows,selected,counts[selected],ms(duration))
       if(pickCurrent)letter=Math.max(0,characterAt(editTimes,ms(audio.currentTime)))
     }catch(err){warning=err.message}
     if(warning)mode='single'
   }
   const all=mode==='all',perChar=mode==='character'
   for(const tab of $('.align-tabs').children)tab.setAttribute('aria-pressed',tab.dataset.sync===mode)
   root.classList.toggle('per-char',perChar)
   for(const el of root.querySelectorAll('.char-panel,.char-navigation,.char-help,.char-target,[data-sync=unmark],[data-sync=listen-line],[data-sync=listen-char]'))el.hidden=!perChar
   for(const el of [scrub,monitor,get('first'),get('back'),get('forward')])el.hidden=perChar
   list.hidden=perChar
   get('interlude').hidden=perChar
   $('.align-hint').hidden=mode!=='single'
   for(const id of ['earlier','later']){
     const label=(id==='earlier'?'提前':'延后')+(perChar?' 0.01 秒':' 0.1 秒')
     get(id).textContent=label
     setLabel(get(id),label)
   }
   get('undo').disabled=!undo.length
   get('reset').disabled=draft===(song.alignmentBase??initial)
   const index=selected+1
   const char=letters[selected][letter]
   const target=perChar?(char?'第 '+(letter+1)+' 字起点':'句尾结束'):all?'偏移量':'第 '+index+' 句起点'
   $('.align-field-name').textContent=target
   displayField()
   const label=perChar?(char?'标记「'+char+'」并继续':'标记句尾'):all?'以第 '+index+' 句对齐整首':index===items.length?'标记最后一句':'标记第 '+index+' 句并继续'
   get('stamp').innerHTML=icon('target',18)+esc(label)+(perChar?'<kbd>空格</kbd>':'')
   setLabel(get('stamp'),label)
   if(perChar)renderCharacters()
   else renderList()
   live=-2
   notice(warning||(model.pickup?'首句提前到了音频开始之前，将从 00:00 开始。':''),Boolean(warning))
   display()
   if(scroll&&!perChar)reveal(selected)
 }
 function renderList(){
   list.querySelectorAll('.cue-gap').forEach(row=>row.remove())
   items.forEach((row,i)=>{
     const cue=model.rows[i]
     row.classList.toggle('chosen',i===selected)
     row.classList.toggle('invalid',i===model.bad)
     row.classList.toggle('has-marks',!!cue.charMs)
     row.querySelector('time').textContent=timeLabel(cue.start)
     row.querySelector('.cue-pick').setAttribute('aria-pressed',i===selected)
     if(cue.interlude!=null){
       row.insertAdjacentHTML('afterend','<div class="align-row cue-gap" data-cue="'+i+'">'+
         '<span class="cue-number">'+icon('music-2',15)+'</span><time>'+timeLabel(cue.interlude)+'</time>'+
         '<span class="cue-lyric">（间奏）</span>'+
         button('remove-gap',icon('trash-2',16)+'删除','删除第 '+(i+1)+' 句后的间奏','cue-remove')+'</div>')
     }
   })
 }
 function change(next,nextIndex=selected,nextLetter=0){
   undo.push({draft,selected,letter,mode})
   if(undo.length>120)undo.shift()
   draft=next;selected=nextIndex;letter=nextLetter;render()
 }
 function editCharacter(time,advance=false){
   const next=setCharacter(draft,selected,letter,time)
   const {message,rows}=resolveTiming(next,duration,counts)
   if(message){displayField();notice(message,true);return}
   if(!rows[selected].times)try{characterTimes(rows,selected,counts[selected],ms(duration))}
   catch(err){displayField();notice(err.message,true);return}
   stopAt=null
   // Stay on the release so a late ending never moves the next line's start.
   change(next,selected,advance?Math.min(counts[selected],letter+1):letter)
   if(!editTimes)return
   if(!advance&&audio.paused)seekTo(editTimes[letter])
   if(advance&&letter===counts[selected]&&time===editTimes.at(-1)){
     audio.pause()
     notice('本句已标记，可以试听或选择下一句。')
   }
 }
 function addInterlude(){
   audio.pause()
   stopAt=null
   const now=ms(audio.currentTime)
   const i=model.rows.findLastIndex(row=>row.start<=now)
   if(model.message){notice(model.message,true);return}
   if(i<0||model.rows[i].start===now||now>=ms(duration)){
     notice('请将试听进度停在歌词开始之后、下一句或音频结束之前。',true)
     return
   }
   if(model.rows[i].interlude!=null){
     reveal(i,items[i].nextElementSibling)
     notice('这句后面已有间奏，可删除后重新添加。')
     return
   }
   const next=setInterlude(draft,i,now)
   const {message}=resolveTiming(next,duration,counts)
   if(message){notice(message,true);return}
   change(next,i)
   reveal(i,items[i].nextElementSibling)
 }
 function nudge(direction){
   if(editTimes){editCharacter(editTimes[letter]+direction*10);return}
   const by=direction*100
   if(mode==='all')change({...draft,offset:draft.offset+by})
   else change(adjustTiming(draft,selected,Math.max(0,model.rows[selected].start+by),false))
 }
 function stamp(){
   const now=ms(audio.currentTime),last=selected===items.length-1
   if(editTimes){editCharacter(now,true);return}
   const all=mode==='all'
   if(!all&&selected>0&&now<=model.rows[selected-1].start){
     notice('第 '+(selected+1)+' 句应晚于前一句，请继续播放再标记。',true)
     return
   }
   if(now>=ms(duration)){notice('已到音频末尾，请重新定位。',true);return}
   stopAt=null
   const next=adjustTiming(draft,selected,now,all)
   change(next,all?selected:Math.min(selected+1,items.length-1))
   if(!all&&last&&!model.message)
     notice('已标记最后一句，可以试听或保存。')
 }
 function seekTo(value){
   stopAt=null
   audio.currentTime=Math.max(0,Math.min(duration,value/1000))
   display()
 }
 async function play(){
   try{await audio.play()}catch(err){if(!disposed&&err.name!=='AbortError')notice('无法试听，请检查本地音频。',true)}
 }
 function audition(i){
   if(i!==selected)letter=0
   selected=i
   const row=model.rows[i],end=cueEnd(model.rows,i,ms(duration))
   if(row.start<0||row.start>=ms(duration)||end<=row.start){
     render();notice('请先调整这一句的起止时间。',true);return
   }
   seekTo(row.start-1000)
   stopAt=end
   render()
   play()
 }
 function listenCharacter(){
   const end=letter===counts[selected]
   const start=end?editTimes[letter]-1200:editTimes[letter]-250
   seekTo(start)
   const until=Math.min(counts[selected],letter+1)
   stopAt=Math.min(ms(duration),editTimes[until]+(until===counts[selected]?1200:250))
   play()
 }
 function selectLetter(index){
   if(!editTimes||saving)return
   audio.pause()
   letter=index
   seekTo(editTimes[letter])
   render(false)
 }
 function selectLine(i){
   selected=i
   letter=0
   render(false)
 }
 function selectCharacterLine(i){
   // Keep the current play/pause state and discard any earlier preview's stop time.
   seekTo(model.rows[i].start)
   selectLine(i)
 }
 function speed(value){
   audio.playbackRate=value
   get('speed').textContent=value+'×'
 }
 async function save(){
   if(model.message){selected=model.bad;render();return}
   if(!undo.length&&draft===initial){close();return}
   audio.pause()
   saving=true
   const updated=saveTiming(song,draft)
   get('save').textContent='保存中…'
   try{
     await persist(updated)
     saved=true
     saving=false
     close()
   }catch{
     saving=false
     get('save').textContent='保存对齐'
     notice('保存失败，请检查本机存储空间后重试。',true)
   }
 }
 const commands={
   interlude:addInterlude,
   'remove-gap'(i){change(setInterlude(draft,i,null),i)},
   all(){stopAt=null;mode='all';render()},single(){stopAt=null;mode='single';render()},
   character(){
     if(mode==='character')return
     mode='character'
     const i=cueAt(model.rows,ms(audio.currentTime))
     if(i!==selected)seekTo(model.rows[selected].start)
     stopAt=null
     render(true,true)
   },
   loop(){loop=!loop;get('loop').setAttribute('aria-pressed',loop)},
   'prev-line'(){selectCharacterLine(selected-1)},'next-line'(){selectCharacterLine(selected+1)},
   'listen-line'(){seekTo(lineStart());play()},'listen-char':listenCharacter,
   unmark(){editCharacter(null)},
   earlier(){nudge(-1)},later(){nudge(1)},
   undo(){if(undo.length){({draft,selected,letter,mode}=undo.pop());render();if(editTimes&&audio.paused)seekTo(editTimes[letter])}},
   reset(){change(song.alignmentBase??initial)},
   stamp,save,cancel:close,
   play(){
     stopAt=null
     if(!audio.paused){audio.pause();return}
     if(editTimes&&ms(audio.currentTime)>=lineStop())seekTo(lineStart())
     play()
   },
   first(){seekTo(0);selectLine(0);reveal(0)},
   back(){seekTo(ms(audio.currentTime)-3000)},forward(){seekTo(ms(audio.currentTime)+3000)},
   speed(){const rates=[.5,.75,1,1.25];speed(rates[(rates.indexOf(audio.playbackRate)+1)%rates.length])},
   select:selectLine,audition
 }
 root.onclick=ev=>{
   const control=ev.target.closest('[data-sync]')
   if(!control||saving)return
   commands[control.dataset.sync]?.(Number(control.closest('[data-cue]')?.dataset.cue),control)
 }
 selector.onchange=()=>{selectCharacterLine(Number(selector.value));selector.blur()}
 field.onchange=()=>{
   const value=parseAlignmentTime(field.value,mode==='all')
   if(value===null||Math.abs(value)>ms(duration)){
     displayField();notice('请输入音频范围内的时间，如 01:23.45 或 83.45 秒。',true);return
   }
   if(editTimes){editCharacter(value);return}
   change(mode==='all'?{...draft,offset:value}:adjustTiming(draft,selected,value,false))
 }
 field.onkeydown=e=>{
   if(e.isComposing)return
   if(e.key==='Enter'){e.preventDefault();field.blur()}
   if(e.key==='ArrowUp'||e.key==='ArrowDown'){
     e.preventDefault()
     field.blur()
     nudge(e.key==='ArrowUp'?1:-1)
     field.focus()
   }
 }
 scrub.oninput=()=>seekTo(scrub.valueAsNumber)
 function shortcut(e){
   if(mode==='all'||e.target===field||e.target===selector||e.isComposing)return
   if(editTimes&&!saving&&['ArrowLeft','ArrowRight'].includes(e.key)){
     e.preventDefault()
     selectLetter(Math.max(0,Math.min(counts[selected],letter+(e.key==='ArrowLeft'?-1:1))))
     return
   }
   if(e.code!=='Space')return
   if(['cancel','save','reset','undo','interlude','remove-gap','unmark'].includes(e.target.dataset.sync))return
   e.preventDefault()
   if(!saving&&!e.repeat)stamp()
 }
 function lock(e){
   if(saving){e.preventDefault();e.stopImmediatePropagation()}
 }
 function cleanup(){
   disposed=true
   timeline.close()
   cancelAnimationFrame(frame)
   dialog.removeEventListener('keydown',shortcut)
   dialog.removeEventListener('cancel',lock)
   dialog.removeEventListener('click',lock,true)
   const at=audio.currentTime
   audio.onplay=audio.onpause=audio.onloadedmetadata=audio.onerror=audio.onended=null
   audio.pause();audio.removeAttribute('src');audio.load()
   onExit(saved,at)
 }
 dialog.addEventListener('keydown',shortcut)
 dialog.addEventListener('cancel',lock)
 dialog.addEventListener('click',lock,true)
 dialog.addEventListener('close',cleanup,{once:true})
 audio.onplay=audio.onpause=playback
 audio.onended=()=>{
   if(editTimes&&loop&&stopAt==null){seekTo(lineStart());play()}
   else display()
 }
 audio.onerror=()=>notice('音频读取失败，仍可手动输入秒数。',true)
 audio.onloadedmetadata=()=>{speed(rate);display()}
 audio.src=url
 audio.currentTime=position
 speed(rate)
 playback()
 render()
 requestAnimationFrame(()=>reveal(selected))
}
