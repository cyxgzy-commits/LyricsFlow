import {rawLine} from './course.js'

// Keep millisecond precision through repeated nudges, including explicit LRC silence markers.
export const ms=t=>Math.round(t*1000)
export function timeLabel(value){
 const n=Math.max(0,Math.floor(value/10))
 return String(Math.floor(n/6000)).padStart(2,'0')+':'+(n%6000/100).toFixed(2).padStart(5,'0')
}

export function alignmentLabel(value,offset=false){
 const sign=value<0?'-':offset&&value>0?'+':''
 return sign+timeLabel(Math.abs(value))
}

// Accept the displayed clock or a total in seconds, with optional millisecond precision.
export function parseAlignmentTime(input,offset=false){
 const text=input.normalize('NFKC').trim().replace('−','-').replace(',','.')
 const match=/^([+-]?)(?:(\d+):)?(\d*)(?:\.(\d{1,3}))?$/.exec(text)
 if(!match)return null
 const [,sign,minutes,seconds,fraction='']=match
 if(!seconds&&!fraction||!offset&&sign==='-')return null
 if(minutes&&!/^[0-5]?\d$/.test(seconds))return null
 const value=(Number(minutes||0)*60+Number(seconds))*1000+Number(fraction.padEnd(3,'0'))
 return Number.isSafeInteger(value)?(sign==='-'?-value:value):null
}

const segmenter=Intl.Segmenter&&new Intl.Segmenter('ja',{granularity:'grapheme'})
export const graphemes=text=>segmenter?Array.from(segmenter.segment(text),part=>part.segment):Array.from(text)
export const characters=text=>graphemes(text).filter(c=>c.trim())

export function initialTiming(song){
 return {offset:0,cues:song.lines.map(({time,end,interlude,charMs})=>({
   start:ms(time),length:end==null?null:ms(end-time),...(interlude==null?{}:{interlude:ms(interlude)}),
   ...(charMs?{charMs}:{})
 }))}
}

// Sparse offsets relative to the line start. Index 0 is the line start itself,
// and the boundary after the last grapheme is the optional end of the vocal.
export function setCharacter(draft,index,position,time){
 const cues=draft.cues.slice()
 const cue={...cues[index]},marks={...cue.charMs}
 if(position===0){
   const start=time-draft.offset
   for(const key of Object.keys(marks))marks[key]+=cue.start-start
   cue.start=start
 }else if(time==null)delete marks[position]
 else marks[position]=time-draft.offset-cue.start
 if(Object.keys(marks).length)cue.charMs=marks
 else delete cue.charMs
 cues[index]=cue
 return {...draft,cues}
}

// Only interpolate between user anchors. A late final syllable may continue
// over the following line, but never over an interlude or a third line.
export function characterTimes(rows,i,count,limit){
 const row=rows[i],next=rows[i+1],marks=row.charMs||{}
 const boundary=Math.min(limit,row.interlude??Infinity,next?.interlude??Infinity,
   next?.stop??Infinity,rows[i+2]?.start??Infinity)
 const end=Math.min(row.stop??Infinity,row.interlude??Infinity,next?.start??limit,limit)
 const times=[row.start]
 if(!count||Object.keys(marks).some(key=>!Number.isInteger(+key)||+key<1||+key>count))
   throw Error('逐字标记与歌词不匹配。')
 let previous=0
 for(let j=1;j<=count;j++){
   if(j!==count&&marks[j]==null)continue
   let target=row.start+marks[j]
   if(marks[j]==null){
     // Leave some room for an unmarked tail when the last anchor is late.
     const unit=Math.max(1,Math.min(180,Math.floor((end-row.start)/count)))
     target=Math.min(boundary,Math.max(end,times[previous]+(count-previous)*unit))
   }
   if(!Number.isSafeInteger(target)||target>boundary||j<count&&target===boundary)
     throw Error('逐字时间不能越过间奏、下句结束或音频结尾。')
   if(target-times[previous]<j-previous)throw Error('每个字的时间需依次递增，结束时间要晚于末字。')
   for(let k=previous+1;k<=j;k++)
     times[k]=times[previous]+Math.round((target-times[previous])*(k-previous)/(j-previous))
   previous=j
 }
 return times
}

export function characterAt(times,t){
 if(t<times[0]||t>=times.at(-1))return -1
 return times.findLastIndex(start=>start<=t)
}

export function characterCounts(song,draft){
 return draft.cues.map((cue,i)=>cue.charMs?characters(rawLine(song.lines[i])).length:0)
}

// Interludes belong to the preceding lyric. Keep lyrics' indices and any
// original LRC stop cues stable for bookmarks, reviews and undo.
export function setInterlude(draft,index,time){
 const cues=draft.cues.slice()
 const cue={...cues[index]}
 if(time==null)delete cue.interlude
 else cue.interlude=time-draft.offset
 cues[index]=cue
 return {...draft,cues}
}

export function adjustTiming(draft,index,desired,all){
 const offset=all?desired-draft.cues[index].start:draft.offset
 if(all)return {...draft,offset}
 const cues=draft.cues.slice()
 cues[index]={...cues[index],start:desired-offset}
 return {offset,cues}
}

export function resolveTiming(draft,duration,counts=[]){
 const limit=ms(duration)
 const starts=draft.cues.map(c=>c.start+draft.offset)
 // Only a whole-track offset can push the pickup before zero. Keep its original end relative to the song.
 const pickup=starts[0]<0&&draft.offset<0
 const rows=starts.map((raw,i)=>{
   const start=pickup&&i===0?0:raw
   const length=draft.cues[i].length
   const stop=length==null?null:Math.min(raw+length,starts[i+1]??limit,limit)
   const marker=draft.cues[i].interlude
   const row=marker==null?{start,stop}:{start,stop,interlude:marker+draft.offset}
   const marks=draft.cues[i].charMs
   if(marks)row.charMs=raw===start?marks:Object.fromEntries(Object.entries(marks).map(([k,v])=>[k,v+raw-start]))
   return row
 })
 let message='',bad=-1
 for(let i=0;i<rows.length;i++){
   const {start,stop,interlude}=rows[i]
   if(!Number.isSafeInteger(start)||start<0||start>=limit)message='第 '+(i+1)+' 句的时间超出音频范围。'
   else if(i&&start<=rows[i-1].start)message='第 '+(i+1)+' 句需要晚于第 '+i+' 句。'
   else if(stop!=null&&stop<=start&&starts[i+1]!==stop)message='第 '+(i+1)+' 句没有可播放的时间，请减少提前量。'
   else if(interlude!=null&&(!Number.isSafeInteger(interlude)||interlude<=start||interlude>=(starts[i+1]??limit)))
     message='第 '+(i+1)+' 句后的间奏超出范围，请移除间奏或调整歌词起点。'
   if(message){bad=i;break}
 }
 if(!message)for(let i=0;i<rows.length;i++){
   if(!rows[i].charMs)continue
   try{rows[i].times=characterTimes(rows,i,counts[i],limit)}
   catch(err){bad=i;message='第 '+(i+1)+' 句的'+err.message;break}
 }
 return {rows,pickup,bad,message}
}

export const cueEnd=(rows,i,limit)=>rows[i].times?.at(-1)??
 Math.min(rows[i].interlude??Infinity,rows[i].stop??rows[i+1]?.start??limit)

export function cueAt(rows,t){
 const index=rows.findLastIndex(row=>row.start<=t)
 return index<0||t>=cueEnd(rows,index,Infinity)?-1:index
}

export function saveTiming(song,draft){
 const {rows,message}=resolveTiming(draft,song.duration,characterCounts(song,draft))
 if(message)throw Error(message)
 const lines=song.lines.map((line,i)=>{
   const {start,stop,interlude}=rows[i]
   const updated={...line,time:start/1000,end:stop==null?undefined:stop/1000}
   if(interlude==null)delete updated.interlude
   else updated.interlude=interlude/1000
   if(rows[i].charMs)updated.charMs=rows[i].charMs
   else delete updated.charMs
   return updated
 })
 // Only store the original timestamps, never a second copy of the audio or lesson.
 const baseline=song.alignmentBase??{...initialTiming(song),estimated:song.estimated}
 const restored=rows.every((row,i)=>{
   const cue=baseline.cues[i]
   return row.start===cue.start&&row.stop===(cue.length==null?null:cue.start+cue.length)&&row.interlude===cue.interlude&&
     JSON.stringify(row.charMs)===JSON.stringify(cue.charMs)
 })
 return {...song,lines,estimated:restored?baseline.estimated:false,alignmentDraft:restored?undefined:draft,alignmentBase:restored?undefined:baseline}
}

// The song editor round-trips ordinary LRC. Keep marks on unchanged lines,
// matching by onset as well as text so repeated choruses stay independent.
export function retainAlignment(old,song){
 if(!old?.alignmentBase||old.duration!==song.duration)return song
 const same=old.lines.length===song.lines.length&&song.lines.every((line,i)=>{
   const prev=old.lines[i]
   return line.time===prev.time&&line.end===prev.end&&line.interlude===prev.interlude&&rawLine(line)===rawLine(prev)
 })
 if(same){
   const lines=song.lines.map((line,i)=>old.lines[i].charMs?{...line,charMs:old.lines[i].charMs}:line)
   return {...song,lines,alignmentBase:old.alignmentBase,alignmentDraft:old.alignmentDraft}
 }
 const marked=new Map(old.lines.filter(l=>l.charMs).map(l=>[ms(l.time),l]))
 if(!marked.size||song.estimated)return song
 const draft=initialTiming(song)
 const {rows,message}=resolveTiming(draft,song.duration)
 if(message)return song
 let kept=false
 song.lines.forEach((line,i)=>{
   const prev=marked.get(rows[i].start)
   if(!prev||rawLine(line)!==rawLine(prev))return
   rows[i].charMs=prev.charMs
   // An inserted line or interlude may have shortened the available time.
   try{characterTimes(rows,i,characters(rawLine(line)).length,ms(song.duration))}
   catch{return}
   draft.cues[i].charMs=prev.charMs
   kept=true
 })
 return kept?saveTiming(song,draft):song
}
